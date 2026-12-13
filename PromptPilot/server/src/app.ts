import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { ApiError, toBody } from "./lib/errors.js";
import { createRateLimiter } from "./lib/rateLimit.js";
import { createGenerateRouter } from "./routes/generate.js";
import { createStatusRouter } from "./routes/status.js";
import { registry as defaultRegistry, type Registry } from "./providers/index.js";

export type AppOptions = {
  registry?: Registry;
  clientOrigins?: string[];
  timeoutMs?: number;
  rateLimit?: { windowMs: number; max: number };
  /** Applies to every /api route, including cheap ones such as /api/status. */
  globalRateLimit?: { windowMs: number; max: number };
  trustProxy?: boolean;
  log?: (line: string) => void;
};

const intEnv = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export function createApp(opts: AppOptions = {}) {
  const registry = opts.registry ?? defaultRegistry;
  const origins = opts.clientOrigins ?? (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map(s => s.trim()).filter(Boolean);
  const timeoutMs = opts.timeoutMs ?? intEnv("PROVIDER_TIMEOUT_MS", 60_000);
  const rate = opts.rateLimit ?? { windowMs: 60_000, max: intEnv("RATE_LIMIT_PER_MINUTE", 30) };
  const globalRate = opts.globalRateLimit ?? { windowMs: 60_000, max: intEnv("API_RATE_LIMIT_PER_MINUTE", 300) };
  const log = opts.log ?? console.log;

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", opts.trustProxy ?? process.env.TRUST_PROXY === "1");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });
  app.use(cors({ origin: origins }));
  // 256 KB comfortably covers the 30k-character prompt plus 10k-character system limits.
  app.use(express.json({ limit: "256kb" }));

  app.use("/api", createRateLimiter(globalRate));
  app.get("/api/health", (_req, res) => { res.json({ status: "ok", service: "PromptPilot API" }); });
  app.use("/api/status", createStatusRouter(registry));
  app.use("/api/generate", createRateLimiter(rate), createGenerateRouter({ registry, timeoutMs, log }));

  app.use("/api", (_req, res) => { res.status(404).json(toBody(new ApiError(404, "not_found", "Unknown API route."))); });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    const type = (err as { type?: string } | null)?.type;
    const e = type === "entity.too.large" ? new ApiError(413, "payload_too_large", "Request body is too large.")
      : type === "entity.parse.failed" ? new ApiError(400, "invalid_request", "Request body is not valid JSON.")
      : new ApiError(500, "internal", "Unexpected server error.");
    if (e.status === 500) log("unhandled server error");
    res.status(e.status).json(toBody(e));
  };
  app.use(onError);
  return app;
}
