import { expect, test } from "@playwright/test";
import { ls, saveNewPrompt } from "./helpers";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const file = (name: string, content: unknown) => { const p = join(tmpdir(), `pp-e2e-${process.pid}-${name}`); writeFileSync(p, typeof content === "string" ? content : JSON.stringify(content)); return p; };
const profileMenu = async (page: import("@playwright/test").Page, item: string) => { await page.getByRole("button", { name: "Profile menu" }).click(); await page.getByRole("menuitem", { name: item }).click(); };

test("upgrades 4.0 data in place and keeps a raw copy of the original", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("pp-prompts")) return;
    localStorage.setItem("pp-prompts", JSON.stringify([{ id: "o1", title: "Old one", body: "Explain {{concept}}.", category: "Education", tags: ["a"], favorite: true, createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z" }]));
  });
  await page.goto("/#/library");
  await expect(page.getByRole("row", { name: /Old one/ })).toBeVisible();
  const stored = await ls<any[]>(page, "pp-prompts");
  expect(stored[0]).toMatchObject({ description: "", pinned: false, archived: false, collectionIds: [], usageCount: 0 });
  expect(await page.evaluate(() => localStorage.getItem("pp-schema"))).toBe("5");
  const backup = await ls<any>(page, "pp-backup-pre-v5");
  expect(backup.prompts).toContain("Old one"); expect(backup.prompts).not.toContain("description");
});

test("a workspace saved by a newer version opens read-only and is not overwritten", async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem("pp-prompts")) { localStorage.setItem("pp-schema", "99"); localStorage.setItem("pp-prompts", JSON.stringify([{ id: "n1", title: "From the future", body: "x", futureField: 1 }])); } });
  await page.goto("/#/library");
  await expect(page.locator(".toast", { hasText: "newer version" })).toBeVisible();
  await page.locator("textarea, input").first().waitFor({ state: "attached" });
  const raw = await page.evaluate(() => localStorage.getItem("pp-prompts"));
  expect(raw).toContain("futureField");
});

test("editor flags bad variables, stores description and notes, and versions text changes", async ({ page }) => {
  const id = await saveNewPrompt(page, "Review target", "Review {{code}} carefully");
  await page.goto(`/#/editor/${id}`);
  await page.locator("#desc").fill("Checks code for bugs");
  await page.locator("textarea.pf-input").fill("Review {{code}} and {{ bad name }} and {{Code}}");
  const issues = await page.locator(".var-issues li").allInnerTexts();
  expect(issues.some(t => t.includes("bad name"))).toBe(true);
  expect(issues.some(t => t.includes("letter case"))).toBe(true);
  await page.locator("textarea.pf-input").fill("Review {{code}} now");
  await expect(page.locator(".var-issues")).toHaveCount(0);
  await page.locator("summary", { hasText: "Describe variables" }).click();
  await page.getByLabel("Description of code").fill("Source code to review");
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).find(p => p.id === id).description).toBe("Checks code for bugs");
  const saved = (await ls<any[]>(page, "pp-prompts")).find(p => p.id === id);
  expect(saved.variableNotes).toEqual({ code: "Source code to review" });
  expect((await ls<any[]>(page, "pp-snapshots")).filter(s => s.promptId === id)).toHaveLength(1);
});

test("pin, archive and collections organise the library", async ({ page }) => {
  const id = await saveNewPrompt(page, "Organise me", "text");
  await page.goto(`/#/editor/${id}`);
  await page.getByRole("button", { name: "More actions" }).click(); await page.getByRole("menuitem", { name: "Pin to top" }).click();
  expect((await ls<any[]>(page, "pp-prompts")).find(p => p.id === id).pinned).toBe(true);
  await page.getByRole("button", { name: "More actions" }).click(); await page.getByRole("menuitem", { name: "Archive" }).click();
  await page.goto("/#/library");
  await expect(page.getByRole("row", { name: /Organise me/ })).toHaveCount(0);
  await page.getByLabel("Show").selectOption("archived");
  await expect(page.getByRole("row", { name: /Organise me/ })).toBeVisible();
  await page.getByLabel("Show").selectOption("active");
  await page.getByRole("button", { name: "Collections" }).click();
  await page.getByLabel("New collection name").fill("Research"); await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".coll-name", { hasText: "Research" })).toBeVisible();
});

test("import previews first, skips duplicates, and refuses damaged files", async ({ page }) => {
  await page.goto("/#/library"); await page.waitForSelector("table");
  const existing = (await ls<any[]>(page, "pp-prompts"))[0];
  const backup = { app: "PromptPilot", version: 5, prompts: [existing, { id: "n1", title: "Brand new", body: "Summarise {{text}}", category: "Writing", collectionIds: ["c1"] }, { nope: 1 }], collections: [{ id: "c1", name: "Research" }] };
  const path = file("backup.json", backup);
  const before = (await ls<any[]>(page, "pp-prompts")).length;
  await page.locator("input[aria-label='Import backup file']").first().setInputFiles(path);
  const dlg = page.locator("[role=dialog]");
  await expect(dlg).toContainText("New prompts"); await expect(dlg).toContainText("couldn't be read");
  expect((await ls<any[]>(page, "pp-prompts")).length).toBe(before);        // nothing changes until confirmed
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).length).toBe(before + 1);
  await page.locator("input[aria-label='Import backup file']").first().setInputFiles(path);
  await expect(page.getByRole("button", { name: "Nothing to import" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect((await ls<any[]>(page, "pp-collections")).filter(c => c.name === "Research")).toHaveLength(1);
  await page.locator("input[aria-label='Import backup file']").first().setInputFiles(file("bad.json", "{not json"));
  await expect(page.locator(".toast-error")).toContainText("valid JSON");
  await page.locator("input[aria-label='Import backup file']").first().setInputFiles(file("newer.json", { version: 99, prompts: [] }));
  await expect(page.locator(".toast-error").last()).toContainText("newer version");
  expect((await ls<any[]>(page, "pp-prompts")).length).toBe(before + 1);
});

test("restore replaces the workspace, downloads the old one first, and can be undone", async ({ page }) => {
  await page.goto("/#/library"); await page.waitForSelector("table");
  await profileMenu(page, "Data & backup…");
  await expect(page.locator("[role=dialog]")).toContainText("Everything is stored in this browser only");
  await expect(page.locator("[role=dialog]")).toContainText("haven't backed up");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const exportedPath = await download.path();
  await expect(page.locator("[role=dialog]")).toContainText("Just now");
  await page.locator("[role=dialog] .btn", { hasText: "Done" }).click();
  const baseline = (await ls<any[]>(page, "pp-prompts")).length;
  await saveNewPrompt(page, "Added after backup", "temp");
  await profileMenu(page, "Data & backup…");
  const chooser = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Restore a backup…" }).click();
  await (await chooser).setFiles(exportedPath!);
  await expect(page.getByRole("radio", { name: /Replace my whole workspace/ })).toBeChecked();
  await expect(page.getByRole("button", { name: "Replace workspace" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /I understand/ }).check();
  const [safety] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Replace workspace" }).click()]);
  expect(safety.suggestedFilename()).toContain("before-restore");
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).length).toBe(baseline);
  await expect(page.getByText("Undo is available")).toBeVisible();
  await page.getByRole("button", { name: "Undo restore" }).click(); await page.getByRole("button", { name: "Undo restore" }).last().click();
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).some(p => p.title === "Added after backup")).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("pp-restore-point"))).toBeNull();
});
