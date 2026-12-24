import { createHash } from "crypto";

// Account e-mails anyone can trigger by typing an address (password reset,
// verification, "account already exists") go out at most once per COOLDOWN_MS
// to one address, whatever IP the requests come from. No daily cap on purpose:
// a stranger could use it up and block the owner's recovery.
// In memory: one backend process, and a restart only allows one mail earlier.
export const COOLDOWN_MS = 2 * 60 * 1000;
const MAX_ENTRIES = 10_000;

export type MailKind = "reset" | "signup";
const sentAt = new Map<string, number>();
const keyOf = (kind: MailKind, email: string) => `${kind}:${createHash("sha256").update(email).digest("hex")}`;

/** True when a mail may go out now; the address is then on cooldown. */
export function claimMail(kind: MailKind, email: string, now = Date.now()): boolean {
  const key = keyOf(kind, email);
  const last = sentAt.get(key);
  if (last !== undefined && now - last < COOLDOWN_MS) return false;
  if (sentAt.size >= MAX_ENTRIES) {
    for (const [k, t] of sentAt) if (now - t >= COOLDOWN_MS) sentAt.delete(k);
  }
  sentAt.set(key, now);
  return true;
}

/** The mail did not go out: the next request may try again. */
export function releaseMail(kind: MailKind, email: string): void {
  sentAt.delete(keyOf(kind, email));
}

export function resetMailCooldowns(): void {
  sentAt.clear();
}
