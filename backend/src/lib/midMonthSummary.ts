import { latestActiveSeries, recurringDay } from "./recurring";
import {
  categoryLimits, labelOf, monthRows, totals,
  type CategoryLimit, type MonthRow, type RawTx, type SummaryCategory, type UpcomingPayment,
} from "./monthlySummary";
import type { StartMonths } from "./trackingStart";

export const MID_DAY = 15;

export interface MidMonthSummary {
  /** The 1st to the 15th of the month. */
  income: number;
  expense: number;
  /** The same days of the month before. */
  prevIncome: number;
  prevExpense: number;
  /** Expenses that fall due by the end of the month. */
  toPay: UpcomingPayment[];
  /** Income still expected by the end of the month. */
  toCome: number;
  limits: CategoryLimit[];
}

// What counts from the 1st to the 15th: one-off rows dated by then and the
// recurring ones whose day has arrived.
function firstHalf(txs: RawTx[], year: number, month: number, starts?: StartMonths): MonthRow[] {
  return monthRows(txs, year, month, new Date(year, month - 1, MID_DAY), starts)
    .filter((r) => r.fixed || Number(r.date.slice(8, 10)) <= MID_DAY);
}

// Everything the mid-month e-mail says about one user. `txs` (ascending by date)
// must hold the rows of every member the user shares categories with: shared limits
// are judged on the whole family's spending, the rest on the user's own.
export function summarizeMidMonth(input: {
  userId: string;
  txs: RawTx[];
  categories: SummaryCategory[];
  userNames: Map<string, string>;
  year: number;
  month: number;
  starts?: StartMonths;
}): MidMonthSummary {
  const { userId, txs, year, month, starts } = input;
  const mine = (r: { userId: string }) => r.userId === userId;
  const rows = firstHalf(txs, year, month, starts);
  const { income, expense } = totals(rows.filter(mine));
  const prev = totals((month === 1 ? firstHalf(txs, year - 1, 12, starts) : firstHalf(txs, year, month - 1, starts)).filter(mine));

  // The other half: recurring rows whose day is still to come and rows dated ahead
  const ym = `${year}-${String(month).padStart(2, "0")}`;
  const lastDay = new Date(year, month, 0).getDate();
  const ahead = [
    ...latestActiveSeries(txs.filter((t) => mine(t) && t.isFixed), year, month)
      .map((t) => ({ t, day: Math.min(recurringDay(t), lastDay) })),
    ...txs.filter((t) => mine(t) && !t.isFixed && t.date.startsWith(ym)).map((t) => ({ t, day: Number(t.date.slice(8, 10)) })),
  ].filter((x) => x.day > MID_DAY);

  return {
    income, expense, prevIncome: prev.income, prevExpense: prev.expense,
    toPay: ahead.filter((x) => x.t.type === "expense")
      .map(({ t, day }) => ({ label: labelOf(t.description), amount: parseFloat(t.amount), day }))
      .sort((a, b) => a.day - b.day || b.amount - a.amount),
    toCome: ahead.filter((x) => x.t.type === "income").reduce((s, x) => s + parseFloat(x.t.amount), 0),
    limits: categoryLimits(userId, input.categories, rows, input.userNames).filter((c) => c.spent > 0),
  };
}
