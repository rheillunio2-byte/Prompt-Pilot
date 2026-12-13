import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { openai, groq, openrouter, anthropic, gemini } from "../src/providers/index.js";
import { parseModelList } from "../src/providers/modelList.js";
import { ApiError } from "../src/lib/errors.js";

type Captured = { url: string; headers: IncomingMessage["headers"]; body: any };
let server: Server, base: string, captured: Captured | undefined;
let reply: (res: import("node:http").ServerResponse) => void = res => { res.end("{}"); };

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = ""; req.on("data", c => raw += c);
    req.on("end", () => { captured = { url: req.url ?? "", headers: req.headers, body: raw ? JSON.parse(raw) : undefined }; res.setHeader("content-type", "application/json"); reply(res); });
  });
  await new Promise<void>(r => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(r => server.close(() => r())));
afterEach(() => {
  captured = undefined; reply = res => { res.end("{}"); };
  for (const k of ["GEMINI_MODEL", "GEMINI_MODELS", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODELS", "GROQ_API_KEY", "GROQ_BASE_URL", "OPENROUTER_API_KEY", "OPENROUTER_BASE_URL", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODELS"]) delete process.env[k];
});
const fail = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as ApiError; } throw new Error("expected rejection"); };
const chatOk = (text = "hi") => { reply = res => res.end(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 } })); };

describe("OpenAI-compatible providers", () => {
  it("sends bearer auth, system + user messages and the mapped settings, and parses text and usage", async () => {
    process.env.OPENAI_API_KEY = "sk-test"; process.env.OPENAI_BASE_URL = base; chatOk("hello");
    const r = await openai.generate({ prompt: "Q", model: "gpt-4o-mini", system: "Be brief.", params: { temperature: 0.3, topP: 0.9, maxOutputTokens: 50 } });
    expect(captured!.url).toBe("/chat/completions");
    expect(captured!.headers.authorization).toBe("Bearer sk-test");
    expect(captured!.body).toEqual({ model: "gpt-4o-mini", messages: [{ role: "system", content: "Be brief." }, { role: "user", content: "Q" }], temperature: 0.3, top_p: 0.9, max_completion_tokens: 50 });
    expect(r).toMatchObject({ text: "hello", usage: { promptTokens: 3, outputTokens: 4, totalTokens: 7 }, applied: { temperature: 0.3, topP: 0.9, maxOutputTokens: 50 } });
  });
  it("omits unset settings and the system message, and uses max_tokens for Groq and OpenRouter", async () => {
    process.env.GROQ_API_KEY = "g"; process.env.GROQ_BASE_URL = base + "/"; chatOk();
    await groq.generate({ prompt: "Q", model: "llama-3.3-70b-versatile", params: { maxOutputTokens: 9 } });
    expect(captured!.url).toBe("/chat/completions");
    expect(captured!.body).toEqual({ model: "llama-3.3-70b-versatile", messages: [{ role: "user", content: "Q" }], max_tokens: 9 });
    process.env.OPENROUTER_API_KEY = "o"; process.env.OPENROUTER_BASE_URL = base; chatOk();
    await openrouter.generate({ prompt: "Q", model: "openai/gpt-4o-mini" });
    expect(captured!.headers["x-title"]).toBe("PromptPilot"); expect(captured!.body.max_tokens).toBeUndefined();
  });
  it("is unconfigured without a key and refuses to call out", async () => {
    expect(openai.isConfigured()).toBe(false);
    const e = await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }));
    expect(e.code).toBe("provider_not_configured"); expect(captured).toBeUndefined();
  });
  it.each([[401, "provider_auth"], [403, "provider_auth"], [429, "provider_rate_limited"], [500, "provider_unavailable"], [400, "provider_error"]])("maps HTTP %i to %s without leaking the body", async (status, code) => {
    process.env.OPENAI_API_KEY = "sk-secret"; process.env.OPENAI_BASE_URL = base;
    reply = res => { res.statusCode = status; res.end(JSON.stringify({ error: { message: "upstream detail sk-secret" } })); };
    const e = await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }));
    expect(e.code).toBe(code); expect(e.message).not.toContain("sk-secret"); expect(e.message).not.toContain("upstream detail");
  });
  it("passes through a Retry-After on rate limits", async () => {
    process.env.OPENAI_API_KEY = "k"; process.env.OPENAI_BASE_URL = base;
    reply = res => { res.statusCode = 429; res.setHeader("retry-after", "17"); res.end("{}"); };
    expect((await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }))).retryAfterSec).toBe(17);
  });
  it("reports an unreachable host as provider_unavailable", async () => {
    process.env.OPENAI_API_KEY = "k"; process.env.OPENAI_BASE_URL = "http://127.0.0.1:1";
    expect((await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }))).code).toBe("provider_unavailable");
  });
  it("rejects malformed, empty and filtered responses instead of inventing text", async () => {
    process.env.OPENAI_API_KEY = "k"; process.env.OPENAI_BASE_URL = base;
    reply = res => res.end("not json"); expect((await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }))).code).toBe("provider_error");
    reply = res => res.end(JSON.stringify({ choices: [] })); expect((await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }))).code).toBe("provider_error");
    reply = res => res.end(JSON.stringify({ choices: [{ message: { content: null }, finish_reason: "content_filter" }] }));
    expect((await fail(openai.generate({ prompt: "Q", model: "gpt-4o" }))).message).toContain("content filter");
  });
  it("aborts the upstream request when the signal fires", async () => {
    process.env.OPENAI_API_KEY = "k"; process.env.OPENAI_BASE_URL = base; reply = () => { /* never answers */ };
    const e = await fail(openai.generate({ prompt: "Q", model: "gpt-4o", signal: AbortSignal.timeout(80) }));
    expect(e.code).toBe("provider_timeout");
  });
});

describe("Anthropic provider", () => {
  const ok = () => { reply = res => res.end(JSON.stringify({ content: [{ type: "text", text: "A" }, { type: "tool_use" }, { type: "text", text: "B" }], usage: { input_tokens: 5, output_tokens: 6 } })); };
  it("uses x-api-key, the version header, top-level system, and joins text blocks", async () => {
    process.env.ANTHROPIC_API_KEY = "ak"; process.env.ANTHROPIC_BASE_URL = base; ok();
    const r = await anthropic.generate({ prompt: "Q", model: "claude-sonnet-5-5", system: "S", params: { temperature: 0.2, maxOutputTokens: 100 } });
    expect(captured!.url).toBe("/v1/messages");
    expect(captured!.headers["x-api-key"]).toBe("ak"); expect(captured!.headers["anthropic-version"]).toBe("2023-06-01"); expect(captured!.headers.authorization).toBeUndefined();
    expect(captured!.body).toEqual({ model: "claude-sonnet-5-5", max_tokens: 100, system: "S", messages: [{ role: "user", content: "Q" }], temperature: 0.2 });
    expect(r).toMatchObject({ text: "AB", usage: { promptTokens: 5, outputTokens: 6, totalTokens: 11 } }); expect(r.notes).toBeUndefined();
  });
  it("applies and reports the required default output limit", async () => {
    process.env.ANTHROPIC_API_KEY = "ak"; process.env.ANTHROPIC_BASE_URL = base; ok();
    const r = await anthropic.generate({ prompt: "Q", model: "claude-haiku-5-5" });
    expect(captured!.body.max_tokens).toBe(4096); expect(r.applied?.maxOutputTokens).toBe(4096); expect(r.notes?.[0]).toContain("4,096");
  });
  it("drops top-p when temperature is also set and says so", async () => {
    process.env.ANTHROPIC_API_KEY = "ak"; process.env.ANTHROPIC_BASE_URL = base; ok();
    const r = await anthropic.generate({ prompt: "Q", model: "claude-haiku-5-5", params: { temperature: 1, topP: 0.5, maxOutputTokens: 10 } });
    expect(captured!.body.top_p).toBeUndefined(); expect(r.applied?.topP).toBeUndefined(); expect(r.notes?.join(" ")).toContain("top-p was not sent");
  });
  it("maps errors and rejects responses without content", async () => {
    process.env.ANTHROPIC_API_KEY = "ak"; process.env.ANTHROPIC_BASE_URL = base;
    reply = res => { res.statusCode = 401; res.end("{}"); };
    expect((await fail(anthropic.generate({ prompt: "Q", model: "claude-haiku-5-5" }))).code).toBe("provider_auth");
    reply = res => res.end("{}");
    expect((await fail(anthropic.generate({ prompt: "Q", model: "claude-haiku-5-5" }))).code).toBe("provider_error");
  });
  it("is not configured without a key", () => { expect(anthropic.isConfigured()).toBe(false); });
});

describe("parseModelList", () => {
  const d = [{ id: "d", label: "D" }];
  it("returns defaults for empty input", () => { expect(parseModelList(undefined, d)).toBe(d); expect(parseModelList("  ", d)).toBe(d); });
  it("parses ids with optional labels, ignoring invalid and duplicate entries", () => {
    expect(parseModelList("a|Model A, b ,a,bad id!,,c|C|x", d)).toEqual([{ id: "a", label: "Model A" }, { id: "b", label: "b" }, { id: "c", label: "C|x" }]);
  });
  it("falls back to defaults when nothing valid remains", () => { expect(parseModelList("!!!,???", d)).toBe(d); });
  it("lets an env override replace a provider's model list", () => {
    process.env.OPENAI_MODELS = "my-model|Mine"; expect(openai.models).toEqual([{ id: "my-model", label: "Mine" }]);
  });
});

describe("Gemini model configuration", () => {
  it("lists the built-in models by default", () => { expect(gemini.models.map(m => m.id)).toEqual(["gemini-2.5-flash", "gemini-2.5-pro"]); });
  it("puts the legacy GEMINI_MODEL first without duplicating it", () => {
    process.env.GEMINI_MODEL = "gemini-2.5-pro"; expect(gemini.models.map(m => m.id)).toEqual(["gemini-2.5-pro", "gemini-2.5-flash"]);
    process.env.GEMINI_MODEL = "gemini-custom"; expect(gemini.models.map(m => m.id)).toEqual(["gemini-custom", "gemini-2.5-flash", "gemini-2.5-pro"]);
  });
  it("ignores an invalid legacy value, and GEMINI_MODELS replaces the list", () => {
    process.env.GEMINI_MODEL = "not valid!"; expect(gemini.models).toHaveLength(2);
    process.env.GEMINI_MODELS = "a|Alpha,b"; delete process.env.GEMINI_MODEL; expect(gemini.models).toEqual([{ id: "a", label: "Alpha" }, { id: "b", label: "b" }]);
  });
});
