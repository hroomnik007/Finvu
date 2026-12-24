// Fixed-expense series: a price change from a month on, and ending a series.
import { describeError } from "../lib/safeErrorLog";
import { Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { transactions } from "../db/schema";
import { AuthRequest } from "../middleware/authenticate";
import { canAddRecurring } from "../lib/accountLimits";
import { recalculateCategoryLimit } from "./categories.controller";
import { yearMonth, fetchWithCategory, normalizeAmount, seriesWhere } from "./transactionsShared";

const priceChangeSchema = z.object({
  amount: z.number().positive().max(9_999_999_999.99),
  from: yearMonth,
});
const endSchema = z.object({ lastMonth: yearMonth.nullable() });

async function loadSeries(req: AuthRequest, res: Response) {
  const id = req.params["id"] as string;
  const [row] = await db
    .select({ userId: transactions.userId, type: transactions.type, description: transactions.description, isFixed: transactions.isFixed })
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);
  if (!row) { res.status(404).json({ error: "Transaction not found" }); return null; }
  if (row.userId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return null; }
  if (!row.isFixed) { res.status(400).json({ error: "Not a recurring item" }); return null; }
  return row;
}

// A new price from a given month: the series gets a later row, older months keep
// the old amount. A change in the month of the latest row simply corrects it.
export async function changeFixedPrice(req: AuthRequest, res: Response): Promise<void> {
  const body = priceChangeSchema.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Validation error" }); return; }
  const series = await loadSeries(req, res);
  if (!series) return;

  const [latest] = await db
    .select()
    .from(transactions)
    .where(seriesWhere(series.userId, series.type, series.description))
    .orderBy(sql`${transactions.date} DESC, ${transactions.createdAt} DESC`)
    .limit(1);

  const fromDate = `${body.data.from}-01`;
  // The new row keeps the series' day of month (clamped to the month's length):
  // a recurring income's payday is the day of its date, and an older fixed
  // expense without a stored due day falls back to it as well.
  const [fy, fm] = body.data.from.split("-").map(Number);
  const keptDay = Math.min(Number(latest.date.slice(8, 10)) || 1, new Date(fy, fm, 0).getDate());
  const rowDate = `${body.data.from}-${String(keptDay).padStart(2, "0")}`;
  if (body.data.from < latest.date.slice(0, 7)) {
    res.status(400).json({ error: "Price already changes later; edit it from that month." });
    return;
  }
  if (latest.endedOn && fromDate >= latest.endedOn) {
    res.status(400).json({ error: "The item has ended before that month." });
    return;
  }

  let rowId = latest.id;
  if (body.data.from === latest.date.slice(0, 7)) {
    await db.update(transactions).set({ amount: String(body.data.amount), updatedAt: new Date() }).where(eq(transactions.id, latest.id));
  } else {
    if (!(await canAddRecurring(req.userId!, res))) return;
    const [created] = await db
      .insert(transactions)
      .values({
        userId: latest.userId,
        categoryId: latest.categoryId,
        type: latest.type,
        amount: String(body.data.amount),
        description: latest.description,
        date: rowDate,
        isFixed: true,
        endedOn: latest.endedOn,
        createdBy: req.userId!,
        householdId: latest.householdId,
      })
      .returning({ id: transactions.id });
    rowId = created.id;
  }

  const withCategory = await fetchWithCategory(rowId);
  if (latest.categoryId) recalculateCategoryLimit(latest.categoryId, req.userId!).catch(err => console.error('auto-limit recalc failed:', describeError(err)));
  res.json({ data: normalizeAmount(withCategory) });
}

// Ends a recurring series after `lastMonth` (inclusive); null brings it back.
// Every row of the series carries the end, so any month resolves it correctly.
export async function endFixedSeries(req: AuthRequest, res: Response): Promise<void> {
  const body = endSchema.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Validation error" }); return; }
  const series = await loadSeries(req, res);
  if (!series) return;

  let endedOn: string | null = null;
  if (body.data.lastMonth) {
    const [y, m] = body.data.lastMonth.split("-").map(Number);
    endedOn = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  }
  const rows = await db
    .update(transactions)
    .set({ endedOn, updatedAt: new Date() })
    .where(seriesWhere(series.userId, series.type, series.description))
    .returning({ categoryId: transactions.categoryId });

  for (const catId of new Set(rows.map((r) => r.categoryId).filter((c): c is string => !!c))) {
    recalculateCategoryLimit(catId, req.userId!).catch(err => console.error('auto-limit recalc failed:', describeError(err)));
  }
  res.json({ success: true, endedOn });
}
