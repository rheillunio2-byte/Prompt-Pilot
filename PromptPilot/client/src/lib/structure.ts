export const SECTIONS = ["Role", "Context", "Instructions", "Constraints", "Output format", "Examples"] as const;
export type Section = typeof SECTIONS[number];
export type StructureFields = Record<Section, string>;
export const emptyStructure = (): StructureFields => Object.fromEntries(SECTIONS.map(s => [s, ""])) as StructureFields;

/** Joins the non-empty sections as "## Heading" blocks. An entirely empty structure produces an empty string. */
export function composeStructured(f: StructureFields): string {
  return SECTIONS.filter(s => f[s].trim()).map(s => `## ${s}\n${f[s].trim()}`).join("\n\n");
}

/** Recognises text previously produced by composeStructured (headings exactly matching the sections). Returns null for any other text. */
export function parseStructured(body: string): StructureFields | null {
  const lines = body.split("\n");
  const out = emptyStructure();
  let current: Section | null = null, found = 0;
  for (const line of lines) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    const name = m && SECTIONS.find(s => s.toLowerCase() === m[1].toLowerCase());
    if (name) { current = name; found++; continue; }
    if (current === null) { if (line.trim()) return null; continue; }
    out[current] += (out[current] ? "\n" : "") + line;
  }
  if (!found) return null;
  SECTIONS.forEach(s => { out[s] = out[s].trim(); });
  return out;
}
