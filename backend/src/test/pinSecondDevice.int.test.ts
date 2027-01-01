// A PIN set on one device works on every other device signed in to the account.
// Against a real Postgres; run with `npm run test:integration`.
import bcrypt from "bcrypt";
import cookieParser from "cookie-parser";
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { pinDeviceTokens, refreshTokens, users } from "../db/schema";
import { pinLogin } from "../controllers/pin.controller";
import { hashToken, refreshTokenExpiry, signRefreshToken } from "../lib/tokens";

vi.hoisted(() => { process.env.BCRYPT_ROUNDS = "4"; });

const app = express();
app.use(express.json());
app.use(cookieParser());
app.post("/pin-login", pinLogin);

const run = Date.now().toString(36);
let base = "";
let server: ReturnType<typeof app.listen>;
let n = 0;
const made: string[] = [];
type U = { id: string; email: string };
let owner: U;

async function makeUser(): Promise<U> {
  const email = `pin${n++}-${run}@pin.test`;
  const [u] = await db.insert(users).values({ email, name: "P", emailVerified: true, pinHash: bcrypt.hashSync("1234", 4) }).returning({ id: users.id });
  made.push(u.id);
  return { id: u.id, email };
}
async function session(u: U, more: Partial<typeof refreshTokens.$inferInsert> = {}): Promise<string> {
  const token = signRefreshToken({ userId: u.id, email: u.email });
  await db.insert(refreshTokens).values({ userId: u.id, tokenHash: await hashToken(token), expiresAt: refreshTokenExpiry(), ...more });
  return `refreshToken=${token}`;
}
async function unlock(pin: string, cookie = "") {
  const res = await fetch(`${base}/pin-login`, {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ email: owner.email, pin }),
  });
  const device = res.headers.getSetCookie().find(c => c.startsWith("pinDevice="))?.split(";")[0];
  return { status: res.status, device };
}
const devices = () => db.$count(pinDeviceTokens, eq(pinDeviceTokens.userId, owner.id));

beforeAll(async () => {
  await new Promise<void>(resolve => { server = app.listen(0, () => resolve()) });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(async () => { owner = await makeUser(); });
afterAll(async () => {
  server?.close();
  await db.delete(users).where(inArray(users.id, made));
});

describe("PIN on a second device", () => {
  it("works while signed in, and from then on by the device alone", async () => {
    const first = await unlock("1234", await session(owner));
    expect(first.status).toBe(200);
    expect(first.device).toBeTruthy();
    expect(await devices()).toBe(1);
    expect((await unlock("1234", first.device)).status).toBe(200);
    expect(await devices()).toBe(1);
  });

  it("a wrong PIN binds nothing and counts towards the lock", async () => {
    const cookie = await session(owner);
    for (let i = 0; i < 5; i++) expect(await unlock("0000", cookie)).toEqual({ status: 401, device: undefined });
    expect((await unlock("1234", cookie)).status).toBe(429);
    expect(await devices()).toBe(0);
  });

  it("is refused without a live session of this account", async () => {
    const cookies = [
      "",
      "refreshToken=nonsense",
      await session(await makeUser()),
      await session(owner, { revokedAt: new Date() }),
      await session(owner, { expiresAt: new Date(Date.now() - 1000) }),
    ];
    for (const cookie of cookies) expect(await unlock("1234", cookie)).toEqual({ status: 401, device: undefined });
    expect(await devices()).toBe(0);
  });
});
