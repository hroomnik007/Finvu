// Profile name, country and default page saved through PATCH /api/auth/settings, against a
// real Postgres. Run with `npm run test:integration` (needs DATABASE_URL pointing
// at a throw-away database built by `npm run db:setup`).
import express from "express";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
import { signAccessToken } from "../lib/tokens";
import { errorHandler } from "../middleware/errorHandler";
import authRouter from "../routes/auth";

const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);
app.use(errorHandler);

const run = Date.now().toString(36);
let userId = "";
let token = "";
let base = "";
let server: ReturnType<typeof app.listen>;

async function patch(body: unknown) {
  const res = await fetch(`${base}/api/auth/settings`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as { code?: string } };
}
const stored = async () => (await db.select({ name: users.name, defaultPage: users.defaultPage, country: users.country }).from(users).where(eq(users.id, userId)))[0];

beforeAll(async () => {
  const email = `profile-${run}@settings.test`;
  const [u] = await db.insert(users).values({ email, name: "Before", emailVerified: true, passwordHash: "x" }).returning({ id: users.id });
  userId = u.id;
  token = signAccessToken({ userId, email });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  if (userId) await db.delete(users).where(eq(users.id, userId));
});

describe("profile through settings", () => {
  it("saves a trimmed name", async () => {
    expect((await patch({ name: "  Peter  " })).status).toBe(200);
    expect((await stored()).name).toBe("Peter");
  });

  it("refuses a name that is too short or too long, and keeps the old one", async () => {
    for (const name of [" a ", "x".repeat(101)]) {
      const res = await patch({ name });
      expect(res.status).toBe(400);
      expect(res.json.code).toBe("INVALID_NAME");
    }
    expect((await stored()).name).toBe("Peter");
  });

  it("stores the country from the list and ignores anything else", async () => {
    expect((await stored()).country).toBeNull();
    expect((await patch({ country: "CZ" })).status).toBe(200);
    expect((await stored()).country).toBe("CZ");
    expect((await patch({ country: "DE" })).status).toBe(200);
    expect((await stored()).country).toBe("CZ");
  });

  it("accepts Sporenie as the default page", async () => {
    expect((await patch({ defaultPage: "savings" })).status).toBe(200);
    expect((await stored()).defaultPage).toBe("savings");
  });
});
