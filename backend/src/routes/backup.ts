import { Router, type Response } from "express";
import { apiError } from "../lib/apiErrors";
import rateLimit from "express-rate-limit";
import { authenticateToken, type AuthRequest } from "../middleware/authenticate";
import { AccountLimitError } from "../lib/accountLimits";
import { buildBackup, restoreBackup, restoreSchema } from "../lib/backup";
import { zodDetails } from "../lib/validation";

const router = Router();
router.use(authenticateToken);

const perUser = (req: AuthRequest) => `u:${req.userId}`;

// A backup reads everything the user has, so it is capped like the other heavy reads
const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => perUser(req as AuthRequest),
  message: apiError("RATE_LIMITED"),
});

// Restoring rewrites the account in one transaction: a few tries per quarter hour are plenty
const restoreLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => perUser(req as AuthRequest),
  message: apiError("RATE_LIMITED"),
});

router.get("/", exportLimiter, async (req: AuthRequest, res: Response) => {
  const backup = await buildBackup(req.userId!);
  res.setHeader("Cache-Control", "no-store");
  res.json(backup);
});

router.post("/restore", restoreLimiter, async (req: AuthRequest, res: Response) => {
  const body = restoreSchema.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Validation error", code: "INVALID_BACKUP", details: zodDetails(body.error).slice(0, 20) });
    return;
  }
  try {
    res.json({ data: await restoreBackup(req.userId!, body.data.backup, body.data.mode) });
  } catch (err) {
    if (!(err instanceof AccountLimitError)) throw err;
    res.status(400).json(apiError("ACCOUNT_LIMIT_REACHED"));
  }
});

export default router;
