import express from "express";
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/lib/rateLimit.js";

describe("createRateLimiter", () => {
  it("allows up to max, then returns 429 with Retry-After, then resets after the window", async () => {
    let t = 1000;
    const app = express();
    app.use(createRateLimiter({ windowMs: 10_000, max: 2, now: () => t }));
    app.get("/", (_q, r) => { r.json({ ok: true }); });
    const server = await new Promise<import("node:http").Server>(res => { const s = app.listen(0, () => res(s)); });
    const url = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}/`;
    try {
      expect((await fetch(url)).status).toBe(200);
      expect((await fetch(url)).status).toBe(200);
      const blocked = await fetch(url);
      expect(blocked.status).toBe(429);
      expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
      expect((await blocked.json()).code).toBe("rate_limited");
      t += 10_001;
      expect((await fetch(url)).status).toBe(200);
    } finally { await new Promise<void>(r => server.close(() => r())); }
  });
});
