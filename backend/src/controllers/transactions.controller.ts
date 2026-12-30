import { describeError } from "../lib/safeErrorLog";
import { Response } from "express";
import { and, eq, gte, lt, lte, or, inArray, sql, count, type SQL } from "drizzle-orm";
import { z } from "zod";
import { zodDetails } from "../lib/validation";
import { apiError } from "../lib/apiErrors";
import { db } from "../db";
import { transactions, categories, tags } from "../db/schema";
import { AuthRequest } from "../middleware/authenticate";
import { recalculateCategoryLimit } from "./categories.controller";
import { evaluateAchievements } from "../services/achievements.service";
import { familyMemberIds } from "../lib/household";
import { escapeLike } from "../lib/search";
import { localDateISO } from "../lib/localDate";
import { canAddRecurring, canAddTransactions } from "../lib/accountLimits";
import {
  isoDate,
  monthRange,
  resolveUserHousehold,
  fetchWithCategory,
  normalizeAmount,
  seriesWhere,
  clashesWithRunningSeries,
  updateStreakAndBadges,
} from "./transactionsShared";

const createSchema = z.object({
  categoryId: z.guid().nullable().optional(),
  type: z.enum(["income", "expense"]),
  // numeric(12,2) overflows above this
  amount: z.number().positive().max(9_999_999_999.99),
  description: z.string().max(500).optional(),
  date: isoDate,
  isFixed: z.boolean().optional().default(false),
  // Trip / project tag (N7), one per row
  tagId: z.guid().nullable().optional(),
  // Transfer inside the household (A5). No default, for the reason below.
  isTransfer: z.boolean().optional(),
});

// isFixed must NOT carry the create default here: zod 4 applies a default inside
// an optional field, so `createSchema.partial()` turned every update that did not
// mention isFixed into `isFixed: false` — editing a fixed expense (the app sends
// only amount, description and category) silently made it a one-off row.
const updateSchema = createSchema.extend({ isFixed: z.boolean().optional() }).partial();

const listQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  type: z.enum(["income", "expense"]).optional(),
  isFixed: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
  scope: z.enum(["personal", "family"]).optional().default("personal"),
  // Search: text in description/note/category name, amount range, date range
  q: z.string().trim().min(1).max(100).optional(),
  minAmount: z.coerce.number().min(0).optional(),
  maxAmount: z.coerce.number().min(0).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  // Family scope only: narrow the list to one sharing member's rows
  member: z.guid().optional(),
  // Only rows with this tag (N7)
  tag: z.guid().optional(),
});

function buildFilters(
  owner: SQL,
  month?: string,
  type?: string,
  isFixed?: string,
  search?: { q?: string; minAmount?: number; maxAmount?: number; from?: string; to?: string },
) {
  const filters: SQL[] = [owner];
  if (month) {
    const { start, end } = monthRange(month);
    filters.push(gte(transactions.date, start));
    filters.push(lt(transactions.date, end));
  }
  if (type) {
    filters.push(eq(transactions.type, type));
  }
  if (isFixed !== undefined) {
    filters.push(eq(transactions.isFixed, isFixed === "true"));
  }
  if (search?.q) {
    const pattern = `%${escapeLike(search.q)}%`;
    // Recurring expenses keep label, note and due day as JSON in the description:
    // the key names are stripped so searching "l" or "n" does not match every one.
    filters.push(or(
      sql`regexp_replace(${transactions.description}, '"[lndpm]":', ' ', 'g') ilike ${pattern}`,
      sql`${categories.name} ilike ${pattern}`,
    )!);
  }
  if (search?.minAmount !== undefined) filters.push(gte(transactions.amount, String(search.minAmount)));
  if (search?.maxAmount !== undefined) filters.push(lte(transactions.amount, String(search.maxAmount)));
  if (search?.from) filters.push(gte(transactions.date, search.from));
  if (search?.to) filters.push(lte(transactions.date, search.to));
  return filters;
}

const oneOff = (type: "income" | "expense"): SQL =>
  sql`${transactions.type} = ${type} and not ${transactions.isFixed} and not ${transactions.isTransfer}`;

export async function listTransactions(req: AuthRequest, res: Response): Promise<void> {
  const query = listQuerySchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Invalid query params", details: zodDetails(query.error) });
    return;
  }

  const { month, type, isFixed, limit, offset, scope, q, minAmount, maxAmount, from, to, member, tag } = query.data;

  // Family scope lists every sharing member's rows (read-only context for the
  // dashboard); it silently falls back to the caller's own rows when they are
  // not in a household or have sharing switched off.
  let owner: SQL = eq(transactions.userId, req.userId!);
  if (scope === "family") {
    const ctx = await resolveUserHousehold(req.userId!);
    if (ctx?.householdEnabled && ctx.householdId) {
      owner = inArray(transactions.userId, familyMemberIds(ctx.householdId));
    }
  }
  const filters = buildFilters(owner, month, type, isFixed, { q, minAmount, maxAmount, from, to });
  // The member filter only narrows the owner set above (which already enforces
  // household access), so an id outside the household simply matches nothing.
  if (member) filters.push(eq(transactions.userId, member));
  if (tag) filters.push(eq(transactions.tagId, tag));

  const [rows, [{ total, ...sums }]] = await Promise.all([
    db
      .select({
        id: transactions.id,
        userId: transactions.userId,
        categoryId: transactions.categoryId,
        type: transactions.type,
        amount: transactions.amount,
        description: transactions.description,
        date: transactions.date,
        isFixed: transactions.isFixed,
        endedOn: transactions.endedOn,
        createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
        categoryName: categories.name,
        categoryColor: categories.color,
        categoryIcon: categories.icon,
        created_by: transactions.createdBy,
        tagId: transactions.tagId,
        tagName: tags.name,
        splitGroup: transactions.splitGroup,
        isTransfer: transactions.isTransfer,
      })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(tags, eq(transactions.tagId, tags.id))
      .where(and(...filters))
      .orderBy(sql`${transactions.date} DESC, ${transactions.createdAt} DESC`)
      .limit(limit)
      .offset(offset),

    db
      .select({
        total: count(),
        // Sums of everything the filter matches. A recurring row stands for a
        // whole series, so it is only counted; a transfer is no spending.
        expenseCount: sql<string>`count(*) filter (where ${oneOff("expense")})`,
        expenseTotal: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${oneOff("expense")}), 0)`,
        incomeCount: sql<string>`count(*) filter (where ${oneOff("income")})`,
        incomeTotal: sql<string>`coalesce(sum(${transactions.amount}) filter (where ${oneOff("income")}), 0)`,
        recurring: sql<string>`count(*) filter (where ${transactions.isFixed})`,
      })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...filters)),
  ]);

  res.json({
    data: rows.map(normalizeAmount),
    total: Number(total),
    sums: {
      expense: { count: Number(sums.expenseCount), total: Number(sums.expenseTotal) },
      income: { count: Number(sums.incomeCount), total: Number(sums.incomeTotal) },
      recurring: Number(sums.recurring),
    },
  });
}

// A category id from the request must belong to the caller — otherwise another
// user's category (ids are visible in household stats) could be attached, and
// its name/colour/icon would leak back through the join.
// A tag from the request must be the caller's own (same reason as categories).
async function ownsTag(tagId: string | null | undefined, userId: string): Promise<boolean> {
  if (!tagId) return true;
  const [row] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
    .limit(1);
  return !!row;
}

async function ownsCategory(categoryId: string | null | undefined, userId: string): Promise<boolean> {
  if (!categoryId) return true;
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);
  return !!row;
}

export async function createTransaction(req: AuthRequest, res: Response): Promise<void> {
  const body = createSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }
  if (!(await ownsCategory(body.data.categoryId, req.userId!))) {
    res.status(400).json({ error: "Invalid category" });
    return;
  }
  if (!(await ownsTag(body.data.tagId, req.userId!))) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }

  const { amount, categoryId, ...rest } = body.data;
  // A transfer is one-off and belongs to no category or trip
  if (rest.isTransfer && rest.isFixed) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }
  if (rest.isFixed && await clashesWithRunningSeries(req.userId!, rest.type, rest.description ?? null, rest.date)) {
    res.status(409).json(apiError("RECURRING_NAME_EXISTS"));
    return;
  }
  if (rest.isFixed && !(await canAddRecurring(req.userId!, res))) return;
  if (!(await canAddTransactions(req.userId!, 1, res))) return;
  const userCtx = await resolveUserHousehold(req.userId!);

  const [row] = await db
    .insert(transactions)
    .values({
      ...rest,
      amount: String(amount),
      categoryId: rest.isTransfer ? null : categoryId ?? null,
      tagId: rest.isTransfer ? null : rest.tagId ?? null,
      userId: req.userId!,
      createdBy: req.userId!,
      householdId: userCtx?.householdEnabled && userCtx?.householdId ? userCtx.householdId : null,
    })
    .returning();

  const withCategory = await fetchWithCategory(row.id);
  // Update streak first (achievements read longestStreak), then evaluate achievements.
  // Awaited (not fire-and-forget) so the response can report freshly-unlocked achievements.
  let newlyUnlockedAchievements: string[] = [];
  try {
    // Streaks measure "did this user actually use the app today", so they're
    // keyed off the server-recorded creation timestamp, not the user-editable
    // `date` field (which represents when the transaction occurred and can
    // legitimately be backdated for a real receipt — but was also a way to
    // fabricate an instant streak/veteran badge with zero real usage; see
    // security audit run-1).
    const todayServer = localDateISO(row.createdAt);
    await updateStreakAndBadges(req.userId!, todayServer);
    ({ newlyUnlocked: newlyUnlockedAchievements } = await evaluateAchievements(req.userId!));
  } catch (err) {
    console.error('streak/achievement update failed:', describeError(err));
  }
  if (row.isFixed && row.categoryId) {
    recalculateCategoryLimit(row.categoryId, req.userId!).catch(err => console.error('auto-limit recalc failed:', describeError(err)));
  }
  res.status(201).json({ data: normalizeAmount(withCategory), newBadges: [], newlyUnlockedAchievements });
}

const bulkSchema = z.object({
  items: z.array(createSchema.omit({ isFixed: true, tagId: true, isTransfer: true })).min(1).max(500),
});

// CSV import: one insert and one streak/achievement pass instead of a request
// (each with its own evaluation) per row. Only one-off rows — fixed expenses
// keep going through createTransaction so the auto-limit stays in sync.
export async function createTransactionsBulk(req: AuthRequest, res: Response): Promise<void> {
  const body = bulkSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }

  const categoryIds = [...new Set(body.data.items.map((i) => i.categoryId).filter((id): id is string => !!id))];
  if (categoryIds.length > 0) {
    const owned = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(inArray(categories.id, categoryIds), eq(categories.userId, req.userId!)));
    if (owned.length !== categoryIds.length) {
      res.status(400).json({ error: "Invalid category" });
      return;
    }
  }

  if (!(await canAddTransactions(req.userId!, body.data.items.length, res))) return;

  const userCtx = await resolveUserHousehold(req.userId!);
  const householdId = userCtx?.householdEnabled && userCtx?.householdId ? userCtx.householdId : null;

  const rows = await db
    .insert(transactions)
    .values(body.data.items.map(({ amount, categoryId, ...rest }) => ({
      ...rest,
      amount: String(amount),
      categoryId: categoryId ?? null,
      isFixed: false,
      userId: req.userId!,
      createdBy: req.userId!,
      householdId,
    })))
    .returning({ createdAt: transactions.createdAt });

  let newlyUnlockedAchievements: string[] = [];
  try {
    await updateStreakAndBadges(req.userId!, localDateISO(rows[0].createdAt));
    ({ newlyUnlocked: newlyUnlockedAchievements } = await evaluateAchievements(req.userId!));
  } catch (err) {
    console.error('streak/achievement update failed:', describeError(err));
  }
  res.status(201).json({ created: rows.length, newlyUnlockedAchievements });
}

const duplicatesSchema = z.object({
  items: z.array(z.object({ date: isoDate, type: z.enum(["income", "expense"]), amount: z.number().positive() })).min(1).max(500),
});

// CSV import: which of the rows already exist (same date, type and amount among
// the caller's one-off transactions). Bank descriptions rarely match what was
// typed by hand, so they are not compared; the result is a hint, not a block.
export async function findDuplicateTransactions(req: AuthRequest, res: Response): Promise<void> {
  const body = duplicatesSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error" });
    return;
  }
  const dates = body.data.items.map((i) => i.date).sort();
  const existing = await db
    .select({ date: transactions.date, type: transactions.type, amount: transactions.amount })
    .from(transactions)
    .where(and(
      eq(transactions.userId, req.userId!),
      eq(transactions.isFixed, false),
      sql`${transactions.date} >= ${dates[0]}`,
      sql`${transactions.date} <= ${dates[dates.length - 1]}`,
    ));
  const keys = new Set(existing.map((e) => `${e.date}|${e.type}|${Number(e.amount).toFixed(2)}`));
  const duplicates = body.data.items.flatMap((i, idx) => (keys.has(`${i.date}|${i.type}|${i.amount.toFixed(2)}`) ? [idx] : []));
  res.json({ duplicates });
}

const bulkIdsSchema = z.object({ ids: z.array(z.guid()).min(1).max(500) });
const bulkCategorySchema = bulkIdsSchema.extend({ categoryId: z.guid().nullable() });

// Bulk edit/delete are limited to the caller's one-off rows; fixed items change
// the auto-limit and are managed individually.
export async function bulkSetTransactionCategory(req: AuthRequest, res: Response): Promise<void> {
  const body = bulkCategorySchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error" });
    return;
  }
  if (!(await ownsCategory(body.data.categoryId, req.userId!))) {
    res.status(400).json({ error: "Invalid category" });
    return;
  }
  const updated = await db
    .update(transactions)
    .set({ categoryId: body.data.categoryId })
    .where(and(inArray(transactions.id, body.data.ids), eq(transactions.userId, req.userId!), eq(transactions.isFixed, false), eq(transactions.isTransfer, false)))
    .returning({ id: transactions.id });
  res.json({ updated: updated.length });
}

export async function bulkDeleteTransactions(req: AuthRequest, res: Response): Promise<void> {
  const body = bulkIdsSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error" });
    return;
  }
  const removed = await db
    .delete(transactions)
    .where(and(inArray(transactions.id, body.data.ids), eq(transactions.userId, req.userId!), eq(transactions.isFixed, false)))
    .returning({ id: transactions.id });
  res.json({ deleted: removed.length });
}

export async function updateTransaction(req: AuthRequest, res: Response): Promise<void> {
  const id = req.params["id"] as string;

  const [existing] = await db
    .select({ userId: transactions.userId, categoryId: transactions.categoryId, isFixed: transactions.isFixed, isTransfer: transactions.isTransfer, type: transactions.type, description: transactions.description, date: transactions.date })
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Transaction not found" });
    return;
  }
  if (existing.userId !== req.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const body = updateSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }
  if (!(await ownsCategory(body.data.categoryId, req.userId!))) {
    res.status(400).json({ error: "Invalid category" });
    return;
  }
  if (!(await ownsTag(body.data.tagId, req.userId!))) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }

  const { amount, categoryId, ...rest } = body.data;
  const willBeTransfer = rest.isTransfer ?? existing.isTransfer;
  if (willBeTransfer && (rest.isFixed ?? existing.isFixed)) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }
  // Renaming a recurring item onto another running one (or turning a one-off row
  // into a recurring one with a taken name) would merge the two series.
  {
    const willBeFixed = rest.isFixed ?? existing.isFixed;
    const newType = rest.type ?? existing.type;
    const newDescription = rest.description !== undefined ? rest.description : existing.description;
    const joinsOtherSeries = willBeFixed
      && (!existing.isFixed || newDescription !== existing.description || newType !== existing.type);
    if (joinsOtherSeries && await clashesWithRunningSeries(req.userId!, newType, newDescription ?? null, rest.date ?? existing.date)) {
      res.status(409).json(apiError("RECURRING_NAME_EXISTS"));
      return;
    }
  }
  if (rest.isFixed && !existing.isFixed && !(await canAddRecurring(req.userId!, res))) return;
  const patch: Record<string, unknown> = { ...rest, updatedAt: new Date() };
  if (amount !== undefined) patch.amount = String(amount);
  if (categoryId !== undefined) patch.categoryId = categoryId;
  if (willBeTransfer) { patch.categoryId = null; patch.tagId = null; }

  // Renaming or recategorising a recurring item applies to its whole series —
  // otherwise the older rows would be left behind as a separate item. The amount
  // stays on this row only (a price change is a new row, see changeFixedPrice).
  const seriesCategories = new Set<string>();
  if (existing.isFixed) {
    const descriptionChanged = rest.description !== undefined && rest.description !== existing.description;
    const categoryChanged = categoryId !== undefined && categoryId !== existing.categoryId;
    if (descriptionChanged || categoryChanged) {
      const seriesPatch: Record<string, unknown> = { updatedAt: new Date() };
      if (descriptionChanged) seriesPatch.description = rest.description;
      if (categoryChanged) seriesPatch.categoryId = categoryId;
      const old = await db.select({ categoryId: transactions.categoryId }).from(transactions).where(seriesWhere(req.userId!, existing.type, existing.description));
      for (const o of old) if (o.categoryId) seriesCategories.add(o.categoryId);
      await db.update(transactions).set(seriesPatch).where(seriesWhere(req.userId!, existing.type, existing.description));
      delete patch.description;
      delete patch.categoryId;
    }
  }

  await db
    .update(transactions)
    .set(patch)
    .where(and(eq(transactions.id, id), eq(transactions.userId, req.userId!)));

  const withCategory = await fetchWithCategory(id);

  if (existing.isFixed) {
    const oldCatId = existing.categoryId;
    const newCatId = categoryId !== undefined ? categoryId : oldCatId;
    const toRecalc = new Set<string>(seriesCategories);
    if (oldCatId) toRecalc.add(oldCatId);
    if (newCatId) toRecalc.add(newCatId);
    for (const catId of toRecalc) {
      recalculateCategoryLimit(catId, req.userId!).catch(err => console.error('auto-limit recalc failed:', describeError(err)));
    }
  }

  res.json({ data: normalizeAmount(withCategory) });
}

export async function deleteTransaction(req: AuthRequest, res: Response): Promise<void> {
  const id = req.params["id"] as string;

  const [existing] = await db
    .select({ userId: transactions.userId, categoryId: transactions.categoryId, isFixed: transactions.isFixed, type: transactions.type, description: transactions.description })
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Transaction not found" });
    return;
  }
  if (existing.userId !== req.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  // Deleting a recurring item removes the whole series (all price changes);
  // ending it keeps the history — see endFixedSeries.
  const removed = existing.isFixed
    ? await db.delete(transactions).where(seriesWhere(req.userId!, existing.type, existing.description)).returning({ categoryId: transactions.categoryId })
    : await db.delete(transactions).where(eq(transactions.id, id)).returning({ categoryId: transactions.categoryId });

  if (existing.isFixed) {
    const cats = new Set(removed.map((r) => r.categoryId).filter((c): c is string => !!c));
    if (existing.categoryId) cats.add(existing.categoryId);
    for (const catId of cats) {
      recalculateCategoryLimit(catId, req.userId!).catch(err => console.error('auto-limit recalc failed:', describeError(err)));
    }
  }

  res.json({ success: true });
}
