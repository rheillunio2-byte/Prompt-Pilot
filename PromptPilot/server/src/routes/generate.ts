import { Router, type Request, type Response } from "express";
import { ApiError, fromUpstream, toBody } from "../lib/errors.js";
import { parseGenerateBody } from "../lib/validate.js";
import type { Registry } from "../providers/index.js";

export type GenerateOptions = { registry: Registry; timeoutMs: number; log?: (line: string) => void };

export function createGenerateRouter({ registry, timeoutMs, log = console.log }: GenerateOptions) {
  const router = Router();

  const handle = (forced?: string) => async (req: Request, res: Response) => {
    const started = Date.now();
    let providerId = forced ?? "unknown", model = "unknown";
    try {
      const v = parseGenerateBody(req.body, registry, forced);
      providerId = v.provider.id; model = v.model;
      // Abort the upstream call on timeout, or if the browser disconnects before we answer (the user pressed Stop).
      const disconnect = new AbortController();
      res.on("close", () => { if (!res.writableEnded) disconnect.abort(); });
      const timeout = AbortSignal.timeout(timeoutMs);
      const signal = AbortSignal.any([timeout, disconnect.signal]);
      try {
        const result = await v.provider.generate({ prompt: v.prompt, model: v.model, system: v.system, params: v.params, signal });
        log(`generate ok provider=${providerId} model=${model} ms=${Date.now() - started}`);
        return res.json({ ...result, provider: providerId });
      } catch (err) {
        // An abort caused by our own timeout is a timeout, not a cancellation.
        if (timeout.aborted && !disconnect.signal.aborted) throw new ApiError(504, "provider_timeout", `${v.provider.name} did not respond in time. Try again or choose a faster model.`);
        throw err instanceof ApiError ? err : fromUpstream(v.provider.name, err);
      }
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(500, "internal", "Unexpected server error.");
      // Only metadata is logged: never prompt text, system instructions, keys, or raw provider messages.
      log(`generate fail provider=${providerId} model=${model} code=${e.code} status=${e.status} ms=${Date.now() - started}`);
      if (e.retryAfterSec) res.setHeader("Retry-After", String(e.retryAfterSec));
      if (!res.headersSent) res.status(e.status).json(toBody(e));
    }
  };

  router.post("/", handle());
  // Backwards-compatible alias for 4.0 clients.
  router.post("/gemini", handle("gemini"));
  return router;
}
