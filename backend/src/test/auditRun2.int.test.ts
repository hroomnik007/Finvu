// Security audit run-2 (2026-12-25): each finding's attack must stay closed.
// Against a real Postgres; run with `npm run test:integration`.
import bcrypt from "bcrypt";
import cookieParser from "cookie-parser";
import express, { type Response } from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { categories, householdMembers, households, passwordResetTokens, refreshTokens, savingsGoals, transactions, users } from "../db/schema";
import { issueTokens } from "../controllers/authShared";
import { changePassword, login, resetPassword } from "../controllers/auth.controller";
import { updatePin } from "../controllers/pin.controller";
import { buildMidMonth } from "../jobs/midMonthReport";
import { buildSummary } from "../jobs/monthlyReport";
import { MAX_HOUSEHOLD_MEMBERS } from "../lib/accountLimits";
import { hashToken, signAccessToken } from "../lib/tokens";
import { authenticateToken } from "../middleware/authenticate";
import { errorHandler } from "../middleware/errorHandler";
import categoriesRouter from "../routes/categories";
import householdsRouter from "../routes/households";
import savingsRouter from "../routes/savings";

vi.hoisted(() => { process.env.BCRYPT_ROUNDS = "6"; });

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/categories", categoriesRouter);
app.use("/api/households", authenticateToken, householdsRouter);
app.use("/api/savings", savingsRouter);
app.post("/reset", resetPassword);
app.post("/login", login);
app.post("/password", authenticateToken, changePassword);
app.post("/pin", authenticateToken, updatePin);
app.use(errorHandler);

const run = Date.now().toString(36);
type U = { id: string; email: string; token: string };
let base = "";
let server: ReturnType<typeof app.listen>;
const made: string[] = [];

async function makeUser(name: string, more: Partial<typeof users.$inferInsert> = {}): Promise<U> {
  const email = `${name}-${run}@run2.test`;
  const [u] = await db.insert(users).values({ email, name, emailVerified: true, ...more }).returning({ id: users.id });
  made.push(u.id);
  return { id: u.id, email, token: signAccessToken({ userId: u.id, email }) };
}
const call = async (u: U | null, method: string, path: string, body?: unknown) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(u ? { Authorization: `Bearer ${u.token}` } : {}), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: JSON.parse((await res.text()) || "null") };
};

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

describe("households", () => {
  let owner: U, member: U, household: { id: number; invite_code: string };

  beforeAll(async () => {
    owner = await makeUser("owner");
    member = await makeUser("member");
    household = (await call(owner, "POST", "/api/households", { name: "H" })).body;
    expect((await call(member, "POST", "/api/households/join", { invite_code: household.invite_code })).status).toBe(200);
  });

  it("several deletes of one deposit lower the goal once", async () => {
    const goal = (await call(owner, "POST", "/api/savings", { name: "G", targetAmount: 1000 })).body.data.id as string;
    await call(owner, "POST", `/api/savings/${goal}/deposits`, { amount: 300 });
    await call(owner, "POST", `/api/savings/${goal}/deposits`, { amount: 50 });
    const list = (await call(owner, "GET", `/api/savings/${goal}/deposits`)).body.data as { id: string; amount: number }[];
    const id = list.find(d => Number(d.amount) === 50)!.id;
    const statuses = (await Promise.all(Array.from({ length: 8 }, () => call(owner, "DELETE", `/api/savings/${goal}/deposits/${id}`)))).map(r => r.status);
    expect(statuses.filter(s => s === 200)).toHaveLength(1);
    expect(statuses.filter(s => s === 404)).toHaveLength(7);
    const [g] = await db.select().from(savingsGoals).where(eq(savingsGoals.id, goal));
    expect(Number(g.savedAmount)).toBe(300);
  });

  it("the family e-mail has the recipient's own goals and the accepted ones only", async () => {
    await call(owner, "POST", "/api/savings", { name: "Súkromný", targetAmount: 10 });
    const shared = (await call(owner, "POST", "/api/savings", { name: "Spoločný", targetAmount: 10 })).body.data.id as string;
    await call(member, "POST", "/api/savings", { name: "Môj", targetAmount: 10 });
    await call(owner, "POST", `/api/savings/${shared}/members`, { userId: member.id });
    const goals = async (monthlyEmailScope: string) =>
      (await buildSummary({ id: member.id, monthlyEmailScope }, 2026, 12, new Date(2026, 11, 31))).goals.map(g => `${g.name}/${g.owner ?? ""}`).sort();
    expect(await goals("family")).toEqual(["Môj/member"]);
    expect((await call(member, "POST", `/api/savings/${shared}/accept`)).status).toBe(200);
    expect(await goals("family")).toEqual(["Môj/member", "Spoločný/owner"]);
    expect(await goals("personal")).toEqual(["Môj/"]);
  });

  it("the family e-mail adds up both members' copies of a category and charts six months", async () => {
    const now = new Date();
    const [y, m] = [now.getFullYear(), now.getMonth() + 1];
    const date = `${y}-${String(m).padStart(2, "0")}-01`;
    for (const [u, amount] of [[owner, "60"], [member, "50"]] as const) {
      const [cat] = await db.insert(categories).values({ userId: u.id, name: "Mailová", type: "expense" }).returning();
      await db.insert(transactions).values({ userId: u.id, type: "expense", amount, categoryId: cat.id, date });
    }
    const family = await buildSummary({ id: member.id, monthlyEmailScope: "family" }, y, m, now);
    expect(family.top.find((c) => c.name === "Mailová")).toEqual({ name: "Mailová", amount: 110, prev: 0 });
    expect(family.series).toHaveLength(6);
    expect(family.series[5]).toMatchObject({ month: m, expense: 110 });
    const personal = await buildSummary({ id: member.id, monthlyEmailScope: "personal" }, y, m, now);
    expect(personal.series[5].expense).toBe(50);

    // The mid-month e-mail: own money, but a shared limit takes the family's spending
    await db.update(categories).set({ shared: true, budgetLimit: "100" }).where(and(inArray(categories.userId, [owner.id, member.id]), eq(categories.name, "Mailová")));
    const half = await buildMidMonth(member.id, y, m);
    expect(half.expense).toBe(50);
    expect(half.limits).toMatchObject([{ name: "Mailová", limit: 100, spent: 110 }]);
  });

  it("refuses icons named like an inherited key", async () => {
    const icon = "constructor";
    expect((await call(owner, "POST", "/api/categories", { name: "Zz", type: "expense", icon })).status).toBe(400);
    expect((await call(owner, "POST", "/api/savings", { name: "Zz", targetAmount: 1, icon })).status).toBe(400);
  });

  it("the old code does not let a member back in while they are being removed", async () => {
    // Joins with the old code queue up behind the removal
    const removal = call(owner, "DELETE", `/api/households/${household.id}/members/${member.id}`);
    const joins = await Promise.all(Array.from({ length: 6 }, async (_, i) => {
      await new Promise(r => setTimeout(r, i * 4));
      return (await call(member, "POST", "/api/households/join", { invite_code: household.invite_code })).status;
    }));
    const removed = await removal;
    expect(removed.status).toBe(200);
    expect(joins).not.toContain(200);
    expect(await db.$count(householdMembers, eq(householdMembers.userId, member.id))).toBe(0);
    const me = await call(member, "GET", "/api/households/me");
    expect([me.status, me.body.code]).toEqual([404, "NO_HOUSEHOLD"]);
    household.invite_code = removed.body.invite_code;
  });

  it("has a size limit that parallel joins can't pass", async () => {
    const now = await db.$count(householdMembers, eq(householdMembers.householdId, household.id));
    for (let i = now; i < MAX_HOUSEHOLD_MEMBERS - 1; i++) {
      const u = await makeUser(`filler${i}`, { householdId: household.id, householdEnabled: true });
      await db.insert(householdMembers).values({ householdId: household.id, userId: u.id });
    }
    const late = [await makeUser("late1"), await makeUser("late2")];
    const answers = await Promise.all(late.map(u => call(u, "POST", "/api/households/join", { invite_code: household.invite_code })));
    expect(answers.map(a => a.status).sort()).toEqual([200, 409]);
    expect(answers.find(a => a.status === 409)!.body.code).toBe("HOUSEHOLD_FULL");
    expect(await db.$count(householdMembers, eq(householdMembers.householdId, household.id))).toBe(MAX_HOUSEHOLD_MEMBERS);
  });
});

describe("requests that checked the old password", () => {
  const fakeRes = () => ({ cookie() { return this; } }) as unknown as Response;
  const oldHash = bcrypt.hashSync("old-password", 4);
  const sessions = (u: U) => db.$count(refreshTokens, eq(refreshTokens.userId, u.id));

  it("get no session once it is no longer the stored one", async () => {
    const u = await makeUser("stale", { passwordHash: oldHash });
    expect(await issueTokens(fakeRes(), u.id, u.email, undefined, { passwordHash: oldHash })).not.toBeNull();
    expect(await issueTokens(fakeRes(), u.id, u.email, undefined, { passwordHash: "another" })).toBeNull();
    expect(await issueTokens(fakeRes(), u.id, u.email, undefined, { pinHash: "another" })).toBeNull();
    await db.update(users).set({ isDeactivated: true }).where(eq(users.id, u.id));
    expect(await issueTokens(fakeRes(), u.id, u.email)).toBeNull();
    expect(await sessions(u)).toBe(1);
  });

  it("leave nothing behind when they overlap a password reset", async () => {
    for (let round = 0; round < 8; round++) {
      const u = await makeUser(`reset${round}`, { passwordHash: oldHash });
      const link = `link-${run}-${round}`;
      await db.insert(passwordResetTokens).values({ userId: u.id, token: await hashToken(link), expiresAt: new Date(Date.now() + 60_000) });
      let done = false;
      const reset = call(null, "POST", "/reset", { token: link, newPassword: "new-password" }).finally(() => { done = true; });
      const signIns = Array.from({ length: 3 }, async () => {
        while (!done) await issueTokens(fakeRes(), u.id, u.email, undefined, { passwordHash: oldHash });
      });
      const others = [
        call(u, "POST", "/password", { currentPassword: "old-password", newPassword: "evil-password" }),
        call(u, "POST", "/pin", { pin: "123456", currentPassword: "old-password" }),
      ];
      expect((await reset).status).toBe(200);
      await Promise.all([...signIns, ...others]);
      expect(await sessions(u)).toBe(0);
      const [row] = await db.select({ hash: users.passwordHash }).from(users).where(and(eq(users.id, u.id), isNull(users.pinHash)));
      expect(row && await bcrypt.compare("new-password", row.hash!)).toBe(true);
    }
  }, 30_000);
});

describe("failed sign-in", () => {
  it("answers and counts the same for an unverified address, a wrong password and no account", async () => {
    const passwordHash = await bcrypt.hash("spravne-heslo", 6);
    const waiting = await makeUser("waiting", { passwordHash, emailVerified: false });
    const verified = await makeUser("verified", { passwordHash });
    const cases = [[waiting.email, "spravne-heslo"], [verified.email, "zle-heslo"], [`nikto-${run}@run2.test`, "zle-heslo"]];
    const answers = [];
    for (const [email, password] of cases) {
      const seen = [];
      for (let i = 0; i < 6; i++) seen.push(await call(null, "POST", "/login", { email, password }));
      answers.push(seen);
    }
    expect(answers[0][0]).toMatchObject({ status: 401, body: { code: "INVALID_CREDENTIALS" } });
    expect(answers[0][5].status).toBe(429);
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
  });
});
