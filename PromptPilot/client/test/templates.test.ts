import { describe, expect, it } from "vitest";
import { TEMPLATES, TEMPLATE_CATEGORIES, VARIABLE_NOTES, templateNotes, templateVariables } from "../src/lib/templates";
import { CATEGORIES, extractVariables } from "../src/lib/format";
import { analyzeVariables } from "../src/lib/variables";

describe("template library", () => {
  it("has unique ids and titles", () => {
    expect(new Set(TEMPLATES.map(t => t.id)).size).toBe(TEMPLATES.length);
    expect(new Set(TEMPLATES.map(t => t.title.toLowerCase())).size).toBe(TEMPLATES.length);
  });
  it("has no duplicate or near-duplicate bodies", () => {
    const norm = (s: string) => s.toLowerCase().replace(/\{\{[^}]+\}\}/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
    expect(new Set(TEMPLATES.map(t => norm(t.body))).size).toBe(TEMPLATES.length);
  });
  it("covers every required category with at least two templates, and uses no others", () => {
    for (const c of TEMPLATE_CATEGORIES) expect(TEMPLATES.filter(t => t.category === c).length, c).toBeGreaterThanOrEqual(2);
    expect(TEMPLATES.every(t => (TEMPLATE_CATEGORIES as readonly string[]).includes(t.category))).toBe(true);
  });
  it("every template category exists as a library category, so saved prompts keep it", () => {
    for (const c of TEMPLATE_CATEGORIES) expect(CATEGORIES).toContain(c);
  });
  it("gives every template a description, example uses and tags", () => {
    for (const t of TEMPLATES) {
      expect(t.summary.length, t.id).toBeGreaterThan(10); expect(t.description.length, t.id).toBeGreaterThan(30);
      expect(t.examples.length, t.id).toBeGreaterThanOrEqual(1); expect(t.tags.length, t.id).toBeGreaterThanOrEqual(1);
      expect(t.body.length, t.id).toBeGreaterThan(80);
    }
  });
  it("uses well-formed variables, and documents every one of them", () => {
    for (const t of TEMPLATES) {
      expect(analyzeVariables(t.body), t.id).toEqual([]);
      for (const v of templateVariables(t)) expect(VARIABLE_NOTES[v], `${t.id}: {{${v}}}`).toBeTruthy();
      expect(Object.keys(templateNotes(t)).sort(), t.id).toEqual([...templateVariables(t)].sort());
    }
  });
  it("has no unused variable notes", () => {
    const used = new Set(TEMPLATES.flatMap(t => extractVariables(t.body)));
    expect(Object.keys(VARIABLE_NOTES).filter(k => !used.has(k))).toEqual([]);
  });
});
