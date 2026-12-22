// The bell's budget warning of a shared category counts the whole family against
// the common limit; a personal category counts only its owner. Run with
// `npm run test:integration` (throw-away database, `npm run db:setup`).
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { users, households, householdMembers, categories, notificationsDismissed, transactions } from "../db/schema";
import { signAccessToken } from "../lib/tokens";
import { authenticateToken } from "../middleware/authenticate";
import { getFeed } from "../controllers/notifications.controller";

const app = express();
app.get("/feed", authenticateToken, getFeed);

const run = Date.now().toString(36);
type U = { id: string; token: string };
let me: U, partner: U;
let base = "";
let server: ReturnType<typeof app.listen>;

async function seedUser(name: string): Promise<U> {
  const email = `${name}-${run}@bell.test`;
  const [u] = await db.insert(users).values({ email, name, emailVerified: true, passwordHash: "x" }).returning({ id: users.id });
  return { id: u.id, token: signAccessToken({ userId: u.id, email }) };
}

async function budgets(as: U, today = "2026-11-20") {
  const res = await fetch(`${base}/feed?today=${today}`, { headers: { authorization: `Bearer ${as.token}` } });
  const { data } = (await res.json()) as { data: { kind: string; categoryName: string; spent: number; limit: number }[] };
  return Object.fromEntries(data.filter((i) => i.kind === "budget").map((i) => [i.categoryName, [i.spent, i.limit]]));
}

beforeAll(async () => {
  me = await seedUser("me");
  partner = await seedUser("partner");
  const [h] = await db.insert(households).values({ name: "Home", inviteCode: `B${run}`.slice(0, 20), createdBy: me.id }).returning({ id: households.id });
  for (const u of [me, partner]) {
    await db.insert(householdMembers).values({ householdId: h.id, userId: u.id });
    await db.update(users).set({ householdId: h.id, householdEnabled: true }).where(eq(users.id, u.id));
  }
  const cat = async (u: U, name: string, shared: boolean) =>
    (await db.insert(categories).values({ userId: u.id, name, type: "expense", budgetLimit: "100", shared }).returning({ id: categories.id }))[0].id;
  const spend = (u: U, categoryId: string, amount: string, date = "2026-11-05", fixed = false) =>
    db.insert(transactions).values({ userId: u.id, createdBy: u.id, categoryId, type: "expense", amount, date, isFixed: fixed, description: fixed ? JSON.stringify({ l: "Paušál", n: "", d: Number(date.slice(8)) }) : "x" });

  const [food, theirFood] = [await cat(me, "Jedlo", true), await cat(partner, "jedlo ", true)];
  await spend(me, food, "10");
  await spend(partner, theirFood, "50");
  await spend(partner, theirFood, "70", "2026-10-05"); // another month
  // The same description at both members: two series, not one
  await spend(me, food, "20", "2026-10-03", true);
  await spend(partner, theirFood, "25", "2026-10-03", true);
  await spend(partner, theirFood, "500", "2026-10-28", true); // not due yet on the 20th

  const [hobby, theirHobby] = [await cat(me, "Hobby", false), await cat(partner, "Hobby", false)];
  await spend(me, hobby, "10");
  await spend(partner, theirHobby, "95");

  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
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

it("both members get the same warning for a shared category, personal ones stay personal", async () => {
  expect(await budgets(me)).toEqual({ Jedlo: [105, 100] });
  expect(await budgets(partner)).toEqual({ "jedlo ": [105, 100], Hobby: [95, 100] });
});

it("with the household switched off only own spending counts", async () => {
  await db.update(users).set({ householdEnabled: false }).where(eq(users.id, me.id));
  expect(await budgets(me)).toEqual({});
  await db.update(users).set({ householdEnabled: true }).where(eq(users.id, me.id));
});

it("a member who stopped sharing their copy is not counted", async () => {
  const theirs = and(eq(categories.userId, partner.id), eq(categories.name, "jedlo "));
  await db.update(categories).set({ shared: false }).where(theirs);
  expect(await budgets(me)).toEqual({}); // own 30 of 100
  await db.update(categories).set({ shared: true }).where(theirs);
});

it("a dismissed warning is hidden only until the month ends", async () => {
  const [hobby] = await db.select({ id: categories.id }).from(categories).where(and(eq(categories.userId, partner.id), eq(categories.name, "Hobby")));
  await db.insert(transactions).values({ userId: partner.id, createdBy: partner.id, categoryId: hobby.id, type: "expense", amount: "99", date: "2026-12-02", isFixed: false, description: "x" });
  // An old key without a month (dismissed before this rule) hides nothing
  await db.insert(notificationsDismissed).values({ userId: partner.id, notificationKey: `budget-${hobby.id}` });
  expect(await budgets(partner)).toHaveProperty("Hobby");
  await db.insert(notificationsDismissed).values({ userId: partner.id, notificationKey: `budget-${hobby.id}-2026-11` });
  expect(await budgets(partner)).not.toHaveProperty("Hobby");
  expect(await budgets(partner, "2026-12-03")).toMatchObject({ Hobby: [99, 100] });
});
