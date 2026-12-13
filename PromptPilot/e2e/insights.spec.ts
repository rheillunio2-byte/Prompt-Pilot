import { expect, test, type Page } from "@playwright/test";
import { dateInput, ls } from "./helpers";

const DAYS = [0, 0, 1, 2, 3, 5, 6, 7, 8, 10, 15, 20, 22, 25, 29, 31, 40, 41, 50, 60, 75, 90, 100, 110, 120, 130];
const FAILED = new Set([1, 8, 25, 60, 110]);
const within = (lo: number, hi: number) => DAYS.filter(d => d >= lo && d <= hi).length;

async function seedRuns(page: Page) {
  await page.addInitScript(([days, failed]) => {
    if (localStorage.getItem("pp-runs")) return;
    const now = Date.now(), bad = new Set(failed as number[]);
    localStorage.setItem("pp-runs", JSON.stringify((days as number[]).map((d, i) => ({
      id: "r" + i, kind: "playground", prompt: "p", model: i % 2 ? "model-a" : "model-b", output: bad.has(d) ? "" : "out",
      createdAt: new Date(now - d * 864e5).toISOString(), durationMs: 1000 + i, provider: "openai",
      ...(bad.has(d) ? { status: "error", errorCode: "provider_unavailable", error: "x" } : { usage: { totalTokens: 10 } })
    }))));
  }, [DAYS, [...FAILED]] as const);
}

test("templates cover every category, search, customize, and save with their variable notes", async ({ page }) => {
  await page.goto("/#/templates");
  const cats = await page.locator(".tpl-cats button span").allInnerTexts();
  expect(cats).toHaveLength(12);
  for (const c of ["Software Development", "Code Review", "Debugging", "Research", "Academic Writing", "Learning & Tutoring", "Data Analysis", "Content Creation", "Business Communication", "Productivity", "AI Image Generation"]) expect(cats).toContain(c);
  await page.getByRole("button", { name: /^AI Image Generation/ }).click();
  await expect(page.locator(".tpl-list li")).toHaveCount(3);
  await page.getByRole("button", { name: /^All/ }).click();
  await page.getByLabel("Search templates").fill("SQL");
  await page.locator(".tpl-list li button", { hasText: "Write and explain SQL" }).click();
  await expect(page.locator(".tpl-preview")).toContainText("SQL dialect, for example PostgreSQL");
  await expect(page.locator(".tpl-preview")).toContainText("Example uses");
  await page.getByRole("button", { name: "Customize text" }).click();
  const ta = page.locator(".tpl-preview textarea.pf-input"); await ta.fill((await ta.inputValue()) + "\nExtra: {{extra_var}}");
  await page.getByRole("button", { name: "Open customized copy" }).click();
  await expect(page.locator("#cat")).toHaveValue("Data Analysis");
  await expect(page.locator("summary", { hasText: "Describe variables" })).toContainText("(3/4)");
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).find(p => p.title === "Write and explain SQL")?.category).toBe("Data Analysis");
  expect(Object.keys((await ls<any[]>(page, "pp-prompts")).find(p => p.title === "Write and explain SQL").variableNotes).sort()).toEqual(["dialect", "question", "schema"]);
  await page.goto("/#/templates"); await page.getByLabel("Search templates").fill("SQL");
  await page.locator(".tpl-list li button", { hasText: "Write and explain SQL" }).click();
  await expect(page.locator(".tpl-preview")).not.toContainText("extra_var");     // the built-in template is never modified
});

test("analytics filters every figure by date range and says what is and isn't recorded", async ({ page }) => {
  await seedRuns(page);
  await page.goto("/#/analytics"); await page.waitForSelector("dl.stat-row");
  const stat = () => page.locator("dl.stat-row");
  await expect(stat()).toContainText(new RegExp(`${DAYS.length}\\s*Executions`));
  await expect(page.getByText("Executions per week")).toBeVisible();
  await page.locator("#an-range").selectOption("7");
  await expect(stat()).toContainText(new RegExp(`${within(0, 6)}\\s*Executions`));
  await expect(stat()).toContainText(new RegExp(`${DAYS.filter(d => d <= 6 && FAILED.has(d)).length}\\s*Failed`));
  await expect(page.getByText("Executions per day")).toBeVisible();
  await page.locator("#an-range").selectOption("custom");
  await page.locator("#an-from").fill(dateInput(40)); await page.locator("#an-to").fill(dateInput(20));
  await expect(stat()).toContainText(new RegExp(`${within(20, 40)}\\s*Executions`));
  await page.locator("#an-from").fill(dateInput(20)); await page.locator("#an-to").fill(dateInput(40));
  await expect(page.getByText("start date is after the end date")).toBeVisible();
  await page.locator("#an-from").fill("2020-01-01"); await page.locator("#an-to").fill("2020-01-31");
  await expect(page.getByText("No executions in this range")).toBeVisible();
  await page.getByRole("button", { name: "Show all recorded history" }).click();
  const body = page.locator("body");
  await expect(body).toContainText("Recorded"); await expect(body).toContainText("Not available"); await expect(body).toContainText("never estimates it");
  await expect(page.locator("svg.chart rect.bar-fail").first()).toBeAttached();
});

test("theme can be switched from the command palette and survives a reload", async ({ page }) => {
  await page.goto("/#/library");
  await page.keyboard.press("Control+k"); await page.getByPlaceholder(/Search|Type/).first().fill("Theme: Dark");
  await page.getByRole("option", { name: /Theme: Dark/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Control+k"); await page.getByPlaceholder(/Search|Type/).first().fill("Theme: Light");
  await page.getByRole("option", { name: /Theme: Light/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
