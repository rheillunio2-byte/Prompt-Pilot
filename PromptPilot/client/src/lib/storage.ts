import type { Collection, CompareSide, ComparisonSession, GenParams, Prompt, RunRecord, Snapshot, Usage } from "../types";
import { nowIso, uid } from "./format";

export const KEYS = {
  prompts: "pp-prompts", snapshots: "pp-snapshots", runs: "pp-runs", workspace: "pp-workspace-name",
  collections: "pp-collections", comparisons: "pp-comparisons", schema: "pp-schema", preUpgradeBackup: "pp-backup-pre-v5",
  playDraft: "pp-draft-play", compareDraft: "pp-draft-compare",
  restorePoint: "pp-restore-point", restoreMeta: "pp-restore-meta", lastExport: "pp-last-export"
} as const;
export const RUN_LIMIT = 100;
const DAY = 86_400_000;

export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
/** Browsers allow roughly 5 million characters of localStorage per site (it varies), so this is only an estimate. */
export const QUOTA_ESTIMATE_CHARS = 5_000_000;
export type StorageLike = Pick<Storage, "length" | "key" | "getItem">;
/** Characters PromptPilot stores in this browser (every key starting "pp-"), largest first. */
export function storageUsage(storage: StorageLike | null = typeof localStorage === "undefined" ? null : localStorage) {
  const items: { key: string; chars: number }[] = [];
  try {
    for (let i = 0; storage && i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith("pp-")) items.push({ key, chars: key.length + (storage.getItem(key)?.length ?? 0) });
    }
  } catch { /* storage unavailable */ }
  const chars = items.reduce((s, i) => s + i.chars, 0);
  return { chars, fraction: chars / QUOTA_ESTIMATE_CHARS, items: items.sort((a, b) => b.chars - a.chars) };
}
export const hasKey = (key: string) => { try { return localStorage.getItem(key) !== null; } catch { return false; } };

export const isObj = (x: unknown): x is Record<string, any> => typeof x === "object" && x !== null;
const str = (x: unknown, d = "") => (typeof x === "string" ? x : d);

function legacyUpdated(s: unknown, now: number): string {
  if (typeof s !== "string") return new Date(now).toISOString();
  const t = s.toLowerCase();
  if (t.includes("just now")) return new Date(now).toISOString();
  if (t === "yesterday") return new Date(now - DAY).toISOString();
  const m = t.match(/(\d+)\s*day/);
  if (m) return new Date(now - Number(m[1]) * DAY).toISOString();
  const p = Date.parse(s);
  return new Date(Number.isNaN(p) ? now : p).toISOString();
}
const validIso = (x: unknown): string | null => (typeof x === "string" && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : null);

const SCHEMA_DEFAULTS = { description: "", pinned: false, archived: false, collectionIds: [] as string[], variableNotes: {} as Record<string, string>, usageCount: 0 };
/** Builds a complete Prompt, filling the schema-5 fields with defaults. */
export function makePrompt(p: Pick<Prompt, "id" | "title" | "body" | "category"> & Partial<Prompt>, now = nowIso()): Prompt {
  return { favorite: false, tags: [], createdAt: now, updatedAt: now, ...SCHEMA_DEFAULTS, collectionIds: [], variableNotes: {}, ...p };
}
function cleanNotes(x: unknown): Record<string, string> {
  if (!isObj(x)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(x).slice(0, 50)) if (typeof v === "string" && v.trim() && /^[\w.-]{1,60}$/.test(k)) out[k] = v.slice(0, 300);
  return out;
}

/** Accepts 3.0, 4.0 and 5 prompt shapes. 3.0 stored "updated" as free text, so timestamps are reconstructed; schema-5 fields get defaults. */
export function normalizePrompt(raw: unknown, now = Date.now()): Prompt | null {
  if (!isObj(raw) || typeof raw.title !== "string" || typeof raw.body !== "string") return null;
  const updatedAt = validIso(raw.updatedAt) ?? legacyUpdated(raw.updated, now);
  const category = str(raw.category, "General");
  const usage = typeof raw.usageCount === "number" && Number.isFinite(raw.usageCount) && raw.usageCount > 0 ? Math.floor(raw.usageCount) : 0;
  return makePrompt({
    id: str(raw.id) || uid(), title: raw.title, category: category === "Development" ? "Programming" : category,
    // The 3.0 seed data stored a literal backslash-n instead of a newline.
    body: ["p2", "p4"].includes(str(raw.id)) ? raw.body.replace(/\\n/g, "\n") : raw.body,
    tags: Array.isArray(raw.tags) ? raw.tags.filter((t: unknown): t is string => typeof t === "string") : [],
    favorite: Boolean(raw.favorite), createdAt: validIso(raw.createdAt) ?? updatedAt, updatedAt,
    description: str(raw.description).slice(0, 500), pinned: raw.pinned === true, archived: raw.archived === true,
    collectionIds: Array.isArray(raw.collectionIds) ? raw.collectionIds.filter((t: unknown): t is string => typeof t === "string") : [],
    variableNotes: cleanNotes(raw.variableNotes), usageCount: usage, lastUsedAt: validIso(raw.lastUsedAt) ?? undefined
  }, new Date(now).toISOString());
}
export function normalizeCollection(raw: unknown, now = Date.now()): Collection | null {
  if (!isObj(raw) || typeof raw.name !== "string" || !raw.name.trim()) return null;
  return { id: str(raw.id) || uid(), name: raw.name.trim().slice(0, 60), createdAt: validIso(raw.createdAt) ?? new Date(now).toISOString() };
}
export function normalizeSnapshot(raw: unknown, index = 0, now = Date.now()): Snapshot | null {
  if (!isObj(raw) || typeof raw.body !== "string") return null;
  const created = validIso(raw.createdAt) ?? validIso(raw.created) ?? new Date(now - index * 60_000).toISOString();
  return {
    id: str(raw.id) || uid(), promptId: str(raw.promptId), title: str(raw.title, "Untitled prompt"), body: raw.body, category: str(raw.category, "General"), createdAt: created,
    note: typeof raw.note === "string" && raw.note.trim() ? raw.note.trim().slice(0, 300) : undefined, manual: raw.manual === true ? true : undefined
  };
}
export function normalizeRun(raw: unknown, index = 0, now = Date.now()): RunRecord | null {
  if (!isObj(raw) || typeof raw.prompt !== "string" || typeof raw.output !== "string" || typeof raw.model !== "string") return null;
  return {
    id: str(raw.id) || uid(), kind: raw.kind === "compare" ? "compare" : raw.kind === "optimize" ? "optimize" : "playground", prompt: raw.prompt, model: raw.model, output: raw.output,
    createdAt: validIso(raw.createdAt) ?? validIso(raw.created) ?? new Date(now - index * 60_000).toISOString(),
    durationMs: typeof raw.durationMs === "number" ? raw.durationMs : 0,
    template: typeof raw.template === "string" ? raw.template : undefined,
    values: isObj(raw.values) ? raw.values as Record<string, string> : undefined,
    instructions: typeof raw.instructions === "string" ? raw.instructions : undefined,
    params: isObj(raw.params) ? raw.params : undefined, usage: isObj(raw.usage) ? raw.usage : undefined,
    promptId: typeof raw.promptId === "string" ? raw.promptId : undefined,
    compareId: typeof raw.compareId === "string" ? raw.compareId : undefined,
    side: raw.side === "A" || raw.side === "B" ? raw.side : undefined, pinned: raw.pinned === true ? true : undefined,
    status: raw.status === "error" ? "error" : undefined,
    error: raw.status === "error" && typeof raw.error === "string" ? raw.error.slice(0, 500) : undefined,
    errorCode: raw.status === "error" && typeof raw.errorCode === "string" ? raw.errorCode.slice(0, 60) : undefined,
    provider: typeof raw.provider === "string" ? raw.provider.slice(0, 40) : undefined,
    system: typeof raw.system === "string" && raw.system ? raw.system.slice(0, 10_000) : undefined,
    notes: Array.isArray(raw.notes) ? raw.notes.filter((n: unknown): n is string => typeof n === "string").slice(0, 5).map((n: string) => n.slice(0, 300)) : undefined,
    compareMode: raw.compareMode === "separate" ? "separate" : raw.compareMode === "shared" ? "shared" : undefined
  };
}

export function capRuns(runs: RunRecord[]): RunRecord[] {
  let unpinned = 0;
  return runs.filter(r => r.pinned || ++unpinned <= RUN_LIMIT);
}

export function seedPrompts(): Prompt[] {
  const now = Date.now(), at = (days: number) => new Date(now - days * DAY).toISOString();
  const mk = (id: string, title: string, category: string, body: string, favorite: boolean, days: number): Prompt =>
    makePrompt({ id, title, body, category, favorite, createdAt: at(days), updatedAt: at(days) });
  return [
    mk("p1", "Explain a CS concept", "Education", "Explain {{concept}} to a first-year computer science student. Use a simple analogy, a practical example, and a short recap.", true, 0),
    mk("p2", "Review code clearly", "Programming", "Review this {{language}} code. Identify bugs, explain why they happen, and suggest a corrected version.\n\nCode:\n{{code}}", false, 1),
    mk("p3", "Research outline builder", "Research", "Create a structured research outline about {{topic}}. Include the problem context, objectives, methodology, and credible source suggestions.", false, 2),
    mk("p4", "Improve a draft", "Writing", "Improve the following {{content_type}} while keeping the original meaning and a natural tone:\n\n{{draft}}", true, 3)
  ];
}

export function loadPrompts(): Prompt[] {
  if (!hasKey(KEYS.prompts)) return seedPrompts();
  const raw = load<unknown[]>(KEYS.prompts, []);
  return (Array.isArray(raw) ? raw : []).map(r => normalizePrompt(r)).filter((p): p is Prompt => p !== null);
}
export function loadCollections(): Collection[] {
  const raw = load<unknown[]>(KEYS.collections, []);
  return (Array.isArray(raw) ? raw : []).map(r => normalizeCollection(r)).filter((c): c is Collection => c !== null);
}
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
function cleanParams(x: unknown): GenParams {
  if (!isObj(x)) return {};
  const out: GenParams = {};
  const t = num(x.temperature), p = num(x.topP), m = num(x.maxOutputTokens);
  if (t !== undefined && t >= 0 && t <= 2) out.temperature = t;
  if (p !== undefined && p >= 0 && p <= 1) out.topP = p;
  if (m !== undefined && Number.isInteger(m) && m >= 1 && m <= 65_536) out.maxOutputTokens = m;
  return out;
}
function cleanUsage(x: unknown): Usage | undefined {
  if (!isObj(x)) return undefined;
  const u: Usage = { promptTokens: num(x.promptTokens), outputTokens: num(x.outputTokens), totalTokens: num(x.totalTokens) };
  return Object.values(u).some(v => v !== undefined) ? u : undefined;
}
function cleanSide(x: unknown): CompareSide | undefined {
  if (!isObj(x) || typeof x.output !== "string" || typeof x.model !== "string") return undefined;
  return {
    output: x.output.slice(0, 200_000), model: x.model.slice(0, 120), durationMs: Math.max(0, num(x.durationMs) ?? 0),
    provider: typeof x.provider === "string" ? x.provider.slice(0, 40) : undefined, usage: cleanUsage(x.usage), params: cleanParams(x.params),
    system: typeof x.system === "string" && x.system ? x.system.slice(0, 10_000) : undefined,
    notes: Array.isArray(x.notes) ? x.notes.filter((n: unknown): n is string => typeof n === "string").slice(0, 5).map((n: string) => n.slice(0, 300)) : undefined
  };
}
const rating = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 5 ? x : undefined);
export function normalizeComparison(raw: unknown, now = Date.now()): ComparisonSession | null {
  if (!isObj(raw) || typeof raw.base !== "string" || typeof raw.a !== "string" || typeof raw.b !== "string") return null;
  const created = validIso(raw.createdAt) ?? new Date(now).toISOString();
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  return {
    id: str(raw.id) || uid(), title: text(raw.title, 120).trim() || "Untitled comparison", createdAt: created, updatedAt: validIso(raw.updatedAt) ?? created,
    mode: raw.mode === "separate" ? "separate" : "shared", base: text(raw.base, 30_000), a: text(raw.a, 30_000), b: text(raw.b, 30_000),
    sysA: text(raw.sysA, 10_000), sysB: text(raw.sysB, 10_000), modelA: text(raw.modelA, 120), modelB: text(raw.modelB, 120),
    paramsA: cleanParams(raw.paramsA), paramsB: cleanParams(raw.paramsB),
    values: isObj(raw.values) ? Object.fromEntries(Object.entries(raw.values).filter(([, v]) => typeof v === "string").slice(0, 100).map(([k, v]) => [k, (v as string).slice(0, 10_000)])) : {},
    resultA: cleanSide(raw.resultA), resultB: cleanSide(raw.resultB),
    preference: raw.preference === "A" || raw.preference === "B" || raw.preference === "tie" ? raw.preference : undefined,
    ratingA: rating(raw.ratingA), ratingB: rating(raw.ratingB), note: text(raw.note, 2000) || undefined
  };
}
export function loadComparisons(): ComparisonSession[] {
  const raw = load<unknown[]>(KEYS.comparisons, []);
  return (Array.isArray(raw) ? raw : []).map(r => normalizeComparison(r)).filter((c): c is ComparisonSession => c !== null);
}
export function loadSnapshots(): Snapshot[] {
  const raw = load<unknown[]>(KEYS.snapshots, []);
  return (Array.isArray(raw) ? raw : []).map((r, i) => normalizeSnapshot(r, i)).filter((s): s is Snapshot => s !== null);
}
export function loadRuns(): RunRecord[] {
  const raw = load<unknown[]>(KEYS.runs, []);
  return capRuns((Array.isArray(raw) ? raw : []).map((r, i) => normalizeRun(r, i)).filter((r): r is RunRecord => r !== null));
}
export { nowIso };
