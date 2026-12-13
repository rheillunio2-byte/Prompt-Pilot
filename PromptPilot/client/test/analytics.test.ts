import { describe, expect, it } from "vitest";
import { computeAnalytics, resolveRange } from "../src/lib/analytics";
import type { RunRecord } from "../src/types";

const NOW = new Date(2026, 11, 12, 12, 0, 0).getTime();
const at = (daysAgo: number) => new Date(NOW - daysAgo * 86_400_000).toISOString();
let n = 0;
const run = (o: Partial<RunRecord> = {}): RunRecord => ({ id: `r${n++}`, kind: "playground", prompt: "p", model: "m1", output: "o", createdAt: at(0), durationMs: 1000, ...o });
const prompts = [{ id: "p1", title: "One" }, { id: "p2", title: "Two" }];

describe("computeAnalytics", () => {
  it("returns zeros, not invented numbers, for no data", () => {
    const a = computeAnalytics([], prompts, NOW);
    expect(a).toMatchObject({ executions: 0, succeeded: 0, failed: 0, successRate: null, avgMs: 0, tokens: 0, tokenRuns: 0, comparisons: 0, activeDays: 0 });
    expect(a.models).toEqual([]); expect(a.buckets).toHaveLength(14); expect(a.bucketDays).toBe(1);
  });
  it("separates succeeded from failed and computes the success rate", () => {
    const a = computeAnalytics([run(), run(), run(), run({ status: "error", errorCode: "provider_timeout", durationMs: 9000 })], prompts, NOW);
    expect(a).toMatchObject({ executions: 4, succeeded: 3, failed: 1, successRate: 0.75 });
    expect(a.failuresByCode).toEqual([{ code: "provider_timeout", n: 1 }]);
  });
  it("excludes failed runs from timing, model and token figures", () => {
    const a = computeAnalytics([run({ durationMs: 1000 }), run({ durationMs: 3000 }), run({ status: "error", durationMs: 60000, usage: { totalTokens: 999 } })], prompts, NOW);
    expect(a.avgMs).toBe(2000); expect(a.tokens).toBe(0); expect(a.models).toEqual([{ model: "m1", n: 2, ms: 4000, timed: 2, tok: 0, tokRuns: 0 }]);
  });
  it("totals tokens only over runs that reported usage", () => {
    const a = computeAnalytics([run({ usage: { totalTokens: 10 } }), run({ usage: { totalTokens: 30 } }), run()], prompts, NOW);
    expect(a.tokens).toBe(40); expect(a.tokenRuns).toBe(2);
    expect(a.models[0]).toMatchObject({ n: 3, tok: 40, tokRuns: 2 });
  });
  it("ranks models by use and groups unknown error codes", () => {
    const a = computeAnalytics([run({ model: "b" }), run({ model: "a" }), run({ model: "a" }), run({ status: "error" }), run({ status: "error" }), run({ status: "error", errorCode: "x" })], prompts, NOW);
    expect(a.models.map(m => m.model)).toEqual(["a", "b"]);
    expect(a.failuresByCode).toEqual([{ code: "unknown", n: 2 }, { code: "x", n: 1 }]);
  });
  it("ranks only prompts that still exist, most-used first", () => {
    const a = computeAnalytics([run({ promptId: "p2" }), run({ promptId: "p2" }), run({ promptId: "p1" }), run({ promptId: "deleted" }), run({ promptId: "deleted" }), run({ promptId: "deleted" })], prompts, NOW);
    expect(a.topPrompts).toEqual([{ id: "p2", n: 2, title: "Two" }, { id: "p1", n: 1, title: "One" }]);
  });
  it("counts a comparison only when both sides succeeded", () => {
    const a = computeAnalytics([
      run({ kind: "compare", compareId: "c1", side: "A" }), run({ kind: "compare", compareId: "c1", side: "B" }),
      run({ kind: "compare", compareId: "c2", side: "A" }), run({ kind: "compare", compareId: "c2", side: "B", status: "error" })
    ], prompts, NOW);
    expect(a.comparisons).toBe(1); expect(a.comparisonGroups).toHaveLength(2);
  });
  it("buckets executions by local day over the selected range and counts active days", () => {
    const { range } = resolveRange("14", NOW);
    const a = computeAnalytics([run({ createdAt: at(0) }), run({ createdAt: at(0) }), run({ createdAt: at(3), status: "error" }), run({ createdAt: at(40) })], prompts, NOW, range);
    expect(a.buckets).toHaveLength(14); expect(a.buckets[13].n).toBe(2); expect(a.buckets[10]).toMatchObject({ n: 1, failed: 1 }); expect(a.activeDays).toBe(2);
    expect(a.buckets.reduce((s, d) => s + d.n, 0)).toBe(3); expect(a.executions).toBe(3);
  });
  it("lists only successful pinned runs as saved", () => {
    const a = computeAnalytics([run({ pinned: true }), run({ pinned: true, status: "error" }), run()], prompts, NOW);
    expect(a.saved).toHaveLength(1);
  });

  it("restricts every figure to the selected range", () => {
    const rows = [run({ createdAt: at(1), durationMs: 1000, model: "new", promptId: "p1" }), run({ createdAt: at(20), durationMs: 5000, model: "old", promptId: "p2", status: "error" }), run({ createdAt: at(20), durationMs: 3000, model: "old" })];
    const week = computeAnalytics(rows, prompts, NOW, resolveRange("7", NOW).range);
    expect(week).toMatchObject({ executions: 1, succeeded: 1, failed: 0, avgMs: 1000 }); expect(week.models.map(m => m.model)).toEqual(["new"]); expect(week.topPrompts).toEqual([{ id: "p1", n: 1, title: "One" }]);
    const all = computeAnalytics(rows, prompts, NOW);
    expect(all).toMatchObject({ executions: 3, failed: 1 });
  });
  it("uses weekly buckets for long ranges and covers every execution", () => {
    const rows = [run({ createdAt: at(0) }), run({ createdAt: at(100) }), run({ createdAt: at(150) })];
    const a = computeAnalytics(rows, prompts, NOW);
    expect(a.bucketDays).toBe(7); expect(a.buckets.reduce((s, b) => s + b.n, 0)).toBe(3); expect(a.buckets.length).toBeGreaterThan(20);
  });
  it("gives an empty range a valid empty chart instead of failing", () => {
    const a = computeAnalytics([run({ createdAt: at(50) })], prompts, NOW, resolveRange("7", NOW).range);
    expect(a.executions).toBe(0); expect(a.buckets).toHaveLength(7); expect(a.successRate).toBeNull();
  });
});

describe("resolveRange", () => {
  it("covers N local days ending today", () => {
    const { range } = resolveRange("7", NOW);
    expect(new Date(range.from!).getHours()).toBe(0); expect(Math.round((new Date(NOW).setHours(0, 0, 0, 0) - range.from!) / 86_400_000)).toBe(6); expect(range.to).toBeUndefined();
  });
  it("treats all time as unbounded", () => { expect(resolveRange("all", NOW).range).toEqual({}); });
  it("reads custom dates as whole local days, inclusive", () => {
    const { range } = resolveRange("custom", NOW, { from: "2026-12-01", to: "2026-12-05" });
    expect(range.from).toBe(new Date(2026, 11, 1).getTime()); expect(range.to).toBe(new Date(2026, 11, 5, 23, 59, 59, 999).getTime());
  });
  it("accepts a one-sided custom range and rejects empty or inverted ones", () => {
    expect(resolveRange("custom", NOW, { from: "2026-12-01", to: "" }).range.to).toBeUndefined();
    expect(resolveRange("custom", NOW, { from: "", to: "" }).error).toMatch(/Choose/);
    expect(resolveRange("custom", NOW, { from: "2026-12-09", to: "2026-12-01" }).error).toMatch(/after/);
    expect(resolveRange("custom", NOW, { from: "garbage", to: "2026-12-01" }).range.from).toBeUndefined();
  });
});
