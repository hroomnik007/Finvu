// Shared savings goal (N4) against a real Postgres: only a household member can
// be invited, accepting turns the member's Sporenie on and opens the goal to
// them (list, deposits), only the owner edits it, leaving closes it again.
// Run with `npm run test:integration`.
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { users, households, householdMembers, savingsGoals } from "../db/schema";
import { signAccessToken } from "../lib/tokens";
import { errorHandler } from "../middleware/errorHandler";
import savingsRouter from "../routes/savings";
import notificationsRouter from "../routes/notifications";

const app = express();
app.use(express.json());
app.use("/api/savings", savingsRouter);
app.use("/api/notifications", notificationsRouter);
app.use(errorHandler);

const run = Date.now().toString(36);
let base = "";
let server: ReturnType<typeof app.listen>;
type U = { id: string; token: string };
let owner: U, partner: U, stranger: U;
let goalId = "";

async function makeUser(name: string): Promise<U> {
  const email = `${name}-${run}@shared-savings.test`;
  const [u] = await db.insert(users).values({ email, name, emailVerified: true }).returning({ id: users.id });
  return { id: u.id, token: signAccessToken({ userId: u.id, email }) };
}

const call = async (u: U, method: string, path: string, body?: unknown) => {
  const res = await fetch(`${base}/api/savings${path}`, {
    method,
    headers: { Authorization: `Bearer ${u.token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

beforeAll(async () => {
  owner = await makeUser("owner");
  partner = await makeUser("partner");
  stranger = await makeUser("stranger");
  const [h] = await db.insert(households).values({ name: "Home", inviteCode: `G${run}`.slice(0, 20), createdBy: owner.id }).returning({ id: households.id });
  for (const m of [owner.id, partner.id]) {
    await db.insert(householdMembers).values({ householdId: h.id, userId: m });
    await db.update(users).set({ householdId: h.id, householdEnabled: true }).where(eq(users.id, m));
  }
  const [g] = await db.insert(savingsGoals).values({ userId: owner.id, name: "Dovolenka", targetAmount: "2400" }).returning({ id: savingsGoals.id });
  goalId = g.id;
  await new Promise<void>(resolve => { server = app.listen(0, () => resolve()) });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server?.close();
  const ids = [owner, partner, stranger].filter(Boolean).map(u => u.id);
  await db.update(users).set({ householdId: null }).where(inArray(users.id, ids));
  await db.delete(households).where(inArray(households.createdBy, ids));
  await db.delete(users).where(inArray(users.id, ids));
});

describe("shared savings goal", () => {
  it("invites only a member of the owner's household, and only by the owner", async () => {
    expect((await call(owner, "POST", `/${goalId}/members`, { userId: stranger.id })).body.code).toBe("GOAL_INVITE_NOT_IN_HOUSEHOLD");
    expect((await call(partner, "POST", `/${goalId}/members`, { userId: partner.id })).status).toBe(403);
    expect((await call(owner, "POST", `/${goalId}/members`, { userId: partner.id })).status).toBe(201);
    expect((await call(owner, "POST", `/${goalId}/members`, { userId: partner.id })).body.code).toBe("GOAL_INVITE_EXISTS");
  });

  it("keeps the goal closed until the invitation is accepted", async () => {
    const invites = await call(partner, "GET", "/invites");
    expect(invites.body.data.map((i: { goalId: string; fromName: string }) => [i.goalId, i.fromName])).toEqual([[goalId, "owner"]]);
    expect((await call(partner, "GET", "/")).body.data).toEqual([]);
    expect((await call(partner, "POST", `/${goalId}/deposits`, { amount: 10 })).status).toBe(403);
    expect((await call(stranger, "POST", `/${goalId}/accept`)).status).toBe(404);
  });

  it("puts the invitation first in the partner's notifications", async () => {
    const res = await fetch(`${base}/api/notifications/feed?today=2026-12-09`, { headers: { Authorization: `Bearer ${partner.token}` } });
    const feed = (await res.json()) as { data: { kind: string; goalId?: string; goalName?: string; fromName?: string }[] };
    expect(feed.data[0]).toMatchObject({ kind: "savingsInvite", goalId, goalName: "Dovolenka", fromName: "owner" });
  });

  it("accepting turns Sporenie on and lets the member see the goal and deposit", async () => {
    expect((await call(partner, "POST", `/${goalId}/accept`)).status).toBe(200);
    const [p] = await db.select({ savingsEnabled: users.savingsEnabled }).from(users).where(eq(users.id, partner.id));
    expect(p.savingsEnabled).toBe(true);
    expect((await call(partner, "POST", `/${goalId}/deposits`, { amount: 150 })).status).toBe(201);
    expect((await call(owner, "POST", `/${goalId}/deposits`, { amount: 100 })).status).toBe(201);

    const list = await call(partner, "GET", "/");
    expect(list.body.data).toHaveLength(1);
    const goal = list.body.data[0];
    expect(goal).toMatchObject({ id: goalId, role: "member", savedAmount: 250, owner: { userId: owner.id } });
    expect(goal.members).toEqual([expect.objectContaining({ userId: partner.id, status: "accepted" })]);
    expect(Object.fromEntries(goal.contributions.map((c: { userId: string; amount: number }) => [c.userId, c.amount])))
      .toEqual({ [owner.id]: 100, [partner.id]: 150 });
    expect((await call(owner, "GET", "/")).body.data[0].role).toBe("owner");
    const deposits = await call(partner, "GET", `/${goalId}/deposits`);
    expect(deposits.body.data.map((d: { userId: string }) => d.userId).sort()).toEqual([owner.id, partner.id].sort());
  });

  it("lets only the owner edit, pause or delete", async () => {
    expect((await call(partner, "PATCH", `/${goalId}`, { name: "Moje" })).status).toBe(403);
    expect((await call(partner, "PATCH", `/${goalId}/pause`)).status).toBe(403);
    expect((await call(partner, "PATCH", `/${goalId}/archive`)).status).toBe(403);
    expect((await call(partner, "DELETE", `/${goalId}`)).status).toBe(403);
    expect((await call(partner, "DELETE", `/${goalId}/members/${owner.id}`)).status).toBe(403);
  });

  it("the owner archives a goal and takes it back, the money stays in it", async () => {
    const archived = await call(owner, "PATCH", `/${goalId}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body.data).toMatchObject({ savedAmount: 250, archivedAt: expect.any(String) });
    expect((await call(owner, "GET", "/")).body.data[0].archivedAt).toEqual(expect.any(String));
    const feed = await fetch(`${base}/api/notifications/feed`, { headers: { Authorization: `Bearer ${owner.token}` } });
    expect(JSON.stringify(await feed.json())).not.toContain('"kind":"savings"');
    expect((await call(owner, "PATCH", `/${goalId}/unarchive`)).body.data.archivedAt).toBeNull();
  });

  it("a member who leaves loses access; the deposits stay in the goal", async () => {
    expect((await call(partner, "DELETE", `/${goalId}/members/${partner.id}`)).status).toBe(200);
    expect((await call(partner, "GET", "/")).body.data).toEqual([]);
    expect((await call(partner, "GET", `/${goalId}/deposits`)).status).toBe(403);
    expect((await call(owner, "GET", "/")).body.data[0].savedAmount).toBe(250);
  });

  it("the owner can remove a member who accepted", async () => {
    expect((await call(owner, "POST", `/${goalId}/members`, { userId: partner.id })).status).toBe(201);
    expect((await call(partner, "POST", `/${goalId}/accept`)).status).toBe(200);
    expect((await call(partner, "GET", "/")).body.data).toHaveLength(1);
    expect((await call(owner, "DELETE", `/${goalId}/members/${partner.id}`)).status).toBe(200);
    expect((await call(partner, "GET", "/")).body.data).toEqual([]);
  });

  it("a declined invitation is gone", async () => {
    expect((await call(owner, "POST", `/${goalId}/members`, { userId: partner.id })).status).toBe(201);
    expect((await call(partner, "POST", `/${goalId}/decline`)).status).toBe(200);
    expect((await call(partner, "GET", "/invites")).body.data).toEqual([]);
    expect((await call(partner, "POST", `/${goalId}/accept`)).body.code).toBe("GOAL_INVITE_NOT_FOUND");
  });
});
