// Regenerates the README screenshots:  npm run build && npm run screenshots
// The workspace data and the AI responses below are SAMPLE content written for the pictures. Provider calls are
// intercepted in the browser, so nothing is sent anywhere and no real model produced these answers.
import { expect, test, type Page } from "@playwright/test";
import { resolve } from "node:path";

test.skip(!process.env.SCREENSHOTS, "run with `npm run screenshots`");
const OUT = resolve(__dirname, "../../images");
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled" });

const ANSWERS: Record<string, string> = {
  playground: "Recursion is when a function solves a problem by calling itself on a smaller piece of that problem.\n\nThink of looking up a word in a dictionary that sends you to another entry: you keep following references until you reach a plain definition. In code, that stopping point is the **base case**, and every other call moves one step closer to it.\n\nExample: the factorial of 4 is 4 × factorial(3), and so on down to factorial(1) = 1.",
  A: "Caching keeps a copy of expensive results so later requests are fast.\n\n1. **Browser cache**: static files are stored locally after the first visit.\n2. **Application cache**: a query result is kept in memory for a minute.\n3. **CDN**: images are served from a server near the user.",
  B: "Caching stores the result of expensive work so it can be reused.\n\n**Step 1: Decide what to cache.** Pick data that is read often and changes rarely.\n**Step 2: Choose where.** Memory is fastest; a shared cache serves many servers.\n**Step 3: Decide when it expires.** Use a time limit, or clear it when the data changes.\n\n**Summary:** cache what is slow and stable, and always plan for stale data."
};
const IMPROVED = `<improved_prompt>
You are a friendly, professional support agent. Write a reply to {{customer_name}} about the following issue: {{issue}}.

Requirements:
- Start by acknowledging the problem in one sentence.
- Explain what you will do next and when, in plain language.
- Keep a {{tone}} tone and stay under 150 words.
- Do not promise refunds or dates you cannot confirm.
</improved_prompt>
<changes>
- Gave the model a clear role so the voice stays consistent between replies.
- Added an explicit structure (acknowledge, next step, timing) to reduce ambiguity.
- Added a length limit and a rule against unconfirmed promises, which the original left open.
</changes>`;

async function seed(page: Page) {
  await page.addInitScript(() => {
    if (localStorage.getItem("pp-prompts")) return;
    const day = 864e5, now = Date.now(), at = (d: number) => new Date(now - d * day).toISOString();
    const P = (id: string, title: string, body: string, category: string, extra: object = {}) => ({ id, title, body, category, tags: [], favorite: false, createdAt: at(30), updatedAt: at(3), description: "", pinned: false, archived: false, collectionIds: [], variableNotes: {}, usageCount: 0, ...extra });
    localStorage.setItem("pp-collections", JSON.stringify([{ id: "c1", name: "Client work", createdAt: at(20) }, { id: "c2", name: "Engineering", createdAt: at(20) }]));
    localStorage.setItem("pp-prompts", JSON.stringify([
      P("p1", "Customer support reply", "Write a reply to {{customer_name}} about this issue: {{issue}}. Keep a {{tone}} tone.", "Business Communication", { description: "First response to a support ticket", tags: ["support", "email"], pinned: true, favorite: true, usageCount: 14, updatedAt: at(0.2), collectionIds: ["c1"], variableNotes: { customer_name: "The customer's first name", issue: "What went wrong, in a sentence", tone: "For example warm or formal" } }),
      P("p2", "Code review checklist", "Review this {{language}} code. Focus on: {{focus}}.\n\nCode:\n{{code}}\n\nList bugs and risky patterns, most severe first.", "Code Review", { tags: ["review"], favorite: true, usageCount: 9, updatedAt: at(1), collectionIds: ["c2"], description: "Severity-ordered review" }),
      P("p3", "Explain a CS concept", "Explain {{concept}} to {{level}}. Use one everyday analogy and one short example.", "Learning & Tutoring", { tags: ["teaching"], usageCount: 21, updatedAt: at(2) }),
      P("p4", "Weekly status update", "Write a status update on {{project}} for {{audience}} from these notes:\n{{notes}}", "Business Communication", { tags: ["reporting"], usageCount: 5, updatedAt: at(4), collectionIds: ["c1"] }),
      P("p5", "Research summary", "Summarize the text below for {{audience}} in {{length}}.\n\n{{text}}", "Research", { tags: ["summaries"], usageCount: 7, updatedAt: at(6) }),
      P("p6", "Blog post outline", "Create an outline for an article about {{topic}} for {{audience}}.", "Content Creation", { tags: ["writing"], usageCount: 3, updatedAt: at(9) }),
      P("p7", "SQL from a question", "Write a {{dialect}} query that answers: {{question}}\n\nSchema:\n{{schema}}", "Data Analysis", { tags: ["sql"], usageCount: 11, updatedAt: at(12), collectionIds: ["c2"] }),
      P("p8", "Meeting notes to actions", "Turn these notes into decisions, action items with owners, and open questions:\n{{notes}}", "Productivity", { tags: ["meetings"], usageCount: 6, updatedAt: at(15) })
    ]));
    const S = (id: string, d: number, body: string, extra: object = {}) => ({ id, promptId: "p1", title: "Customer support reply", body, category: "Business Communication", createdAt: at(d), ...extra });
    localStorage.setItem("pp-snapshots", JSON.stringify([
      S("s3", 2, "Write a polite reply to {{customer_name}} about {{issue}}.", { note: "Before adding the tone variable", manual: true }),
      S("s2", 9, "Reply to {{customer_name}} about {{issue}}."), S("s1", 21, "Reply to the customer.")
    ]));
    const models: [string, string][] = [["gemini-2.5-flash", "gemini"], ["gpt-4o-mini", "openai"], ["claude-sonnet-5-5", "anthropic"]];
    const runs = Array.from({ length: 44 }, (_, i) => { const d = Math.floor(i * 1.3), [model, provider] = models[i % 3], bad = i % 11 === 4;
      return { id: `run${i}`, kind: "playground", prompt: "p", template: "p", model, provider, output: bad ? "" : "ok", createdAt: new Date(now - d * day - (i % 5) * 36e5).toISOString(), durationMs: 900 + ((i * 377) % 2600), promptId: ["p1", "p3", "p2", "p7"][i % 4],
        ...(bad ? { status: "error", errorCode: "provider_rate_limited", error: "x" } : { usage: { promptTokens: 80 + (i * 13) % 120, outputTokens: 150 + (i * 29) % 300, totalTokens: 230 + (i * 41) % 420 } }) }; });
    localStorage.setItem("pp-runs", JSON.stringify(runs));
    localStorage.setItem("pp-last-export", at(2));
  });
  // Pretend three providers have keys so the model picker looks like a real, configured install.
  await page.route("**/api/status", async route => {
    const res = await route.fetch(); const data = await res.json();
    data.providers.forEach((p: any) => { p.configured = ["gemini", "openai", "anthropic"].includes(p.id); });
    await route.fulfill({ response: res, json: data });
  });
  await page.route("**/api/generate", async route => {
    const b = route.request().postDataJSON(), prompt: string = b.prompt, system: string = b.system ?? "";
    let text = ANSWERS.playground;
    if (system.includes("expert prompt engineer")) text = IMPROVED;
    else if (prompt.includes("three practical examples")) text = ANSWERS.A;
    else if (prompt.includes("step by step")) text = ANSWERS.B;
    await new Promise(r => setTimeout(r, 400));
    await route.fulfill({ json: { text, model: b.model, provider: b.provider, usage: { promptTokens: 96, outputTokens: Math.round(text.length / 4), totalTokens: 96 + Math.round(text.length / 4) }, applied: b.params ?? {} } });
  });
}

test.use({ viewport: { width: 1360, height: 860 } });
test("capture README screenshots", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);
  await page.goto("/#/overview"); await page.waitForSelector("text=Customer support reply"); await shot(page, "overview");

  await page.goto("/#/library"); await page.waitForSelector("table");
  await page.getByRole("row", { name: /Customer support reply/ }).click(); await page.waitForTimeout(300); await shot(page, "library");

  await page.goto("/#/editor/p1"); await page.waitForSelector(".title-input");
  await page.locator("summary", { hasText: "Describe variables" }).click(); await page.waitForTimeout(200); await shot(page, "editor");

  await page.goto("/#/playground");
  await page.waitForFunction(() => document.querySelectorAll("select[aria-label='Model'] optgroup").length >= 3);
  await page.locator("textarea.pf-input").first().fill("Explain {{concept}} to {{level}}. Use one everyday analogy and one short example.");
  await page.locator("textarea[placeholder='Value for concept']").fill("recursion"); await page.locator("textarea[placeholder='Value for level']").fill("a first-year student");
  await page.locator("summary", { hasText: "System instructions" }).click(); await page.getByLabel("System instructions").fill("You are a patient teacher. Keep answers short.");
  await page.getByLabel("Model", { exact: true }).selectOption("claude-sonnet-5-5");
  await page.getByRole("button", { name: "Run", exact: true }).click(); await page.waitForSelector(".out-text");
  await page.locator("summary", { hasText: "Settings used" }).click(); await page.waitForTimeout(300); await shot(page, "playground");

  await page.goto("/#/compare");
  await page.waitForFunction(() => document.querySelectorAll("select[aria-label='Model for approach A'] optgroup").length >= 3);
  await page.getByLabel("Model for approach A").selectOption("gpt-4o-mini"); await page.getByLabel("Model for approach B").selectOption("claude-sonnet-5-5");
  await page.locator("textarea[placeholder='Value for topic']").fill("caching in web apps");
  await page.getByRole("button", { name: "Run both" }).click(); await page.waitForSelector("text=Results at a glance");
  await page.getByRole("button", { name: "B is better" }).click(); await page.getByRole("group", { name: "Rate B" }).getByRole("button", { name: "4 out of 5" }).click();
  await page.evaluate(() => { const h = [...document.querySelectorAll("h2")].find(e => e.textContent === "Results at a glance")!; window.scrollTo(0, window.scrollY + h.getBoundingClientRect().top - 112); }); await page.waitForTimeout(300); await shot(page, "compare-lab");

  await page.goto("/#/optimize/p1"); await page.waitForFunction(() => document.querySelectorAll("select[aria-label='Model'] optgroup").length >= 3);
  await page.getByRole("checkbox", { name: /Reduce ambiguity/ }).check(); await page.getByRole("checkbox", { name: /Add useful constraints/ }).check();
  await page.getByRole("button", { name: "Improve prompt" }).click(); await page.waitForSelector("text=What changed");
  await page.evaluate(() => window.scrollTo(0, 280)); await page.waitForTimeout(300); await shot(page, "optimizer");

  await page.goto("/#/versions/p1"); await page.waitForSelector("text=Saved by you"); await shot(page, "versions");
  await page.goto("/#/templates"); await page.getByRole("button", { name: /^Debugging/ }).click(); await page.locator(".tpl-list li button").first().click(); await page.waitForTimeout(200); await shot(page, "templates");
  await page.goto("/#/analytics"); await page.waitForSelector("dl.stat-row"); await page.waitForTimeout(300); await shot(page, "analytics");

  await page.addInitScript(() => localStorage.setItem("pp-theme", "dark"));
  await page.goto("/#/library"); await page.reload(); await page.waitForSelector("table");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark"); await shot(page, "dark-theme");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("pp-theme", "light"));
  await page.goto("/#/library"); await page.reload(); await page.waitForSelector("table"); await shot(page, "mobile");
});
