import { describeError } from "./lib/safeErrorLog";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import compression from "compression";
import cors from "cors";
import cookieParser from "cookie-parser";
import cron from "node-cron";
import { sql } from "drizzle-orm";
import { env } from "./config/env";
import { errorHandler } from "./middleware/errorHandler";
import { startMidMonthReportJob } from "./jobs/midMonthReport";
import { startMonthlyReportJob } from "./jobs/monthlyReport";
import { startCleanupJob } from "./jobs/cleanup";
import authRouter from "./routes/auth";
import transactionsRouter from "./routes/transactions";
import categoriesRouter from "./routes/categories";
import categoryRulesRouter from "./routes/categoryRules";
import subscriptionsRouter from "./routes/subscriptions";
import adminRouter from "./routes/admin";
import householdsRouter from "./routes/households";
import savingsRouter from "./routes/savings";
import tagsRouter from "./routes/tags";
import notificationsRouter from "./routes/notifications";
import achievementsRouter from "./routes/achievements";
import backupRouter from "./routes/backup";
import clientErrorsRouter from "./routes/clientErrors";
import { authenticateToken, AuthRequest } from "./middleware/authenticate";
import { db, pool, warnIfSuperuser } from "./db";
import { checkDatabase } from "./lib/health";
import { createShutdown } from "./lib/shutdown";

const app = express();

app.set("trust proxy", 1);

const allowedOrigins =
  env.NODE_ENV === "production"
    ? ["https://finvu.pedani.eu"]
    : ["http://localhost:5173", "http://localhost:3000"];

// crossOriginResourcePolicy must allow cross-origin so the frontend origin
// (finvu.pedani.eu) can embed avatars served from api.pedani.eu/uploads.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(compression());
app.use(
  cors({
    // Use a function so that requests without an Origin header (PWA standalone
    // mode on some mobile browsers) are allowed through instead of rejected.
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(Object.assign(new Error(`Origin ${origin} not allowed`), { status: 403 }));
      }
    },
    credentials: true,
    // allowedHeaders is left unset on purpose: cors then reflects the
    // preflight's Access-Control-Request-Headers, which lets the client send
    // Idempotency-Key. The replay marker has to be exposed explicitly.
    exposedHeaders: ["Idempotent-Replayed", "Retry-After"],
  })
);
// Only the avatar upload needs a large body (base64 photo); everything else
// gets a tight limit so oversized payloads are rejected early.
const jsonDefault = express.json({ limit: "1mb" });
const jsonAvatar = express.json({ limit: "15mb" });
// A restored backup carries every transaction the user has
const jsonBackup = express.json({ limit: "25mb" });
// The 15mb parser runs only after the caller is authenticated — otherwise anyone
// could make the server buffer 15mb bodies on that path.
app.use((req, res, next) =>
  req.path === "/api/auth/avatar"
    ? authenticateToken(req as AuthRequest, res, () => jsonAvatar(req, res, next)).catch(next)
    : req.path === "/api/backup/restore"
      ? authenticateToken(req as AuthRequest, res, () => jsonBackup(req, res, next)).catch(next)
      : jsonDefault(req, res, next)
);
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());

// Uploaded files (avatars) — URLs carry a ?v= cache-buster, so long immutable caching is safe
app.use(
  "/uploads",
  express.static(path.resolve(env.UPLOAD_DIR), { maxAge: "365d", immutable: true, fallthrough: false })
);

app.get("/api/health", async (_req, res) => {
  const dbOk = await checkDatabase(() => db.execute(sql`select 1`));
  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? "ok" : "degraded",
    db: dbOk ? "ok" : "unreachable",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRouter);
app.use("/api/transactions", transactionsRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/category-rules", categoryRulesRouter);
app.use("/api/subscriptions", subscriptionsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/households", authenticateToken, householdsRouter);
app.use("/api/savings", savingsRouter);
app.use("/api/tags", tagsRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/achievements", achievementsRouter);
app.use("/api/backup", backupRouter);
app.use("/api/client-errors", clientErrorsRouter);

app.use(errorHandler);

process.on("unhandledRejection", (reason) => {
  console.error("[process] unhandledRejection:", describeError(reason));
});

const server = app.listen(env.PORT, () => {
  console.log(`Server running on port ${env.PORT} [${env.NODE_ENV}]`);
  startMidMonthReportJob();
  startMonthlyReportJob();
  startCleanupJob();
  if (env.NODE_ENV === "production") void warnIfSuperuser();
});

const shutdown = createShutdown({
  stopJobs: () => cron.getTasks().forEach((task) => task.stop()),
  closeServer: () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      // Idle keep-alive sockets would otherwise hold close() open until they time out
      server.closeIdleConnections();
    }),
  closeDb: () => pool.end(),
  exit: (code) => process.exit(code),
});
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

export default app;
