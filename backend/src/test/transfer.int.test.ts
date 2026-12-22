// Transfers between household members (migration 044) against a real Postgres:
// both balances move, but no income, expense, budget or household total does.
// Run with `npm run test:integration` (throw-away database, `npm run db:setup`).
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { users, households, householdMembers, categories, tags, transactions } from "../db/schema";
import { signAccessToken } from "../lib/tokens";
import { localDateISO } from "../lib/localDate";
import { authenticateToken } from "../middleware/authenticate";
import { errorHandler } from "../middleware/errorHandler";
import transactionsRouter from "../routes/transactions";
import householdsRouter from "../routes/households";

const app = express();
app.use(express.json());
app.use("/api/transactions", transactionsRouter);
app.use("/api/households", authenticateToken, householdsRouter);
app.use(errorHandler);

const run = Date.now().toString(36);
type U = { id: string; token: string };
let me: U, partner: U;
let householdId = 0;
let catId = "";
let base = "";
let server: ReturnType<typeof app.listen>;
const today = localDateISO();
const [year, month] = today.split("-").map(Number);

async function seedUser(name: string): Promise<U> {
  const email = `${name}-${run}@transfer.test`;
  const [u] = await db.insert(users).values({ email, name, emailVerified: true, passwordHash: "x" }).returning({ id: users.id });
  return { id: u.id, token: signAccessToken({ userId: u.id, email }) };
}

async function call(as: U, method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${as.token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (text ? JSON.parse(text) : null) as any };
}
const cards = async (as: U, scope = "personal") => (await call(as, "GET", `/api/transactions/summary-cards?year=${year}&month=${month}&scope=${scope}`)).json;

beforeAll(async () => {
  me = await seedUser("me");
  partner = await seedUser("partner");
  const [h] = await db.insert(households).values({ name: "Home", inviteCode: `T${run}`.slice(0, 20), createdBy: me.id }).returning({ id: households.id });
  householdId = h.id;
  for (const u of [me, partner]) {
    await db.insert(householdMembers).values({ householdId: h.id, userId: u.id });
    await db.update(users).set({ householdId: h.id, householdEnabled: true }).where(eq(users.id, u.id));
  }
  const [c] = await db.insert(categories).values({ userId: partner.id, name: "Ostatné", type: "expense" }).returning({ id: categories.id });
  catId = c.id;
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await call(me, "POST", "/api/transactions", { type: "income", amount: 1000, description: "Plat", date: today });
  await call(partner, "POST", "/api/transactions", { type: "expense", amount: 40, categoryId: catId, description: "Nákup", date: today });
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  const ids = [me, partner].filter(Boolean).map((u) => u.id);
  if (ids.length) {
    await db.delete(transactions).where(inArray(transactions.userId, ids));
    await db.delete(households).where(inArray(households.createdBy, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
});

describe("transfers between household members", () => {
  let outId = "";

  it("an ordinary expense turned into a transfer loses its category and leaves the totals", async () => {
    const created = await call(partner, "POST", "/api/transactions", { type: "expense", amount: 200, categoryId: catId, description: "Peťo", date: today });
    expect(created.status).toBe(201);
    outId = created.json.data.id;
    expect(await cards(partner)).toMatchObject({ expenses: 240, balance: -240 });

    const upd = await call(partner, "PUT", `/api/transactions/${outId}`, { isTransfer: true });
    expect(upd.status).toBe(200);
    expect(upd.json.data).toMatchObject({ isTransfer: true, categoryId: null });
    // The money did leave the sender's account
    expect(await cards(partner)).toMatchObject({ expenses: 40, balance: -240 });
  });

  it("the receiving side counts only in their balance; the family totals see neither", async () => {
    const inc = await call(me, "POST", "/api/transactions", { type: "income", amount: 200, description: "Manželka", date: today, isTransfer: true });
    expect(inc.status).toBe(201);
    expect(await cards(me)).toMatchObject({ income: 1000, balance: 1200 });
    expect(await cards(me, "family")).toMatchObject({ income: 1000, expenses: 40, balance: 960 });

    const stats = await call(me, "GET", `/api/households/${householdId}/stats/monthly?year=${year}&month=${month}`);
    expect(stats.json).toMatchObject({ total_income: 1000, total_expenses: 40 });
    const ym = today.slice(0, 7);
    const series = await call(me, "GET", `/api/transactions/monthly-series?from=${ym}&to=${ym}&scope=family`);
    expect(series.json.months[0]).toMatchObject({ income: 1000, expense: 40 });
  });

  it("the household activity lists both sides marked as transfers", async () => {
    const act = await call(me, "GET", `/api/households/${householdId}/activity?limit=50&offset=0&month=${month}&year=${year}`);
    expect((act.json as { is_transfer: boolean }[]).filter((a) => a.is_transfer)).toHaveLength(2);
  });

  it("a later edit without the flag keeps it, and a bulk category change skips it", async () => {
    const upd = await call(partner, "PUT", `/api/transactions/${outId}`, { amount: 210, categoryId: catId });
    expect(upd.json.data).toMatchObject({ isTransfer: true, categoryId: null });
    const bulk = await call(partner, "PATCH", "/api/transactions/bulk", { ids: [outId], categoryId: catId });
    expect(bulk.json).toMatchObject({ updated: 0 });
  });

  it("a transfer keeps no tag, so a trip's spending never includes it", async () => {
    const [trip] = await db.insert(tags).values({ userId: partner.id, name: "Výlet" }).returning({ id: tags.id });
    const res = await call(partner, "POST", "/api/transactions", { type: "expense", amount: 15, date: today, tagId: trip.id, isTransfer: true });
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({ isTransfer: true, tagId: null });
  });

  it("a recurring transfer is refused", async () => {
    const res = await call(me, "POST", "/api/transactions", { type: "expense", amount: 5, date: today, isFixed: true, isTransfer: true });
    expect(res.status).toBe(400);
  });
});
