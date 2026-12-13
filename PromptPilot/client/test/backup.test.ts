import { describe, expect, it } from "vitest";
import { buildBackup, parseBackupText, planImport, type Existing } from "../src/lib/backup";
import { migrateWorkspace, MigrationError, SCHEMA_VERSION } from "../src/lib/migrations";
import { makePrompt } from "../src/lib/storage";
import type { RunRecord, Snapshot } from "../src/types";

const NOW = Date.parse("2026-12-12T12:00:00Z");
const P = (id: string, title: string, body = `${title} body`, extra = {}) => makePrompt({ id, title, body, category: "General", ...extra }, "2026-12-01T00:00:00.000Z");
const snap = (id: string, promptId: string, body: string, createdAt = "2026-12-02T00:00:00.000Z"): Snapshot => ({ id, promptId, title: "t", body, category: "General", createdAt });
const run = (id: string, promptId?: string): RunRecord => ({ id, kind: "playground", prompt: "p", model: "m", output: "o", createdAt: "2026-12-03T00:00:00.000Z", durationMs: 5, promptId });
const empty: Existing = { prompts: [], snapshots: [], runs: [], collections: [], comparisons: [] };
let n = 0; const ids = () => `new${n++}`;
const src = (over: Partial<ReturnType<typeof migrateWorkspace>> = {}) => ({ fromVersion: 5, prompts: [], snapshots: [], runs: [], collections: [], comparisons: [], skipped: { prompts: 0, snapshots: 0, runs: 0, collections: 0, comparisons: 0 }, ...over });

describe("migrateWorkspace", () => {
  it("upgrades a 3.0 backup (no version, free-text dates) to complete schema-5 prompts", () => {
    const m = migrateWorkspace({ prompts: [{ id: "a", title: "T", body: "B", category: "Development", updated: "Yesterday" }] }, NOW);
    expect(m.fromVersion).toBe(3);
    expect(m.prompts[0]).toMatchObject({ category: "Programming", description: "", pinned: false, archived: false, collectionIds: [], usageCount: 0, variableNotes: {} });
    expect(m.prompts[0].updatedAt).toBe(new Date(NOW - 86_400_000).toISOString());
  });
  it("upgrades a 4.0 backup and adds an empty collections list", () => {
    const m = migrateWorkspace({ version: 4, prompts: [{ id: "a", title: "T", body: "B", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-02T00:00:00Z" }] }, NOW);
    expect(m.fromVersion).toBe(4); expect(m.collections).toEqual([]);
  });
  it("accepts the current schema and keeps schema-5 fields", () => {
    const m = migrateWorkspace({ version: SCHEMA_VERSION, prompts: [{ ...P("a", "T"), pinned: true, archived: true, description: "d", usageCount: 4.7, variableNotes: { x: "note", "bad key!": "no", y: "" } }] }, NOW);
    expect(m.prompts[0]).toMatchObject({ pinned: true, archived: true, description: "d", usageCount: 4, variableNotes: { x: "note" } });
  });
  it("refuses a backup from a newer format instead of guessing", () => {
    expect(() => migrateWorkspace({ version: SCHEMA_VERSION + 1, prompts: [] })).toThrow(MigrationError);
  });
  it("rejects non-workspace input", () => {
    for (const bad of [null, "x", 5, [], {}, { prompts: "no" }]) expect(() => migrateWorkspace(bad)).toThrow(MigrationError);
  });
  it("skips unreadable items and reports how many", () => {
    const m = migrateWorkspace({ version: 5, prompts: [{ title: "ok", body: "b" }, { title: 1 }, null], snapshots: [{ nope: 1 }], runs: ["x"], collections: [{ name: "" }] }, NOW);
    expect(m.prompts).toHaveLength(1); expect(m.skipped).toEqual({ prompts: 2, snapshots: 1, runs: 1, collections: 1, comparisons: 0 });
  });
});

describe("parseBackupText", () => {
  it("rejects invalid JSON, oversize and empty backups with readable messages", () => {
    expect(() => parseBackupText("{oops")).toThrow(/valid JSON/);
    expect(() => parseBackupText("x".repeat(10 * 1024 * 1024 + 1))).toThrow(/larger than 10 MB/);
    expect(() => parseBackupText(JSON.stringify({ prompts: [] }))).toThrow(/empty/);
    expect(() => parseBackupText(JSON.stringify({ prompts: [{ bad: 1 }] }))).toThrow(/None of the prompts/);
  });
  it("round-trips an exported backup", () => {
    const text = JSON.stringify(buildBackup({ workspaceName: "W", prompts: [P("a", "One")], snapshots: [snap("s", "a", "old")], runs: [run("r", "a")], collections: [{ id: "c", name: "Col", createdAt: "2026-12-01T00:00:00.000Z" }], comparisons: [] }));
    const parsed = parseBackupText(text, NOW);
    expect(parsed).toMatchObject({ fromVersion: SCHEMA_VERSION, workspaceName: "W" });
    expect([parsed.prompts.length, parsed.snapshots.length, parsed.runs.length, parsed.collections.length]).toEqual([1, 1, 1, 1]);
  });
});

describe("comparisons in backups", () => {
  const cmp = (id: string, extra = {}) => ({ id, title: "T", createdAt: "2026-12-05T00:00:00.000Z", updatedAt: "2026-12-05T00:00:00.000Z", mode: "shared" as const, base: "b", a: "a", b: "b", sysA: "", sysB: "", modelA: "m", modelB: "m", paramsA: {}, paramsB: {}, values: {}, ...extra });
  it("round-trips through export and import, and the second import adds nothing", () => {
    const text = JSON.stringify(buildBackup({ workspaceName: "W", prompts: [P("a", "One")], snapshots: [], runs: [], collections: [], comparisons: [cmp("c1", { preference: "A", ratingA: 5 })] }));
    const parsed = parseBackupText(text, NOW);
    expect(parsed.comparisons[0]).toMatchObject({ id: "c1", preference: "A", ratingA: 5 });
    const first = planImport(parsed, empty, { duplicates: "skip" }, ids);
    expect(first.comparisons).toHaveLength(1);
    const second = planImport(parsed, { ...empty, comparisons: first.comparisons }, { duplicates: "skip" }, ids);
    expect(second.comparisons).toHaveLength(0); expect(second.stats.duplicateComparisons).toBe(1);
  });
  it("gives a clashing id but different content a fresh id", () => {
    const plan = planImport(src({ comparisons: [cmp("c1", { base: "other" })] }), { ...empty, comparisons: [cmp("c1")] }, { duplicates: "skip" }, ids);
    expect(plan.comparisons).toHaveLength(1); expect(plan.comparisons[0].id).not.toBe("c1");
  });
  it("upgrades a 4.0 backup with no comparisons field", () => {
    expect(migrateWorkspace({ version: 4, prompts: [{ title: "t", body: "b" }] }, NOW).comparisons).toEqual([]);
  });
});

describe("planImport", () => {
  it("imports into an empty workspace keeping ids and links", () => {
    const plan = planImport(src({ prompts: [P("a", "One")], snapshots: [snap("s", "a", "old")], runs: [run("r", "a")] }), empty, { duplicates: "skip" }, ids);
    expect(plan.prompts.map(p => p.id)).toEqual(["a"]); expect(plan.snapshots[0].promptId).toBe("a"); expect(plan.runs[0].promptId).toBe("a");
    expect(plan.stats).toMatchObject({ newPrompts: 1, duplicatePrompts: 0, snapshots: 1, runs: 1 });
  });
  it("importing the same backup twice adds nothing the second time", () => {
    const backup = src({ prompts: [P("a", "One")], snapshots: [snap("s", "a", "old")], runs: [run("r", "a")], collections: [{ id: "c", name: "Col", createdAt: "x" }] });
    const first = planImport(backup, empty, { duplicates: "skip" }, ids);
    const after: Existing = { prompts: first.prompts, snapshots: first.snapshots, runs: first.runs, collections: first.collections, comparisons: first.comparisons };
    const second = planImport(backup, after, { duplicates: "skip" }, ids);
    expect(second.stats).toMatchObject({ newPrompts: 0, duplicatePrompts: 1, snapshots: 0, duplicateSnapshots: 1, runs: 0, duplicateRuns: 1, collections: 0 });
  });
  it("treats the same title and text under a different id as a duplicate", () => {
    const plan = planImport(src({ prompts: [P("zzz", "One", "same")] }), { ...empty, prompts: [P("a", "one", "same")] }, { duplicates: "skip" }, ids);
    expect(plan.prompts).toHaveLength(0); expect(plan.stats.duplicatePrompts).toBe(1);
  });
  it("gives a prompt with a clashing id but different content a fresh id instead of overwriting", () => {
    const plan = planImport(src({ prompts: [P("a", "Different", "other text")] }), { ...empty, prompts: [P("a", "One")] }, { duplicates: "skip" }, ids);
    expect(plan.prompts).toHaveLength(1); expect(plan.prompts[0].id).not.toBe("a"); expect(plan.stats.changedPrompts).toBe(1);
  });
  it("re-points versions of a skipped duplicate to the prompt you already have", () => {
    const plan = planImport(src({ prompts: [P("x", "One", "same")], snapshots: [snap("s", "x", "older text")] }), { ...empty, prompts: [P("a", "One", "same")] }, { duplicates: "skip" }, ids);
    expect(plan.snapshots[0].promptId).toBe("a");
  });
  it("can import duplicates as copies on request, with fresh ids", () => {
    const plan = planImport(src({ prompts: [P("a", "One")] }), { ...empty, prompts: [P("a", "One")] }, { duplicates: "copy" }, ids);
    expect(plan.prompts).toHaveLength(1); expect(plan.prompts[0].id).not.toBe("a");
  });
  it("drops repeats inside the file itself when skipping duplicates", () => {
    const plan = planImport(src({ prompts: [P("a", "One", "t"), P("b", "One", "t")] }), empty, { duplicates: "skip" }, ids);
    expect(plan.prompts).toHaveLength(1);
  });
  it("matches collections by name and remaps prompt membership", () => {
    const plan = planImport(src({ prompts: [P("a", "One", "x", { collectionIds: ["c1", "ghost"] })], collections: [{ id: "c1", name: "Research", createdAt: "x" }] }),
      { ...empty, collections: [{ id: "mine", name: "research", createdAt: "y" }] }, { duplicates: "skip" }, ids);
    expect(plan.collections).toHaveLength(0); expect(plan.prompts[0].collectionIds).toEqual(["mine"]);
  });
  it("keeps versions of prompts that no longer exist so they stay restorable", () => {
    const plan = planImport(src({ snapshots: [snap("s", "deleted", "body")] }), empty, { duplicates: "skip" }, ids);
    expect(plan.snapshots[0].promptId).toBe("deleted");
  });
  it("does not let an imported run or version overwrite an existing id", () => {
    const plan = planImport(src({ snapshots: [snap("s", "q", "different body")] }), { ...empty, snapshots: [snap("s", "other", "x")] }, { duplicates: "skip" }, ids);
    expect(plan.snapshots[0].id).not.toBe("s");
  });
});
