import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const FAKE = "http://127.0.0.1:4655";
export const ls = <T = any>(page: Page, key: string): Promise<T> => page.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), key);
export const upstream = async (request: APIRequestContext): Promise<any[]> => (await request.get(`${FAKE}/__requests`)).json();
export const resetUpstream = (request: APIRequestContext) => request.post(`${FAKE}/__reset`);

/** The model list loads from the API after first paint; wait until the configured provider's group is present. */
export async function modelsReady(page: Page) {
  await page.waitForFunction(() => document.querySelectorAll("select[aria-label='Model'] optgroup, select[aria-label^='Model for'] optgroup").length >= 2);
}
export async function saveNewPrompt(page: Page, title: string, body: string) {
  await page.goto("/#/editor/new");
  await page.locator(".title-input").fill(title);
  await page.locator("textarea.pf-input").fill(body);
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await ls<any[]>(page, "pp-prompts")).some(p => p.title === title)).toBe(true);
  return (await ls<any[]>(page, "pp-prompts")).find(p => p.title === title).id as string;
}
export const dateInput = (daysAgo: number) => `${new Date(Date.now() - daysAgo * 864e5).toLocaleDateString("en-CA")}`;
