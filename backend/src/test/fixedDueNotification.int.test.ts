// Dismissing the bell's notice of a fixed payment hides that due date only; the
// next month's payment is announced again. Run with `npm run test:integration`
// (throw-away database, `npm run db:setup`).
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users, notificationsDismissed, transactions } from "../db/schema";
import { signAccessToken } from "../lib/tokens";
import { authenticateToken } from "../middleware/authenticate";
import { getFeed } from "../controllers/notifications.controller";

const app = express();
app.get("/feed", authenticateToken, getFeed);
let server: ReturnType<typeof app.listen>;
let base = "", userId = "", token = "", rent = "";

async function fixedIds(today: string) {
  const res = await fetch(`${base}/feed?today=${today}`, { headers: { authorization: `Bearer ${token}` } });
  const { data } = (await res.json()) as { data: { id: string; kind: string }[] };
  return data.filter((i) => i.kind === "fixedDue").map((i) => i.id);
}
const dismiss = (key: string) => db.insert(notificationsDismissed).values({ userId, notificationKey: key });

beforeAll(async () => {
  const email = `fixed-${Date.now().toString(36)}@bell.test`;
  [{ id: userId }] = await db.insert(users).values({ email, name: "F", emailVerified: true, passwordHash: "x" }).returning({ id: users.id });
  token = signAccessToken({ userId, email });
  [{ id: rent }] = await db.insert(transactions).values({ userId, createdBy: userId, type: "expense", amount: "300", date: "2026-10-03", isFixed: true, description: JSON.stringify({ l: "Nájom", n: "", d: 3 }) }).returning({ id: transactions.id });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  if (userId) await db.delete(users).where(eq(users.id, userId));
});

it("one due date keeps one id across the turn of the year", async () => {
  expect(await fixedIds("2026-12-30")).toEqual([`fixed-${rent}-2027-01`]);
  expect(await fixedIds("2027-01-02")).toEqual([`fixed-${rent}-2027-01`]);
});

it("dismissing hides that payment only", async () => {
  await dismiss(`fixed-${rent}`); // an old key without a month hides nothing
  expect(await fixedIds("2026-12-01")).toEqual([`fixed-${rent}-2026-12`]);
  await dismiss(`fixed-${rent}-2026-12`);
  expect(await fixedIds("2026-12-02")).toEqual([]);
  expect(await fixedIds("2026-12-30")).toEqual([`fixed-${rent}-2027-01`]);
});
