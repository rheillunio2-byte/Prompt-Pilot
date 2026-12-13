import { ApiError } from "../lib/errors.js";
import { postJson } from "./http.js";
import { parseModelList } from "./modelList.js";
import type { AIProvider, GenerationParams, GenerationRequest, GenerationResponse, ModelInfo, TokenUsage } from "./types.js";

export const ANTHROPIC_MODELS: ModelInfo[] = [
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" }
];
/** The Messages API requires max_tokens, so a default is applied (and reported) when the caller doesn't set one. */
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 4096;

type MessagesResponse = { content?: { type?: string; text?: unknown }[]; usage?: { input_tokens?: number; output_tokens?: number } };
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);

export class AnthropicProvider implements AIProvider {
  id = "anthropic";
  name = "Anthropic Claude";
  envVar = "ANTHROPIC_API_KEY";
  get models() { return parseModelList(process.env.ANTHROPIC_MODELS, ANTHROPIC_MODELS); }
  isConfigured() { return Boolean(process.env.ANTHROPIC_API_KEY); }

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new ApiError(503, "provider_not_configured", `${this.name} is not configured. Add ANTHROPIC_API_KEY to server/.env.`);
    const base = (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
    const notes: string[] = [];
    const applied: GenerationParams = { ...request.params, maxOutputTokens: request.params?.maxOutputTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS };
    if (request.params?.maxOutputTokens === undefined) notes.push(`Claude requires an output limit, so ${ANTHROPIC_DEFAULT_MAX_TOKENS.toLocaleString("en-US")} max tokens was used.`);
    // Current Claude models reject requests that set both temperature and top_p. Keep the one the person is more likely tuning, and say so.
    if (applied.temperature !== undefined && applied.topP !== undefined) {
      delete applied.topP;
      notes.push("Claude doesn't accept temperature and top-p together, so top-p was not sent.");
    }
    const body: Record<string, unknown> = { model: request.model, max_tokens: applied.maxOutputTokens, messages: [{ role: "user", content: request.prompt }] };
    if (request.system) body.system = request.system;
    if (applied.temperature !== undefined) body.temperature = applied.temperature;
    if (applied.topP !== undefined) body.top_p = applied.topP;

    const data = await postJson(this.name, `${base}/v1/messages`, { "x-api-key": key, "anthropic-version": "2023-06-01" }, body, request.signal) as MessagesResponse | null;
    if (!Array.isArray(data?.content)) throw new ApiError(502, "provider_error", `${this.name} returned no answer.`);
    const text = data.content.filter(b => b?.type === "text" && typeof b.text === "string").map(b => b.text as string).join("");
    const u = data.usage;
    const usage: TokenUsage | undefined = u ? { promptTokens: num(u.input_tokens), outputTokens: num(u.output_tokens), totalTokens: (num(u.input_tokens) ?? 0) + (num(u.output_tokens) ?? 0) } : undefined;
    return { text, model: request.model, usage, applied, notes: notes.length ? notes : undefined };
  }
}
