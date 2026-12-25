import { and, count, eq } from "drizzle-orm";
import type { NextFunction, Response } from "express";
import rateLimit from "express-rate-limit";
import { db } from "../db";
import { savingsDeposits, transactions } from "../db/schema";
import { apiError } from "./apiErrors";
import type { AuthRequest } from "../middleware/authenticate";

// Ceilings far above real use. Every recurring row is visited for every month of
// the running balance, so without them one account could keep the single Node
// process busy for everyone (security audit 2026-12-25, finding 1).
export const MAX_RECURRING_ROWS = 2_000;
export const MAX_DEPOSITS = 10_000;
export const MAX_TRANSACTIONS = 200_000;
// Family figures add up the rows of every member (security audit run-2, finding 2)
export const MAX_HOUSEHOLD_MEMBERS = 10;

// Earliest tracking start a user can set or restore
export const MIN_TRACKING_START = "2000-01-01";

type Reader = Pick<typeof db, "select">;

export class AccountLimitError extends Error {}

export async function recurringRowCount(userId: string, reader: Reader = db): Promise<number> {
  const [{ n }] = await reader.select({ n: count() }).from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.isFixed, true)));
  return Number(n);
}

export async function transactionCount(userId: string, reader: Reader = db): Promise<number> {
  const [{ n }] = await reader.select({ n: count() }).from(transactions).where(eq(transactions.userId, userId));
  return Number(n);
}

export async function depositCount(userId: string, reader: Reader = db): Promise<number> {
  const [{ n }] = await reader.select({ n: count() }).from(savingsDeposits).where(eq(savingsDeposits.userId, userId));
  return Number(n);
}

/** False (and a 400) when one more recurring row would go over the ceiling. */
export async function canAddRecurring(userId: string, res: Response): Promise<boolean> {
  if (await recurringRowCount(userId) < MAX_RECURRING_ROWS) return true;
  res.status(400).json(apiError("ACCOUNT_LIMIT_REACHED"));
  return false;
}

/** False (and a 400) when `adding` more transactions would go over the ceiling. */
export async function canAddTransactions(userId: string, adding: number, res: Response): Promise<boolean> {
  if (await transactionCount(userId) + adding <= MAX_TRANSACTIONS) return true;
  res.status(400).json(apiError("ACCOUNT_LIMIT_REACHED"));
  return false;
}

// The month figures are computed on request; per user, well above what the app asks for
const perUser = (limit: number) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `u:${(req as AuthRequest).userId}`,
  message: apiError("RATE_LIMITED"),
});
const perUserSummary = perUser(900);
export const summaryLimiter = (req: AuthRequest, res: Response, next: NextFunction) => perUserSummary(req, res, next);

// Looking for subscriptions compares the user's expenses with each other
const perUserSuggestions = perUser(60);
export const suggestionsLimiter = (req: AuthRequest, res: Response, next: NextFunction) => perUserSuggestions(req, res, next);
