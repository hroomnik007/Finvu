// Helpers shared by the auth, PIN and session controllers: e-mail matching,
// the public user shape, sessions and tokens, PIN device binding.
import { randomBytes, randomUUID } from "crypto";
import { lookupLocation } from "../lib/geoip";
import { isIP } from "net";
import { Request, Response } from "express";
import bcrypt from "bcrypt";
import { eq, and, gt, isNull, sql, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { LEGACY_PIN_LENGTH } from "../lib/pinFormat";
import { users, refreshTokens, userSessions, pinDeviceTokens } from "../db/schema";
import { env } from "../config/env";
import {
  signAccessToken,
  signRefreshToken,
  hashToken,
  refreshTokenExpiry,
  REFRESH_COOKIE,
  REFRESH_COOKIE_OPTIONS,
  PIN_DEVICE_COOKIE,
  PIN_DEVICE_COOKIE_OPTIONS,
  clearCookieOptions,
  generatePinDeviceToken,
  pinDeviceTokenExpiry,
} from "../lib/tokens";
// Emails are stored and matched lower-case. Legacy rows may still be mixed-case,
// so lookups go through byEmail() (case-insensitive) instead of plain equality.
export const emailSchema = z.string().trim().toLowerCase().email();

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function byEmail(email: string) {
  return sql`lower(${users.email}) = ${email}`;
}

// A real bcrypt hash with the same cost as user passwords, compared against
// when there is no account (or no password) so login takes the same time.
let dummyHash: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= bcrypt.hash(randomBytes(16).toString("hex"), env.BCRYPT_ROUNDS);
  return dummyHash;
}

export function userPublic(u: {
  id: string; email: string; name: string; avatarUrl?: string | null; role?: string;
  weeklyEmailEnabled?: boolean; monthlyEmailEnabled?: boolean; monthlyEmailScope?: string; monthlyEmailHour?: number; onboardingComplete?: boolean;
  currentStreak?: number; longestStreak?: number; badges?: string[];
  defaultPage?: string | null; currencyFormat?: string | null;
  householdId?: number | null; householdEnabled?: boolean | null;
  savingsEnabled?: boolean | null;
  theme?: string | null;
  language?: string | null;
  trackingStartDate?: string | null;
  openingBalance?: string | null;
  onboardingBannerDismissed?: boolean | null;
  pinHash?: string | null;
  pinLength?: number | null;
  passwordHash?: string | null;
  googleId?: string | null;
  autoLockMinutes?: number | null;
  country?: string | null;
}) {
  return {
    id: u.id, email: u.email, name: u.name, avatarUrl: u.avatarUrl ?? null,
    role: u.role ?? 'user', weeklyEmailEnabled: u.weeklyEmailEnabled ?? false,
    monthlyEmailEnabled: u.monthlyEmailEnabled ?? false,
    monthlyEmailScope: u.monthlyEmailScope ?? 'personal',
    monthlyEmailHour: u.monthlyEmailHour ?? 9,
    onboardingComplete: u.onboardingComplete ?? false,
    currentStreak: u.currentStreak ?? 0, longestStreak: u.longestStreak ?? 0,
    badges: u.badges ?? [],
    defaultPage: u.defaultPage ?? 'dashboard',
    currencyFormat: u.currencyFormat ?? 'sk',
    household_id: u.householdId ?? null,
    household_enabled: u.householdEnabled ?? false,
    savings_enabled: u.savingsEnabled ?? false,
    theme: u.theme ?? null,
    language: u.language ?? null,
    tracking_start_date: u.trackingStartDate ?? null,
    opening_balance: Number(u.openingBalance ?? 0) || 0,
    onboarding_banner_dismissed: u.onboardingBannerDismissed ?? false,
    has_pin: !!u.pinHash,
    pin_length: u.pinHash ? u.pinLength ?? LEGACY_PIN_LENGTH : null,
    // Lets the frontend decide whether changing/removing a PIN should ask for
    // the current password or the current PIN as the re-auth factor.
    has_password: !!u.passwordHash,
    // Whether "confirm with Google" can be offered (e.g. before deleting the account).
    has_google: !!u.googleId,
    auto_lock_minutes: u.autoLockMinutes ?? null,
    country: u.country ?? null,
  };
}

// PIN device-binding helpers — shared by pinLogin/updatePin/removePin.

export async function issuePinDeviceToken(res: Response, userId: string, req: Request): Promise<void> {
  const token = generatePinDeviceToken();
  const tokenHash = await hashToken(token);
  const label = (req.headers['user-agent'] as string | undefined)?.slice(0, 255) ?? null;
  await db.insert(pinDeviceTokens).values({ userId, tokenHash, label, expiresAt: pinDeviceTokenExpiry() });
  res.cookie(PIN_DEVICE_COOKIE, token, PIN_DEVICE_COOKIE_OPTIONS);
}

export async function revokePinDeviceTokens(res: Response, userId: string): Promise<void> {
  await db.delete(pinDeviceTokens).where(eq(pinDeviceTokens.userId, userId));
  res.clearCookie(PIN_DEVICE_COOKIE, clearCookieOptions(PIN_DEVICE_COOKIE_OPTIONS));
}

// Verifies the pinDevice cookie against stored (hashed) tokens for this user
// and, on a match, slides the token's expiry forward another 90 days — both
// in the DB and by re-issuing the cookie — so a device in regular use never
// silently falls out of the binding.
export async function verifyAndSlidePinDeviceToken(res: Response, userId: string, req: Request): Promise<boolean> {
  const token: string | undefined = req.cookies?.[PIN_DEVICE_COOKIE];
  if (!token) return false;

  const tokenHash = await hashToken(token);
  const [matched] = await db
    .select()
    .from(pinDeviceTokens)
    .where(and(
      eq(pinDeviceTokens.userId, userId),
      eq(pinDeviceTokens.tokenHash, tokenHash),
      gt(pinDeviceTokens.expiresAt, new Date()),
    ))
    .limit(1);
  if (!matched) return false;

  const now = new Date();
  await db.update(pinDeviceTokens)
    .set({ lastUsedAt: now, expiresAt: pinDeviceTokenExpiry() })
    .where(eq(pinDeviceTokens.id, matched.id));
  res.cookie(PIN_DEVICE_COOKIE, token, PIN_DEVICE_COOKIE_OPTIONS);
  return true;
}

// Whether this browser is signed in to this account right now: a live (not
// rotated, not expired) refresh token of the same user. Read-only, no rotation.
export async function hasLiveSession(userId: string, req: Request): Promise<boolean> {
  const token: string | undefined = req.cookies?.[REFRESH_COOKIE];
  if (!token) return false;
  const [row] = await db
    .select({ id: refreshTokens.id })
    .from(refreshTokens)
    .where(and(
      eq(refreshTokens.userId, userId),
      eq(refreshTokens.tokenHash, await hashToken(token)),
      isNull(refreshTokens.revokedAt),
      gt(refreshTokens.expiresAt, new Date()),
    ))
    .limit(1);
  return !!row;
}

export function parseUA(ua: string): { deviceName: string; browser: string } {
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua)
  let browser = 'Unknown'
  if (/Chrome\/(\d+)/i.test(ua) && !/Chromium|OPR|Edg/i.test(ua)) {
    browser = `Chrome ${ua.match(/Chrome\/(\d+)/)?.[1] ?? ''}`
  } else if (/Firefox\/(\d+)/i.test(ua)) {
    browser = `Firefox ${ua.match(/Firefox\/(\d+)/)?.[1] ?? ''}`
  } else if (/Edg\/(\d+)/i.test(ua)) {
    browser = `Edge ${ua.match(/Edg\/(\d+)/)?.[1] ?? ''}`
  } else if (/OPR\/(\d+)/i.test(ua)) {
    browser = `Opera ${ua.match(/OPR\/(\d+)/)?.[1] ?? ''}`
  } else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) {
    browser = 'Safari'
  }
  let deviceName = 'Desktop'
  if (/iPhone/i.test(ua)) deviceName = 'iPhone'
  else if (/iPad/i.test(ua)) deviceName = 'iPad'
  else if (/Android/i.test(ua)) deviceName = isMobile ? 'Android Phone' : 'Android Tablet'
  else if (/Mac/i.test(ua)) deviceName = 'Mac'
  else if (/Windows/i.test(ua)) deviceName = 'Windows PC'
  else if (/Linux/i.test(ua)) deviceName = 'Linux'
  return { deviceName, browser }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function createSession(userId: string, req: Request, writer: typeof db | Tx = db): Promise<string> {
  const ua = (req.headers['user-agent'] as string | undefined) ?? ''
  // req.ip honours "trust proxy" (the address nginx saw); the first
  // X-Forwarded-For entry is client-controlled and must not be used.
  const rawIp = req.ip ?? ''
  const { deviceName, browser } = parseUA(ua)

  if (deviceName && browser) {
    const existing = await writer.select({ id: userSessions.id })
      .from(userSessions)
      .where(and(eq(userSessions.userId, userId), eq(userSessions.deviceName, deviceName), eq(userSessions.browser, browser)))
      .limit(1)
    if (existing.length > 0) {
      await writer.update(userSessions).set({ lastActive: new Date() }).where(eq(userSessions.id, existing[0].id))
      return existing[0].id
    }
  }

  const [session] = await writer.insert(userSessions).values({
    userId,
    deviceName,
    browser,
    ip: rawIp,
    location: null,
  }).returning({ id: userSessions.id })

  // Non-blocking location lookup
  if (isIP(rawIp) && rawIp !== '::1' && rawIp !== '127.0.0.1') {
    lookupLocation(rawIp).then((loc) => {
      if (loc) db.update(userSessions).set({ location: loc }).where(eq(userSessions.id, session.id)).catch(() => {})
    })
  }

  return session.id
}

/** The credential a sign-in was checked against: the stored hash as it was read then. */
export type CheckedCredential = { passwordHash: string } | { pinHash: string };

// Null when the account was deactivated or `checked` changed since it was read: a
// sign-in with the old password may still be comparing it while a reset or change
// ends all sessions, and must not leave a new one behind (security audit run-2,
// finding 5). Those flows update the user and delete the tokens in one transaction,
// so with the row locked here either they see the new token or this sees their change.
export async function issueTokens(
  res: Response, userId: string, email: string, req?: Request, checked?: CheckedCredential,
): Promise<{ accessToken: string; sessionId: string } | null> {
  const accessToken = signAccessToken({ userId, email });
  const refreshToken = signRefreshToken({ userId, email });
  const tokenHash = await hashToken(refreshToken);

  const sessionId = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ passwordHash: users.passwordHash, pinHash: users.pinHash, isDeactivated: users.isDeactivated })
      .from(users).where(eq(users.id, userId)).for("no key update");
    if (!current || current.isDeactivated) return null;
    if (checked && ("passwordHash" in checked ? current.passwordHash !== checked.passwordHash : current.pinHash !== checked.pinHash)) return null;

    const id = req ? await createSession(userId, req, tx) : randomUUID();
    await tx.insert(refreshTokens).values({
      userId, tokenHash, expiresAt: refreshTokenExpiry(),
      // Only a real session row can be referenced (see refresh_tokens.session_id)
      ...(req ? { sessionId: id } : {}),
    });
    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
    return id;
  });
  if (!sessionId) return null;
  res.cookie(REFRESH_COOKIE, refreshToken, REFRESH_COOKIE_OPTIONS);
  return { accessToken, sessionId };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
