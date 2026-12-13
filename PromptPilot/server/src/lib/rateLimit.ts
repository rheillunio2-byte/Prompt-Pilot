import type { NextFunction, Request, Response } from "express";
import { ApiError, toBody } from "./errors.js";

type Options = { windowMs: number; max: number; now?: () => number };

/** Fixed-window in-memory limiter keyed by client IP. Fine for a single-process local/dev server; use a shared store when scaling out. */
export function createRateLimiter({ windowMs, max, now = Date.now }: Options) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const t = now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
    const key = req.ip ?? "unknown";
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) { entry = { count: 0, resetAt: t + windowMs }; hits.set(key, entry); }
    entry.count++;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    if (entry.count > max) {
      const retry = Math.max(1, Math.ceil((entry.resetAt - t) / 1000));
      res.setHeader("Retry-After", String(retry));
      return res.status(429).json(toBody(new ApiError(429, "rate_limited", `Too many requests. Try again in ${retry} s.`, retry)));
    }
    next();
  };
}
