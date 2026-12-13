import { describe, expect, it } from "vitest";
import { analyzeVariables } from "../src/lib/variables";
import { composeStructured, emptyStructure, parseStructured } from "../src/lib/structure";

describe("analyzeVariables", () => {
  it("is quiet for a well-formed prompt", () => { expect(analyzeVariables("Explain {{topic}} to {{audience}}.")).toEqual([]); });
  it("flags empty and invalid names as errors", () => {
    const i = analyzeVariables("{{}} and {{ my topic }} and {{ok}}");
    expect(i.map(x => x.level)).toEqual(["error", "error"]);
    expect(i[1].message).toContain("my topic");
  });
  it("flags unclosed and stray braces", () => {
    expect(analyzeVariables("Hello {{name").some(i => i.message.includes("no closing"))).toBe(true);
    expect(analyzeVariables("Hello name}}").some(i => i.message.includes("no opening"))).toBe(true);
  });
  it("does not report the same problem twice", () => { expect(analyzeVariables("{{}} {{}} {{}}")).toHaveLength(1); });
  it("warns about names that differ only by case", () => {
    const i = analyzeVariables("{{Topic}} {{topic}}");
    expect(i).toHaveLength(1); expect(i[0].level).toBe("warn");
  });
  it("leaves JSON-like braces alone", () => { expect(analyzeVariables('Return {"a": 1} for {{x}}')).toEqual([]); });
});

describe("structure helper", () => {
  it("composes only non-empty sections in a fixed order", () => {
    const f = { ...emptyStructure(), Instructions: " Do it. ", Role: "Editor" };
    expect(composeStructured(f)).toBe("## Role\nEditor\n\n## Instructions\nDo it.");
    expect(composeStructured(emptyStructure())).toBe("");
  });
  it("round-trips composed text, including multi-line sections", () => {
    const f = { ...emptyStructure(), Role: "Tutor", Constraints: "- short\n- kind", Examples: "Q: a\nA: b" };
    expect(parseStructured(composeStructured(f))).toEqual(f);
  });
  it("returns null for ordinary prompts, so they are never reinterpreted", () => {
    expect(parseStructured("Explain {{x}}.")).toBeNull();
    expect(parseStructured("Intro text\n## Role\nx")).toBeNull();
    expect(parseStructured("## Something else\nx")).toBeNull();
  });
  it("keeps {{variables}} intact through compose and parse", () => {
    const f = { ...emptyStructure(), Instructions: "Summarise {{text}}" };
    expect(parseStructured(composeStructured(f))?.Instructions).toBe("Summarise {{text}}");
  });
});
