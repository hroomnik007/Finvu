import { describeError } from "../lib/safeErrorLog";
import { Response } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { zodDetails } from "../lib/validation";
import { db } from "../db";
import { savingsGoals, savingsDeposits, savingsGoalMembers, users, householdMembers } from "../db/schema";
import { apiError } from "../lib/apiErrors";
import { MAX_DEPOSITS, depositCount } from "../lib/accountLimits";
import { iconSchema } from "../lib/icon";
import { AuthRequest } from "../middleware/authenticate";
import { evaluateAchievements } from "../services/achievements.service";

type SavingsGoalRow = typeof savingsGoals.$inferSelect;

function normalizeGoal(row: SavingsGoalRow) {
  return {
    ...row,
    targetAmount: Number(row.targetAmount),
    savedAmount: Number(row.savedAmount),
  };
}

const createSchema = z.object({
  name: z.string().min(1).max(100),
  targetAmount: z.number().positive(),
  savedAmount: z.number().min(0).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  icon: iconSchema.optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  note: z.string().max(500).nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  targetAmount: z.number().positive().optional(),
  savedAmount: z.number().min(0).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  icon: iconSchema.optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  note: z.string().max(500).nullable().optional(),
});

// ── Shared goals (N4) ──────────────────────────────────────────────────────
// The owner may invite members of their household; an accepted member sees the
// goal and may deposit, only the owner edits, pauses or deletes it.

type GoalRole = "owner" | "member";

/** The goal and the caller's role in it (null role: no access), or null when there is no such goal. */
async function goalAccess(goalId: string, userId: string): Promise<{ goal: SavingsGoalRow; role: GoalRole | null } | null> {
  const [goal] = await db.select().from(savingsGoals).where(eq(savingsGoals.id, goalId)).limit(1);
  if (!goal) return null;
  if (goal.userId === userId) return { goal, role: "owner" };
  const [m] = await db.select({ status: savingsGoalMembers.status }).from(savingsGoalMembers)
    .where(and(eq(savingsGoalMembers.goalId, goalId), eq(savingsGoalMembers.userId, userId))).limit(1);
  return { goal, role: m?.status === "accepted" ? "member" : null };
}

/** 404 for no goal, 403 for someone else's; true when the caller may use it. */
async function canUse(goalId: string, req: AuthRequest, res: Response): Promise<boolean> {
  const access = await goalAccess(goalId, req.userId!);
  if (!access) { res.status(404).json({ error: "Not found" }); return false; }
  if (!access.role) { res.status(403).json({ error: "Forbidden" }); return false; }
  return true;
}

/** People in the goals (owner first) and what each has deposited, for goals that have members. */
async function sharingOf(goalIds: string[]) {
  if (!goalIds.length) return new Map<string, { members: { userId: string; name: string; avatarUrl: string | null; status: string }[]; contributions: { userId: string; amount: number }[] }>();
  const [memberRows, sums] = await Promise.all([
    db.select({ goalId: savingsGoalMembers.goalId, userId: savingsGoalMembers.userId, status: savingsGoalMembers.status, name: users.name, avatarUrl: users.avatarUrl })
      .from(savingsGoalMembers).innerJoin(users, eq(users.id, savingsGoalMembers.userId))
      .where(inArray(savingsGoalMembers.goalId, goalIds)),
    db.select({ goalId: savingsDeposits.goalId, userId: savingsDeposits.userId, amount: sql<string>`SUM(${savingsDeposits.amount})` })
      .from(savingsDeposits).where(inArray(savingsDeposits.goalId, goalIds))
      .groupBy(savingsDeposits.goalId, savingsDeposits.userId),
  ]);
  const out = new Map<string, { members: { userId: string; name: string; avatarUrl: string | null; status: string }[]; contributions: { userId: string; amount: number }[] }>();
  for (const m of memberRows) {
    if (!out.has(m.goalId)) out.set(m.goalId, { members: [], contributions: [] });
    out.get(m.goalId)!.members.push({ userId: m.userId, name: m.name, avatarUrl: m.avatarUrl, status: m.status });
  }
  for (const c of sums) out.get(c.goalId)?.contributions.push({ userId: c.userId, amount: Number(c.amount) });
  return out;
}

export async function listSavingsGoals(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const shared = await db.select({ goalId: savingsGoalMembers.goalId }).from(savingsGoalMembers)
    .where(and(eq(savingsGoalMembers.userId, userId), eq(savingsGoalMembers.status, "accepted")));
  const sharedIds = shared.map(r => r.goalId);
  const rows = await db
    .select({ goal: savingsGoals, ownerName: users.name, ownerAvatar: users.avatarUrl })
    .from(savingsGoals)
    .innerJoin(users, eq(users.id, savingsGoals.userId))
    .where(sharedIds.length
      ? sql`${savingsGoals.userId} = ${userId} OR ${inArray(savingsGoals.id, sharedIds)}`
      : eq(savingsGoals.userId, userId))
    .orderBy(sql`${savingsGoals.deadline} ASC NULLS LAST`);
  const sharing = await sharingOf(rows.map(r => r.goal.id));
  res.json({
    data: rows.map(({ goal, ownerName, ownerAvatar }) => {
      const s = sharing.get(goal.id);
      return {
        ...normalizeGoal(goal),
        role: goal.userId === userId ? "owner" : "member",
        // Only goals that have someone invited carry the sharing details
        ...(s ? { owner: { userId: goal.userId, name: ownerName, avatarUrl: ownerAvatar }, members: s.members, contributions: s.contributions } : {}),
      };
    }),
  });
}

// GET /api/savings/invites — goals the caller was invited to and has not answered
export async function listInvites(req: AuthRequest, res: Response): Promise<void> {
  const rows = await db
    .select({ goalId: savingsGoals.id, name: savingsGoals.name, icon: savingsGoals.icon, targetAmount: savingsGoals.targetAmount, savedAmount: savingsGoals.savedAmount, fromName: users.name })
    .from(savingsGoalMembers)
    .innerJoin(savingsGoals, eq(savingsGoals.id, savingsGoalMembers.goalId))
    .innerJoin(users, eq(users.id, savingsGoalMembers.invitedBy))
    .where(and(eq(savingsGoalMembers.userId, req.userId!), eq(savingsGoalMembers.status, "pending")));
  res.json({ data: rows.map(r => ({ ...r, targetAmount: Number(r.targetAmount), savedAmount: Number(r.savedAmount) })) });
}

// POST /api/savings/:id/members { userId } — the owner invites a member of their household
export async function inviteMember(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  const body = z.object({ userId: z.string().uuid() }).safeParse(req.body);
  if (!body.success) { res.status(400).json(apiError("INVALID_REQUEST")); return; }
  const access = await goalAccess(goalId, req.userId!);
  if (!access) { res.status(404).json({ error: "Not found" }); return; }
  if (access.role !== "owner") { res.status(403).json({ error: "Forbidden" }); return; }
  const invitee = body.data.userId;
  if (invitee === req.userId) { res.status(400).json(apiError("GOAL_INVITE_NOT_IN_HOUSEHOLD")); return; }

  // Both in the same household, as the household itself sees it (membership row + users.household_id)
  const [me] = await db.select({ householdId: users.householdId }).from(users).where(eq(users.id, req.userId!)).limit(1);
  const hh = me?.householdId;
  const peers = hh == null ? [] : await db.select({ userId: householdMembers.userId })
    .from(householdMembers).innerJoin(users, eq(users.id, householdMembers.userId))
    .where(and(eq(householdMembers.householdId, hh), eq(users.householdId, hh), inArray(householdMembers.userId, [req.userId!, invitee])));
  if (peers.length !== 2) { res.status(400).json(apiError("GOAL_INVITE_NOT_IN_HOUSEHOLD")); return; }

  const inserted = await db.insert(savingsGoalMembers)
    .values({ goalId, userId: invitee, invitedBy: req.userId! })
    .onConflictDoNothing()
    .returning({ userId: savingsGoalMembers.userId });
  if (!inserted.length) { res.status(409).json(apiError("GOAL_INVITE_EXISTS")); return; }
  res.status(201).json({ success: true });
}

// POST /api/savings/:id/accept — the invited member joins; their Sporenie turns on
export async function acceptInvite(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  const userId = req.userId!;
  const accepted = await db.transaction(async (tx) => {
    const rows = await tx.update(savingsGoalMembers)
      .set({ status: "accepted", respondedAt: new Date() })
      .where(and(eq(savingsGoalMembers.goalId, goalId), eq(savingsGoalMembers.userId, userId), eq(savingsGoalMembers.status, "pending"),
        // Still in the goal owner's household
        sql`EXISTS (SELECT 1 FROM savings_goals g JOIN users o ON o.id = g.user_id JOIN users me ON me.id = ${userId}
          WHERE g.id = ${goalId} AND o.household_id = me.household_id)`))
      .returning({ goalId: savingsGoalMembers.goalId });
    if (rows.length) await tx.update(users).set({ savingsEnabled: true, updatedAt: new Date() }).where(eq(users.id, userId));
    return rows.length > 0;
  });
  if (!accepted) { res.status(404).json(apiError("GOAL_INVITE_NOT_FOUND")); return; }
  res.json({ success: true });
}

// POST /api/savings/:id/decline — the invitation is dropped
export async function declineInvite(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  const rows = await db.delete(savingsGoalMembers)
    .where(and(eq(savingsGoalMembers.goalId, goalId), eq(savingsGoalMembers.userId, req.userId!), eq(savingsGoalMembers.status, "pending")))
    .returning({ goalId: savingsGoalMembers.goalId });
  if (!rows.length) { res.status(404).json(apiError("GOAL_INVITE_NOT_FOUND")); return; }
  res.json({ success: true });
}

// DELETE /api/savings/:id/members/:userId — the owner removes someone (or an
// invitation), a member leaves. Deposits stay: they are the depositor's money in the goal.
export async function removeMember(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  const target = req.params["userId"] as string;
  const [goal] = await db.select({ userId: savingsGoals.userId }).from(savingsGoals).where(eq(savingsGoals.id, goalId)).limit(1);
  if (!goal) { res.status(404).json({ error: "Not found" }); return; }
  if (goal.userId !== req.userId && target !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  const rows = await db.delete(savingsGoalMembers)
    .where(and(eq(savingsGoalMembers.goalId, goalId), eq(savingsGoalMembers.userId, target)))
    .returning({ userId: savingsGoalMembers.userId });
  if (!rows.length) { res.status(404).json(apiError("MEMBER_NOT_FOUND")); return; }
  res.json({ success: true });
}

export async function createSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  const body = createSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }

  const { targetAmount, savedAmount, ...rest } = body.data;
  const [row] = await db
    .insert(savingsGoals)
    .values({
      ...rest,
      userId: req.userId!,
      targetAmount: String(targetAmount),
      savedAmount: savedAmount != null ? String(savedAmount) : "0",
    })
    .returning();

  let newlyUnlockedAchievements: string[] = [];
  try {
    ({ newlyUnlocked: newlyUnlockedAchievements } = await evaluateAchievements(req.userId!));
  } catch (err) {
    console.error('achievement eval failed:', describeError(err));
  }
  res.status(201).json({ data: normalizeGoal(row), newlyUnlockedAchievements });
}

export async function updateSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  const id = req.params["id"] as string;

  const [existing] = await db
    .select({ userId: savingsGoals.userId })
    .from(savingsGoals)
    .where(eq(savingsGoals.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Savings goal not found" });
    return;
  }
  if (existing.userId !== req.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const body = updateSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }

  if (Object.keys(body.data).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  const { targetAmount, savedAmount, ...rest } = body.data;
  const setData = {
    ...rest,
    ...(targetAmount !== undefined ? { targetAmount: String(targetAmount) } : {}),
    ...(savedAmount !== undefined ? { savedAmount: String(savedAmount) } : {}),
    updatedAt: new Date(),
  };

  const [updated] = await db
    .update(savingsGoals)
    .set(setData)
    .where(eq(savingsGoals.id, id))
    .returning();

  res.json({ data: normalizeGoal(updated) });
}

export async function pauseSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  const id = req.params["id"] as string;
  const [existing] = await db.select({ userId: savingsGoals.userId }).from(savingsGoals).where(eq(savingsGoals.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Savings goal not found" }); return; }
  if (existing.userId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  const [updated] = await db.update(savingsGoals).set({ paused: true, updatedAt: new Date() }).where(eq(savingsGoals.id, id)).returning();
  res.json({ data: normalizeGoal(updated) });
}

export async function resumeSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  const id = req.params["id"] as string;
  const [existing] = await db.select({ userId: savingsGoals.userId }).from(savingsGoals).where(eq(savingsGoals.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Savings goal not found" }); return; }
  if (existing.userId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  const [updated] = await db.update(savingsGoals).set({ paused: false, updatedAt: new Date() }).where(eq(savingsGoals.id, id)).returning();
  res.json({ data: normalizeGoal(updated) });
}

// PATCH /api/savings/:id/archive and /unarchive — owner only; the goal and its deposits stay
async function setArchived(req: AuthRequest, res: Response, archivedAt: Date | null): Promise<void> {
  const id = req.params["id"] as string;
  const [existing] = await db.select({ userId: savingsGoals.userId }).from(savingsGoals).where(eq(savingsGoals.id, id)).limit(1);
  if (!existing) { res.status(404).json({ error: "Savings goal not found" }); return; }
  if (existing.userId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  const [updated] = await db.update(savingsGoals).set({ archivedAt, updatedAt: new Date() }).where(eq(savingsGoals.id, id)).returning();
  res.json({ data: normalizeGoal(updated) });
}

export async function archiveSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  await setArchived(req, res, new Date());
}

export async function unarchiveSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  await setArchived(req, res, null);
}

export async function deleteSavingsGoal(req: AuthRequest, res: Response): Promise<void> {
  const id = req.params["id"] as string;

  const [existing] = await db
    .select({ userId: savingsGoals.userId })
    .from(savingsGoals)
    .where(eq(savingsGoals.id, id))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Savings goal not found" });
    return;
  }
  if (existing.userId !== req.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  await db.delete(savingsGoals).where(eq(savingsGoals.id, id));
  res.json({ success: true });
}

function normalizeDeposit(d: typeof savingsDeposits.$inferSelect) {
  // userId: who deposited (a shared goal shows it)
  return { id: d.id, amount: Number(d.amount), date: d.createdAt.toISOString(), userId: d.userId };
}

export async function listDeposits(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  if (!(await canUse(goalId, req, res))) return;

  const rows = await db.select().from(savingsDeposits)
    .where(eq(savingsDeposits.goalId, goalId))
    .orderBy(sql`${savingsDeposits.createdAt} DESC`)
    .limit(20);
  res.json({ data: rows.map(normalizeDeposit) });
}

export async function addDeposit(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  // The owner and accepted members deposit; each deposit is the depositor's own money
  if (!(await canUse(goalId, req, res))) return;

  const body = z.object({ amount: z.number().positive().max(9_999_999_999.99) }).safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Invalid amount" }); return; }

  if (await depositCount(req.userId!) >= MAX_DEPOSITS) { res.status(400).json(apiError("ACCOUNT_LIMIT_REACHED")); return; }

  // Increment in SQL (not read-modify-write in JS) so concurrent deposits can't
  // overwrite each other, and keep deposit + total in one transaction.
  const { deposit, updated } = await db.transaction(async (tx) => {
    const [deposit] = await tx.insert(savingsDeposits).values({
      goalId,
      userId: req.userId!,
      amount: String(body.data.amount),
    }).returning();

    const [updated] = await tx.update(savingsGoals)
      .set({ savedAmount: sql`${savingsGoals.savedAmount} + ${String(body.data.amount)}::numeric`, updatedAt: new Date() })
      .where(eq(savingsGoals.id, goalId))
      .returning();
    return { deposit, updated };
  });

  res.status(201).json({ data: { goal: normalizeGoal(updated), deposit: normalizeDeposit(deposit) } });
}

export async function deleteDeposit(req: AuthRequest, res: Response): Promise<void> {
  const goalId = req.params["id"] as string;
  const depositId = req.params["depositId"] as string;
  if (!(await goalAccess(goalId, req.userId!))?.role) { res.status(404).json({ error: "Deposit not found" }); return; }

  // Only the request that really removes the row lowers the goal: of several
  // parallel deletes of one deposit the others find nothing.
  const updated = await db.transaction(async (tx) => {
    const [deposit] = await tx.delete(savingsDeposits)
      .where(and(
        eq(savingsDeposits.id, depositId),
        eq(savingsDeposits.goalId, goalId),
        eq(savingsDeposits.userId, req.userId!),
      ))
      .returning({ amount: savingsDeposits.amount });
    if (!deposit) return null;
    const [row] = await tx.update(savingsGoals)
      .set({ savedAmount: sql`GREATEST(0, ${savingsGoals.savedAmount} - ${String(deposit.amount)}::numeric)`, updatedAt: new Date() })
      .where(eq(savingsGoals.id, goalId))
      .returning();
    return row;
  });
  if (!updated) { res.status(404).json({ error: "Deposit not found" }); return; }

  res.json({ data: normalizeGoal(updated) });
}
