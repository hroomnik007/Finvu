import { Response } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { tags, transactions } from "../db/schema";
import { AuthRequest } from "../middleware/authenticate";
import { zodDetails } from "../lib/validation";

// Tags (N7): a label across categories for a trip or a project. The list carries
// what was spent under each tag (expenses, all time) so the app can show what the
// whole trip cost against the tag's optional budget.

const tagSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().max(20).nullable().optional(),
  budget: z.number().positive().max(9_999_999_999.99).nullable().optional(),
});

function toApi(row: { id: string; name: string; color: string | null; budget: string | null; createdAt: Date }, spent = 0, count = 0) {
  return { id: row.id, name: row.name, color: row.color, budget: row.budget === null ? null : Number(row.budget), createdAt: row.createdAt, spent, count };
}

export async function listTags(req: AuthRequest, res: Response): Promise<void> {
  const userId = req.userId!;
  const [rows, totals] = await Promise.all([
    db.select().from(tags).where(eq(tags.userId, userId)).orderBy(asc(tags.createdAt)),
    db.select({
      tagId: transactions.tagId,
      spent: sql<string>`coalesce(sum(${transactions.amount}), 0)`,
      count: sql<number>`count(*)::int`,
    })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.type, "expense"), sql`${transactions.tagId} is not null`))
      .groupBy(transactions.tagId),
  ]);
  const byTag = new Map(totals.map((t) => [t.tagId, t]));
  res.json({ data: rows.map((r) => toApi(r, Number(byTag.get(r.id)?.spent ?? 0), byTag.get(r.id)?.count ?? 0)) });
}

export async function createTag(req: AuthRequest, res: Response): Promise<void> {
  const body = tagSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }
  const { name, color, budget } = body.data;
  const [row] = await db
    .insert(tags)
    .values({ userId: req.userId!, name, color: color ?? null, budget: budget == null ? null : String(budget) })
    .returning();
  res.status(201).json({ data: toApi(row) });
}

export async function updateTag(req: AuthRequest, res: Response): Promise<void> {
  const body = tagSchema.partial().safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", details: zodDetails(body.error) });
    return;
  }
  const patch: Record<string, unknown> = {};
  if (body.data.name !== undefined) patch.name = body.data.name;
  if (body.data.color !== undefined) patch.color = body.data.color;
  if (body.data.budget !== undefined) patch.budget = body.data.budget === null ? null : String(body.data.budget);
  if (Object.keys(patch).length === 0) {
    res.status(400).json({ error: "Validation error" });
    return;
  }
  const [row] = await db
    .update(tags)
    .set(patch)
    .where(and(eq(tags.id, req.params["id"] as string), eq(tags.userId, req.userId!)))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Tag not found" });
    return;
  }
  res.json({ data: toApi(row) });
}

// Deleting a tag keeps its payments; they only lose the tag (ON DELETE SET NULL).
export async function deleteTag(req: AuthRequest, res: Response): Promise<void> {
  const [row] = await db
    .delete(tags)
    .where(and(eq(tags.id, req.params["id"] as string), eq(tags.userId, req.userId!)))
    .returning({ id: tags.id });
  if (!row) {
    res.status(404).json({ error: "Tag not found" });
    return;
  }
  res.json({ success: true });
}
