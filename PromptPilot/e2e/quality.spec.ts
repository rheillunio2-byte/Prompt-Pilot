import { expect, test, type Page } from "@playwright/test";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const axeSource: string = require.resolve("axe-core/axe.min.js");
const ROUTES = ["overview", "library", "editor/new", "playground", "compare", "versions", "templates", "analytics", "optimize"];

async function violations(page: Page) {
  await page.addScriptTag({ path: axeSource });
  // "region" is a best-practice rule about content outside landmarks; transient menus and dialogs render in portals by design.
  return page.evaluate(async () => {
    const r = await (window as any).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }, rules: { region: { enabled: false } } });
    return r.violations.map((v: any) => `${v.impact} ${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(" ")} :: ${(v.nodes[0].any[0] ?? v.nodes[0].all[0] ?? v.nodes[0].none[0] ?? {}).message ?? v.help}`);
  });
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`accessibility (${theme})`, () => {
    test.beforeEach(async ({ page }) => { await page.addInitScript(t => localStorage.setItem("pp-theme", t), theme); });

    for (const route of ROUTES) test(`${route} has no axe violations`, async ({ page }) => {
      await page.goto(`/#/${route}`); await page.waitForTimeout(400);
      expect(await violations(page)).toEqual([]);
    });

    test("dialogs and menus have no axe violations", async ({ page }) => {
      await page.goto("/#/library"); await page.waitForSelector("table");
      const found: string[] = [];
      const scan = async (label: string) => { await page.waitForTimeout(450); (await violations(page)).forEach(v => found.push(`${label}: ${v}`)); };
      await page.keyboard.press("Control+k"); await page.waitForSelector("[role=dialog]"); await scan("palette"); await page.keyboard.press("Escape");
      await page.keyboard.press("?"); await page.waitForSelector("[role=dialog]"); await scan("shortcuts"); await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Profile menu" }).click(); await scan("account menu");
      await page.getByRole("menuitem", { name: "Data & backup…" }).click(); await page.waitForSelector("[role=dialog]"); await scan("data & backup"); await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Collections" }).click(); await page.waitForSelector("[role=dialog]"); await scan("collections"); await page.keyboard.press("Escape");
      expect(found).toEqual([]);
    });
  });
}

test("the active-tab underline sits under the active tab on every page", async ({ page }) => {
  for (const route of ["overview", "library", "templates", "optimize", "playground", "compare", "analytics"]) {
    await page.goto(`/#/${route}`); await page.waitForTimeout(500);
    const { ind, tab } = await page.evaluate(() => {
      const i = document.querySelector(".deck-indicator")!.getBoundingClientRect(), t = document.querySelector("[aria-current='page']")!.getBoundingClientRect();
      return { ind: { left: i.left, width: i.width }, tab: { left: t.left, width: t.width } };
    });
    expect(Math.abs(ind.left - tab.left), route).toBeLessThanOrEqual(1); expect(Math.abs(ind.width - tab.width), route).toBeLessThanOrEqual(1);
  }
});

test.describe("keyboard", () => {
  test("a dialog traps focus, closes on Escape, and returns focus to what opened it", async ({ page }) => {
    await page.goto("/#/library"); await page.waitForSelector("table");
    const opener = page.getByRole("button", { name: "Collections" });
    await opener.focus(); await page.keyboard.press("Enter");
    await expect(page.locator("[role=dialog]")).toBeVisible();
    for (let i = 0; i < 8; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
    await page.keyboard.press("Escape");
    await expect(page.locator("[role=dialog]")).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
  test("the skip link is the first tab stop and moves focus to the content", async ({ page }) => {
    await page.goto("/#/library"); await page.waitForSelector("table");
    await page.keyboard.press("Tab");
    await expect(page.locator(".skip-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/library/);               // the skip link must not change the route
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
  });
});

for (const [name, size, touch] of [["phone", { width: 390, height: 844 }, true], ["tablet", { width: 768, height: 1024 }, true]] as const) {
  test.describe(`responsive (${name})`, () => {
    test.use({ viewport: size, hasTouch: touch, isMobile: name === "phone" });
    for (const route of ROUTES) test(`${route} has no horizontal overflow`, async ({ page }) => {
      await page.goto(`/#/${route}`); await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const w = document.documentElement.clientWidth, bad: string[] = [];
        document.querySelectorAll("body *").forEach(el => {
          const b = el.getBoundingClientRect(); if (!b.width || b.right <= w + 1 || getComputedStyle(el).position === "fixed") return;
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { if (["auto", "scroll", "hidden"].includes(getComputedStyle(p).overflowX)) return; }
          bad.push(`${el.tagName.toLowerCase()}.${(el.className?.toString() ?? "").split(" ")[0]}`);
        });
        return { scroll: document.documentElement.scrollWidth, w, bad: bad.slice(0, 5) };
      });
      expect(r.scroll).toBeLessThanOrEqual(r.w + 1); expect(r.bad).toEqual([]);
    });
    test("dialogs fit on screen", async ({ page }) => {
      await page.goto("/#/library"); await page.waitForSelector("table");
      for (const open of [() => page.keyboard.press("Control+k"), async () => { await page.getByRole("button", { name: "Profile menu" }).click(); await page.getByRole("menuitem", { name: "Data & backup…" }).click(); }]) {
        await open(); await page.waitForSelector("[role=dialog]"); await page.waitForTimeout(350);
        const box = (await page.locator("[role=dialog]").first().boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(-1); expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1); expect(box.y + box.height).toBeLessThanOrEqual(size.height + 1);
        await page.keyboard.press("Escape"); await page.waitForTimeout(200);
      }
    });
  });
}
