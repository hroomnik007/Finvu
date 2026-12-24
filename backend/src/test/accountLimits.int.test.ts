// Ceilings per account and goal sharing that ends with the household, against a
// real Postgres. Run with `npm run test:integration`.
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { households, savingsDeposits, savingsGoals, transactions, users } from "../db/schema";
import { signAccessToken } from "../lib/tokens";
import { MAX_RECURRING_ROWS } from "../lib/accountLimits";
import { authenticateToken } from "../middleware/authenticate";
import { errorHandler } from "../middleware/errorHandler";
import backupRouter from "../routes/backup";
import householdsRouter from "../routes/households";
import savingsRouter from "../routes/savings";
import transactionsRouter from "../routes/transactions";

const app = express();
app.use(express.json({ limit: "25mb" }));
app.use("/api/backup", backupRouter);
app.use("/api/households", authenticateToken, householdsRouter);
app.use("/api/savings", savingsRouter);
app.use("/api/transactions", transactionsRouter);
app.use(errorHandler);

const run = Date.now().toString(36);
type U = { id: string; token: string };
let base = "";
let server: ReturnType<typeof app.listen>;
const made: string[] = [];

async function makeUser(name: string): Promise<U> {
  const email = `${name}-${run}@limits.test`;
  const [u] = await db.insert(users).values({ email, name, emailVerified: true }).returning({ id: users.id });
  made.push(u.id);
  return { id: u.id, token: signAccessToken({ userId: u.id, email }) };
}
const call = async (u: U, method: string, path: string, body?: unknown) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${u.token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: JSON.parse((await res.text()) || "null") };
};
const backupOf = (n: number, from = 0) => ({
  format: "finvu-backup", version: 1, exportedAt: "x",
  data: {
    settings: { theme: null, language: null, trackingStartDate: "0001-01-01", currencyFormat: null, defaultPage: null, savingsEnabled: null },
    categories: [], categoryRules: [], savingsGoals: [], savingsDeposits: [],
    transactions: Array.from({ length: n }, (_, i) => ({ categoryId: null, type: "expense", amount: "1", description: `{"l":"x${from + i}","d":1,"p":3,"m":1}`, date: "2001-01-01", isFixed: true, endedOn: null })),
  },
});

beforeAll(async () => {
  await new Promise<void>(resolve => { server = app.listen(0, () => resolve()) });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server?.close();
  await db.update(users).set({ householdId: null }).where(inArray(users.id, made));
  await db.delete(households).where(inArray(households.createdBy, made));
  await db.delete(users).where(inArray(users.id, made));
});

describe("recurring rows per account", () => {
  it("counts what the account already has, and a refused restore changes nothing", async () => {
    const u = await makeUser("rows");
    expect((await call(u, "POST", "/api/backup/restore", { mode: "replace", backup: backupOf(MAX_RECURRING_ROWS - 1) })).status).toBe(200);
    const [row] = await db.select({ start: users.trackingStartDate }).from(users).where(eq(users.id, u.id));
    expect(row.start).toBe("2000-01-01");

    const over = await call(u, "POST", "/api/backup/restore", { mode: "merge", backup: backupOf(2, 90_000) });
    expect([over.status, over.body.code]).toEqual([400, "ACCOUNT_LIMIT_REACHED"]);
    const wipe = await call(u, "POST", "/api/backup/restore", { mode: "replace", backup: backupOf(MAX_RECURRING_ROWS + 1) });
    expect(wipe.body.code).toBe("ACCOUNT_LIMIT_REACHED");
    expect(await db.$count(transactions, eq(transactions.userId, u.id))).toBe(MAX_RECURRING_ROWS - 1);

    const add = (description: string, isFixed: boolean) => call(u, "POST", "/api/transactions", { type: "expense", amount: 5, description, date: "2026-01-01", isFixed });
    expect((await add("last", true)).status).toBe(201);
    expect((await add("one too many", true)).body.code).toBe("ACCOUNT_LIMIT_REACHED");
    const oneOff = await add("one-off", false);
    expect(oneOff.status).toBe(201);
    expect((await call(u, "PUT", `/api/transactions/${oneOff.body.data.id}`, { isFixed: true })).body.code).toBe("ACCOUNT_LIMIT_REACHED");
  });
});

describe("deposits in the balance", () => {
  it("count in the month they were made in Bratislava, not in UTC", async () => {
    const u = await makeUser("deposit");
    await db.update(users).set({ trackingStartDate: "2026-01-01" }).where(eq(users.id, u.id));
    const [g] = await db.insert(savingsGoals).values({ userId: u.id, name: "G", targetAmount: "100" }).returning({ id: savingsGoals.id });
    // 31 Jan 23:30 UTC is 1 Feb 00:30 in Bratislava
    await db.insert(savingsDeposits).values([
      { goalId: g.id, userId: u.id, amount: "10", createdAt: new Date("2026-01-31T22:30:00Z") },
      { goalId: g.id, userId: u.id, amount: "5", createdAt: new Date("2026-01-31T23:30:00Z") },
    ]);
    expect((await call(u, "GET", "/api/transactions/balance-at-month?year=2026&month=1")).body.balance).toBe(-10);
    expect((await call(u, "GET", "/api/transactions/balance-at-month?year=2026&month=2")).body.balance).toBe(-15);
  });
});

describe("goal sharing ends with the household", () => {
  async function shared() {
    const owner = await makeUser(`owner${made.length}`), member = await makeUser(`member${made.length}`), invited = await makeUser(`invited${made.length}`);
    const h = (await call(owner, "POST", "/api/households", { name: "H" })).body;
    for (const u of [member, invited]) await call(u, "POST", "/api/households/join", { invite_code: h.invite_code });
    const goal = (await call(owner, "POST", "/api/savings", { name: "Goal", targetAmount: 100 })).body.data.id as string;
    for (const u of [member, invited]) expect((await call(owner, "POST", `/api/savings/${goal}/members`, { userId: u.id })).status).toBe(201);
    expect((await call(member, "POST", `/api/savings/${goal}/accept`)).status).toBe(200);
    expect((await call(member, "POST", `/api/savings/${goal}/deposits`, { amount: 20 })).status).toBe(201);
    return { owner, member, invited, goal, household: h.id as number };
  }

  it("for a removed member and a removed invitee; the deposit stays", async () => {
    const s = await shared();
    for (const u of [s.member, s.invited]) expect((await call(s.owner, "DELETE", `/api/households/${s.household}/members/${u.id}`)).status).toBe(200);
    expect((await call(s.member, "GET", "/api/savings")).body.data).toEqual([]);
    expect((await call(s.member, "GET", `/api/savings/${s.goal}/deposits`)).status).toBe(403);
    expect((await call(s.member, "POST", `/api/savings/${s.goal}/deposits`, { amount: 1 })).status).toBe(403);
    expect((await call(s.invited, "POST", `/api/savings/${s.goal}/accept`)).status).toBe(404);
    expect((await call(s.owner, "GET", "/api/savings")).body.data[0].savedAmount).toBe(20);
  });

  it("when the goal's owner leaves", async () => {
    const s = await shared();
    expect((await call(s.owner, "DELETE", "/api/households/leave")).status).toBe(200);
    expect((await call(s.member, "GET", "/api/savings")).body.data).toEqual([]);
  });

  it("an invitation left over from another household can't be accepted", async () => {
    const s = await shared();
    await db.update(users).set({ householdId: null }).where(eq(users.id, s.invited.id));
    expect((await call(s.invited, "POST", `/api/savings/${s.goal}/accept`)).status).toBe(404);
  });
});
