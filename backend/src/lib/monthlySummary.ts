import { fixedDayOfMonth, isFixedDue, latestActiveSeries, isActiveInMonth, recurringDay, recurrenceTest } from "./recurring";
import { isTrackedMonth, type StartMonths } from "./trackingStart";

// One amount the month counts: a one-off row, or a recurring series at the price
// valid for the month.
export interface MonthRow {
  userId: string;
  type: "income" | "expense";
  amount: number;
  categoryId: string | null;
  label: string;
  date: string;
  fixed: boolean;
}

export interface RawTx {
  userId: string;
  type: string;
  amount: string;
  categoryId: string | null;
  description: string | null;
  date: string;
  isFixed: boolean;
  endedOn: string | null;
}

export interface SummaryCategory {
  id: string;
  userId: string;
  name: string;
  type: string;
  limit: number | null;
  shared: boolean;
}

export interface SummaryGoal {
  name: string;
  saved: number;
  target: number;
  owner?: string;
  paused: boolean;
}

// Plain-text label of a transaction: recurring expenses keep it in a JSON description.
export function labelOf(description: string | null): string {
  if (!description) return "";
  try {
    const obj = JSON.parse(description);
    if (obj && typeof obj.l === "string") return obj.l;
  } catch { /* plain text */ }
  return description;
}

// The rows that make up ONE month for the given transactions (ascending by date):
// one-off rows dated in it plus every active recurring series. A finished month
// counts all recurring items in full (their day has passed); pass `today` to count
// the running month like the app does — only expenses already due and incomes
// whose payday has arrived.
// With `starts`, a user's month before their tracking start is empty (see
// trackingStart.ts); their recurring rows dated earlier still count afterwards.
export function monthRows(txs: RawTx[], year: number, month: number, today?: Date, starts?: StartMonths): MonthRow[] {
  return rowsByMonth(txs, [`${year}-${String(month).padStart(2, "0")}`], today, starts)[0];
}

// The same for several months (YYYY-MM, ascending) in one pass: descriptions are
// read once per row, not once per row and month.
export function rowsByMonth(txs: RawTx[], months: string[], today?: Date, starts?: StartMonths): MonthRow[][] {
  const toRow = (t: RawTx): MonthRow => ({
    userId: t.userId,
    type: t.type === "income" ? "income" : "expense",
    amount: parseFloat(t.amount),
    categoryId: t.categoryId,
    label: labelOf(t.description),
    date: t.date,
    fixed: t.isFixed,
  });
  const wanted = new Set(months);
  const oneOff = new Map<string, RawTx[]>();
  const fixed: RawTx[] = [];
  for (const t of txs) {
    const ym = t.date.slice(0, 7);
    if (t.isFixed) fixed.push(t);
    else if (wanted.has(ym)) {
      const list = oneOff.get(ym);
      if (list) list.push(t); else oneOff.set(ym, [t]);
    }
  }

  fixed.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));

  // Latest row of each series (user + type + description) up to the month at hand
  const latest = new Map<string, { t: RawTx; row: MonthRow; dueDay: number; recurs: (month: number) => boolean }>();
  let next = 0;
  return months.map((ym) => {
    const [year, month] = [Number(ym.slice(0, 4)), Number(ym.slice(5, 7))];
    while (next < fixed.length && fixed[next].date.slice(0, 7) <= ym) {
      const t = fixed[next++];
      latest.set(`${t.userId}|${t.type}|${t.description ?? ""}`, { t, row: toRow(t), dueDay: recurringDay(t), recurs: recurrenceTest(t.description) });
    }
    const rows = (oneOff.get(ym) ?? []).filter((t) => isTrackedMonth(starts, t.userId, ym)).map(toRow);
    for (const s of latest.values()) {
      if (!isTrackedMonth(starts, s.t.userId, ym) || !isActiveInMonth(s.t.endedOn, year, month) || !s.recurs(month)) continue;
      if (!today || isFixedDue(s.dueDay, year, month, today)) rows.push(s.row);
    }
    return rows;
  });
}

export function totals(rows: MonthRow[]): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const r of rows) {
    if (r.type === "income") income += r.amount;
    else expense += r.amount;
  }
  return { income, expense };
}

// Share of income that was kept; null when there was no income to measure against.
export function savingsRate(income: number, expense: number): number | null {
  return income > 0 ? (income - expense) / income : null;
}

export interface CategorySpend {
  name: string;
  amount: number;
  /** Spent in the same category the month before. */
  prev: number;
}

// The month's biggest expense categories next to the month before, and what the
// remaining ones add up to. Every member has their own copy of a category, so the
// same category is matched by trimmed, case-insensitive name, like the household
// stats do.
export function topCategories(
  rows: MonthRow[], prevRows: MonthRow[], names: Map<string, string>, uncategorized: string, n = 5,
): { top: CategorySpend[]; rest: { count: number; amount: number } } {
  const sum = (list: MonthRow[]) => {
    const sums = new Map<string, { name: string; amount: number }>();
    for (const r of list) {
      if (r.type !== "expense") continue;
      const name = ((r.categoryId && names.get(r.categoryId)) || uncategorized).trim();
      const cur = sums.get(name.toLowerCase());
      if (cur) cur.amount += r.amount;
      else sums.set(name.toLowerCase(), { name, amount: r.amount });
    }
    return sums;
  };
  const prev = sum(prevRows);
  const all = [...sum(rows).entries()]
    .map(([key, c]) => ({ ...c, prev: prev.get(key)?.amount ?? 0 }))
    .sort((a, b) => b.amount - a.amount);
  const others = all.slice(n);
  return { top: all.slice(0, n), rest: { count: others.length, amount: others.reduce((s, c) => s + c.amount, 0) } };
}

export function largestPayment(rows: MonthRow[]): MonthRow | null {
  let best: MonthRow | null = null;
  for (const r of rows) {
    if (r.type === "expense" && (!best || r.amount > best.amount)) best = r;
  }
  return best;
}

export interface CategoryLimit {
  name: string;
  limit: number;
  spent: number;
  shared: boolean;
  /** Per-member spending of a shared category (name → amount). */
  split: { name: string; amount: number }[];
}

// The user's expense categories that have a limit, the most used one first. Shared categories are
// judged on the whole family's spending (they have one common limit) and carry the
// per-member split; the rest on the user's own spending. `rows` must hold every
// sharing member's rows.
export function categoryLimits(
  userId: string,
  categories: SummaryCategory[],
  rows: MonthRow[],
  userNames: Map<string, string>,
): CategoryLimit[] {
  const result: CategoryLimit[] = [];
  const spentBy = (catIds: Set<string>, onlyUser?: string) => {
    const sums = new Map<string, number>();
    for (const r of rows) {
      if (r.type !== "expense" || !r.categoryId || !catIds.has(r.categoryId)) continue;
      if (onlyUser && r.userId !== onlyUser) continue;
      sums.set(r.userId, (sums.get(r.userId) ?? 0) + r.amount);
    }
    return sums;
  };

  for (const cat of categories) {
    if (cat.userId !== userId || cat.type !== "expense" || !cat.limit || cat.limit <= 0) continue;
    if (cat.shared) {
      const key = cat.name.trim().toLowerCase();
      const group = categories.filter((c) => c.shared && c.type === "expense" && c.name.trim().toLowerCase() === key);
      const perMember = spentBy(new Set(group.map((c) => c.id)));
      result.push({
        name: cat.name,
        limit: cat.limit,
        spent: [...perMember.values()].reduce((s, v) => s + v, 0),
        shared: true,
        split: [...perMember.entries()]
          .map(([id, amount]) => ({ name: userNames.get(id) ?? "?", amount }))
          .sort((a, b) => b.amount - a.amount),
      });
    } else {
      const spent = spentBy(new Set([cat.id]), userId).get(userId) ?? 0;
      result.push({ name: cat.name, limit: cat.limit, spent, shared: false, split: [] });
    }
  }
  return result.sort((a, b) => b.spent / b.limit - a.spent / a.limit);
}

// Those of them whose limit was exceeded.
export function categoriesOverLimit(...args: Parameters<typeof categoryLimits>): CategoryLimit[] {
  return categoryLimits(...args).filter((c) => isOver(c));
}

// In whole cents, so that adding up fractions can't push a category over
export const isOver = (c: { spent: number; limit: number }) => Math.round(c.spent * 100) > Math.round(c.limit * 100);

export interface UpcomingPayment {
  label: string;
  amount: number;
  day: number;
}

// Recurring expenses that will fall due in the month after `today`.
export function upcomingPayments(txs: RawTx[], today: Date): UpcomingPayment[] {
  const ny = today.getMonth() === 11 ? today.getFullYear() + 1 : today.getFullYear();
  const nm = today.getMonth() === 11 ? 1 : today.getMonth() + 2;
  const daysInNext = new Date(ny, nm, 0).getDate();
  return latestActiveSeries(txs.filter((t) => t.isFixed && t.type === "expense"), ny, nm)
    .map((t) => ({
      label: labelOf(t.description),
      amount: parseFloat(t.amount),
      day: Math.min(fixedDayOfMonth(t.description, t.date), daysInNext),
    }))
    .sort((a, b) => a.day - b.day || b.amount - a.amount);
}

export interface MemberSplit {
  name: string;
  income: number;
  expense: number;
}

export function memberSplit(rows: MonthRow[], userNames: Map<string, string>): MemberSplit[] {
  const by = new Map<string, MemberSplit>();
  for (const r of rows) {
    const m = by.get(r.userId) ?? { name: userNames.get(r.userId) ?? "?", income: 0, expense: 0 };
    if (r.type === "income") m.income += r.amount;
    else m.expense += r.amount;
    by.set(r.userId, m);
  }
  return [...by.values()].sort((a, b) => b.expense - a.expense);
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
