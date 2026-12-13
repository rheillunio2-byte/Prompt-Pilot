import { describe, expect, it } from "vitest";
import { capRuns, normalizePrompt, normalizeRun, normalizeSnapshot, RUN_LIMIT } from "../src/lib/storage";
import type { RunRecord } from "../src/types";

const NOW = Date.parse("2026-12-12T12:00:00Z");
const run = (over: Partial<RunRecord> = {}): RunRecord => ({ id: "r", kind: "playground", prompt: "p", model: "m", output: "o", createdAt: "2026-12-12T10:00:00.000Z", durationMs: 100, ...over });

describe("normalizePrompt", () => {
  it("rejects non-objects and missing text", () => {
    expect(normalizePrompt(null)).toBeNull(); expect(normalizePrompt("x")).toBeNull();
    expect(normalizePrompt({ title: "t" })).toBeNull(); expect(normalizePrompt({ body: "b" })).toBeNull();
  });
  it("keeps a valid 4.0 prompt", () => {
    const p = normalizePrompt({ id: "a", title: "T", body: "B", category: "Writing", tags: ["x", 5], favorite: true, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-02-01T00:00:00Z" }, NOW);
    expect(p).toMatchObject({ id: "a", title: "T", category: "Writing", tags: ["x"], favorite: true, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" });
  });
  it("migrates 3.0 prompts: free-text age, renamed category, seed newline bug", () => {
    const p = normalizePrompt({ id: "p2", title: "Review", body: "a\\nb", category: "Development", updated: "2 days ago" }, NOW)!;
    expect(p.category).toBe("Programming"); expect(p.body).toBe("a\nb");
    expect(p.updatedAt).toBe(new Date(NOW - 2 * 86_400_000).toISOString()); expect(p.createdAt).toBe(p.updatedAt);
  });
  it("generates an id and defaults the category when missing", () => {
    const p = normalizePrompt({ title: "T", body: "B" }, NOW)!;
    expect(p.id.length).toBeGreaterThan(3); expect(p.category).toBe("General");
  });
});

describe("normalizeSnapshot / normalizeRun", () => {
  it("rejects records without the required text fields", () => {
    expect(normalizeSnapshot({ title: "x" })).toBeNull();
    expect(normalizeRun({ prompt: "p", model: "m" })).toBeNull();
    expect(normalizeRun({ prompt: "p", output: "o" })).toBeNull();
  });
  it("defaults kind to playground and bad numbers to 0", () => {
    const r = normalizeRun({ prompt: "p", model: "m", output: "o", kind: "weird", durationMs: "fast" }, 0, NOW)!;
    expect(r.kind).toBe("playground"); expect(r.durationMs).toBe(0); expect(r.status).toBeUndefined();
  });
  it("round-trips failed runs and bounds the stored error text", () => {
    const r = normalizeRun({ prompt: "p", model: "m", output: "", status: "error", error: "x".repeat(900), errorCode: "provider_timeout" })!;
    expect(r.status).toBe("error"); expect(r.error).toHaveLength(500); expect(r.errorCode).toBe("provider_timeout");
  });
  it("drops error fields on runs that did not fail", () => {
    const r = normalizeRun({ prompt: "p", model: "m", output: "o", error: "stale", errorCode: "x" })!;
    expect(r.error).toBeUndefined(); expect(r.errorCode).toBeUndefined();
  });
});

describe("capRuns", () => {
  it("keeps every pinned run and caps the rest at the limit", () => {
    const runs = Array.from({ length: RUN_LIMIT + 20 }, (_, i) => run({ id: `r${i}`, pinned: i === RUN_LIMIT + 10 ? true : undefined }));
    const capped = capRuns(runs);
    expect(capped).toHaveLength(RUN_LIMIT + 1);
    expect(capped.some(r => r.id === `r${RUN_LIMIT + 10}`)).toBe(true);
  });
});
