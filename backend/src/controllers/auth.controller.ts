import { describeError } from "../lib/safeErrorLog";
import { randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { apiError } from "../lib/apiErrors";
import { localDateISO } from "../lib/localDate";
import { Request, Response } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import bcrypt from "bcrypt";
import { eq, and, gt, lt, sql, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { zodDetails } from "../lib/validation";
import { db } from "../db";
import {
  users,
  refreshTokens,
  categories,
  transactions,
  webauthnCredentials,
  households,
  passwordResetTokens,
} from "../db/schema";
import { env } from "../config/env";
import {
  signAccessToken,
  signRefreshToken,
  signAdminToken,
  verifyRefreshToken,
  hashToken,
  refreshTokenExpiry,
  REFRESH_COOKIE,
  REFRESH_COOKIE_OPTIONS,
  ADMIN_COOKIE,
  ADMIN_COOKIE_OPTIONS,
  ADMIN_CSRF_COOKIE,
  ADMIN_CSRF_COOKIE_OPTIONS,
  clearCookieOptions,
} from "../lib/tokens";
import {
  sendEmail,
  verificationEmailHtml,
  resetPasswordEmailHtml,
  resetPasswordEmailText,
  accountExistsEmailHtml,
} from "../lib/email";
import { claimMail, releaseMail, type MailKind } from "../lib/mailCooldown";
import { MIN_TRACKING_START } from "../lib/accountLimits";
import { DEFAULT_CATEGORIES } from "../lib/defaultCategories";
import { AuthRequest } from "../middleware/authenticate";
import { parseImageDataUrl, saveAvatarFile, deleteAvatarFiles } from "../lib/avatarStorage";
import { releaseOwnedHouseholds } from "../lib/household";
import {
  isLocked,
  recordFailure,
  reserveAttempt,
  clearFailures,
  passwordKey,
  pinKey,
  adminKey,
  LOCKED_RESPONSE,
} from "../lib/loginLockout";
import { authError } from "../lib/authErrors";
import { verifyGoogleAccessToken, FRESH_GOOGLE_TOKEN_MIN_EXPIRES_IN } from "../lib/googleToken";
import { checkGoogleReauth, verifyReauth } from "../lib/reauth";
import { isPin } from "../lib/pinFormat";
import { verifyPasskeyReauth } from "../lib/passkeyReauth";
import {
  normalizeEmail,
  byEmail,
  dummyPasswordHash,
  userPublic,
  issueTokens,
  emailSchema,
  revokePinDeviceTokens,
  verifyAndSlidePinDeviceToken,
} from "./authShared";

// Verification links stay valid for a week; "resend" issues a fresh one.
const VERIFICATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const THEMES = ["dark", "light", "system"] as const;
export type Theme = (typeof THEMES)[number];
// Theme the visitor picked on the login/register screen; stored on the new
// account so the DB column default doesn't flip it back after sign-up.
const themeSchema = z.enum(THEMES);

const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(8),
  name: z.string().min(2).max(100),
  gdprConsent: z.boolean().refine(v => v === true, { message: "GDPR consent is required" }),
  theme: themeSchema.optional(),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

const REGISTER_OK_MSG = "Skontroluj email. Poslali sme ti odkaz na pokračovanie.";

export async function register(req: Request, res: Response): Promise<void> {
  const body = registerSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }

  const { email, password, name, theme } = body.data;

  // Same answer whether or not the address is taken, so this endpoint can't be
  // used to find out who has an account. The owner gets a heads-up instead.
  const existing = await db.select({ id: users.id }).from(users).where(byEmail(email)).limit(1);
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  if (existing.length > 0) {
    if (claimMail("signup", email)) await sendOrRelease("signup", email, "Finvu — účet s týmto emailom už existuje", accountExistsEmailHtml());
    res.status(201).json({ message: REGISTER_OK_MSG });
    return;
  }

  const verificationToken = randomUUID();

  // Only the hash is stored; the raw token goes out in the e-mail link.
  const [user] = await db
    .insert(users)
    .values({
      email, passwordHash: passwordHash, name, emailVerified: false,
      ...(theme ? { theme } : {}),
      verificationToken: await hashToken(verificationToken),
      verificationExpiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
    })
    .returning({ id: users.id, email: users.email, name: users.name });

  await db.insert(categories).values(
    DEFAULT_CATEGORIES.map((c) => ({ ...c, userId: user.id, isDefault: true }))
  );

  claimMail("signup", email); // starts the cooldown; the first link always goes out
  await sendOrRelease("signup", email, "Finvu — Over svoj email", verificationEmailHtml(verificationToken));

  res.status(201).json({ message: REGISTER_OK_MSG });
}

export async function login(req: Request, res: Response): Promise<void> {
  const body = loginSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }

  const { email, password } = body.data;

  // Per-account lockout, keyed by the e-mail so it works the same whether or
  // not the account exists. The attempt is reserved (counted atomically) BEFORE
  // the user lookup and the slow bcrypt compare, so parallel requests can't all
  // pass a check that only the finished ones would update. A locked address gets
  // the same answer, after the same work, either way — and even the right
  // password is refused until the lock runs out.
  const lockKey = passwordKey(normalizeEmail(email));
  if ((await reserveAttempt(lockKey)).locked) {
    res.status(429).json(LOCKED_RESPONSE);
    return;
  }

  const [user] = await db.select().from(users).where(byEmail(email)).limit(1);

  // Unknown email, a Google-only account, a wrong password and an address that
  // isn't verified yet all get the same answer and all count as a failed attempt,
  // and all of them pay for one bcrypt compare so timing doesn't tell them apart
  // either.
  const valid = await bcrypt.compare(password, user?.passwordHash ?? await dummyPasswordHash());
  if (!user || !user.passwordHash || !valid || !user.emailVerified) {
    res.status(401).json(authError("INVALID_CREDENTIALS"));
    return;
  }
  await clearFailures(lockKey);

  if (user.isDeactivated) {
    res.status(403).json(authError("ACCOUNT_DEACTIVATED"));
    return;
  }

  const issued = await issueTokens(res, user.id, user.email, req, { passwordHash: user.passwordHash });
  if (!issued) {
    res.status(401).json(authError("INVALID_CREDENTIALS"));
    return;
  }
  res.json({ user: userPublic(user), ...issued });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const token: string | undefined = req.cookies?.[REFRESH_COOKIE];
  if (!token) {
    res.status(401).json({ error: "No refresh token" });
    return;
  }

  let payload: { userId: string; email: string };
  try {
    payload = verifyRefreshToken(token);
  } catch {
    res.status(401).json({ error: "Invalid refresh token" });
    return;
  }

  const presentedHash = await hashToken(token);
  const [matchedRow] = await db
    .select()
    .from(refreshTokens)
    .where(and(
      eq(refreshTokens.userId, payload.userId),
      eq(refreshTokens.tokenHash, presentedHash),
      gt(refreshTokens.expiresAt, new Date()),
    ))
    .limit(1);

  if (!matchedRow) { res.status(401).json({ error: "Refresh token not recognized or expired" }); return; }

  const [tokenUser] = await db.select({ isDeactivated: users.isDeactivated }).from(users).where(eq(users.id, payload.userId)).limit(1);
  if (!tokenUser || tokenUser.isDeactivated) {
    await db.delete(refreshTokens).where(eq(refreshTokens.userId, payload.userId));
    res.clearCookie(REFRESH_COOKIE, clearCookieOptions(REFRESH_COOKIE_OPTIONS));
    res.status(403).json(authError("ACCOUNT_DEACTIVATED"));
    return;
  }

  // Two requests presenting the same cookie at (almost) the same time — two tabs,
  // a PWA next to a browser, a reload during rotation — are normal, not theft.
  // The loser of that race gets ONE extra access token inside a short window (the
  // browser already holds, or is about to receive, the rotated cookie from the
  // winner). The allowance is single-use and claimed atomically, so a stolen
  // old token can not be replayed for fresh access tokens.
  const REUSE_GRACE_MS = 10_000;
  let graceGranted = false;
  if (matchedRow.revokedAt && Date.now() - matchedRow.revokedAt.getTime() < REUSE_GRACE_MS) {
    const claimed = await db
      .update(refreshTokens)
      .set({ graceUsedAt: new Date() })
      .where(and(eq(refreshTokens.id, matchedRow.id), isNull(refreshTokens.graceUsedAt)))
      .returning({ id: refreshTokens.id });
    graceGranted = claimed.length > 0;
  }

  if (matchedRow.revokedAt && !graceGranted) {
    // This token was already rotated away (and its one grace use, if any, is
    // spent) — someone is replaying an old refresh token, which means it was
    // likely stolen. Kill every active refresh token for the user so both the
    // attacker and the legitimate user are forced to log in again.
    await db.delete(refreshTokens).where(eq(refreshTokens.userId, payload.userId));
    res.clearCookie(REFRESH_COOKIE, clearCookieOptions(REFRESH_COOKIE_OPTIONS));
    res.status(401).json({ error: "Refresh token reuse detected — all sessions revoked" });
    return;
  }

  if (!matchedRow.revokedAt) {
    // Rotate atomically: only one concurrent request can flip revoked_at from NULL.
    // The user row is locked first, so a password reset or change either finds the
    // new token to delete or has already deleted the old one (see issueTokens).
    const newRefreshToken = signRefreshToken({ userId: payload.userId, email: payload.email });
    const newTokenHash = await hashToken(newRefreshToken);
    const won = await db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, payload.userId)).for("no key update");
      const rotated = await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.id, matchedRow.id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });
      if (rotated.length === 0) return false;
      await tx.insert(refreshTokens).values({ userId: payload.userId, tokenHash: newTokenHash, expiresAt: refreshTokenExpiry(), sessionId: matchedRow.sessionId });
      return true;
    });

    if (won) {
      res.cookie(REFRESH_COOKIE, newRefreshToken, REFRESH_COOKIE_OPTIONS);
    }
  }

  const accessToken = signAccessToken({ userId: payload.userId, email: payload.email });
  res.json({ accessToken });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const token: string | undefined = req.cookies?.[REFRESH_COOKIE];
  if (token) {
    try {
      const payload = verifyRefreshToken(token);
      const tokenHash = await hashToken(token);
      await db.delete(refreshTokens).where(and(eq(refreshTokens.userId, payload.userId), eq(refreshTokens.tokenHash, tokenHash)));
    } catch { /* token invalid — still clear cookie */ }
  }
  res.clearCookie(REFRESH_COOKIE, clearCookieOptions(REFRESH_COOKIE_OPTIONS));
  res.json({ success: true });
}

export async function me(req: AuthRequest, res: Response): Promise<void> {
  const [user] = await db
    .select({
      id: users.id, email: users.email, name: users.name, avatarUrl: users.avatarUrl,
      role: users.role, weeklyEmailEnabled: users.weeklyEmailEnabled,
      monthlyEmailEnabled: users.monthlyEmailEnabled, monthlyEmailScope: users.monthlyEmailScope, monthlyEmailHour: users.monthlyEmailHour,
      onboardingComplete: users.onboardingComplete,
      currentStreak: users.currentStreak, longestStreak: users.longestStreak, badges: users.badges,
      defaultPage: users.defaultPage, currencyFormat: users.currencyFormat,
      householdId: users.householdId, householdEnabled: users.householdEnabled,
      savingsEnabled: users.savingsEnabled,
      theme: users.theme,
      language: users.language,
      country: users.country,
      autoLockMinutes: users.autoLockMinutes,
      trackingStartDate: users.trackingStartDate,
      openingBalance: users.openingBalance,
      onboardingBannerDismissed: users.onboardingBannerDismissed,
      pinHash: users.pinHash,
      pinLength: users.pinLength,
      passwordHash: users.passwordHash,
      googleId: users.googleId,
    })
    .from(users)
    .where(eq(users.id, req.userId!))
    .limit(1);

  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  let householdInfo: { id: number; name: string; invite_code: string } | null = null;
  if (user.householdId) {
    const [h] = await db
      .select({ id: households.id, name: households.name, inviteCode: households.inviteCode })
      .from(households)
      .where(eq(households.id, user.householdId))
      .limit(1);
    if (h) householdInfo = { id: h.id, name: h.name, invite_code: h.inviteCode };
  }

  res.set('Cache-Control', 'no-store');
  res.json({
    user: {
      ...userPublic(user),
      household: householdInfo,
    },
  });
}

export async function updateAvatar(req: AuthRequest, res: Response): Promise<void> {
  const { avatarUrl } = req.body as { avatarUrl?: string };
  if (typeof avatarUrl !== 'string') {
    res.status(400).json({ error: "avatarUrl is required" });
    return;
  }

  // Empty string clears the avatar (fall back to initials)
  if (avatarUrl === '') {
    await deleteAvatarFiles(req.userId!);
    await db.update(users).set({ avatarUrl: null, updatedAt: new Date() }).where(eq(users.id, req.userId!));
    res.json({ success: true, avatarUrl: null });
    return;
  }

  // Photo upload: decode the data URL and store the image on disk — the DB
  // keeps only the public path, not megabytes of base64.
  if (avatarUrl.startsWith('data:image/')) {
    // ~10MB binary ≈ 13.7M base64 chars (matches the frontend file-size check)
    if (avatarUrl.length > 14_000_000) {
      res.status(413).json({ error: "Avatar too large (max 10MB)" });
      return;
    }
    const parsed = parseImageDataUrl(avatarUrl);
    if (!parsed) {
      res.status(400).json({ error: "Unsupported image format (png/jpeg/webp/gif)" });
      return;
    }
    const publicUrl = await saveAvatarFile(req.userId!, parsed.buffer, parsed.ext);
    await db.update(users).set({ avatarUrl: publicUrl, updatedAt: new Date() }).where(eq(users.id, req.userId!));
    res.json({ success: true, avatarUrl: publicUrl });
    return;
  }

  // Short non-URL string = emoji avatar, stored directly
  if (!avatarUrl.startsWith('http') && !avatarUrl.startsWith('/') && avatarUrl.length <= 16) {
    await deleteAvatarFiles(req.userId!);
    await db.update(users).set({ avatarUrl, updatedAt: new Date() }).where(eq(users.id, req.userId!));
    res.json({ success: true, avatarUrl });
    return;
  }

  res.status(400).json({ error: "avatarUrl must be an image data URL, an emoji, or empty" });
}

// POST /api/auth/verify-email { token, password } — signs the user in.
// The link proves the mailbox, the password proves this is the person who
// registered: otherwise an account someone else created on this address would
// become usable with their password as soon as the owner opened the link.
// Someone who doesn't know the password sets a new one through the reset e-mail.
const verifyEmailSchema = z.object({ token: z.string().min(1).max(200), password: z.string().min(1).max(200) });

export async function verifyEmail(req: Request, res: Response): Promise<void> {
  const body = verifyEmailSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }

  // Only the hash is stored and compared — never accept the raw value as a
  // fallback, or a stored hash could itself be presented as the token. Rows from
  // before hashing were converted by migration 029; those have no expiry (NULL).
  const validLink = and(
    eq(users.verificationToken, await hashToken(body.data.token)),
    or(isNull(users.verificationExpiresAt), gt(users.verificationExpiresAt, new Date())),
  );
  const [pending] = await db.select().from(users).where(validLink).limit(1);
  if (!pending?.passwordHash) {
    res.status(400).json(apiError("INVALID_VERIFICATION_LINK"));
    return;
  }

  // The same per-account lock as password sign-in
  const lockKey = passwordKey(normalizeEmail(pending.email));
  if ((await reserveAttempt(lockKey)).locked) {
    res.status(429).json(LOCKED_RESPONSE);
    return;
  }
  if (!(await bcrypt.compare(body.data.password, pending.passwordHash))) {
    res.status(401).json(apiError("WRONG_PASSWORD"));
    return;
  }
  await clearFailures(lockKey);

  // Only if the link and the password are still the ones just checked
  const [user] = await db
    .update(users)
    .set({ emailVerified: true, verificationToken: null, verificationExpiresAt: null })
    .where(and(eq(users.id, pending.id), eq(users.passwordHash, pending.passwordHash), validLink))
    .returning();
  if (!user) {
    res.status(400).json(apiError("INVALID_VERIFICATION_LINK"));
    return;
  }
  if (user.isDeactivated) {
    res.status(403).json(authError("ACCOUNT_DEACTIVATED"));
    return;
  }

  const issued = await issueTokens(res, user.id, user.email, req, { passwordHash: pending.passwordHash });
  if (!issued) {
    res.status(400).json(apiError("INVALID_VERIFICATION_LINK"));
    return;
  }
  res.json({ user: userPublic(user), ...issued });
}

// Lets a user whose verification mail never arrived (or whose registration
// failed while sending it) get a fresh link. Response is identical whether or
// not the address exists / is already verified.
export async function resendVerification(req: Request, res: Response): Promise<void> {
  const email = normalizeEmail((req.body as { email?: unknown } | undefined)?.email);
  const OK_MSG = "Ak účet čaká na overenie, bol odoslaný nový overovací odkaz.";

  if (email && z.string().email().safeParse(email).success) {
    const [user] = await db
      .select({ id: users.id, emailVerified: users.emailVerified, passwordHash: users.passwordHash })
      .from(users)
      .where(byEmail(email))
      .limit(1);
    if (user && !user.emailVerified && user.passwordHash && claimMail("signup", email)) {
      const verificationToken = randomUUID();
      await db.update(users)
        .set({ verificationToken: await hashToken(verificationToken), verificationExpiresAt: new Date(Date.now() + VERIFICATION_TTL_MS) })
        .where(eq(users.id, user.id));
      await sendOrRelease("signup", email, "Finvu — Over svoj email", verificationEmailHtml(verificationToken));
    }
  }
  res.json({ message: OK_MSG });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const email = normalizeEmail((req.body as { email?: unknown } | undefined)?.email);
  const OK_MSG = "Ak email existuje, bol odoslaný odkaz na obnovenie hesla.";

  if (!email || !z.string().email().safeParse(email).success) {
    res.json({ message: OK_MSG });
    return;
  }

  // Answer first, with the same body and no database or SMTP work in front of
  // it, so neither the content nor the latency tells whether the account exists.
  // The lookup, the token and the e-mail run afterwards; a failure there is only
  // logged (it must never become an unhandled rejection that takes the process down).
  res.json({ message: OK_MSG });
  void sendPasswordResetMail(email).catch((err) => console.error("[forgotPassword] failed:", describeError(err)));
}

// A mail that fails to send doesn't count towards the cooldown
async function sendOrRelease(kind: MailKind, email: string, subject: string, html: string, text?: string): Promise<void> {
  try {
    await sendEmail(email, subject, html, text);
  } catch (err) {
    releaseMail(kind, email);
    throw err;
  }
}

async function sendPasswordResetMail(email: string): Promise<void> {
  const [user] = await db.select({ id: users.id }).from(users).where(byEmail(email)).limit(1);
  if (!user || !claimMail("reset", email)) return;
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  // Earlier links stay valid for their hour: a stranger asking for another one must
  // not break the link the owner just received. All of them go once one is used.
  await db.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, user.id), lt(passwordResetTokens.expiresAt, new Date())));
  // Stored hashed; the raw token only exists in the e-mail link.
  await db.insert(passwordResetTokens).values({ userId: user.id, token: await hashToken(token), expiresAt });

  await sendOrRelease(
    "reset",
    email,
    "Obnova hesla — FinVu",
    resetPasswordEmailHtml(token),
    resetPasswordEmailText(token),
  );
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { token, newPassword } = req.body as { token?: string; newPassword?: string };

  if (!token || !newPassword || newPassword.length < 8) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }

  const now = new Date();
  const [resetRecord] = await db
    .select()
    .from(passwordResetTokens)
    .where(and(eq(passwordResetTokens.token, await hashToken(token)), gt(passwordResetTokens.expiresAt, now)))
    .limit(1);

  if (!resetRecord) {
    res.status(400).json(apiError("INVALID_RESET_LINK"));
    return;
  }

  const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  // In one transaction with ending the sessions: see issueTokens
  const resetUser = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(users)
      // Receiving the reset link proves control of the mailbox, so an account
      // that was registered but never verified becomes usable here too.
      // Same proof of the mailbox lifts a deactivation (the way back in after deactivateAccount).
      .set({ passwordHash, pinHash: null, emailVerified: true, verificationToken: null, isDeactivated: false })
      .where(eq(users.id, resetRecord.userId))
      .returning({ email: users.email });
    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, resetRecord.userId));
    await tx.delete(refreshTokens).where(eq(refreshTokens.userId, resetRecord.userId));
    return row;
  });
  // The link also proves who this is, so a lock from earlier guesses goes too.
  if (resetUser) await clearFailures(passwordKey(normalizeEmail(resetUser.email)));

  // A password reset is the account's own "I think I was compromised" flow —
  // it must invalidate every standing credential, not just the password.
  // Leaving the PIN (and any device bound to it) alive here was exactly the
  // durable-backdoor gap from security audit run-1.
  await revokePinDeviceTokens(res, resetRecord.userId);

  res.json({ message: "Heslo bolo úspešne zmenené." });
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    timingSafeEqual(bufB, bufB); // dummy comparison to keep timing similar
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export async function adminLogin(req: Request, res: Response): Promise<void> {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!username || !password) {
    res.status(400).json({ error: "Username and password required" });
    return;
  }

  // The lock is per client address (the same address the route's IP limiter
  // counts), so someone else's wrong guesses can't lock the admin out from
  // another address. The attempt is reserved BEFORE the comparison, so parallel
  // guesses can't exceed the limit, and a locked address is refused even with
  // the right password, without comparing anything.
  const lockKey = adminKey(ipKeyGenerator(req.ip ?? ""));
  if ((await reserveAttempt(lockKey)).locked) {
    res.status(429).json(LOCKED_RESPONSE);
    return;
  }

  const userOk = safeCompare(username, env.ADMIN_USERNAME);
  const passOk = safeCompare(password, env.ADMIN_PASSWORD);

  if (!userOk || !passOk) {
    res.status(401).json(authError("INVALID_CREDENTIALS"));
    return;
  }
  await clearFailures(lockKey);

  const token = signAdminToken();
  const csrfToken = randomBytes(32).toString("hex");
  res.cookie(ADMIN_COOKIE, token, ADMIN_COOKIE_OPTIONS);
  res.cookie(ADMIN_CSRF_COOKIE, csrfToken, ADMIN_CSRF_COOKIE_OPTIONS);
  res.json({ success: true, csrfToken });
}

export async function adminLogout(_req: Request, res: Response): Promise<void> {
  res.clearCookie(ADMIN_COOKIE, clearCookieOptions(ADMIN_COOKIE_OPTIONS));
  res.clearCookie(ADMIN_CSRF_COOKIE, clearCookieOptions(ADMIN_CSRF_COOKIE_OPTIONS));
  res.json({ success: true });
}

export async function updateWeeklyEmail(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const { enabled } = req.body as { enabled: boolean };
  await db.update(users).set({ weeklyEmailEnabled: !!enabled }).where(eq(users.id, userId));
  res.json({ weeklyEmailEnabled: !!enabled });
}

export async function updateUserSettings(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const { name, country, onboardingComplete, monthlyEmailEnabled, monthlyEmailScope, monthlyEmailHour, defaultPage, currencyFormat, theme, savingsEnabled, trackingStartDate, openingBalance, onboardingBannerDismissed, language, autoLockMinutes } = req.body as {
    name?: string;
    country?: string;
    onboardingComplete?: boolean;
    monthlyEmailEnabled?: boolean;
    monthlyEmailScope?: string;
    monthlyEmailHour?: number;
    defaultPage?: string;
    currencyFormat?: string;
    theme?: string;
    savingsEnabled?: boolean;
    trackingStartDate?: string | null;
    openingBalance?: number;
    onboardingBannerDismissed?: boolean;
    language?: string;
    autoLockMinutes?: number | null;
  };
  // 'savings' was offered by the picker but never accepted, so choosing it did nothing
  const VALID_PAGES = ['dashboard', 'income', 'variable-expenses', 'fixed-expenses', 'categories', 'savings', 'settings'];
  const VALID_FORMATS = ['sk', 'en', 'de'];
  const VALID_THEMES: readonly string[] = THEMES;
  const VALID_LANGS = ['sk', 'cs', 'pl', 'hu', 'en'];
  const VALID_COUNTRIES = ['SK', 'CZ', 'HU', 'PL', 'GB'];
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const update: Record<string, unknown> = { updatedAt: new Date() };
  // Profile name, edited in place (same bounds as at registration)
  if (typeof name === 'string') {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 100) { res.status(400).json(apiError("INVALID_NAME")); return; }
    update.name = trimmed;
  }
  if (typeof onboardingComplete === 'boolean') update.onboardingComplete = onboardingComplete;
  if (typeof monthlyEmailEnabled === 'boolean') update.monthlyEmailEnabled = monthlyEmailEnabled;
  if (monthlyEmailScope === 'personal' || monthlyEmailScope === 'family') update.monthlyEmailScope = monthlyEmailScope;
  if (typeof monthlyEmailHour === 'number' && Number.isInteger(monthlyEmailHour) && monthlyEmailHour >= 0 && monthlyEmailHour <= 23) update.monthlyEmailHour = monthlyEmailHour;
  if (typeof defaultPage === 'string' && VALID_PAGES.includes(defaultPage)) update.defaultPage = defaultPage;
  if (typeof currencyFormat === 'string' && VALID_FORMATS.includes(currencyFormat)) update.currencyFormat = currencyFormat;
  if (typeof theme === 'string' && VALID_THEMES.includes(theme)) update.theme = theme;
  if (typeof language === 'string' && VALID_LANGS.includes(language)) update.language = language;
  if (typeof country === 'string' && VALID_COUNTRIES.includes(country)) update.country = country;
  if (typeof savingsEnabled === 'boolean') update.savingsEnabled = savingsEnabled;
  if (trackingStartDate === null || (typeof trackingStartDate === 'string' && DATE_RE.test(trackingStartDate))) {
    // Capped at today; it may reach back before registration so imported history
    // (bank statements) counts. Nothing that rewards usage reads it: the "veteran"
    // achievement counts from users.created_at (security audit run-1).
    if (trackingStartDate === null) {
      update.trackingStartDate = null;
    } else {
      const today = localDateISO();
      update.trackingStartDate = trackingStartDate > today ? today : trackingStartDate < MIN_TRACKING_START ? MIN_TRACKING_START : trackingStartDate;
    }
  }
  // May be negative (overdraft); bounded by numeric(12,2)
  if (typeof openingBalance === 'number' && Number.isFinite(openingBalance) && Math.abs(openingBalance) <= 9_999_999_999.99) {
    update.openingBalance = (Math.round(openingBalance * 100) / 100).toFixed(2);
  }
  if (typeof onboardingBannerDismissed === 'boolean') update.onboardingBannerDismissed = onboardingBannerDismissed;
  if (autoLockMinutes === null || (typeof autoLockMinutes === 'number' && [0, 1, 5, 15].includes(autoLockMinutes))) {
    update.autoLockMinutes = autoLockMinutes;
  }
  await db.update(users).set(update).where(eq(users.id, userId));
  res.json({ success: true });
}

export async function googleAuth(req: Request, res: Response): Promise<void> {
  const verified = await verifyGoogleAccessToken((req.body ?? {}).accessToken);
  if (!verified.ok) {
    res.status(verified.status).json({ error: verified.error, code: verified.code });
    return;
  }
  const { sub: googleId, email, name } = verified;
  // Only used when this sign-in creates the account; an invalid value is
  // ignored rather than failing the login.
  const parsedTheme = themeSchema.safeParse((req.body ?? {}).theme);
  const signupTheme: Theme | undefined = parsedTheme.success ? parsedTheme.data : undefined;

  let [user] = await db.select().from(users).where(byEmail(email)).limit(1);

  if (user?.isDeactivated) {
    // A fresh Google sign-in proves control of the mailbox (and, if linked, the
    // same Google account), which is the way back in; a different Google account
    // linked to this address stays locked out.
    if (user.googleId && user.googleId !== googleId) {
      res.status(403).json(authError("ACCOUNT_DEACTIVATED"));
      return;
    }
    await db.update(users).set({ isDeactivated: false, updatedAt: new Date() }).where(eq(users.id, user.id));
    user = { ...user, isDeactivated: false };
  }

  if (!user) {
    const [newUser] = await db
      .insert(users)
      .values({ email, passwordHash: null, name, emailVerified: true, googleId, ...(signupTheme ? { theme: signupTheme } : {}) })
      .returning({ id: users.id, email: users.email, name: users.name, avatarUrl: users.avatarUrl, role: users.role, weeklyEmailEnabled: users.weeklyEmailEnabled, theme: users.theme });

    await db.insert(categories).values(
      DEFAULT_CATEGORIES.map((c) => ({ ...c, userId: newUser.id, isDefault: true }))
    );

    user = { ...newUser, passwordHash: null, googleId, emailVerified: true, verificationToken: null, verificationExpiresAt: null, resetToken: null, resetTokenExpiry: null, lastLoginAt: null, lastActiveAt: null, createdAt: new Date(), updatedAt: new Date(), monthlyEmailEnabled: false, monthlyEmailScope: 'personal', monthlyEmailHour: 9, monthlyEmailLastSent: null, onboardingComplete: false, currentStreak: 0, longestStreak: 0, lastActivityDate: null, badges: [], pinHash: null, pinLength: null, defaultPage: 'dashboard', currencyFormat: 'sk', householdId: null, householdEnabled: false, savingsEnabled: false, theme: newUser.theme ?? 'dark', language: 'sk', trackingStartDate: null, openingBalance: '0', onboardingBannerDismissed: false, autoLockMinutes: null, country: null, isDeactivated: false };
  } else if (!user.googleId) {
    // Google just proved control of this mailbox. If the account was registered
    // with a password but never verified, whoever registered it may not be the
    // owner (pre-hijacking) — drop that password so it can't be used afterwards.
    const wasUnverified = !user.emailVerified;
    await db.update(users)
      .set({ googleId, emailVerified: true, ...(wasUnverified ? { passwordHash: null, verificationToken: null } : {}) })
      .where(eq(users.id, user.id));
    if (wasUnverified) user = { ...user, passwordHash: null, verificationToken: null, googleId, emailVerified: true };
  }

  const issued = await issueTokens(res, user.id, user.email, req);
  if (!issued) {
    res.status(403).json(authError("ACCOUNT_DEACTIVATED"));
    return;
  }
  res.json({ user: userPublic(user), ...issued });
}

// DELETE /api/auth/account
//   password account:     { currentPassword }
//   passwordless account: one fresh proof of being the owner —
//     { passkey }            assertion for POST /webauthn/reauth-options (UV required)
//     { pin }                current PIN, only from a device bound to the PIN, with the PIN lockout
//     { googleAccessToken }  a token just obtained from Google for the linked Google account
// A valid access token alone is not enough to wipe an account (a stolen
// token or an unlocked, unattended phone would otherwise be).
export async function deleteAccount(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const body = (req.body ?? {}) as { currentPassword?: unknown; passkey?: unknown; pin?: unknown; googleAccessToken?: unknown };

  const [user] = await db
    .select({ passwordHash: users.passwordHash, pinHash: users.pinHash, googleId: users.googleId })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    res.status(404).json(apiError("USER_NOT_FOUND"));
    return;
  }

  if (user.passwordHash) {
    if (typeof body.currentPassword !== "string" || !body.currentPassword) {
      res.status(400).json(apiError("CURRENT_PASSWORD_REQUIRED"));
      return;
    }
    const valid = await bcrypt.compare(body.currentPassword, user.passwordHash);
    if (!valid) {
      res.status(401).json(apiError("WRONG_CURRENT_PASSWORD"));
      return;
    }
  } else if (body.passkey !== undefined) {
    if (!(await verifyPasskeyReauth(userId, body.passkey))) {
      res.status(401).json(apiError("PASSKEY_REAUTH_FAILED"));
      return;
    }
  } else if (body.pin !== undefined) {
    const PIN_FAIL = authError("INVALID_PIN");
    if (!user.pinHash || !isPin(body.pin)) {
      res.status(401).json(PIN_FAIL);
      return;
    }
    // Same rules as PIN sign-in: only from a device bound to the PIN, and the
    // per-account lockout is checked before (and fed by) the comparison.
    if (!(await verifyAndSlidePinDeviceToken(res, userId, req))) {
      res.status(401).json(apiError("PIN_DEVICE_NOT_BOUND"));
      return;
    }
    const lockKey = pinKey(userId);
    if (await isLocked(lockKey)) {
      res.status(429).json(LOCKED_RESPONSE);
      return;
    }
    if (!(await bcrypt.compare(body.pin, user.pinHash))) {
      await recordFailure(lockKey);
      res.status(401).json(PIN_FAIL);
      return;
    }
    await clearFailures(lockKey);
  } else if (body.googleAccessToken !== undefined) {
    const google = await verifyGoogleAccessToken(body.googleAccessToken);
    if (!google.ok) {
      res.status(google.status).json({ error: google.error, code: google.code });
      return;
    }
    if (!user.googleId || google.sub !== user.googleId) {
      res.status(401).json(apiError("GOOGLE_ACCOUNT_MISMATCH"));
      return;
    }
    if (google.expiresIn < FRESH_GOOGLE_TOKEN_MIN_EXPIRES_IN) {
      res.status(401).json(apiError("GOOGLE_REAUTH_STALE"));
      return;
    }
  } else {
    // Tell the client which proofs this account can give.
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userId, userId));
    const methods = [n > 0 && "passkey", user.pinHash && "pin", user.googleId && "google"].filter(Boolean);
    res.status(400).json({ ...apiError("REAUTH_REQUIRED"), methods });
    return;
  }

  await deleteAvatarFiles(userId);
  // households.created_by has no cascade — hand over / drop owned households first.
  await releaseOwnedHouseholds(userId);
  // Cascading deletes handle categories, transactions, refresh_tokens automatically
  await db.delete(users).where(eq(users.id, userId));

  res.clearCookie(REFRESH_COOKIE, clearCookieOptions(REFRESH_COOKIE_OPTIONS));
  res.json({ success: true });
}


export async function changePassword(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };

  if (!currentPassword || !newPassword || newPassword.length < 8) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.passwordHash) {
    res.status(400).json(apiError("PASSWORD_CHANGE_UNAVAILABLE"));
    return;
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    res.status(401).json(apiError("WRONG_CURRENT_PASSWORD"));
    return;
  }

  const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  // Only while the password just checked is still the stored one: a request with
  // the old password must not overwrite the one set by a reset in the meantime.
  const changed = await db.transaction(async (tx) => {
    const rows = await tx.update(users)
      .set({ passwordHash, pinHash: null, updatedAt: new Date() })
      .where(and(eq(users.id, userId), eq(users.passwordHash, user.passwordHash!)))
      .returning({ id: users.id });
    if (rows.length > 0) await tx.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
    return rows.length > 0;
  });
  if (!changed) {
    res.status(401).json(apiError("WRONG_CURRENT_PASSWORD"));
    return;
  }
  await revokePinDeviceTokens(res, userId);
  res.clearCookie(REFRESH_COOKIE, clearCookieOptions(REFRESH_COOKIE_OPTIONS));
  res.json({ success: true });
}

// POST /api/auth/deactivate
//   { currentPassword } | { pin } | { googleAccessToken } — the same fresh proof of
//   identity as deleteAccount (a valid access token alone is not enough). The PIN
//   works only from a device bound to it and feeds the PIN lockout.
// The account comes back through a password reset or a fresh Google sign-in.
export async function deactivateAccount(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!
  const body = (req.body ?? {}) as { currentPassword?: unknown; pin?: unknown; googleAccessToken?: unknown }

  const [user] = await db
    .select({ passwordHash: users.passwordHash, pinHash: users.pinHash, googleId: users.googleId })
    .from(users).where(eq(users.id, userId)).limit(1)
  if (!user) { res.status(404).json({ error: "User not found" }); return }

  if (body.currentPassword !== undefined) {
    if (!user.passwordHash || !(await verifyReauth(user, { currentPassword: body.currentPassword }))) {
      res.status(401).json(apiError("WRONG_CURRENT_PASSWORD"))
      return
    }
  } else if (body.pin !== undefined) {
    if (!user.pinHash || !isPin(body.pin)) {
      res.status(401).json(authError("INVALID_PIN"))
      return
    }
    if (!(await verifyAndSlidePinDeviceToken(res, userId, req))) {
      res.status(401).json(apiError("PIN_DEVICE_NOT_BOUND"))
      return
    }
    const lockKey = pinKey(userId)
    if ((await reserveAttempt(lockKey)).locked) {
      res.status(429).json(LOCKED_RESPONSE)
      return
    }
    if (!(await bcrypt.compare(body.pin, user.pinHash))) {
      res.status(401).json(authError("INVALID_PIN"))
      return
    }
    await clearFailures(lockKey)
  } else if (body.googleAccessToken !== undefined) {
    const check = checkGoogleReauth(user, await verifyGoogleAccessToken(body.googleAccessToken), FRESH_GOOGLE_TOKEN_MIN_EXPIRES_IN)
    if (!check.ok) {
      res.status(check.status).json({ error: check.error, code: check.code })
      return
    }
  } else {
    // Tell the client which proofs this account can give.
    const methods = [user.passwordHash && "password", user.pinHash && "pin", user.googleId && "google"].filter(Boolean)
    res.status(400).json({ ...apiError("REAUTH_REQUIRED"), methods })
    return
  }

  await db.transaction(async (tx) => {
    await tx.update(users).set({ isDeactivated: true, updatedAt: new Date() }).where(eq(users.id, userId))
    await tx.delete(refreshTokens).where(eq(refreshTokens.userId, userId))
  })
  res.clearCookie(REFRESH_COOKIE, clearCookieOptions(REFRESH_COOKIE_OPTIONS))
  res.json({ success: true })
}

// Kept for older cached app versions. It used to report which sign-in methods
// an email has, which also told anyone whether the account exists. Now every
// email gets the same answer and the login form shows all methods.
export async function getAuthMethods(_req: Request, res: Response): Promise<void> {
  res.json({ pin: true, google: true, password: true, passkey: true })
}
