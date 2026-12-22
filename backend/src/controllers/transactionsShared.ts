// Helpers shared by the transaction, summary and fixed-series controllers.
import { and, eq, or, isNull, sql, count } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { transactions, categories, users, tags } from "../db/schema";
import { familyMemberIds } from "../lib/household";
import { nextStreak } from "../lib/streak";
// YYYY-MM-DD that is also a real calendar date (the bare regex let 2026-02-30
// through to Postgres, which rejects it with a 500).
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Invalid calendar date");

export const scopeSchema = z.enum(["personal", "family"]).optional().default("personal");

export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { start, end: next };
}

export async function resolveUserHousehold(userId: string) {
  const [u] = await db
    .select({ householdId: users.householdId, householdEnabled: users.householdEnabled })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u;
}

// The users a personal or family figure covers: the caller, or every member of
// their household who shares data (same set as the family lists).
export async function scopeUserIds(userId: string, householdId: number | null | undefined, isFamily: boolean): Promise<string[]> {
  if (!isFamily || !householdId) return [userId];
  const rows = await familyMemberIds(householdId);
  const ids = rows.map((r) => r.id);
  return ids.length > 0 ? ids : [userId];
}

// A recurring series is the user's rows of one type with the same description:
// a price change adds a later row to it, so history lives in the series.
export function seriesWhere(userId: string, type: string, description: string | null) {
  return and(
    eq(transactions.userId, userId),
    eq(transactions.type, type),
    eq(transactions.isFixed, true),
    description === null ? isNull(transactions.description) : eq(transactions.description, description),
  );
}

// Whether a new recurring row would silently join a series that is still running.
// A series is identified by user + type + description, so a second item with the
// same name would replace the first one in every total (and deleting either would
// delete both). Restarting a series that has ended is fine: the new row must then
// be dated in or after the first month the old one no longer applies.
export async function clashesWithRunningSeries(userId: string, type: string, description: string | null, date: string): Promise<boolean> {
  const [latest] = await db
    .select({ date: transactions.date, endedOn: transactions.endedOn })
    .from(transactions)
    .where(seriesWhere(userId, type, description))
    .orderBy(sql`${transactions.date} DESC, ${transactions.createdAt} DESC`)
    .limit(1);
  if (!latest) return false;
  return !latest.endedOn || date < latest.endedOn;
}

export const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export async function fetchWithCategory(id: string) {
  const [row] = await db
    .select({
      id: transactions.id,
      userId: transactions.userId,
      categoryId: transactions.categoryId,
      type: transactions.type,
      amount: transactions.amount,
      description: transactions.description,
      date: transactions.date,
      isFixed: transactions.isFixed,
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
    .where(eq(transactions.id, id));
  return row;
}

export function normalizeAmount<T extends { amount: unknown }>(row: T): T {
  return { ...row, amount: parseFloat(row.amount as string) };
}

export const BADGE_DEFS: { id: string; check: (txCount: number, streak: number, longestStreak: number) => boolean }[] = [
  { id: 'first_transaction',  check: (n) => n >= 1 },
  { id: 'streak_7',           check: (_, s) => s >= 7 },
  { id: 'streak_30',          check: (_, s) => s >= 30 },
  { id: 'transactions_10',    check: (n) => n >= 10 },
  { id: 'transactions_50',    check: (n) => n >= 50 },
  { id: 'transactions_100',   check: (n) => n >= 100 },
];

export async function updateStreakAndBadges(userId: string, txDate: string): Promise<string[]> {
  const [[user], [{ txCount }]] = await Promise.all([
    db.select({
      currentStreak: users.currentStreak,
      longestStreak: users.longestStreak,
      lastActivityDate: users.lastActivityDate,
      badges: users.badges,
    }).from(users).where(eq(users.id, userId)).limit(1),
    db.select({ txCount: count() }).from(transactions).where(eq(transactions.userId, userId)),
  ]);
  if (!user) return [];

  const today = txDate;
  const streak = nextStreak(user.currentStreak ?? 0, user.lastActivityDate, today);

  const longest = Math.max(user.longestStreak ?? 0, streak);

  const n = Number(txCount);

  const earned = new Set(user.badges ?? []);
  const newBadges: string[] = [];
  for (const { id, check } of BADGE_DEFS) {
    if (!earned.has(id) && check(n, streak, longest)) {
      earned.add(id);
      newBadges.push(id);
    }
  }

  await db.update(users).set({
    currentStreak: streak,
    longestStreak: longest,
    lastActivityDate: today,
    badges: Array.from(earned),
  }).where(eq(users.id, userId));

  return newBadges;
}
