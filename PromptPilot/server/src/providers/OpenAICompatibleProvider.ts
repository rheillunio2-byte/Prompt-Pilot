import { ApiError } from "../lib/errors.js";
import { postJson } from "./http.js";
import { parseModelList } from "./modelList.js";
import type { AIProvider, GenerationRequest, GenerationResponse, ModelInfo, TokenUsage } from "./types.js";

export type CompatConfig = {
  id: string; name: string; envVar: string;
  /** Used unless `<ID>_BASE_URL` is set (useful for proxies and compatible gateways). */
  defaultBaseUrl: string; baseUrlEnv: string;
  modelsEnv: string; defaultModels: ModelInfo[];
  /** OpenAI's newer models require max_completion_tokens; most compatible services still use max_tokens. */
  tokenParam: "max_tokens" | "max_completion_tokens";
  extraHeaders?: Record<string, string>;
};

type ChatResponse = {
  choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);

/** Any service that implements POST {base}/chat/completions: OpenAI, Groq, OpenRouter and many gateways. */
export class OpenAICompatibleProvider implements AIProvider {
  constructor(private cfg: CompatConfig) {}
  get id() { return this.cfg.id; }
  get name() { return this.cfg.name; }
  get envVar() { return this.cfg.envVar; }
  get models() { return parseModelList(process.env[this.cfg.modelsEnv], this.cfg.defaultModels); }
  isConfigured() { return Boolean(process.env[this.cfg.envVar]); }

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const key = process.env[this.cfg.envVar];
    if (!key) throw new ApiError(503, "provider_not_configured", `${this.name} is not configured. Add ${this.cfg.envVar} to server/.env.`);
    const base = (process.env[this.cfg.baseUrlEnv] || this.cfg.defaultBaseUrl).replace(/\/+$/, "");
    const { temperature, topP, maxOutputTokens } = request.params ?? {};
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [...(request.system ? [{ role: "system", content: request.system }] : []), { role: "user", content: request.prompt }]
    };
    if (temperature !== undefined) body.temperature = temperature;
    if (topP !== undefined) body.top_p = topP;
    if (maxOutputTokens !== undefined) body[this.cfg.tokenParam] = maxOutputTokens;

    const data = await postJson(this.name, `${base}/chat/completions`, { Authorization: `Bearer ${key}`, ...this.cfg.extraHeaders }, body, request.signal) as ChatResponse | null;
    const choice = data?.choices?.[0];
    if (!choice) throw new ApiError(502, "provider_error", `${this.name} returned no answer.`);
    if (choice.finish_reason === "content_filter") throw new ApiError(502, "provider_error", `${this.name} blocked this response with its content filter.`);
    const content = choice.message?.content;
    const text = typeof content === "string" ? content : "";
    const u = data?.usage;
    const usage: TokenUsage | undefined = u ? { promptTokens: num(u.prompt_tokens), outputTokens: num(u.completion_tokens), totalTokens: num(u.total_tokens) } : undefined;
    return { text, model: request.model, usage, applied: { ...request.params } };
  }
}
