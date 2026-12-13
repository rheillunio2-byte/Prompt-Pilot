import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Collection, ComparisonSession, Prompt, RunRecord, Snapshot } from "../types";
import { useToast } from "../components/ui";
import { KEYS, QUOTA_ESTIMATE_CHARS, capRuns, load, loadCollections, loadComparisons, loadPrompts, loadRuns, loadSnapshots, makePrompt, save, storageUsage } from "./storage";
import { bootstrapStorage, migrateWorkspace, type MigratedWorkspace } from "./migrations";
import { buildBackup, MAX_BACKUP_BYTES, parseBackupText, planImport as planImportFn, type ImportOptions, type ImportPlan } from "./backup";
import { nowIso, uid } from "./format";

export type PromptDraft = { id?: string; title: string; body: string; category: string; tags: string[]; description?: string; variableNotes?: Record<string, string> };

type Workspace = {
  /** Active (not archived) prompts. Pickers and the overview use this. */
  prompts: Prompt[];
  /** Every prompt including archived ones. */
  allPrompts: Prompt[];
  collections: Collection[];
  comparisons: ComparisonSession[];
  snapshots: Snapshot[];
  /** Successful runs only. Use `attempts` when failures matter (analytics). */
  runs: RunRecord[]; attempts: RunRecord[]; workspaceName: string;
  /** True when the stored data came from a newer app version; nothing is written. */
  readOnly: boolean;
  /** When the workspace was last exported from this browser. */
  lastExport?: string;
  /** The workspace as it was before the last replace-restore, kept in this browser so it can be undone. */
  restoreInfo: { savedAt: string; prompts: number } | null;
  setWorkspaceName: (n: string) => void;
  savePrompt: (d: PromptDraft) => Prompt;
  toggleFavorite: (id: string) => void;
  togglePin: (id: string) => void;
  setArchived: (id: string, archived: boolean) => void;
  deletePrompt: (id: string) => void;
  duplicatePrompt: (id: string) => Prompt | null;
  restoreSnapshot: (snapshotId: string, mode: "in-place" | "as-new") => Prompt | null;
  /** Saves the prompt's current text as a named version. Returns the existing version when nothing has changed since it was taken. */
  createVersion: (promptId: string, note: string) => Snapshot | null;
  updateVersionNote: (snapshotId: string, note: string) => void;
  createCollection: (name: string) => Collection | null;
  renameCollection: (id: string, name: string) => boolean;
  deleteCollection: (id: string) => void;
  setPromptCollections: (promptId: string, ids: string[]) => void;
  /** Creates a saved comparison, or updates it when `id` matches an existing one. */
  saveComparison: (c: Omit<ComparisonSession, "id" | "createdAt" | "updatedAt"> & { id?: string }) => ComparisonSession;
  deleteComparison: (id: string) => void;
  addRuns: (r: RunRecord[]) => void;
  togglePinRun: (id: string) => void;
  clearRuns: () => void;
  exportBackup: () => void;
  readBackup: (file: File) => Promise<MigratedWorkspace>;
  planImport: (parsed: MigratedWorkspace, opts: ImportOptions) => ImportPlan;
  applyImport: (plan: ImportPlan) => string;
  /** Replaces the whole workspace with a backup. The previous workspace is downloaded first and, space permitting, kept for undo. */
  restoreWorkspace: (parsed: MigratedWorkspace) => { restorePointSaved: boolean };
  undoRestore: () => boolean;
  discardRestorePoint: () => void;
  resetWorkspace: () => void;
};
const Ctx = createContext<Workspace | null>(null);
export function useWorkspace(): Workspace {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return v;
}

const hasKeyRaw = (k: string) => { try { return localStorage.getItem(k) !== null; } catch { return false; } };
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const sameNotes = (a: Record<string, string>, b: Record<string, string>) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [boot] = useState(() => bootstrapStorage(KEYS));
  const [all, setAll] = useState<Prompt[]>(loadPrompts);
  const [snapshots, setSnapshots] = useState<Snapshot[]>(loadSnapshots);
  const [attempts, setRuns] = useState<RunRecord[]>(loadRuns);
  const [collections, setCollections] = useState<Collection[]>(loadCollections);
  const [comparisons, setComparisons] = useState<ComparisonSession[]>(loadComparisons);
  const [lastExport, setLastExport] = useState<string | undefined>(() => { const v = load<unknown>(KEYS.lastExport, undefined); return typeof v === "string" ? v : undefined; });
  const [restoreInfo, setRestoreInfo] = useState<{ savedAt: string; prompts: number } | null>(() => {
    const m = load<{ savedAt?: unknown; prompts?: unknown } | null>(KEYS.restoreMeta, null);
    return m && typeof m.savedAt === "string" && typeof m.prompts === "number" && hasKeyRaw(KEYS.restorePoint) ? { savedAt: m.savedAt, prompts: m.prompts } : null;
  });
  const [workspaceName, setName] = useState<string>(() => load<string>(KEYS.workspace, "Personal workspace"));
  const prompts = useMemo(() => all.filter(p => !p.archived), [all]);
  const runs = useMemo(() => attempts.filter(r => r.status !== "error"), [attempts]);
  const warned = useRef(false);
  const persist = (key: string, value: unknown) => {
    if (boot.readOnly) return;
    if (!save(key, value) && !warned.current) { warned.current = true; toast("Browser storage is full or unavailable. Export a backup so you don't lose work.", "error"); }
  };
  useEffect(() => { if (boot.readOnly) toast("This workspace was saved by a newer version of PromptPilot. It is open read-only so nothing is overwritten.", "error"); }, []);
  useEffect(() => persist(KEYS.prompts, all), [all]);
  useEffect(() => persist(KEYS.snapshots, snapshots), [snapshots]);
  useEffect(() => persist(KEYS.runs, attempts), [attempts]);
  useEffect(() => persist(KEYS.collections, collections), [collections]);
  useEffect(() => persist(KEYS.comparisons, comparisons), [comparisons]);
  useEffect(() => persist(KEYS.workspace, workspaceName), [workspaceName]);

  const savePrompt = (d: PromptDraft): Prompt => {
    const now = nowIso(), title = d.title.trim();
    const existing = d.id ? all.find(p => p.id === d.id) : undefined;
    if (!existing) {
      const p = makePrompt({ id: d.id ?? uid(), title, body: d.body, category: d.category, tags: d.tags, description: d.description?.trim() ?? "", variableNotes: d.variableNotes ?? {} }, now);
      setAll(ps => [p, ...ps]);
      return p;
    }
    const description = d.description !== undefined ? d.description.trim() : existing.description;
    const variableNotes = d.variableNotes ?? existing.variableNotes;
    const contentChanged = existing.title !== title || existing.body !== d.body || existing.category !== d.category;
    const metaChanged = !sameList(existing.tags, d.tags) || existing.description !== description || !sameNotes(existing.variableNotes, variableNotes);
    if (!contentChanged && !metaChanged) return existing;
    if (contentChanged && !hasSnapshotOf(existing, snapshots)) {
      // The previous state becomes a numbered version dated from when it was last saved. Skipped when a version of exactly this text was already saved by hand.
      setSnapshots(s => [{ id: uid(), promptId: existing.id, title: existing.title, body: existing.body, category: existing.category, createdAt: existing.updatedAt }, ...s]);
    }
    const next: Prompt = { ...existing, title, body: d.body, category: d.category, tags: d.tags, description, variableNotes, updatedAt: now };
    setAll(ps => ps.map(p => p.id === existing.id ? next : p));
    return next;
  };
  const patch = (id: string, f: (p: Prompt) => Prompt) => setAll(ps => ps.map(p => p.id === id ? f(p) : p));
  const toggleFavorite = (id: string) => patch(id, p => ({ ...p, favorite: !p.favorite }));
  const togglePin = (id: string) => patch(id, p => ({ ...p, pinned: !p.pinned }));
  const setArchived = (id: string, archived: boolean) => patch(id, p => ({ ...p, archived, pinned: archived ? false : p.pinned }));
  const deletePrompt = (id: string) => setAll(ps => ps.filter(p => p.id !== id)); // versions are kept so they can be restored
  const duplicatePrompt = (id: string) => {
    const src = all.find(p => p.id === id); if (!src) return null;
    const now = nowIso();
    const copy = makePrompt({ ...src, id: uid(), title: `${src.title} (copy)`, favorite: false, pinned: false, archived: false, usageCount: 0, lastUsedAt: undefined, createdAt: now, updatedAt: now, tags: [...src.tags], collectionIds: [...src.collectionIds], variableNotes: { ...src.variableNotes } }, now);
    setAll(ps => [copy, ...ps]);
    return copy;
  };
  const restoreSnapshot = (snapshotId: string, mode: "in-place" | "as-new") => {
    const snap = snapshots.find(s => s.id === snapshotId); if (!snap) return null;
    const live = all.find(p => p.id === snap.promptId);
    if (mode === "in-place" && live) return savePrompt({ id: live.id, title: snap.title, body: snap.body, category: snap.category, tags: live.tags });
    const now = nowIso();
    const p = makePrompt({ id: uid(), title: live || mode === "as-new" ? `${snap.title} (restored)` : snap.title, body: snap.body, category: snap.category }, now);
    setAll(ps => [p, ...ps]);
    return p;
  };

  const createVersion = (promptId: string, rawNote: string): Snapshot | null => {
    const p = all.find(x => x.id === promptId); if (!p) return null;
    const note = rawNote.trim().slice(0, 300) || undefined;
    const same = snapshots.find(s => s.promptId === p.id && s.title === p.title && s.body === p.body && s.category === p.category && Date.parse(s.createdAt) >= Date.parse(p.updatedAt));
    if (same) { if (note && same.note !== note) setSnapshots(ss => ss.map(s => s.id === same.id ? { ...s, note, manual: true } : s)); return { ...same, note: note ?? same.note }; }
    const snap: Snapshot = { id: uid(), promptId: p.id, title: p.title, body: p.body, category: p.category, createdAt: nowIso(), note, manual: true };
    setSnapshots(ss => [snap, ...ss]);
    return snap;
  };
  const updateVersionNote = (snapshotId: string, note: string) => setSnapshots(ss => ss.map(s => s.id === snapshotId ? { ...s, note: note.trim().slice(0, 300) || undefined } : s));

  const createCollection = (raw: string): Collection | null => {
    const name = raw.trim().slice(0, 60); if (!name) return null;
    const hit = collections.find(c => c.name.toLowerCase() === name.toLowerCase()); if (hit) return hit;
    const c: Collection = { id: uid(), name, createdAt: nowIso() };
    setCollections(cs => [...cs, c]);
    return c;
  };
  const renameCollection = (id: string, raw: string) => {
    const name = raw.trim().slice(0, 60);
    if (!name || collections.some(c => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) return false;
    setCollections(cs => cs.map(c => c.id === id ? { ...c, name } : c)); return true;
  };
  const deleteCollection = (id: string) => {
    setCollections(cs => cs.filter(c => c.id !== id));
    setAll(ps => ps.map(p => p.collectionIds.includes(id) ? { ...p, collectionIds: p.collectionIds.filter(c => c !== id) } : p));
  };
  const setPromptCollections = (promptId: string, ids: string[]) => patch(promptId, p => ({ ...p, collectionIds: [...new Set(ids)] }));

  const saveComparison: Workspace["saveComparison"] = c => {
    const now = nowIso(), existing = c.id ? comparisons.find(x => x.id === c.id) : undefined;
    const next: ComparisonSession = { ...c, id: existing?.id ?? uid(), title: c.title.trim().slice(0, 120) || "Untitled comparison", createdAt: existing?.createdAt ?? now, updatedAt: now };
    setComparisons(cs => existing ? cs.map(x => x.id === next.id ? next : x) : [next, ...cs]);
    return next;
  };
  const deleteComparison = (id: string) => setComparisons(cs => cs.filter(c => c.id !== id));

  const addRuns = (r: RunRecord[]) => {
    setRuns(h => capRuns([...r, ...h]));
    // Usage counts only successful runs started from a library prompt.
    const used = r.filter(x => x.status !== "error" && x.promptId && x.kind === "playground");
    if (used.length) setAll(ps => ps.map(p => {
      const mine = used.filter(u => u.promptId === p.id); if (!mine.length) return p;
      return { ...p, usageCount: p.usageCount + mine.length, lastUsedAt: mine.map(m => m.createdAt).sort().pop() };
    }));
  };
  const togglePinRun = (id: string) => setRuns(h => capRuns(h.map(r => r.id === id ? { ...r, pinned: r.pinned ? undefined : true } : r)));
  const clearRuns = () => setRuns(h => h.filter(r => r.pinned));

  const currentBackup = () => buildBackup({ workspaceName, prompts: all, snapshots, runs: attempts, collections, comparisons });
  const download = (prefix: string) => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(currentBackup(), null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };
  const exportBackup = () => {
    download("promptpilot-backup");
    const at = nowIso(); setLastExport(at); persist(KEYS.lastExport, at);
    toast("Backup exported.");
  };
  const replaceAll = (p: MigratedWorkspace) => {
    setAll(p.prompts); setSnapshots(p.snapshots); setRuns(capRuns(p.runs)); setCollections(p.collections); setComparisons(p.comparisons);
    if (p.workspaceName?.trim()) setName(p.workspaceName.trim().slice(0, 40));
  };
  const dropRestorePoint = () => { try { localStorage.removeItem(KEYS.restorePoint); localStorage.removeItem(KEYS.restoreMeta); } catch { /* ignore */ } setRestoreInfo(null); };
  const restoreWorkspace = (parsed: MigratedWorkspace) => {
    if (boot.readOnly) return { restorePointSaved: false };
    // Safety copy 1: a file the person keeps. Safety copy 2: a restore point in this browser, only when it won't crowd out normal saving.
    download("promptpilot-before-restore");
    const text = JSON.stringify(currentBackup());
    let saved = false;
    if (storageUsage().chars + text.length < QUOTA_ESTIMATE_CHARS * 0.6) {
      saved = save(KEYS.restorePoint, JSON.parse(text));
      if (saved) { const meta = { savedAt: nowIso(), prompts: all.length }; save(KEYS.restoreMeta, meta); setRestoreInfo(meta); }
    }
    if (!saved) dropRestorePoint();
    replaceAll(parsed);
    return { restorePointSaved: saved };
  };
  const undoRestore = () => {
    if (boot.readOnly) return false;
    try { replaceAll(migrateWorkspace(load<unknown>(KEYS.restorePoint, null))); dropRestorePoint(); return true; } catch { return false; }
  };
  const readBackup = async (file: File) => {
    if (file.size > MAX_BACKUP_BYTES) throw new Error("That file is larger than 10 MB, which is too big to be a PromptPilot backup.");
    return parseBackupText(await file.text());
  };
  const planImport = (parsed: MigratedWorkspace, opts: ImportOptions) => planImportFn(parsed, { prompts: all, snapshots, runs: attempts, collections, comparisons }, opts);
  const applyImport = (plan: ImportPlan): string => {
    setAll(ps => [...plan.prompts, ...ps]); setSnapshots(ss => [...plan.snapshots, ...ss]);
    setRuns(rs => capRuns([...plan.runs, ...rs])); setCollections(cs => [...cs, ...plan.collections]); setComparisons(cs => [...plan.comparisons, ...cs]);
    const s = plan.stats, n = (c: number, w: string) => `${c} ${w}${c === 1 ? "" : "s"}`;
    return `Imported ${n(s.newPrompts, "prompt")}, ${n(s.snapshots, "version")} and ${n(s.runs, "experiment")}${s.duplicatePrompts ? `; skipped ${n(s.duplicatePrompts, "duplicate")}` : ""}.`;
  };
  const resetWorkspace = () => {
    setAll([]); setSnapshots([]); setRuns([]); setCollections([]); setComparisons([]); setRestoreInfo(null); setLastExport(undefined);
    try { [KEYS.playDraft, KEYS.compareDraft, KEYS.preUpgradeBackup, KEYS.restorePoint, KEYS.restoreMeta, KEYS.lastExport].forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
  };

  return <Ctx.Provider value={{
    prompts, allPrompts: all, collections, comparisons, snapshots, runs, attempts, workspaceName, readOnly: boot.readOnly, lastExport, restoreInfo, setWorkspaceName: n => setName(n.trim() || "Personal workspace"),
    savePrompt, toggleFavorite, togglePin, setArchived, deletePrompt, duplicatePrompt, restoreSnapshot, createVersion, updateVersionNote,
    createCollection, renameCollection, deleteCollection, setPromptCollections,
    saveComparison, deleteComparison, addRuns, togglePinRun, clearRuns, exportBackup, readBackup, planImport, applyImport, restoreWorkspace, undoRestore, discardRestorePoint: dropRestorePoint, resetWorkspace
  }}>{children}</Ctx.Provider>;
}

/** Version helpers shared by Versions, Editor and Overview. Versions are numbered oldest → newest per prompt. */
export type VersionEntry = { key: string; number: number; title: string; body: string; category: string; at: string; current: boolean; snapshotId?: string; note?: string; manual?: boolean };
/** True when a version with exactly the prompt's current text was saved after it was last edited, so an automatic snapshot would only duplicate it. */
export const hasSnapshotOf = (p: Prompt, snapshots: Snapshot[]) =>
  snapshots.some(s => s.promptId === p.id && s.title === p.title && s.body === p.body && s.category === p.category && Date.parse(s.createdAt) >= Date.parse(p.updatedAt));
export function versionsFor(promptId: string, prompt: Prompt | undefined, snapshots: Snapshot[]): VersionEntry[] {
  const mine = snapshots.filter(s => s.promptId === promptId).map((s, i) => ({ s, i }))
    .sort((a, b) => Date.parse(a.s.createdAt) - Date.parse(b.s.createdAt) || b.i - a.i);
  const list: VersionEntry[] = mine.map(({ s }, idx) => ({ key: s.id, number: idx + 1, title: s.title, body: s.body, category: s.category, at: s.createdAt, current: false, snapshotId: s.id, note: s.note, manual: s.manual }));
  if (prompt) list.push({ key: "current", number: list.length + 1, title: prompt.title, body: prompt.body, category: prompt.category, at: prompt.updatedAt, current: true });
  return list.reverse(); // newest first
}
