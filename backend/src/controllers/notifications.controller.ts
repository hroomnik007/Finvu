import { appToday } from "../lib/localDate";
import { Response } from "express";
import { eq, and, gte, lte, desc, asc, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { notificationsDismissed, transactions, categories, savingsGoals, users, savingsGoalMembers } from "../db/schema";
import { startMonthOf } from "../lib/trackingStart";
import { AuthRequest } from "../middleware/authenticate";
import { sharingMemberIds } from "../lib/sharedCategories";
import { fixedDayOfMonth, isActiveInMonth, occursInMonth } from "../lib/recurring";

const BUDGET_NEAR_PCT = 85;

// ── Feed item types (translated client-side from kind + params) ─────────────
type FeedItem =
  | { id: string; kind: "budget"; categoryName: string; spent: number; limit: number }
  | { id: string; kind: "fixedDue"; label: string; dayOfMonth: number; daysUntil: number; amount: number }
  | { id: string; kind: "income"; description: string | null; amount: number; daysAgo: number }
  | { id: string; kind: "savings"; name: string; icon: string | null; savedAmount: number; targetAmount: number }
  | { id: string; kind: "monthClose"; month: string }
  | { id: string; kind: "savingsInvite"; goalId: string; goalName: string; fromName: string };

// The month-close item shows in the first days of a month (until read), for the
// month that just ended — only when that month was tracked.
const MONTH_CLOSE_DAYS = 7;

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * What the other household members spent in the user's shared categories, as rows
 * of the user's own copy (paired by name). A member who stopped sharing theirs is left out. A shared category has one common limit,
 * so its warning counts the whole family, like every screen of the app.
 */
async function othersInShared(userId: string, cats: { id: string; name: string; shared: boolean | null }[], monthStart: string, monthEnd: string) {
  const ownId = new Map(cats.filter((c) => c.shared).map((c) => [nameKey(c.name), c.id]));
  const members = ownId.size > 0 ? await sharingMemberIds(userId) : null;
  const others = (members ?? []).filter((id) => id !== userId);
  if (others.length === 0) return { variable: [], fixed: [] };
  const theirCats = await db.select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(and(inArray(categories.userId, others), eq(categories.type, "expense"), eq(categories.shared, true)));
  const toOwn = new Map(theirCats.flatMap((c) => {
    const own = ownId.get(nameKey(c.name));
    return own ? [[c.id, own] as const] : [];
  }));
  if (toOwn.size === 0) return { variable: [], fixed: [] };
  const inShared = and(inArray(transactions.userId, others), inArray(transactions.categoryId, [...toOwn.keys()]), eq(transactions.type, "expense"));
  const [variable, fixed] = await Promise.all([
    db.select({ categoryId: transactions.categoryId, amount: transactions.amount })
      .from(transactions)
      .where(and(inShared, eq(transactions.isFixed, false), gte(transactions.date, monthStart), lte(transactions.date, monthEnd))),
    db.select({ userId: transactions.userId, amount: transactions.amount, description: transactions.description, date: transactions.date, endedOn: transactions.endedOn, categoryId: transactions.categoryId })
      .from(transactions)
      .where(and(inShared, eq(transactions.isFixed, true)))
      .orderBy(transactions.date),
  ]);
  const own = <T extends { categoryId: string | null }>(rows: T[]) => rows.map((r) => ({ ...r, categoryId: toOwn.get(r.categoryId ?? "") ?? null }));
  return { variable: own(variable), fixed: own(fixed) };
}

/**
 * Single endpoint replacing the five client-side fetches the notification
 * center used to make (dismissed + categories + 2× transactions + savings).
 * The client passes its local date (?today=YYYY-MM-DD) so "due today" honours
 * the user's timezone rather than the server's.
 */
export async function getFeed(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;

  const todayParam = typeof req.query.today === "string" ? req.query.today : "";
  let y: number, m: number, d: number;
  if (/^\d{4}-\d{2}-\d{2}$/.test(todayParam)) {
    [y, m, d] = todayParam.split("-").map(Number);
  } else {
    const now = appToday();
    y = now.getFullYear();
    m = now.getMonth() + 1;
    d = now.getDate();
  }
  const daysInMonth = new Date(y, m, 0).getDate();
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const monthEnd = `${y}-${String(m).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  const [dismissedRows, cats, variableTxs, fixedTxs, latestIncome, goals, userRows] = await Promise.all([
    db.select({ key: notificationsDismissed.notificationKey })
      .from(notificationsDismissed)
      .where(eq(notificationsDismissed.userId, userId)),
    db.select({ id: categories.id, name: categories.name, budgetLimit: categories.budgetLimit, shared: categories.shared })
      .from(categories)
      .where(and(eq(categories.userId, userId), eq(categories.type, "expense"))),
    db.select({ categoryId: transactions.categoryId, amount: transactions.amount })
      .from(transactions)
      .where(and(
        eq(transactions.userId, userId),
        eq(transactions.type, "expense"),
        eq(transactions.isFixed, false),
        gte(transactions.date, monthStart),
        lte(transactions.date, monthEnd),
      )),
    db.select({ id: transactions.id, amount: transactions.amount, description: transactions.description, date: transactions.date, endedOn: transactions.endedOn, categoryId: transactions.categoryId })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.type, "expense"), eq(transactions.isFixed, true)))
      .orderBy(transactions.date),
    db.select({ id: transactions.id, amount: transactions.amount, description: transactions.description, date: transactions.date })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.type, "income"), eq(transactions.isTransfer, false)))
      .orderBy(desc(transactions.date))
      .limit(1),
    db.select()
      .from(savingsGoals)
      .where(and(eq(savingsGoals.userId, userId), eq(savingsGoals.paused, false), isNull(savingsGoals.archivedAt)))
      .orderBy(asc(savingsGoals.createdAt)),
    db.select({ trackingStartDate: users.trackingStartDate, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  ]);

  const others = await othersInShared(userId, cats, monthStart, monthEnd);
  const items: FeedItem[] = [];

  // Month close: last month's result, over-limit categories and uncategorized
  // rows on one screen (frontend), offered in the first week of the month
  if (d <= MONTH_CLOSE_DAYS) {
    const prevYM = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    const start = startMonthOf(userRows[0]?.trackingStartDate, userRows[0]?.createdAt);
    if (start && prevYM >= start) items.push({ id: `monthClose-${prevYM}`, kind: "monthClose", month: prevYM });
  }

  // Budget warnings (≥ 85 % of limit spent this month, same threshold as the
  // app's amber bars in utils/budgetLevel.ts)
  const spentByCategory = new Map<string, number>();
  const variableByCategory = new Map<string, number>();
  for (const tx of [...variableTxs, ...others.variable]) {
    if (!tx.categoryId) continue;
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + Number(tx.amount));
    variableByCategory.set(tx.categoryId, (variableByCategory.get(tx.categoryId) ?? 0) + Number(tx.amount));
  }
  // Fixed expenses already due this month count as spent, like on the Categories
  // page — an auto limit (fixed + reserve) would otherwise never be reached here.
  // A series is one member's: two members may have the same description.
  const seriesNow = new Map<string, Pick<(typeof fixedTxs)[number], "categoryId" | "endedOn" | "description" | "date" | "amount">>();
  for (const tx of fixedTxs) if (tx.date <= monthEnd) seriesNow.set(`${userId}|${tx.description ?? ""}`, tx);
  for (const tx of others.fixed) if (tx.date <= monthEnd) seriesNow.set(`${tx.userId}|${tx.description ?? ""}`, tx);
  for (const tx of seriesNow.values()) {
    if (!tx.categoryId || !isActiveInMonth(tx.endedOn, y, m) || !occursInMonth(tx.description, m)) continue;
    if (Math.min(fixedDayOfMonth(tx.description, tx.date), daysInMonth) > d) continue;
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + Number(tx.amount));
  }
  for (const cat of cats) {
    const limit = Number(cat.budgetLimit);
    if (!limit || limit <= 0) continue;
    const spent = spentByCategory.get(cat.id) ?? 0;
    // Only scheduled fixed payments, still within the limit: paid as planned,
    // nothing to act on (e.g. an auto limit made of rent alone at 100 %).
    if (!variableByCategory.has(cat.id) && Math.round(spent * 100) <= Math.round(limit * 100)) continue;
    if ((spent / limit) * 100 < BUDGET_NEAR_PCT) continue;
    // The month is part of the id: dismissing hides the warning until the month ends
    items.push({ id: `budget-${cat.id}-${monthStart.slice(0, 7)}`, kind: "budget", categoryName: cat.name, spent, limit });
  }

  // Upcoming fixed expenses (next 7 days, max 2, most urgent first)
  // One entry per series (its latest row) that still applies this month
  const latestBySeries = new Map<string, (typeof fixedTxs)[number]>();
  for (const tx of fixedTxs) latestBySeries.set(tx.description ?? "", tx);
  const upcoming = [...latestBySeries.values()]
    .filter((tx) => isActiveInMonth(tx.endedOn, y, m))
    .map((tx) => {
      let dayOfMonth = tx.date ? Number(tx.date.slice(8, 10)) : 1;
      let label = tx.description ?? "";
      try {
        const obj = JSON.parse(tx.description ?? "");
        if (obj && typeof obj.d === "number") {
          dayOfMonth = obj.d;
          label = String(obj.l ?? label);
        }
      } catch { /* plain text description */ }
      const dueDay = Math.min(dayOfMonth, daysInMonth); // the 31st falls on the last day of a shorter month
      const thisMonth = dueDay >= d;
      const daysUntil = thisMonth ? dueDay - d : daysInMonth - d + dayOfMonth;
      // A quarterly / yearly item is only due in the months it is charged
      const dueMonth = thisMonth ? m : (m % 12) + 1;
      const due = `${!thisMonth && m === 12 ? y + 1 : y}-${String(dueMonth).padStart(2, "0")}`;
      return { tx, dayOfMonth, label, daysUntil, due, occurs: occursInMonth(tx.description, dueMonth) };
    })
    .filter((f) => f.occurs && f.daysUntil <= 7)
    .sort((a, b) => a.daysUntil - b.daysUntil)
    .slice(0, 2);
  for (const { tx, dayOfMonth, label, daysUntil, due } of upcoming) {
    // The due month is part of the id: dismissing hides this payment only, not the next ones
    items.push({ id: `fixed-${tx.id}-${due}`, kind: "fixedDue", label, dayOfMonth, daysUntil, amount: Number(tx.amount) });
  }

  // Latest income
  if (latestIncome.length > 0) {
    const inc = latestIncome[0];
    const todayUtc = Date.UTC(y, m - 1, d);
    const incomeUtc = Date.UTC(Number(inc.date.slice(0, 4)), Number(inc.date.slice(5, 7)) - 1, Number(inc.date.slice(8, 10)));
    const daysAgo = Math.max(0, Math.floor((todayUtc - incomeUtc) / 86400000));
    items.push({ id: `income-${inc.id}`, kind: "income", description: inc.description, amount: Number(inc.amount), daysAgo });
  }

  // First savings goal near completion (80–99 %)
  for (const goal of goals) {
    const target = Number(goal.targetAmount);
    if (!target) continue;
    const pct = (Number(goal.savedAmount) / target) * 100;
    if (pct < 80 || pct >= 100) continue;
    items.push({ id: `savings-${goal.id}`, kind: "savings", name: goal.name, icon: goal.icon, savedAmount: Number(goal.savedAmount), targetAmount: target });
    break;
  }

  // N4: invitations to a shared savings goal, first, until answered (a new
  // invitation after a decline gets a new id, so dismissing the old one doesn't hide it)
  const invites = await db
    .select({ goalId: savingsGoals.id, goalName: savingsGoals.name, fromName: users.name, at: savingsGoalMembers.createdAt })
    .from(savingsGoalMembers)
    .innerJoin(savingsGoals, eq(savingsGoals.id, savingsGoalMembers.goalId))
    .innerJoin(users, eq(users.id, savingsGoalMembers.invitedBy))
    .where(and(eq(savingsGoalMembers.userId, userId), eq(savingsGoalMembers.status, "pending")));
  items.unshift(...invites.map(i => ({ id: `savingsInvite-${i.goalId}-${i.at.getTime()}`, kind: "savingsInvite" as const, goalId: i.goalId, goalName: i.goalName, fromName: i.fromName })));

  const dismissed = dismissedRows.map((r) => r.key);
  const dismissedSet = new Set(dismissed);
  res.json({ data: items.filter((i) => !dismissedSet.has(i.id)), dismissed });
}

export async function getDismissed(req: AuthRequest, res: Response): Promise<void> {
  const rows = await db
    .select({ key: notificationsDismissed.notificationKey })
    .from(notificationsDismissed)
    .where(eq(notificationsDismissed.userId, req.userId!));
  res.json({ data: rows.map(r => r.key) });
}

export async function dismissNotification(req: AuthRequest, res: Response): Promise<void> {
  const body = z.object({ key: z.string().min(1).max(255) }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error" });
    return;
  }
  await db
    .insert(notificationsDismissed)
    .values({ userId: req.userId!, notificationKey: body.data.key })
    .onConflictDoNothing();
  res.json({ success: true });
}
