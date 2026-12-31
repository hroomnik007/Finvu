import { describeError } from "../lib/safeErrorLog";
import { appToday } from "../lib/localDate";
import cron from "node-cron";
import { and, asc, eq, gte, inArray, lt, or } from "drizzle-orm";
import { db } from "../db";
import { categories, transactions, users } from "../db/schema";
import { sendEmail } from "../lib/email";
import { env } from "../config/env";
import { loadStartMonths } from "../lib/loadStartMonths";
import { renderMidMonthHtml } from "../lib/midMonthEmailHtml";
import { midMonthLabels } from "../lib/midMonthEmailText";
import { summarizeMidMonth, type MidMonthSummary } from "../lib/midMonthSummary";
import { sharingMemberIds } from "../lib/sharedCategories";

const monthStart = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;

// Loads what the e-mail shows for one user (see summarizeMidMonth).
export async function buildMidMonth(userId: string, year: number, month: number): Promise<MidMonthSummary> {
  const loadIds = (await sharingMemberIds(userId)) ?? [userId];
  const prevStart = month === 1 ? monthStart(year - 1, 12) : monthStart(year, month - 1);
  const nextStart = month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1);

  const txs = await db
    .select({
      userId: transactions.userId, type: transactions.type, amount: transactions.amount,
      categoryId: transactions.categoryId, description: transactions.description, date: transactions.date,
      isFixed: transactions.isFixed, endedOn: transactions.endedOn,
    })
    .from(transactions)
    .where(and(
      inArray(transactions.userId, loadIds),
      eq(transactions.isTransfer, false),
      lt(transactions.date, nextStart),
      or(eq(transactions.isFixed, true), gte(transactions.date, prevStart)),
    ))
    .orderBy(asc(transactions.date));
  const cats = await db
    .select({ id: categories.id, userId: categories.userId, name: categories.name, type: categories.type, budgetLimit: categories.budgetLimit, shared: categories.shared })
    .from(categories)
    .where(inArray(categories.userId, loadIds));

  return summarizeMidMonth({
    userId, txs, year, month,
    categories: cats.map((c) => ({ ...c, limit: c.budgetLimit ? parseFloat(c.budgetLimit) : null })),
    userNames: new Map(), // the e-mail doesn't say who spent what
    starts: await loadStartMonths(loadIds),
  });
}

// ── Mid-month summary (fires on the 15th) ─────────────────────────────────────
// Covers the current month so far: 1st → 15th. Reuses the `weeklyEmailEnabled`
// toggle (kept as-is in the DB; the Settings UI now labels it "Súhrn v polovici
// mesiaca").
async function sendMidMonthReports(): Promise<void> {
  const now = appToday();
  const [year, month] = [now.getFullYear(), now.getMonth() + 1];
  const appUrl = `${env.APP_URL.replace(/\/+$/, "")}/`;
  // Where the e-mail footer sends people to turn it off (also the List-Unsubscribe target)
  const settingsUrl = `${appUrl}#settings`;

  const subscribers = await db
    .select({ id: users.id, email: users.email, language: users.language })
    .from(users)
    .where(and(eq(users.weeklyEmailEnabled, true), eq(users.isDeactivated, false)));

  for (const user of subscribers) {
    // One user's failure must not stop the others' e-mails
    try {
      const summary = await buildMidMonth(user.id, year, month);
      const { subject } = midMonthLabels(user.language, month, year);
      const html = renderMidMonthHtml({ ...summary, year, month, language: user.language, appUrl, settingsUrl });
      await sendEmail(user.email, subject, html, undefined, { "List-Unsubscribe": `<${settingsUrl}>` });
    } catch (err) {
      console.error(`[midMonthReport] send failed for ${user.id}:`, describeError(err));
    }
  }
}

export function startMidMonthReportJob(): void {
  // 15th of each month at 08:00
  cron.schedule("0 8 15 * *", () => {
    sendMidMonthReports().catch((err) =>
      console.error("[midMonthReport] Error:", describeError(err))
    );
  });
  console.log("[midMonthReport] Scheduled: 15th of month 08:00");
}
