// The account's sign-in sessions: list, revoke, keep-alive and check.
import { Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users, userSessions } from "../db/schema";
import { AuthRequest } from "../middleware/authenticate";
import { UUID_RE } from "./authShared";
export async function sessionCheck(req: AuthRequest, res: Response): Promise<void> {
  const [row] = await db
    .select({ lastActiveAt: users.lastActiveAt, autoLockMinutes: users.autoLockMinutes })
    .from(users)
    .where(eq(users.id, req.userId!))
    .limit(1);

  if (!row) { res.status(404).json({ error: "User not found" }); return; }

  if (row.autoLockMinutes === null) {
    res.json({ valid: true });
    return;
  }
  if (row.autoLockMinutes === 0) {
    res.json({ valid: false, reason: "timeout" });
    return;
  }
  const TIMEOUT_MS = row.autoLockMinutes * 60 * 1000;
  if (row.lastActiveAt && Date.now() - row.lastActiveAt.getTime() > TIMEOUT_MS) {
    res.json({ valid: false, reason: "timeout" });
  } else {
    res.json({ valid: true });
  }
}

export async function getSessions(req: AuthRequest, res: Response): Promise<void> {
  const sessions = await db
    .select()
    .from(userSessions)
    .where(eq(userSessions.userId, req.userId!))
    .orderBy(userSessions.createdAt)
  res.json({ data: sessions })
}

export async function deleteSession(req: AuthRequest, res: Response): Promise<void> {
  const { id } = req.params as { id: string }
  // A malformed id would make Postgres throw (500); treat it as not found
  if (!UUID_RE.test(id)) {
    res.status(404).json({ error: 'Session not found' })
    return
  }
  const [session] = await db
    .select({ id: userSessions.id, userId: userSessions.userId })
    .from(userSessions)
    .where(eq(userSessions.id, id))
    .limit(1)
  if (!session || session.userId !== req.userId!) {
    res.status(404).json({ error: 'Session not found' })
    return
  }
  await db.delete(userSessions).where(eq(userSessions.id, id))
  res.json({ success: true })
}

export async function pingSession(req: AuthRequest, res: Response): Promise<void> {
  res.json({ ok: true });
}
