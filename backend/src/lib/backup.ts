// Full backup of one user's own data, and restoring it into an account.
//
// The backup holds only what the user entered: transactions (with recurring
// series, their ends and price changes, which are just more rows), categories
// with limits, import rules, tags (trips/projects) and which rows were split
// from one payment, savings goals with deposits, hidden subscription
// suggestions and a few settings.
// Never credentials, sessions, tokens, passkeys or other household members' rows.
// The browser encrypts the JSON before it is saved, so the server only ever sees
// it in the clear over the authenticated API, like any other request.
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { restoredIconSchema } from "./icon";
import { z } from "zod";
import { db } from "../db";
import { users, categories, categoryRules, tags, transactions, savingsGoals, savingsDeposits, subscriptionDismissals } from "../db/schema";
import { AccountLimitError, MAX_DEPOSITS, MAX_RECURRING_ROWS, MAX_TRANSACTIONS, MIN_TRACKING_START, depositCount, recurringRowCount, transactionCount } from "./accountLimits";

export const BACKUP_FORMAT = "finvu-backup";
export const BACKUP_VERSION = 1;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const day = z.string().regex(ISO_DATE);
const money = z.string().regex(/^-?\d{1,12}(\.\d{1,6})?$/);
const color = z.string().max(7).nullable();
const ref = z.string().min(1).max(64);

const categorySchema = z.object({
  id: ref,
  name: z.string().min(1).max(100),
  type: z.enum(["income", "expense"]),
  color,
  icon: restoredIconSchema,
  isDefault: z.boolean(),
  budgetLimit: money.nullable(),
  autoLimit: z.boolean(),
  limitReserve: money,
  shared: z.boolean(),
  sortOrder: z.number().int().nullable(),
});

const ruleSchema = z.object({
  keyword: z.string().min(1).max(100),
  categoryId: ref,
});

const tagSchema = z.object({
  id: ref,
  name: z.string().min(1).max(60),
  color: z.string().max(20).nullable(),
  budget: money.nullable(),
});

const transactionSchema = z.object({
  categoryId: ref.nullable(),
  // Absent in backups made before tags and split payments existed
  tagId: ref.nullable().optional(),
  splitGroup: ref.nullable().optional(),
  isTransfer: z.boolean().optional(),
  type: z.enum(["income", "expense"]),
  amount: money,
  description: z.string().max(500).nullable(),
  date: day,
  isFixed: z.boolean(),
  endedOn: day.nullable(),
});

const goalSchema = z.object({
  id: ref,
  name: z.string().min(1).max(100),
  targetAmount: money,
  savedAmount: money,
  deadline: day.nullable(),
  icon: restoredIconSchema,
  color,
  note: z.string().max(500).nullable(),
  paused: z.boolean(),
  // Missing in files from before the archive (2026-12)
  archivedAt: z.coerce.date().nullable().optional(),
});

const depositSchema = z.object({
  goalId: ref,
  amount: money,
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?$/),
});

const settingsSchema = z.object({
  theme: z.string().max(20).nullable(),
  language: z.string().max(10).nullable(),
  trackingStartDate: day.nullable(),
  // Absent in backups made before the opening balance existed
  openingBalance: z.number().min(-9_999_999_999.99).max(9_999_999_999.99).optional(),
  currencyFormat: z.string().max(10).nullable(),
  defaultPage: z.string().max(50).nullable(),
  savingsEnabled: z.boolean().nullable(),
});

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string().max(40),
  data: z.object({
    settings: settingsSchema,
    categories: z.array(categorySchema).max(2_000),
    categoryRules: z.array(ruleSchema).max(5_000),
    tags: z.array(tagSchema).max(2_000).default([]),
    transactions: z.array(transactionSchema).max(200_000),
    savingsGoals: z.array(goalSchema).max(1_000),
    savingsDeposits: z.array(depositSchema).max(50_000),
    // Hidden subscription suggestions (normalized merchant names); missing in older files
    subscriptionDismissals: z.array(z.string().min(1).max(120)).max(5_000).default([]),
  }),
});
export type Backup = z.infer<typeof backupSchema>;

export const restoreSchema = z.object({
  mode: z.enum(["replace", "merge"]),
  backup: backupSchema,
});

export async function buildBackup(userId: string, now = new Date()): Promise<Backup> {
  const [u] = await db
    .select({
      theme: users.theme, language: users.language, trackingStartDate: users.trackingStartDate, openingBalance: users.openingBalance,
      currencyFormat: users.currencyFormat, defaultPage: users.defaultPage, savingsEnabled: users.savingsEnabled,
    })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new Error("user not found");

  const cats = await db.select().from(categories).where(eq(categories.userId, userId)).orderBy(categories.createdAt);
  const rules = await db.select().from(categoryRules).where(eq(categoryRules.userId, userId)).orderBy(categoryRules.createdAt);
  // Only rows the user owns: in a household the others' rows stay theirs
  const tagRows = await db.select().from(tags).where(eq(tags.userId, userId)).orderBy(tags.createdAt);
  const txs = await db.select().from(transactions).where(eq(transactions.userId, userId)).orderBy(transactions.date, transactions.createdAt);
  const goals = await db.select().from(savingsGoals).where(eq(savingsGoals.userId, userId)).orderBy(savingsGoals.createdAt);
  // created_at has no time zone: carry the stored value as text so it comes back unchanged
  const deposits = await db.select({
    goalId: savingsDeposits.goalId, amount: savingsDeposits.amount,
    createdAt: sql<string>`to_char(${savingsDeposits.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
  }).from(savingsDeposits).where(and(
    eq(savingsDeposits.userId, userId),
    // Own goals only: a deposit into someone else's shared goal (N4) belongs to that goal
    sql`${savingsDeposits.goalId} IN (SELECT id FROM savings_goals WHERE user_id = ${userId})`,
  )).orderBy(savingsDeposits.createdAt);
  const dismissals = await db.select({ key: subscriptionDismissals.patternKey }).from(subscriptionDismissals)
    .where(eq(subscriptionDismissals.userId, userId)).orderBy(subscriptionDismissals.patternKey);
  const ownCats = new Set(cats.map(c => c.id));
  const ownTags = new Set(tagRows.map(t => t.id));

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data: {
      settings: { ...u, openingBalance: Number(u.openingBalance ?? 0) || 0 },
      categories: cats.map(c => ({
        id: c.id, name: c.name, type: c.type as "income" | "expense", color: c.color, icon: c.icon, isDefault: c.isDefault,
        budgetLimit: c.budgetLimit, autoLimit: c.autoLimit, limitReserve: c.limitReserve, shared: c.shared, sortOrder: c.sortOrder,
      })),
      categoryRules: rules.map(r => ({ keyword: r.keyword, categoryId: r.categoryId })),
      tags: tagRows.map(t => ({ id: t.id, name: t.name, color: t.color, budget: t.budget })),
      transactions: txs.map(t => ({
        categoryId: t.categoryId && ownCats.has(t.categoryId) ? t.categoryId : null,
        type: t.type as "income" | "expense", amount: t.amount, description: t.description, date: t.date,
        isFixed: t.isFixed, endedOn: t.endedOn,
        tagId: t.tagId && ownTags.has(t.tagId) ? t.tagId : null,
        splitGroup: t.splitGroup,
        isTransfer: t.isTransfer,
      })),
      savingsGoals: goals.map(g => ({
        id: g.id, name: g.name, targetAmount: g.targetAmount, savedAmount: g.savedAmount, deadline: g.deadline,
        icon: g.icon, color: g.color, note: g.note, paused: g.paused, archivedAt: g.archivedAt,
      })),
      savingsDeposits: deposits.map(d => ({ goalId: d.goalId, amount: d.amount, createdAt: d.createdAt })),
      subscriptionDismissals: dismissals.map(d => d.key),
    },
  };
}

export type RestoreCounts = {
  categories: number; categoryRules: number; transactions: number; savingsGoals: number; savingsDeposits: number;
  subscriptionDismissals: number; skippedTransactions: number;
};

const txKey = (t: { type: string; amount: string; date: string; description: string | null; isFixed: boolean }) =>
  [t.date, t.type, Number(t.amount).toFixed(2), t.isFixed ? "f" : "v", (t.description ?? "").trim().toLowerCase()].join("|");
const catKey = (c: { name: string; type: string }) => `${c.type}|${c.name.trim().toLowerCase()}`;

function chunks<T>(rows: T[], size = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

// "replace" wipes the user's own data first; "merge" keeps it and adds only
// what isn't there yet (same category name, same rule keyword, same goal
// name, or a transaction with the same date, type, amount and description).
// Everything happens in one database transaction, so a failure changes nothing.
export async function restoreBackup(userId: string, backup: Backup, mode: "replace" | "merge"): Promise<RestoreCounts> {
  const d = backup.data;
  return db.transaction(async (tx) => {
    const [u] = await tx.select({ householdId: users.householdId, householdEnabled: users.householdEnabled })
      .from(users).where(eq(users.id, userId)).limit(1);
    if (!u) throw new Error("user not found");
    const householdId = u.householdEnabled && u.householdId ? u.householdId : null;

    if (mode === "replace") {
      // Deposits in the user's own goals (deleting the goals takes them too); deposits
      // into someone else's shared goal (N4) stay, they are part of that goal
      await tx.delete(savingsDeposits).where(and(
        eq(savingsDeposits.userId, userId),
        sql`${savingsDeposits.goalId} IN (SELECT id FROM savings_goals WHERE user_id = ${userId})`,
      ));
      await tx.delete(savingsGoals).where(eq(savingsGoals.userId, userId));
      await tx.delete(transactions).where(eq(transactions.userId, userId));
      await tx.delete(categoryRules).where(eq(categoryRules.userId, userId));
      await tx.delete(tags).where(eq(tags.userId, userId));
      await tx.delete(categories).where(eq(categories.userId, userId));
      await tx.delete(subscriptionDismissals).where(eq(subscriptionDismissals.userId, userId));
      const s = d.settings;
      await tx.update(users).set({
        ...(s.theme ? { theme: s.theme } : {}),
        ...(s.language ? { language: s.language } : {}),
        ...(s.currencyFormat ? { currencyFormat: s.currencyFormat } : {}),
        ...(s.defaultPage ? { defaultPage: s.defaultPage } : {}),
        ...(s.savingsEnabled !== null ? { savingsEnabled: s.savingsEnabled } : {}),
        trackingStartDate: s.trackingStartDate && s.trackingStartDate < MIN_TRACKING_START ? MIN_TRACKING_START : s.trackingStartDate,
        ...(s.openingBalance !== undefined ? { openingBalance: s.openingBalance.toFixed(2) } : {}),
        updatedAt: new Date(),
      }).where(eq(users.id, userId));
    }

    const counts: RestoreCounts = { categories: 0, categoryRules: 0, transactions: 0, savingsGoals: 0, savingsDeposits: 0, subscriptionDismissals: 0, skippedTransactions: 0 };

    // Categories: backup id -> id in this account
    const catMap = new Map<string, string>();
    const existingCats = mode === "merge"
      ? await tx.select({ id: categories.id, name: categories.name, type: categories.type }).from(categories).where(eq(categories.userId, userId))
      : [];
    const byKey = new Map(existingCats.map(c => [catKey(c), c.id]));
    const newCats = d.categories.filter(c => {
      const hit = byKey.get(catKey(c));
      if (hit) { catMap.set(c.id, hit); return false }
      return true;
    });
    for (const part of chunks(newCats)) {
      const inserted = await tx.insert(categories).values(part.map(c => ({
        userId, name: c.name, type: c.type, color: c.color, icon: c.icon, isDefault: c.isDefault,
        budgetLimit: c.budgetLimit, autoLimit: c.autoLimit, limitReserve: c.limitReserve, shared: c.shared, sortOrder: c.sortOrder,
      }))).returning({ id: categories.id });
      part.forEach((c, i) => { catMap.set(c.id, inserted[i].id); byKey.set(catKey(c), inserted[i].id) });
      counts.categories += inserted.length;
    }

    // Rules: the keyword is unique per user, an existing one wins
    const rules = d.categoryRules
      .filter(r => catMap.has(r.categoryId))
      .map(r => ({ userId, keyword: r.keyword, categoryId: catMap.get(r.categoryId)! }));
    for (const part of chunks(rules)) {
      const inserted = await tx.insert(categoryRules).values(part).onConflictDoNothing().returning({ id: categoryRules.id });
      counts.categoryRules += inserted.length;
    }

    // Tags: backup id -> id in this account; in merge mode a tag with the same name is reused
    const tagMap = new Map<string, string>();
    const tagKey = (name: string) => name.trim().toLowerCase();
    const existingTags = mode === "merge"
      ? new Map((await tx.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.userId, userId))).map(t => [tagKey(t.name), t.id]))
      : new Map<string, string>();
    const newTags = d.tags.filter(t => {
      const hit = existingTags.get(tagKey(t.name));
      if (hit) { tagMap.set(t.id, hit); return false }
      return true;
    });
    for (const part of chunks(newTags)) {
      const inserted = await tx.insert(tags).values(part.map(t => ({ userId, name: t.name, color: t.color, budget: t.budget })))
        .returning({ id: tags.id });
      part.forEach((t, i) => tagMap.set(t.id, inserted[i].id));
    }

    // Split payments: each group gets a fresh id, shared by its parts
    const groupMap = new Map<string, string>();
    const splitGroupOf = (g: string | null | undefined) => {
      if (!g) return null;
      let id = groupMap.get(g);
      if (!id) { id = randomUUID(); groupMap.set(g, id) }
      return id;
    };

    // Transactions
    const seen = new Set<string>();
    if (mode === "merge") {
      const existing = await tx.select({
        type: transactions.type, amount: transactions.amount, date: transactions.date,
        description: transactions.description, isFixed: transactions.isFixed,
      }).from(transactions).where(eq(transactions.userId, userId));
      for (const t of existing) seen.add(txKey(t));
    }
    const txRows: (typeof transactions.$inferInsert)[] = [];
    for (const t of d.transactions) {
      if (mode === "merge") {
        const k = txKey(t);
        if (seen.has(k)) { counts.skippedTransactions++; continue }
        seen.add(k);
      }
      txRows.push({
        userId, createdBy: userId, householdId,
        categoryId: t.categoryId ? catMap.get(t.categoryId) ?? null : null,
        type: t.type, amount: t.amount, description: t.description, date: t.date, isFixed: t.isFixed, endedOn: t.endedOn,
        tagId: t.tagId ? tagMap.get(t.tagId) ?? null : null,
        splitGroup: splitGroupOf(t.splitGroup),
        isTransfer: t.isTransfer ?? false,
      });
    }
    // Checked against what the account keeps (merge mode adds up); throwing rolls everything back
    const newRecurring = txRows.filter(t => t.isFixed).length;
    if (newRecurring > 0 && await recurringRowCount(userId, tx) + newRecurring > MAX_RECURRING_ROWS) throw new AccountLimitError();
    if (txRows.length > 0 && await transactionCount(userId, tx) + txRows.length > MAX_TRANSACTIONS) throw new AccountLimitError();
    for (const part of chunks(txRows)) {
      await tx.insert(transactions).values(part);
      counts.transactions += part.length;
    }

    // Savings goals and their deposits; in merge mode a goal with the same name is kept as is
    const goalMap = new Map<string, string>();
    const existingGoals = mode === "merge"
      ? new Set((await tx.select({ name: savingsGoals.name }).from(savingsGoals).where(eq(savingsGoals.userId, userId))).map(g => g.name.trim().toLowerCase()))
      : new Set<string>();
    const newGoals = d.savingsGoals.filter(g => !existingGoals.has(g.name.trim().toLowerCase()));
    for (const part of chunks(newGoals)) {
      const inserted = await tx.insert(savingsGoals).values(part.map(g => ({
        userId, name: g.name, targetAmount: g.targetAmount, savedAmount: g.savedAmount, deadline: g.deadline,
        icon: g.icon, color: g.color, note: g.note, paused: g.paused, archivedAt: g.archivedAt ?? null,
      }))).returning({ id: savingsGoals.id });
      part.forEach((g, i) => goalMap.set(g.id, inserted[i].id));
      counts.savingsGoals += inserted.length;
    }
    const deposits = d.savingsDeposits
      .filter(dep => goalMap.has(dep.goalId))
      .map(dep => ({ userId, goalId: goalMap.get(dep.goalId)!, amount: dep.amount, createdAt: sql`${dep.createdAt}::timestamp` }));
    if (deposits.length > 0 && await depositCount(userId, tx) + deposits.length > MAX_DEPOSITS) throw new AccountLimitError();
    for (const part of chunks(deposits)) {
      await tx.insert(savingsDeposits).values(part);
      counts.savingsDeposits += part.length;
    }

    // Hidden subscription suggestions; one already hidden stays as is
    const keys = [...new Set(d.subscriptionDismissals)].map(patternKey => ({ userId, patternKey }));
    for (const part of chunks(keys)) {
      const inserted = await tx.insert(subscriptionDismissals).values(part).onConflictDoNothing()
        .returning({ key: subscriptionDismissals.patternKey });
      counts.subscriptionDismissals += inserted.length;
    }

    return counts;
  });
}
