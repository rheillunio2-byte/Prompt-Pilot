import { describe, expect, it } from "vitest";
import { QUOTA_ESTIMATE_CHARS, storageUsage } from "../src/lib/storage";
import { countsOf } from "../src/lib/backup";
import { migrateWorkspace } from "../src/lib/migrations";

const fakeStorage = (data: Record<string, string>) => { const keys = Object.keys(data); return { length: keys.length, key: (i: number) => keys[i] ?? null, getItem: (k: string) => data[k] ?? null }; };

describe("storageUsage", () => {
  it("counts only PromptPilot keys, largest first, as a share of the estimated quota", () => {
    const u = storageUsage(fakeStorage({ "pp-prompts": "x".repeat(1000), "pp-runs": "y".repeat(200), "other-app": "z".repeat(99999) }));
    expect(u.items.map(i => i.key)).toEqual(["pp-prompts", "pp-runs"]);
    expect(u.chars).toBe(1000 + "pp-prompts".length + 200 + "pp-runs".length);
    expect(u.fraction).toBeCloseTo(u.chars / QUOTA_ESTIMATE_CHARS);
  });
  it("copes with empty or unavailable storage", () => {
    expect(storageUsage(fakeStorage({})).chars).toBe(0);
    expect(storageUsage(null).chars).toBe(0);
    expect(storageUsage({ length: 1, key: () => { throw new Error("denied"); }, getItem: () => null }).chars).toBe(0);
  });
});

describe("restore", () => {
  it("summarises a workspace by kind", () => {
    expect(countsOf({ prompts: [1, 2], snapshots: [1], runs: [], comparisons: [1], collections: [] })).toEqual({ prompts: 2, versions: 1, experiments: 0, comparisons: 1, collections: 0 });
  });
  it("reads a pre-restore copy back through the same migration used for imports", () => {
    const saved = { app: "PromptPilot", version: 5, workspaceName: "Before", prompts: [{ id: "a", title: "T", body: "B" }], snapshots: [], runs: [], collections: [], comparisons: [] };
    expect(migrateWorkspace(JSON.parse(JSON.stringify(saved))).prompts[0]).toMatchObject({ id: "a", title: "T", archived: false });
    expect(() => migrateWorkspace(null)).toThrow();
  });
});

describe("untrusted keys", () => {
  it("does not let a __proto__ key in imported data pollute objects", () => {
    const evil = JSON.parse('{"version":5,"prompts":[{"id":"a","title":"T","body":"B","variableNotes":{"__proto__":"x","ok":"fine"}}],"comparisons":[{"base":"b","a":"a","b":"b","values":{"__proto__":"polluted","k":"v"}}]}');
    const m = migrateWorkspace(evil);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(m.prompts[0].variableNotes)).toBe(Object.prototype);
    expect(m.prompts[0].variableNotes.ok).toBe("fine");
    expect(Object.getPrototypeOf(m.comparisons[0].values)).toBe(Object.prototype);
    expect(m.comparisons[0].values.k).toBe("v");
  });
});
