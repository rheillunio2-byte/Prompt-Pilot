import type { Collection, ComparisonSession, Prompt, RunRecord, Snapshot } from "../types";
import { isObj, normalizeCollection, normalizeComparison, normalizePrompt, normalizeRun, normalizeSnapshot } from "./storage";

/** Bump when the shape of stored or exported data changes, and add a step to STEPS. */
export const SCHEMA_VERSION = 5;

export class MigrationError extends Error { constructor(message: string) { super(message); this.name = "MigrationError"; } }
type Raw = Record<string, unknown>;
/** Each step upgrades raw data from `from` to `from + 1`. Steps work on untrusted data and must not assume field types. */
const STEPS: { from: number; run: (raw: Raw) => Raw }[] = [
  // 3 → 4: legacy free-text dates and renamed categories are repaired by the entity normalizers; only the version marker changes.
  { from: 3, run: raw => ({ ...raw, version: 4 }) },
  // 4 → 5: prompts gain description/pin/archive/collections/notes/usage (defaulted by normalizePrompt); backups gain `collections`.
  { from: 4, run: raw => ({ ...raw, version: 5, collections: Array.isArray(raw.collections) ? raw.collections : [], comparisons: Array.isArray(raw.comparisons) ? raw.comparisons : [] }) }
];

export type MigratedWorkspace = {
  fromVersion: number; workspaceName?: string;
  prompts: Prompt[]; snapshots: Snapshot[]; runs: RunRecord[]; collections: Collection[]; comparisons: ComparisonSession[];
  /** Items that could not be read and were left out. */
  skipped: { prompts: number; snapshots: number; runs: number; collections: number; comparisons: number };
};

function keep<T>(list: unknown, fn: (x: unknown, i: number) => T | null): { items: T[]; skipped: number } {
  const arr = Array.isArray(list) ? list : [];
  const items = arr.map(fn).filter((x): x is T => x !== null);
  return { items, skipped: arr.length - items.length };
}

/** Upgrades any supported backup shape to the current schema and validates every item. Throws MigrationError for unusable input. */
export function migrateWorkspace(input: unknown, now = Date.now()): MigratedWorkspace {
  if (!isObj(input)) throw new MigrationError("This file doesn't contain a PromptPilot workspace.");
  if (!Array.isArray(input.prompts)) throw new MigrationError("This file doesn't contain a PromptPilot prompt library.");
  const declared = typeof input.version === "number" && Number.isInteger(input.version) && input.version >= 1 ? input.version : 3;
  if (declared > SCHEMA_VERSION) throw new MigrationError(`This backup was made by a newer version of PromptPilot (format ${declared}). Update the app to import it.`);
  let raw: Raw = { ...input };
  for (let v = Math.max(declared, 3); v < SCHEMA_VERSION; v++) {
    const step = STEPS.find(s => s.from === v);
    if (!step) throw new MigrationError(`No upgrade path from format ${v}.`);
    raw = step.run(raw);
  }
  const prompts = keep(raw.prompts, r => normalizePrompt(r, now));
  const snapshots = keep(raw.snapshots, (r, i) => normalizeSnapshot(r, i, now));
  const runs = keep(raw.runs, (r, i) => normalizeRun(r, i, now));
  const collections = keep(raw.collections, r => normalizeCollection(r, now));
  const comparisons = keep(raw.comparisons, r => normalizeComparison(r, now));
  return {
    fromVersion: declared, workspaceName: typeof raw.workspaceName === "string" ? raw.workspaceName : undefined,
    prompts: prompts.items, snapshots: snapshots.items, runs: runs.items, collections: collections.items, comparisons: comparisons.items,
    skipped: { prompts: prompts.skipped, snapshots: snapshots.skipped, runs: runs.skipped, collections: collections.skipped, comparisons: comparisons.skipped }
  };
}

/**
 * Runs once at startup, before data is read. Entity normalizers upgrade old records as they load, so the only
 * risk is losing the originals when the upgraded shape is written back. Before the first write under a new
 * schema, keep a raw copy of what was stored. A workspace written by a *newer* app is opened read-only so an
 * older build can never overwrite it.
 */
export function bootstrapStorage(keys: { prompts: string; snapshots: string; runs: string; schema: string; preUpgradeBackup: string }): { readOnly: boolean } {
  try {
    const stored = Number(localStorage.getItem(keys.schema));
    if (Number.isFinite(stored) && stored > SCHEMA_VERSION) return { readOnly: true };
    if (stored !== SCHEMA_VERSION) {
      const prompts = localStorage.getItem(keys.prompts);
      if (prompts !== null && localStorage.getItem(keys.preUpgradeBackup) === null) {
        try {
          localStorage.setItem(keys.preUpgradeBackup, JSON.stringify({
            savedAt: new Date().toISOString(), fromSchema: stored > 0 ? stored : "unknown",
            prompts, snapshots: localStorage.getItem(keys.snapshots), runs: localStorage.getItem(keys.runs)
          }));
        } catch { /* storage full: carry on, the in-place upgrade is lossless for known fields */ }
      }
      localStorage.setItem(keys.schema, String(SCHEMA_VERSION));
    }
  } catch { /* storage unavailable: the workspace works in memory and warns on first save */ }
  return { readOnly: false };
}
