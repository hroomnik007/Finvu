// E-mail verification needs the link AND the password from registration, against
// a real Postgres. Run with `npm run test:integration`.
import bcrypt from "bcrypt";
import cookieParser from "cookie-parser";
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray, like } from "drizzle-orm";
import { db } from "../db";
import { loginLockouts, users } from "../db/schema";
import { hashToken } from "../lib/tokens";
import { passwordKey } from "../lib/loginLockout";
import { MAX_FAILURES } from "../lib/lockoutPolicy";
import { errorHandler } from "../middleware/errorHandler";

vi.mock("../lib/geoip", () => ({ lookupLocation: async () => null, formatLocation: () => null }));
const { default: authRouter } = await import("../routes/auth");

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", authRouter);
app.use(errorHandler);

const run = Date.now().toString(36);
const emails: string[] = [];
let base = "";
let server: ReturnType<typeof app.listen>;

async function pending(name: string, expires = new Date(Date.now() + 3_600_000)) {
  const email = `${name}-${run}@verify.test`, token = `tok-${name}-${run}`;
  emails.push(email);
  await db.insert(users).values({ email, name, passwordHash: await bcrypt.hash("Password123", 4), verificationToken: await hashToken(token), verificationExpiresAt: expires });
  return { email, token, verified: async () => (await db.select({ v: users.emailVerified }).from(users).where(eq(users.email, email)))[0].v };
}
const verify = async (body: unknown) => {
  const r = await fetch(`${base}/api/auth/verify-email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as { code?: string; accessToken?: string; user?: { email: string } }, cookies: r.headers.getSetCookie() };
};

beforeAll(async () => {
  await new Promise<void>(resolve => { server = app.listen(0, () => resolve()) });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server?.close();
  await db.delete(loginLockouts).where(inArray(loginLockouts.key, emails.map(e => passwordKey(e))));
  await db.delete(users).where(like(users.email, `%-${run}@verify.test`));
});

describe("POST /api/auth/verify-email", () => {
  it("opening the link alone verifies nothing", async () => {
    const u = await pending("link");
    expect((await fetch(`${base}/api/auth/verify-email?token=${u.token}`)).status).toBe(404);
    expect((await verify({ token: u.token })).status).toBe(400);
    const wrong = await verify({ token: u.token, password: "not-the-one" });
    expect([wrong.status, wrong.body.code]).toEqual([401, "WRONG_PASSWORD"]);
    expect(await u.verified()).toBe(false);
  });

  it("the right password verifies, signs in, and uses the link up", async () => {
    const u = await pending("ok");
    const r = await verify({ token: u.token, password: "Password123" });
    expect(r.status).toBe(200);
    expect(r.body.user?.email).toBe(u.email);
    expect(r.body.accessToken).toBeTruthy();
    expect(r.cookies.length).toBeGreaterThan(0);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|verificationToken/);
    expect(await u.verified()).toBe(true);
    expect((await verify({ token: u.token, password: "Password123" })).body.code).toBe("INVALID_VERIFICATION_LINK");
  });

  it("refuses an expired link", async () => {
    const u = await pending("old", new Date(Date.now() - 1000));
    expect((await verify({ token: u.token, password: "Password123" })).body.code).toBe("INVALID_VERIFICATION_LINK");
  });

  it("locks after too many wrong passwords", async () => {
    const u = await pending("lock");
    for (let i = 0; i < MAX_FAILURES; i++) expect((await verify({ token: u.token, password: "nope" })).status).toBe(401);
    expect((await verify({ token: u.token, password: "Password123" })).status).toBe(429);
    expect(await u.verified()).toBe(false);
  });
});
