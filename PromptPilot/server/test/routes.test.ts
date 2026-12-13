import { afterEach, describe, expect, it } from "vitest";
import { fakeProvider, start } from "./helpers.js";

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; });

describe("POST /api/generate", () => {
  it("returns text, model, provider and usage", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    const res = await s.post("/api/generate", { prompt: "hello", model: "fake-2" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "echo:hello", model: "fake-2", usage: { totalTokens: 3 }, provider: "fake" });
  });
  it("passes system instructions and params to the provider", async () => {
    let seen: unknown;
    const s = await start([fakeProvider({ generate: async r => { seen = { system: r.system, params: r.params }; return { text: "ok", model: r.model }; } })]); close = s.close;
    await s.post("/api/generate", { prompt: "p", system: "Be brief.", params: { temperature: 0.2, maxOutputTokens: 50 } });
    expect(seen).toEqual({ system: "Be brief.", params: { temperature: 0.2, maxOutputTokens: 50 } });
  });
  it("keeps the legacy /gemini alias bound to the gemini provider", async () => {
    const s = await start([fakeProvider({ id: "gemini", name: "Gemini" })]); close = s.close;
    const res = await s.post("/api/generate/gemini", { prompt: "x" });
    expect(res.status).toBe(200); expect((await res.json()).provider).toBe("gemini");
  });
  it("returns 400 with a consistent body for bad input and malformed JSON", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    const a = await s.post("/api/generate", { prompt: "" });
    expect(a.status).toBe(400); expect(await a.json()).toMatchObject({ code: "invalid_request", error: expect.any(String) });
    const b = await s.post("/api/generate", "{not json", true);
    expect(b.status).toBe(400); expect((await b.json()).code).toBe("invalid_request");
  });
  it("returns 413 for an oversized body", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    const res = await s.post("/api/generate", { prompt: "x".repeat(300_000) });
    expect(res.status).toBe(413);
  });
  it("returns 503 when the provider has no key", async () => {
    const s = await start([fakeProvider({ isConfigured: () => false })]); close = s.close;
    const res = await s.post("/api/generate", { prompt: "x" });
    expect(res.status).toBe(503); expect((await res.json()).code).toBe("provider_not_configured");
  });
  it("maps provider failures to safe errors and never returns raw upstream text", async () => {
    const s = await start([fakeProvider({ generate: async () => { throw Object.assign(new Error("upstream said sk-LEAK"), { status: 429 }); } })]); close = s.close;
    const res = await s.post("/api/generate", { prompt: "x" });
    const body = await res.json();
    expect(res.status).toBe(429); expect(body.code).toBe("provider_rate_limited"); expect(JSON.stringify(body)).not.toContain("sk-LEAK");
  });
  it("returns 504 when the provider exceeds the timeout", async () => {
    const s = await start([fakeProvider({ generate: r => new Promise((_ok, no) => r.signal?.addEventListener("abort", () => no(Object.assign(new Error("x"), { name: "AbortError" })))) })], { timeoutMs: 50 }); close = s.close;
    const res = await s.post("/api/generate", { prompt: "x" });
    expect(res.status).toBe(504); expect((await res.json()).code).toBe("provider_timeout");
  });
  it("never logs prompt or system text", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    await s.post("/api/generate", { prompt: "TOP-SECRET-PROMPT", system: "TOP-SECRET-SYSTEM" });
    await s.post("/api/generate", { prompt: "TOP-SECRET-PROMPT", model: "bad" });
    expect(s.logs.length).toBeGreaterThan(0);
    expect(s.logs.join("\n")).not.toContain("TOP-SECRET");
  });
  it("rate limits after the configured maximum", async () => {
    const s = await start([fakeProvider()], { rateLimit: { windowMs: 60_000, max: 2 } }); close = s.close;
    expect((await s.post("/api/generate", { prompt: "a" })).status).toBe(200);
    expect((await s.post("/api/generate", { prompt: "a" })).status).toBe(200);
    expect((await s.post("/api/generate", { prompt: "a" })).status).toBe(429);
  });
});

describe("status and misc routes", () => {
  it("reports configuration without exposing keys", async () => {
    process.env.FAKE_KEY = "should-never-appear";
    const s = await start([fakeProvider()]); close = s.close;
    const text = await (await fetch(s.base + "/api/status")).text();
    expect(JSON.parse(text).providers[0]).toMatchObject({ id: "fake", configured: true, envVar: "FAKE_KEY" });
    expect(text).not.toContain("should-never-appear");
    delete process.env.FAKE_KEY;
  });
  it("returns JSON 404 for unknown API routes and sets security headers", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    const res = await fetch(s.base + "/api/nope");
    expect(res.status).toBe(404); expect((await res.json()).code).toBe("not_found");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-powered-by")).toBeNull();
  });
});

describe("hardening", () => {
  it("applies a general limit to every API route, not just generation", async () => {
    const s = await start([fakeProvider()], { globalRateLimit: { windowMs: 60_000, max: 3 } }); close = s.close;
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await fetch(s.base + "/api/status")).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
  it("sets privacy and framing headers on API responses", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    const res = await fetch(s.base + "/api/health");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer"); expect(res.headers.get("x-frame-options")).toBe("DENY");
  });
  it("rejects non-JSON bodies cleanly", async () => {
    const s = await start([fakeProvider()]); close = s.close;
    const res = await fetch(s.base + "/api/generate", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "hello" });
    expect(res.status).toBe(400); expect((await res.json()).code).toBe("invalid_request");
  });
  it("only allows configured browser origins", async () => {
    const s = await start([fakeProvider()], { clientOrigins: ["http://localhost:5173"] }); close = s.close;
    const ok = await fetch(s.base + "/api/health", { headers: { Origin: "http://localhost:5173" } });
    const other = await fetch(s.base + "/api/health", { headers: { Origin: "https://evil.example" } });
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});
