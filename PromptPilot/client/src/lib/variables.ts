import { VAR_RE } from "./format";

export type VariableIssue = { level: "error" | "warn"; message: string };

/** Checks a prompt body for variable problems that would silently produce a wrong prompt at run time. */
export function analyzeVariables(body: string): VariableIssue[] {
  const issues: VariableIssue[] = [];
  const seen = new Set<string>();
  const add = (i: VariableIssue) => { if (!seen.has(i.message)) { seen.add(i.message); issues.push(i); } };
  for (const m of body.matchAll(/\{\{([^{}]*)\}\}/g)) {
    const inner = m[1].trim();
    if (!inner) add({ level: "error", message: "An empty {{}} placeholder will never be filled in." });
    else if (!/^[\w.-]+$/.test(inner)) add({ level: "error", message: `“{{${inner}}}” isn't a valid variable name. Use letters, numbers, _ . or -, with no spaces.` });
  }
  const rest = body.replace(/\{\{[^{}]*\}\}/g, "");
  if (rest.includes("{{")) add({ level: "error", message: "There is a {{ with no closing }}." });
  if (rest.includes("}}")) add({ level: "error", message: "There is a }} with no opening {{." });
  const names = [...new Set([...body.matchAll(VAR_RE)].map(m => m[1]))];
  const byLower = new Map<string, string[]>();
  names.forEach(n => byLower.set(n.toLowerCase(), [...(byLower.get(n.toLowerCase()) ?? []), n]));
  for (const group of byLower.values()) if (group.length > 1) add({ level: "warn", message: `Variables ${group.map(g => `{{${g}}}`).join(" and ")} differ only by letter case, so they are separate inputs.` });
  return issues;
}
