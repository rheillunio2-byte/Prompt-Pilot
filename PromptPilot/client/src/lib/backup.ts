import type { Collection, ComparisonSession, Prompt, RunRecord, Snapshot } from "../types";
import { migrateWorkspace, MigrationError, SCHEMA_VERSION, type MigratedWorkspace } from "./migrations";
import { nowIso, uid } from "./format";

export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
export const MAX_PROMPTS_PER_IMPORT = 5000;

/** Parses and validates backup text without changing anything. Throws Error with a message fit to show the user. */
export function parseBackupText(text: string, now = Date.now()): MigratedWorkspace {
  if (text.length > MAX_BACKUP_BYTES) throw new Error("That file is larger than 10 MB, which is too big to be a PromptPilot backup.");
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON. It may be damaged or not a backup."); }
  if (Array.isArray((data as { prompts?: unknown } | null)?.prompts) && (data as { prompts: unknown[] }).prompts.length > MAX_PROMPTS_PER_IMPORT) {
    throw new Error(`This backup has more than ${MAX_PROMPTS_PER_IMPORT.toLocaleString("en-US")} prompts, which is more than one import allows.`);
  }
  const parsed = migrateWorkspace(data, now);
  if (!parsed.prompts.length && !parsed.runs.length && !parsed.snapshots.length && !parsed.comparisons.length) {
    throw new Error(parsed.skipped.prompts ? "None of the prompts in this file could be read, so nothing was imported." : "This backup is empty.");
  }
  return parsed;
}

export function buildBackup(w: { workspaceName: string; prompts: Prompt[]; snapshots: Snapshot[]; runs: RunRecord[]; collections: Collection[]; comparisons: ComparisonSession[] }) {
  return { app: "PromptPilot", version: SCHEMA_VERSION, exportedAt: nowIso(), ...w };
}

export type Existing = { prompts: Prompt[]; snapshots: Snapshot[]; runs: RunRecord[]; collections: Collection[]; comparisons: ComparisonSession[] };
export type ImportOptions = {
  /** "skip" leaves prompts you already have alone; "copy" imports them again as new prompts. */
  duplicates: "skip" | "copy";
};
export type ImportPlan = {
  prompts: Prompt[]; snapshots: Snapshot[]; runs: RunRecord[]; collections: Collection[]; comparisons: ComparisonSession[];
  stats: {
    newPrompts: number; duplicatePrompts: number; changedPrompts: number;
    snapshots: number; duplicateSnapshots: number; runs: number; duplicateRuns: number; collections: number; comparisons: number; duplicateComparisons: number;
    skipped: MigratedWorkspace["skipped"]; fromVersion: number;
  };
};

const norm = (s: string) => s.trim().toLowerCase();
const sameContent = (a: Prompt, b: Prompt) => a.title.trim() === b.title.trim() && a.body === b.body && a.category === b.category;

/**
 * Works out what an import would add, without touching the workspace.
 * - Same id and same content, or same title and text under another id: a duplicate (skipped unless duplicates:"copy").
 * - Same id but different content: a different prompt that happens to share an id; imported as a new prompt with a fresh id.
 * - Versions and runs follow their prompt and are de-duplicated; versions of prompts that no longer exist are kept.
 */
export function planImport(src: MigratedWorkspace, existing: Existing, opts: ImportOptions, newId: () => string = uid): ImportPlan {
  const byId = new Map(existing.prompts.map(p => [p.id, p]));
  const byText = new Map(existing.prompts.map(p => [`${norm(p.title)}\u0000${p.body}`, p]));
  const takenIds = new Set<string>([...existing.prompts.map(p => p.id)]);

  // Collections are matched by name so importing twice never creates "Research" twice.
  const colByName = new Map(existing.collections.map(c => [norm(c.name), c]));
  const colMap = new Map<string, string>(), newCollections: Collection[] = [];
  const colIds = new Set(existing.collections.map(c => c.id));
  for (const c of src.collections) {
    const hit = colByName.get(norm(c.name));
    if (hit) { colMap.set(c.id, hit.id); continue; }
    const id = colIds.has(c.id) ? newId() : c.id;
    colIds.add(id); const made = { ...c, id }; colByName.set(norm(c.name), made); colMap.set(c.id, id); newCollections.push(made);
  }

  const idMap = new Map<string, string>(), prompts: Prompt[] = [];
  let duplicatePrompts = 0, changedPrompts = 0;
  const seenText = new Set<string>();
  for (const p of src.prompts) {
    const textKey = `${norm(p.title)}\u0000${p.body}`;
    const sameId = byId.get(p.id);
    const match = sameId && sameContent(sameId, p) ? sameId : (sameId ? undefined : byText.get(textKey));
    const dupInFile = seenText.has(textKey) && !match;
    if ((match || dupInFile) && opts.duplicates === "skip") {
      duplicatePrompts++;
      if (match) idMap.set(p.id, match.id);
      continue;
    }
    if (match) duplicatePrompts++;
    let id = p.id;
    if (takenIds.has(id)) { id = newId(); if (sameId && !match) changedPrompts++; }
    takenIds.add(id); idMap.set(p.id, id); seenText.add(textKey);
    prompts.push({ ...p, id, collectionIds: [...new Set(p.collectionIds.map(c => colMap.get(c)).filter((c): c is string => !!c))] });
  }

  const snapKey = (s: Snapshot) => `${s.promptId}\u0000${s.createdAt}\u0000${s.body}`;
  const haveSnaps = new Set(existing.snapshots.map(snapKey)), snapIds = new Set(existing.snapshots.map(s => s.id));
  const snapshots: Snapshot[] = []; let duplicateSnapshots = 0;
  for (const s of src.snapshots) {
    const mapped = { ...s, promptId: idMap.get(s.promptId) ?? s.promptId };
    if (haveSnaps.has(snapKey(mapped))) { duplicateSnapshots++; continue; }
    haveSnaps.add(snapKey(mapped));
    const id = snapIds.has(mapped.id) ? newId() : mapped.id; snapIds.add(id);
    snapshots.push({ ...mapped, id });
  }

  const runIds = new Set(existing.runs.map(r => r.id)), runs: RunRecord[] = []; let duplicateRuns = 0;
  for (const r of src.runs) {
    if (runIds.has(r.id)) { duplicateRuns++; continue; }
    runIds.add(r.id);
    runs.push({ ...r, promptId: r.promptId ? idMap.get(r.promptId) ?? undefined : undefined });
  }

  // Saved comparisons are matched by id: the same session imported twice is a duplicate; a clashing id gets a fresh one.
  const cmpIds = new Set(existing.comparisons.map(c => c.id)), cmpSeen = new Set<string>(), comparisons: ComparisonSession[] = []; let duplicateComparisons = 0;
  for (const c of src.comparisons) {
    const dup = existing.comparisons.find(e => e.id === c.id && e.updatedAt === c.updatedAt && e.base === c.base && e.a === c.a && e.b === c.b);
    if (dup && opts.duplicates === "skip") { duplicateComparisons++; continue; }
    const id = cmpIds.has(c.id) || cmpSeen.has(c.id) ? newId() : c.id; cmpIds.add(id); cmpSeen.add(id);
    comparisons.push({ ...c, id });
  }

  return {
    prompts, snapshots, runs, collections: newCollections, comparisons,
    stats: { newPrompts: prompts.length, duplicatePrompts, changedPrompts, snapshots: snapshots.length, duplicateSnapshots, runs: runs.length, duplicateRuns, collections: newCollections.length, comparisons: comparisons.length, duplicateComparisons, skipped: src.skipped, fromVersion: src.fromVersion }
  };
}

export type WorkspaceCounts = { prompts: number; versions: number; experiments: number; comparisons: number; collections: number };
export const countsOf = (w: { prompts: unknown[]; snapshots: unknown[]; runs: unknown[]; comparisons: unknown[]; collections: unknown[] }): WorkspaceCounts =>
  ({ prompts: w.prompts.length, versions: w.snapshots.length, experiments: w.runs.length, comparisons: w.comparisons.length, collections: w.collections.length });

export { MigrationError };
