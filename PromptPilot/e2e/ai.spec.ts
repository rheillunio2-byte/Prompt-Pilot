import { expect, test } from "@playwright/test";
import { ls, modelsReady, resetUpstream, saveNewPrompt, upstream } from "./helpers";

test.beforeEach(async ({ request }) => { await resetUpstream(request); });

test("models are grouped by provider and unconfigured ones are disabled", async ({ page }) => {
  await page.goto("/#/playground"); await modelsReady(page);
  const groups = await page.$$eval("select[aria-label='Model'] optgroup", els => els.map(e => (e as HTMLOptGroupElement).label));
  expect(groups).toContain("OpenAI"); expect(groups.some(g => g.includes("not configured"))).toBe(true);
  const gemini = await page.$$eval("select[aria-label='Model'] option", els => (els as HTMLOptionElement[]).filter(o => o.value.startsWith("gemini")).map(o => [o.disabled, o.textContent]));
  expect(gemini.length).toBeGreaterThan(0); expect(gemini.every(([d, t]) => d && String(t).includes("key missing"))).toBe(true);
  expect(await page.locator("select[aria-label='Model']").inputValue()).not.toMatch(/^gemini/);
});

test("playground sends system instructions and settings, and shows what was actually used", async ({ page, request }) => {
  await page.goto("/#/playground"); await modelsReady(page);
  await page.locator("textarea[placeholder='Value for concept']").fill("recursion");
  await page.locator("summary", { hasText: "System instructions" }).click();
  await page.getByLabel("System instructions").fill("Answer like a pirate.");
  await page.getByRole("button", { name: /^Parameters/ }).click();
  await page.getByRole("checkbox", { name: "Temperature" }).check();
  await page.getByRole("spinbutton", { name: "Temperature" }).fill("0.3");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator(".out-text")).toContainText("System seen: Answer like a pirate.");
  const sent = (await upstream(request)).at(-1);
  expect(sent.auth).toBe("Bearer test-openai");
  expect(sent.body).toMatchObject({ temperature: 0.3 }); expect(sent.body.messages[0]).toEqual({ role: "system", content: "Answer like a pirate." });
  await page.locator("summary", { hasText: "Settings used" }).click();
  await expect(page.locator(".settings-used")).toContainText("Temperature0.3");
  await expect(page.locator(".settings-used")).toContainText("Top-pprovider default");
  const run = (await ls<any[]>(page, "pp-runs"))[0];
  expect(run).toMatchObject({ provider: "openai", system: "Answer like a pirate.", params: { temperature: 0.3 } });
});

test("a provider failure is shown honestly and recorded, with no invented answer", async ({ page }) => {
  await page.goto("/#/playground"); await modelsReady(page);
  await page.locator("textarea.pf-input").first().fill("FAIL500 please");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator(".out-error")).toBeVisible();
  await expect(page.locator(".out-text")).toHaveCount(0);
  await expect.poll(async () => (await ls<any[]>(page, "pp-runs"))?.[0]?.status).toBe("error");
  expect((await ls<any[]>(page, "pp-runs"))[0]).toMatchObject({ errorCode: "provider_unavailable", output: "" });
});

test("compare lab: metrics, differences, your verdict, and saved sessions", async ({ page }) => {
  await page.goto("/#/compare"); await modelsReady(page);
  await page.getByLabel("Model for approach A").selectOption("gpt-4o-mini");
  await page.getByLabel("Model for approach B").selectOption("gpt-4o");
  await page.locator("textarea[placeholder='Value for topic']").fill("caching");
  await page.getByRole("button", { name: "Run both" }).click();
  await expect(page.getByText("Results at a glance")).toBeVisible();
  const table = page.locator(".cmp-metrics");
  await expect(table).toContainText("openai / gpt-4o-mini"); await expect(table).toContainText("openai / gpt-4o"); await expect(table).toContainText("33");
  await expect(page.getByText("Cost isn't shown")).toBeVisible();
  await page.getByRole("button", { name: "Show differences" }).click();
  await expect(page.locator(".diff-view")).toContainText("Model-specific line for gpt-4o-mini");
  const verdicts = page.getByRole("button", { name: / is better$/ });
  await expect(verdicts).toHaveCount(2);
  for (const v of await verdicts.all()) await expect(v).toHaveAttribute("aria-pressed", "false");   // nothing is chosen for you
  await page.getByRole("button", { name: "B is better" }).click();
  await page.getByRole("group", { name: "Rate B" }).getByRole("button", { name: "4 out of 5" }).click();
  await page.getByLabel("Comparison title").fill("Caching explained");
  await page.getByRole("button", { name: "Save comparison" }).click();
  await expect.poll(async () => (await ls<any[]>(page, "pp-comparisons"))?.length).toBe(1);
  expect((await ls<any[]>(page, "pp-comparisons"))[0]).toMatchObject({ preference: "B", ratingB: 4, title: "Caching explained", resultA: { provider: "openai" } });
  await page.reload(); await page.locator(".row-btn", { hasText: "Caching explained" }).click();
  await expect(page.getByText("Results at a glance")).toBeVisible();
  await expect(page.getByRole("button", { name: "B is better" })).toHaveAttribute("aria-pressed", "true");
});

test("compare lab can compare two separate prompts", async ({ page, request }) => {
  await page.goto("/#/compare"); await modelsReady(page);
  await page.getByRole("tab", { name: "Two separate prompts" }).click();
  await page.getByLabel("Prompt A", { exact: true }).fill("PROMPT-ALPHA about {{topic}}");
  await page.getByLabel("Prompt B", { exact: true }).fill("PROMPT-BETA about {{topic}}");
  await page.locator("textarea[placeholder='Value for topic']").fill("caching");
  await page.getByRole("button", { name: "Run both" }).click();
  await expect(page.locator(".side-a .out-text")).toContainText("PROMPT-ALPHA about caching");
  await expect(page.locator(".side-b .out-text")).toContainText("PROMPT-BETA about caching");
  expect((await upstream(request)).length).toBe(2);
});

test.describe("prompt optimizer", () => {
  test("improves a prompt, flags nothing when variables are kept, and replacing keeps the old text as a version", async ({ page, request }) => {
    const id = await saveNewPrompt(page, "Opt target", "Explain {{concept}} to a beginner.");
    await page.getByRole("button", { name: "More actions" }).click(); await page.getByRole("menuitem", { name: "Improve with AI…" }).click();
    await expect(page.getByRole("heading", { name: "Prompt Optimizer" })).toBeVisible();
    await page.getByRole("checkbox", { name: /Make it shorter/ }).check();
    await page.getByRole("checkbox", { name: /Make it more detailed/ }).check();
    await expect(page.getByRole("checkbox", { name: /Make it shorter/ })).not.toBeChecked();   // mutually exclusive
    await page.getByRole("checkbox", { name: /Make it more detailed/ }).uncheck();
    await page.getByRole("button", { name: "Improve prompt" }).click();
    await expect(page.getByText("What changed")).toBeVisible();
    const sent = (await upstream(request)).at(-1);
    expect(sent.body.messages[0].content).toContain("Keep every {{variable}}");
    expect(sent.body.messages[1].content).toContain("<prompt_to_improve>\nExplain {{concept}} to a beginner.\n</prompt_to_improve>");
    await expect(page.getByText("The variables changed")).toHaveCount(0);
    await page.locator("textarea.pf-input").nth(1).fill("EDITED improved {{concept}} text");
    await page.getByRole("button", { name: "Replace original text" }).click(); await page.getByRole("button", { name: "Replace text" }).click();
    await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).find(p => p.id === id).body).toBe("EDITED improved {{concept}} text");
    expect((await ls<any[]>(page, "pp-snapshots")).some(s => s.promptId === id && s.body === "Explain {{concept}} to a beginner.")).toBe(true);
    expect((await ls<any[]>(page, "pp-prompts")).find(p => p.id === id).usageCount).toBe(0);
  });
  test("warns when variables change, and never applies unusable replies", async ({ page }) => {
    await page.goto("/#/optimize"); await modelsReady(page).catch(() => undefined);
    const box = page.locator("textarea.pf-input").first();
    await box.fill("Hello {{name}} DROPVAR");
    await page.getByRole("button", { name: "Improve prompt" }).click();
    await expect(page.locator(".out-error")).toContainText("{{name}}"); await expect(page.locator(".out-error")).toContainText("{{other}}");
    await expect(page.getByRole("button", { name: "Replace original text" })).toBeDisabled();
    await box.fill("something BADFORMAT");
    await page.getByRole("button", { name: "Improve prompt" }).click();
    await expect(page.getByText("The reply couldn't be used")).toBeVisible();
    await expect(page.getByText("What changed")).toHaveCount(0);
    await box.fill("FAIL500 prompt");
    await page.getByRole("button", { name: "Improve prompt" }).click();
    await expect(page.getByText("Improvement failed")).toBeVisible();
    expect((await ls<any[]>(page, "pp-runs")).filter(r => r.kind === "optimize" && r.status === "error")).toHaveLength(1);
  });
});

test("manual versions keep their note, don't duplicate, and restoring never loses the current text", async ({ page }) => {
  const id = await saveNewPrompt(page, "Versioned", "First text {{x}}");
  await page.goto(`/#/versions/${id}`);
  await page.getByRole("button", { name: "Save version…" }).click();
  await page.locator("#ver-note").fill("baseline before edits");
  await page.getByRole("button", { name: "Save version", exact: true }).click();
  await expect(page.getByText("Saved by you")).toBeVisible();
  const count = async () => (await ls<any[]>(page, "pp-snapshots")).filter(s => s.promptId === id).length;
  const before = await count();
  await page.goto(`/#/editor/${id}`);
  await page.locator("textarea.pf-input").fill("Second text {{x}}"); await page.keyboard.press("Control+s");
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).find(p => p.id === id).body).toBe("Second text {{x}}");
  expect(await count()).toBe(before);                                  // no duplicate of the version you saved by hand
  await page.goto(`/#/versions/${id}`);
  await page.locator(".panel-actions").getByRole("button", { name: "Compare" }).click();
  await expect(page.locator("[role=dialog] .diff-view")).toContainText("Second text");
  await page.locator("[role=dialog] .btn", { hasText: "Close" }).click();
  await page.locator("li", { hasText: "baseline before edits" }).getByRole("button", { name: "Restore" }).click();
  await page.getByRole("button", { name: "Restore version" }).click();
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).find(p => p.id === id).body).toBe("First text {{x}}");
  expect((await ls<any[]>(page, "pp-snapshots")).some(s => s.promptId === id && s.body === "Second text {{x}}")).toBe(true);
});
