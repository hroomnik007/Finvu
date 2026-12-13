import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { redactText } from "../lib/safeErrorLog";

// Crashes in the browser are otherwise invisible: the app posts a short
// description here and it becomes one redacted log line. No auth on purpose
// (a crash can happen before sign-in), so the body is small, validated and
// rate-limited, and nothing is stored.

const reportSchema = z.object({
  kind: z.enum(["error", "unhandledrejection", "render"]),
  message: z.string().max(2000),
  stack: z.string().max(8000).optional(),
  page: z.string().max(60).optional(),
  build: z.string().max(40).optional(),
});

export type ClientErrorReport = z.infer<typeof reportSchema>;

// Browser stacks look like "at fn (https://host/assets/x.js:1:2)" (Chrome) or
// "fn@https://host/assets/x.js:1:2" (Firefox, Safari). Only the file name,
// line and column are kept, never the full URL or anything after it.
const FRAME = /([A-Za-z0-9_.-]+\.(?:js|mjs|tsx?)):(\d+):(\d+)/;

export function clientStackFrames(stack: string | undefined, max = 6): string[] {
  if (!stack) return [];
  const out: string[] = [];
  for (const line of stack.split("\n")) {
    const m = FRAME.exec(line);
    if (m) out.push(`${m[1]}:${m[2]}:${m[3]}`);
    if (out.length >= max) break;
  }
  return out;
}

export function describeClientError(r: ClientErrorReport): string {
  const parts = [`kind=${r.kind}`];
  if (r.page) parts.push(`page=${redactText(r.page, 40)}`);
  if (r.build) parts.push(`build=${redactText(r.build, 20)}`);
  parts.push(`message=${redactText(r.message)}`);
  const frames = clientStackFrames(r.stack);
  return frames.length ? `${parts.join(" ")} at ${frames.join(" < ")}` : parts.join(" ");
}

const router = Router();

router.post(
  "/",
  rateLimit({ windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false }),
  (req, res) => {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "INVALID_BODY" });
      return;
    }
    console.warn("[client-error]", describeClientError(parsed.data));
    res.status(204).end();
  }
);

export default router;
