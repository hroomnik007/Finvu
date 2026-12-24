// Month summary, summary cards and the running balance.
import { Response } from "express";
import { and, eq, gte, lt, or, inArray, sql, count } from "drizzle-orm";
import { z } from "zod";
import { zodDetails } from "../lib/validation";
import { db } from "../db";
import { transactions, categories, users, savingsDeposits } from "../db/schema";
import { AuthRequest } from "../middleware/authenticate";
import { APP_TIME_ZONE, appToday } from "../lib/localDate";
import { fixedDayOfMonth, isFixedDue, isActiveInMonth, cumulativeBalanceFromRows, recurringDay, occursInMonth } from "../lib/recurring";
import { earliestStart, isTrackedMonth, type StartMonths } from "../lib/trackingStart";
import { loadStartMonths } from "../lib/loadStartMonths";
import { monthRange, resolveUserHousehold, scopeUserIds, scopeSchema } from "./transactionsShared";

const summaryQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must be YYYY-MM"),
  scope: scopeSchema,
});

const balanceAtMonthSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  scope: scopeSchema,
});

export async function getSummary(req: AuthRequest, res: Response): Promise<void> {
  const query = summaryQuerySchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query params", details: zodDetails(query.error) });
    return;
  }

  const { month, scope } = query.data;
  const { start, end } = monthRange(month);

  let ids = [req.userId!];
  if (scope === "family") {
    const userCtx = await resolveUserHousehold(req.userId!);
    if (userCtx?.householdEnabled && userCtx?.householdId) {
      ids = await scopeUserIds(req.userId!, userCtx.householdId, true);
    }
  }
  // A month before a member's tracking start is empty for that member.
  const starts = await loadStartMonths(ids);
  const tracked = ids.filter((id) => isTrackedMonth(starts, id, month));
  if (tracked.length === 0) {
    res.json({ totalIncome: 0, totalExpenses: 0, balance: 0, byCategory: [] });
    return;
  }
  const baseFilter = inArray(transactions.userId, tracked);

  const rows = await db
    .select({
      categoryId: transactions.categoryId,
      type: transactions.type,
      categoryName: categories.name,
      categoryColor: categories.color,
      total: sql<string>`COALESCE(SUM(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(
      and(
        baseFilter,
        eq(transactions.isTransfer, false),
        gte(transactions.date, start),
        lt(transactions.date, end)
      )
    )
    .groupBy(
      transactions.categoryId,
      transactions.type,
      categories.name,
      categories.color
    );

  const totalIncome = rows
    .filter((r) => r.type === "income")
    .reduce((acc, r) => acc + parseFloat(r.total), 0);

  const totalExpenses = rows
    .filter((r) => r.type === "expense")
    .reduce((acc, r) => acc + parseFloat(r.total), 0);

  const byCategory = rows.map((r) => {
    const total = parseFloat(r.total);
    const base = r.type === "income" ? totalIncome : totalExpenses;
    const percentage = base > 0 ? Math.round((total / base) * 10000) / 100 : 0;
    return {
      categoryId: r.categoryId,
      name: r.categoryName ?? "Uncategorized",
      color: r.categoryColor ?? "#6B7280",
      type: r.type,
      total,
      percentage,
    };
  });

  res.json({
    totalIncome,
    totalExpenses,
    balance: totalIncome - totalExpenses,
    byCategory,
  });
}

// Cumulative balance from the tracking start through the end of (year, month), built
// month by month with the SAME rules as the monthly cards: one-off rows count in
// the month they are dated, while a recurring (isFixed) row is entered once and
// counts in every month from its own date onwards — each series (user +
// description) via its latest occurrence at or before that month's end, and
// recurring expenses only once their due day has arrived. Summing every row
// once (the old behaviour) under-counted recurring items in all but their first
// month, so the balance drifted away from the monthly income/expense figures.
//
// Each user counts from their own first tracked month (tracking start, or the
// month the account was created): earlier months are empty for them, and a
// recurring row dated before it counts from that month on.
async function cumulativeBalance(
  ids: string[],
  starts: StartMonths,
  year: number,
  month: number,
): Promise<number> {
  const target = year * 12 + (month - 1);
  const startYM = earliestStart(starts, ids);
  if (!startYM) return 0;
  const first = Number(startYM.slice(0, 4)) * 12 + (Number(startYM.slice(5, 7)) - 1);
  if (!(first <= target)) return 0;
  // Guard against absurd start dates; ~100 years of months is more than enough.
  const firstMonth = Math.max(first, target - 1200);
  const { end } = monthRange(`${year}-${String(month).padStart(2, "0")}`);
  const owner = inArray(transactions.userId, ids);

  const oneOff = await db
    .select({
      userId: transactions.userId,
      ym: sql<string>`to_char(${transactions.date}, 'YYYY-MM')`,
      type: transactions.type,
      total: sql<string>`COALESCE(SUM(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .where(and(owner, gte(transactions.date, `${startYM}-01`), lt(transactions.date, end), eq(transactions.isFixed, false)))
    .groupBy(transactions.userId, sql`to_char(${transactions.date}, 'YYYY-MM')`, transactions.type);

  const oneOffByMonth = new Map<string, { income: number; expense: number }>();
  for (const r of oneOff) {
    if (!isTrackedMonth(starts, r.userId, r.ym)) continue;
    const entry = oneOffByMonth.get(r.ym) ?? { income: 0, expense: 0 };
    if (r.type === "income") entry.income += parseFloat(r.total);
    else entry.expense += parseFloat(r.total);
    oneOffByMonth.set(r.ym, entry);
  }

  const fixedRows = await db
    .select({
      userId: transactions.userId,
      type: transactions.type,
      description: transactions.description,
      amount: transactions.amount,
      date: transactions.date,
      endedOn: transactions.endedOn,
    })
    .from(transactions)
    .where(and(owner, eq(transactions.isFixed, true), lt(transactions.date, end)))
    // Same tie-break as the cards and the household stats: of two rows of one
    // series on the same date, the later-created one wins.
    .orderBy(transactions.date, transactions.createdAt, transactions.id);

  // Each member's opening balance (what was in the account when tracking began)
  // counts from their first tracked month on.
  const targetYM = `${year}-${String(month).padStart(2, "0")}`;
  const openings = await db.select({ id: users.id, openingBalance: users.openingBalance }).from(users).where(inArray(users.id, ids));
  const opening = openings
    .filter((u) => isTrackedMonth(starts, u.id, targetYM))
    .reduce((sum, u) => sum + (parseFloat(u.openingBalance ?? "0") || 0), 0);

  // Deposits into savings goals are transfers out of the account: they lower the
  // balance, but are neither an expense nor part of the savings rate. A deposit
  // counts in the month it was made (app time zone), within the tracked months;
  // removing it (or its goal) brings the money back.
  // Added up per month in SQL (created_at is a timestamptz in the database, migration 018).
  const depositMonth = sql<string>`to_char(${savingsDeposits.createdAt}::timestamptz AT TIME ZONE ${sql.raw(`'${APP_TIME_ZONE}'`)}, 'YYYY-MM')`;
  const deposits = await db
    .select({ userId: savingsDeposits.userId, ym: depositMonth, amount: sql<string>`SUM(${savingsDeposits.amount})` })
    .from(savingsDeposits)
    .where(inArray(savingsDeposits.userId, ids))
    .groupBy(savingsDeposits.userId, sql`2`);
  const saved = deposits.reduce(
    (sum, d) => (d.ym <= targetYM && isTrackedMonth(starts, d.userId, d.ym) ? sum + (parseFloat(d.amount) || 0) : sum), 0);

  const flow = cumulativeBalanceFromRows(oneOffByMonth, fixedRows, firstMonth, target, appToday(), starts);
  return Math.round((opening + flow - saved) * 100) / 100;
}

export async function getBalanceAtMonth(req: AuthRequest, res: Response): Promise<void> {
  const query = balanceAtMonthSchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query params", details: zodDetails(query.error) });
    return;
  }

  const { year, month, scope } = query.data;

  const [userRow] = await db
    .select({
      householdId: users.householdId,
      householdEnabled: users.householdEnabled,
    })
    .from(users)
    .where(eq(users.id, req.userId!))
    .limit(1);

  if (!userRow) { res.status(404).json({ error: "User not found" }); return; }

  const isFamily = scope === "family" && !!userRow.householdEnabled && !!userRow.householdId;

  const ids = await scopeUserIds(req.userId!, userRow.householdId, isFamily);
  const starts = await loadStartMonths(ids);

  res.json({ balance: await cumulativeBalance(ids, starts, year, month) });
}

export async function getSummaryCards(req: AuthRequest, res: Response): Promise<void> {
  const query = balanceAtMonthSchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query params", details: zodDetails(query.error) });
    return;
  }

  const { year, month, scope } = query.data;
  const monthStr = `${year}-${String(month).padStart(2, "0")}`;
  const { start: monthStart, end: monthEnd } = monthRange(monthStr);

  const [userRow] = await db
    .select({
      householdId: users.householdId,
      householdEnabled: users.householdEnabled,
    })
    .from(users)
    .where(eq(users.id, req.userId!))
    .limit(1);

  if (!userRow) { res.status(404).json({ error: "User not found" }); return; }

  const isFamily = scope === "family" && !!userRow.householdEnabled && !!userRow.householdId;

  const ids = await scopeUserIds(req.userId!, userRow.householdId, isFamily);
  const starts = await loadStartMonths(ids);

  // Balance: cumulative from tracking start to end of requested month, built
  // month by month with the same recurring-item rules as the figures below.
  const balance = await cumulativeBalance(ids, starts, year, month);

  // The month's figures only cover members who were already tracking in it: a
  // month before someone's tracking start is empty for them (recurring rows too).
  const tracked = ids.filter((id) => isTrackedMonth(starts, id, monthStr));
  if (tracked.length === 0) {
    res.json({ balance, income: 0, expenses: 0, savingsRate: 0 });
    return;
  }
  const baseFilter = inArray(transactions.userId, tracked);

  // Month income (non-recurring) & variable expenses: exact date match within the month.
  // Recurring (isFixed) rows are excluded here and handled separately below, since a
  // recurring row is entered once and must count in every subsequent month too.
  const monthRows = await db
    .select({
      type: transactions.type,
      total: sql<string>`COALESCE(SUM(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .where(and(
      baseFilter,
      gte(transactions.date, monthStart),
      lt(transactions.date, monthEnd),
      eq(transactions.isFixed, false),
      // Transfers between members are in the balance only
      eq(transactions.isTransfer, false),
    ))
    .groupBy(transactions.type);

  const nonRecurringIncome = monthRows.filter(r => r.type === "income").reduce((acc, r) => acc + parseFloat(r.total), 0);
  const variableExpenses = monthRows.filter(r => r.type === "expense").reduce((acc, r) => acc + parseFloat(r.total), 0);

  // Recurring income: entered once and expected to recur every month without the
  // user re-adding it — mirrors the fixed (recurring) expense handling below and the
  // frontend's useIncomes carry-forward logic. Each distinct recurring income (per
  // user, keyed by its description) counts once per month using its most recent
  // occurrence at or before the end of the requested month. Like a fixed expense's
  // due day, it only counts once its payday (the day of the row's date) has arrived.
  const latestRecurringIncomeRows = await db
    .selectDistinctOn([transactions.userId, transactions.description], {
      amount: transactions.amount,
      type: transactions.type,
      description: transactions.description,
      date: transactions.date,
      endedOn: transactions.endedOn,
    })
    .from(transactions)
    .where(and(
      baseFilter,
      eq(transactions.type, "income"),
      eq(transactions.isFixed, true),
      lt(transactions.date, monthEnd),
    ))
    .orderBy(transactions.userId, transactions.description, sql`${transactions.date} DESC`, sql`${transactions.createdAt} DESC`, sql`${transactions.id} DESC`);

  const today = appToday();
  const recurringIncome = latestRecurringIncomeRows
    .filter(r => isActiveInMonth(r.endedOn, year, month) && isFixedDue(recurringDay(r), year, month, today))
    .reduce((acc, r) => acc + parseFloat(r.amount), 0);

  const income = Math.round((nonRecurringIncome + recurringIncome) * 100) / 100;

  // Fixed (recurring) expenses: entered once and expected to recur every month
  // without the user re-adding them — so each distinct bill (per user, keyed by
  // its description) counts once per month using its most recent occurrence at
  // or before the end of the requested month, not every historical row summed.
  const latestFixedRows = await db
    .selectDistinctOn([transactions.userId, transactions.description], {
      amount: transactions.amount,
      description: transactions.description,
      date: transactions.date,
      endedOn: transactions.endedOn,
    })
    .from(transactions)
    .where(and(
      baseFilter,
      eq(transactions.type, "expense"),
      eq(transactions.isFixed, true),
      lt(transactions.date, monthEnd),
    ))
    .orderBy(transactions.userId, transactions.description, sql`${transactions.date} DESC`, sql`${transactions.createdAt} DESC`, sql`${transactions.id} DESC`);

  // A fixed expense only becomes "spent" once its due day in the requested
  // month has actually arrived — mirrors the frontend's isFixedExpenseDue
  // (useFixedExpenses.ts). Months fully in the past always count in full.
  const fixedExpenses = latestFixedRows.filter(r => isActiveInMonth(r.endedOn, year, month) && occursInMonth(r.description, month)).reduce(
    (acc, r) => isFixedDue(fixedDayOfMonth(r.description, r.date), year, month, today) ? acc + parseFloat(r.amount) : acc,
    0,
  );

  const expenses = Math.round((variableExpenses + fixedExpenses) * 100) / 100;
  const savingsRate = income > 0 ? Math.round((income - expenses) / income * 100) : 0;

  res.json({ balance, income, expenses, savingsRate });
}
