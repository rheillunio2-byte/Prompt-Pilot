import { describe, expect, it } from "vitest";
import { extractVariables, lineDiff, missingVariables, relativeTime, resolveVariables, wordCount, formatDuration } from "../src/lib/format";

describe("variables", () => {
  it("extracts unique names in order, tolerating inner spaces and dots/dashes", () => {
    expect(extractVariables("Hi {{name}}, {{ topic }} and {{name}} again. {{a.b-c}}")).toEqual(["name", "topic", "a.b-c"]);
  });
  it("ignores malformed braces", () => {
    expect(extractVariables("{{}} {single} {{ bad name }} {{ok}}")).toEqual(["ok"]);
  });
  it("substitutes values and leaves nothing behind for unknown names", () => {
    expect(resolveVariables("A {{x}} B {{ y }} C {{z}}", { x: "1", y: "2" })).toBe("A 1 B 2 C ");
  });
  it("does not re-expand variables that appear inside values", () => {
    expect(resolveVariables("{{a}}", { a: "{{b}}", b: "NO" })).toBe("{{b}}");
  });
  it("reports blank and whitespace-only values as missing", () => {
    expect(missingVariables("{{a}} {{b}} {{c}}", { a: "x", b: "   " })).toEqual(["b", "c"]);
  });
});

describe("text helpers", () => {
  it("counts words", () => { expect(wordCount("")).toBe(0); expect(wordCount("  one  two\nthree ")).toBe(3); });
  it("formats durations", () => { expect(formatDuration(420)).toBe("420 ms"); expect(formatDuration(2500)).toBe("2.50 s"); expect(formatDuration(12_000)).toBe("12.0 s"); });
  it("describes relative time and tolerates bad input", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(relativeTime("2026-12-12T11:59:50Z", now)).toBe("Just now");
    expect(relativeTime("2026-12-12T09:00:00Z", now)).toBe("3 hr ago");
    expect(relativeTime("not a date", now)).toBe("Unknown");
  });
  it("summarises line diffs", () => {
    expect(lineDiff("a\nb\nc", "a\nb\nc")).toEqual({ added: 0, removed: 0 });
    expect(lineDiff("a\nb\nc", "a\nx\nc\nd")).toEqual({ added: 2, removed: 1 });
    expect(lineDiff("", "")).toEqual({ added: 0, removed: 0 });
  });
});
