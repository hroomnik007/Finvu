import { eq, inArray, or } from "drizzle-orm";
import { db } from "../db";
import { savingsGoalMembers, savingsGoals } from "../db/schema";

// Goals are shared inside a household. When someone leaves it (or is removed),
// their access to the others' goals ends, and so does the others' access to
// theirs, pending invitations included. Deposits stay in the goals.
export async function endGoalSharingFor(userId: string): Promise<void> {
  await db.delete(savingsGoalMembers).where(or(
    eq(savingsGoalMembers.userId, userId),
    inArray(savingsGoalMembers.goalId, db.select({ id: savingsGoals.id }).from(savingsGoals).where(eq(savingsGoals.userId, userId))),
  ));
}
