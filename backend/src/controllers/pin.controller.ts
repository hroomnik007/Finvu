// PIN sign-in, setting and removing the PIN, and the devices allowed to use it.
import { apiError } from "../lib/apiErrors";
import { Request, Response } from "express";
import bcrypt from "bcrypt";
import { eq, and, gt, desc, isNull, or } from "drizzle-orm";
import { db } from "../db";
import { users, pinDeviceTokens } from "../db/schema";
import { env } from "../config/env";
import { hashToken, compareToken, PIN_DEVICE_COOKIE, PIN_DEVICE_COOKIE_OPTIONS, clearCookieOptions } from "../lib/tokens";
import { AuthRequest } from "../middleware/authenticate";
import { reserveAttempt, clearFailures, pinKey, LOCKED_RESPONSE } from "../lib/loginLockout";
import { authError } from "../lib/authErrors";
import { verifyGoogleAccessToken, FRESH_GOOGLE_TOKEN_MIN_EXPIRES_IN } from "../lib/googleToken";
import { checkGoogleReauth } from "../lib/reauth";
import { isNewPin, isPin, LEGACY_PIN_LENGTH } from "../lib/pinFormat";
import {
  normalizeEmail,
  byEmail,
  userPublic,
  issueTokens,
  issuePinDeviceToken,
  revokePinDeviceTokens,
  verifyAndSlidePinDeviceToken,
  hasLiveSession,
  UUID_RE,
} from "./authShared";

// Pre-login status check for the PIN login screen: lets the frontend tell
// "this device was never bound to a PIN" apart from "wrong PIN" before the
// user even types anything. Deliberately takes no email/identity input and
// returns nothing but a boolean (plus, to a bound device only, how many digits
// its PIN has) — it must be indistinguishable for a
// nonexistent email, an account with no PIN set, and a foreign device, since
// all three of those states, and "cookie present but expired/revoked",
// collapse to the same false here. Does NOT slide the token's expiry or
// touch lastUsedAt (this is a status check, not a use of the device), and is
// entirely independent of the per-account PIN lockout.
export async function pinDeviceStatus(req: Request, res: Response): Promise<void> {
  const token: string | undefined = req.cookies?.[PIN_DEVICE_COOKIE];
  if (!token) { res.json({ deviceRegistered: false }); return; }

  // Token hashes are deterministic SHA-256, so this is an indexed equality
  // lookup instead of scanning (and comparing against) every device of every user.
  const tokenHash = await hashToken(token);
  const [row] = await db
    .select({ pinLength: users.pinLength })
    .from(pinDeviceTokens)
    .innerJoin(users, eq(users.id, pinDeviceTokens.userId))
    .where(and(eq(pinDeviceTokens.tokenHash, tokenHash), gt(pinDeviceTokens.expiresAt, new Date())))
    .limit(1);
  res.json(row ? { deviceRegistered: true, pinLength: row.pinLength ?? LEGACY_PIN_LENGTH } : { deviceRegistered: false });
}

export async function pinLogin(req: Request, res: Response): Promise<void> {
  const body = req.body as { email?: unknown; pin?: unknown };
  const email = normalizeEmail(body.email);
  const pin = body.pin;
  if (!email || !isPin(pin)) {
    res.status(400).json(apiError("INVALID_REQUEST"));
    return;
  }

  const GENERIC_FAIL = authError("INVALID_PIN");

  // Unknown email, no PIN and a foreign device all answer identically so the
  // endpoint cannot be used to find out which accounts exist.
  const [user] = await db.select().from(users).where(byEmail(email)).limit(1);
  if (!user || !user.pinHash) {
    res.status(401).json(GENERIC_FAIL);
    return;
  }

  // Device binding: the PIN set on one device works on every device that is
  // signed in to the account — a live session stands in for a missing pinDevice
  // cookie, and the right PIN then binds the browser (below). A PIN from any
  // other browser is rejected outright, before the PIN is even compared — this
  // is what turns "email + PIN from anywhere" into "email + PIN from
  // a device that was already trusted". Deliberately
  // does NOT count towards the PIN lockout: it reveals nothing about the
  // PIN itself, so penalizing it would let an attacker lock a legitimate user
  // out just by omitting the cookie.
  const bound = await verifyAndSlidePinDeviceToken(res, user.id, req);
  if (!bound && !(await hasLiveSession(user.id, req))) {
    res.status(401).json(GENERIC_FAIL);
    return;
  }

  // Per-account lockout (on top of the IP-based pinLoginLimiter): the attempt
  // is reserved before the PIN is compared, so parallel requests can't all slip
  // past the limit. It comes after the device check on purpose: only a device
  // already bound to this account can see "locked", so the answer reveals
  // nothing to anyone else.
  const lockKey = pinKey(user.id);
  if ((await reserveAttempt(lockKey)).locked) {
    res.status(429).json(LOCKED_RESPONSE);
    return;
  }

  const valid = await bcrypt.compare(pin, user.pinHash);
  if (!valid) {
    res.status(401).json(GENERIC_FAIL);
    return;
  }

  if (user.isDeactivated) {
    res.status(403).json(authError("ACCOUNT_DEACTIVATED"));
    return;
  }

  await clearFailures(lockKey);

  const issued = await issueTokens(res, user.id, user.email, req, { pinHash: user.pinHash });
  if (!issued) {
    res.status(401).json(GENERIC_FAIL);
    return;
  }
  if (!bound) await issuePinDeviceToken(res, user.id, req);
  res.json({ user: userPublic(user), ...issued });
}

export async function updatePin(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const { pin, currentPassword, currentPin, googleAccessToken } = req.body as { pin?: string; currentPassword?: string; currentPin?: string; googleAccessToken?: unknown };
  if (!isNewPin(pin)) {
    res.status(400).json(apiError("PIN_FORMAT"));
    return;
  }

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) { res.status(404).json(apiError("USER_NOT_FOUND")); return; }

  // Re-auth before planting/replacing a full-strength login credential — a
  // valid access token alone is not enough (see security audit run-1: a
  // stolen token could otherwise silently set a PIN as a durable backdoor).
  // Whichever factor the account actually has is accepted: current PIN if
  // one is already set, current password if the account has one. A
  // Google-only account setting its very first PIN has no password/PIN to
  // check: it must prove itself with a fresh token for the linked Google
  // account instead (security audit run-2), as deleteAccount does.
  if (user.pinHash) {
    // The same per-account lockout as PIN sign-in: the per-IP limiter alone would
    // let a stolen session guess the PIN from several addresses.
    if (currentPin !== undefined && (await reserveAttempt(pinKey(userId))).locked) {
      res.status(429).json(LOCKED_RESPONSE);
      return;
    }
    const pinOk = isPin(currentPin) && await bcrypt.compare(currentPin, user.pinHash);
    const pwOk = !pinOk && !!user.passwordHash && typeof currentPassword === 'string' && await bcrypt.compare(currentPassword, user.passwordHash);
    if (!pinOk && !pwOk) {
      res.status(401).json(apiError("REAUTH_FAILED"));
      return;
    }
  } else if (user.passwordHash) {
    const pwOk = typeof currentPassword === 'string' && await bcrypt.compare(currentPassword, user.passwordHash);
    if (!pwOk) {
      res.status(401).json(apiError("WRONG_PASSWORD"));
      return;
    }
  } else {
    if (googleAccessToken === undefined) {
      res.status(400).json({ ...apiError("REAUTH_REQUIRED"), methods: ["google"] });
      return;
    }
    const google = await verifyGoogleAccessToken(googleAccessToken);
    const verdict = checkGoogleReauth(user, google, FRESH_GOOGLE_TOKEN_MIN_EXPIRES_IN);
    if (!verdict.ok) {
      res.status(verdict.status).json({ error: verdict.error, code: verdict.code });
      return;
    }
  }

  // Re-entering the SAME PIN value (e.g. registering PIN login on a second
  // device with the PIN you already use) must not revoke device tokens that
  // were never actually invalidated — only an actual value change does that.
  const isSamePin = !!user.pinHash && await bcrypt.compare(pin, user.pinHash);

  // Written only while the credentials checked above are still the stored ones, so a
  // request started before a password reset can't plant a PIN after it.
  const stillCurrent = and(
    eq(users.id, userId),
    user.passwordHash ? eq(users.passwordHash, user.passwordHash) : isNull(users.passwordHash),
    user.pinHash ? eq(users.pinHash, user.pinHash) : isNull(users.pinHash),
  );
  const outdated = () => { res.status(401).json(apiError("REAUTH_FAILED")); };

  if (isSamePin) {
    const updated = await db.update(users).set({ updatedAt: new Date() }).where(stillCurrent).returning({ id: users.id });
    if (updated.length === 0) { outdated(); return; }
    await clearFailures(pinKey(userId));
    await issuePinDeviceToken(res, userId, req);
  } else {
    const pinHash = await bcrypt.hash(pin, env.BCRYPT_ROUNDS);
    const updated = await db.update(users).set({
      pinHash, pinLength: pin.length, updatedAt: new Date(),
    }).where(stillCurrent).returning({ id: users.id });
    if (updated.length === 0) { outdated(); return; }
    await clearFailures(pinKey(userId));

    // A changed PIN invalidates every device previously bound to the old one —
    // this browser gets a fresh token, the others are bound again when they
    // enter the new PIN while signed in (see pinLogin).
    await revokePinDeviceTokens(res, userId);
    await issuePinDeviceToken(res, userId, req);
  }

  res.json({ success: true });
}

export async function removePin(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const { currentPassword, currentPin } = req.body as { currentPassword?: string; currentPin?: string };

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) { res.status(404).json(apiError("USER_NOT_FOUND")); return; }

  if (user.pinHash) {
    // The same per-account lockout as PIN sign-in: the per-IP limiter alone would
    // let a stolen session guess the PIN from several addresses.
    if (currentPin !== undefined && (await reserveAttempt(pinKey(userId))).locked) {
      res.status(429).json(LOCKED_RESPONSE);
      return;
    }
    const pinOk = isPin(currentPin) && await bcrypt.compare(currentPin, user.pinHash);
    const pwOk = !pinOk && !!user.passwordHash && typeof currentPassword === 'string' && await bcrypt.compare(currentPassword, user.passwordHash);
    if (!pinOk && !pwOk) {
      res.status(401).json(apiError("REAUTH_FAILED"));
      return;
    }
  }

  await db.update(users).set({
    pinHash: null, updatedAt: new Date(),
  }).where(eq(users.id, userId));
  await clearFailures(pinKey(userId));
  await revokePinDeviceTokens(res, userId);

  res.json({ success: true });
}

// "Moje zariadenia" — lets a logged-in user see and revoke which browsers
// are PIN-bound to their account. isCurrentDevice is derived here (not
// stored) by comparing this request's own pinDevice cookie against each
// row's hash — never expose tokenHash itself.
export async function getPinDevices(req: AuthRequest, res: Response): Promise<void> {
  const rows = await db
    .select({
      id: pinDeviceTokens.id,
      label: pinDeviceTokens.label,
      tokenHash: pinDeviceTokens.tokenHash,
      createdAt: pinDeviceTokens.createdAt,
      lastUsedAt: pinDeviceTokens.lastUsedAt,
      expiresAt: pinDeviceTokens.expiresAt,
    })
    .from(pinDeviceTokens)
    .where(eq(pinDeviceTokens.userId, req.userId!))
    .orderBy(desc(pinDeviceTokens.lastUsedAt));

  const cookieToken: string | undefined = req.cookies?.[PIN_DEVICE_COOKIE];
  const devices = await Promise.all(rows.map(async (row) => ({
    id: row.id,
    label: row.label,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    isCurrentDevice: !!cookieToken && await compareToken(cookieToken, row.tokenHash),
  })));

  res.json({ data: devices });
}

export async function deletePinDevice(req: AuthRequest, res: Response): Promise<void> {
  const { id } = req.params as { id: string };
  if (!UUID_RE.test(id)) { res.status(404).json(apiError("DEVICE_NOT_FOUND")); return; }

  // Scoped to req.userId — never trust :id alone, or one user could revoke
  // another user's device token by guessing/enumerating IDs.
  const deleted = await db
    .delete(pinDeviceTokens)
    .where(and(eq(pinDeviceTokens.id, id), eq(pinDeviceTokens.userId, req.userId!)))
    .returning({ tokenHash: pinDeviceTokens.tokenHash });

  if (deleted.length === 0) { res.status(404).json(apiError("DEVICE_NOT_FOUND")); return; }

  const cookieToken: string | undefined = req.cookies?.[PIN_DEVICE_COOKIE];
  if (cookieToken && await compareToken(cookieToken, deleted[0].tokenHash)) {
    res.clearCookie(PIN_DEVICE_COOKIE, clearCookieOptions(PIN_DEVICE_COOKIE_OPTIONS));
  }

  res.json({ success: true });
}
