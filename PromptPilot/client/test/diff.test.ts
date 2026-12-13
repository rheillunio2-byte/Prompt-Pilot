import { describe, expect, it } from "vitest";
import { diffLines, diffStats } from "../src/lib/diff";
import { describeParams, pickModel, providerOf } from "../src/lib/models";
import { summarizeComparisons } from "../src/lib/analytics";
import { normalizeComparison } from "../src/lib/storage";

describe("diffLines", () => {
  it("marks unchanged, removed and added lines in order", () => {
    expect(diffLines("a\nb\nc", "a\nx\nc")).toEqual([{ type: "same", text: "a" }, { type: "del", text: "b" }, { type: "add", text: "x" }, { type: "same", text: "c" }]);
  });
  it("reports identical text as all common", () => { expect(diffStats(diffLines("a\nb", "a\nb"))).toEqual({ added: 0, removed: 0, same: 2 }); });
  it("handles empty sides and pure additions", () => {
    expect(diffStats(diffLines("", "x\ny"))).toEqual({ added: 2, removed: 1, same: 0 });
    expect(diffLines("a", "a\nb")).toEqual([{ type: "same", text: "a" }, { type: "add", text: "b" }]);
  });
  it("falls back to replace-all for inputs too large to diff safely", () => {
    const ops = diffLines("a\nb\nc", "a\nb\nc", 4);
    expect(diffStats(ops)).toEqual({ added: 3, removed: 3, same: 0 });
  });
});

describe("model helpers", () => {
  const models = [{ id: "a", label: "A", provider: "p1", configured: false }, { id: "b", label: "B", provider: "p2", configured: true }, { id: "c", label: "C", provider: "p2", configured: true }];
  it("keeps a saved choice only while it can run", () => {
    expect(pickModel(models, "c")).toBe("c");
    expect(pickModel(models, "a")).toBe("b");
    expect(pickModel(models, "gone")).toBe("b");
  });
  it("falls back to the first model when none is configured or status is unknown", () => {
    expect(pickModel([{ id: "x", label: "X", configured: false }], "x")).toBe("x");
    expect(pickModel([{ id: "y", label: "Y" }])).toBe("y");
    expect(pickModel([])).toBe("");
  });
  it("prefers a configured provider when ids collide", () => {
    expect(providerOf([{ id: "m", label: "M", provider: "off", configured: false }, { id: "m", label: "M", provider: "on", configured: true }], "m")).toBe("on");
    expect(providerOf(models, "nope")).toBeUndefined();
  });
  it("describes unset parameters as defaults, never as invented numbers", () => {
    expect(describeParams(undefined).map(r => r.value)).toEqual(["provider default", "provider default", "provider default"]);
    expect(describeParams({ temperature: 0, maxOutputTokens: 4096 }).map(r => r.value)).toEqual(["0", "provider default", "4,096"]);
  });
});

describe("saved comparisons", () => {
  it("summarises only the person's own verdicts", () => {
    expect(summarizeComparisons([{ preference: "A" }, { preference: "A" }, { preference: "B" }, { preference: "tie" }, {}])).toEqual({ saved: 5, aPreferred: 2, bPreferred: 1, tie: 1, noVerdict: 1 });
  });
  it("normalizes untrusted sessions: clamps ratings, drops bad fields, bounds text", () => {
    const c = normalizeComparison({ base: "b", a: "a", b: "b", title: "  ", mode: "weird", preference: "C", ratingA: 9, ratingB: 4, paramsA: { temperature: 5, topP: 0.5 }, resultA: { output: "o", model: "m", durationMs: -5 }, resultB: { output: 3 } })!;
    expect(c).toMatchObject({ title: "Untitled comparison", mode: "shared", preference: undefined, ratingA: undefined, ratingB: 4, paramsA: { topP: 0.5 } });
    expect(c.resultA).toMatchObject({ output: "o", model: "m", durationMs: 0 }); expect(c.resultB).toBeUndefined();
  });
  it("rejects sessions missing their prompts", () => { expect(normalizeComparison({ base: "x" })).toBeNull(); expect(normalizeComparison(null)).toBeNull(); });
});
