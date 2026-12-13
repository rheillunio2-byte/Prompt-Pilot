import { GoogleGenAI } from "@google/genai";
import { ApiError, fromUpstream } from "../lib/errors.js";
import { parseModelList } from "./modelList.js";
import type { AIProvider, GenerationRequest, GenerationResponse, ModelInfo, TokenUsage } from "./types.js";

export const GEMINI_MODELS: ModelInfo[] = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" }
];

export class GeminiProvider implements AIProvider {
  id = "gemini";
  name = "Google Gemini";
  envVar = "GEMINI_API_KEY";
  /**
   * Defaults can be replaced with GEMINI_MODELS (comma-separated ids, optionally "id|Label"). The older single-model
   * setting GEMINI_MODEL is still honoured: that model is listed first, so it is the default.
   */
  get models(): ModelInfo[] {
    const list = parseModelList(process.env.GEMINI_MODELS, GEMINI_MODELS);
    const legacy = parseModelList(process.env.GEMINI_MODEL, []);
    return legacy.length ? [legacy[0], ...list.filter(m => m.id !== legacy[0].id)] : list;
  }

  isConfigured() {
    return Boolean(process.env.GEMINI_API_KEY);
  }

  async generate(request: GenerationRequest): Promise<GenerationResponse> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new ApiError(503, "provider_not_configured", "Gemini is not configured. Add GEMINI_API_KEY to server/.env.");
    const client = new GoogleGenAI({ apiKey });
    const { temperature, topP, maxOutputTokens } = request.params ?? {};
    const config: Record<string, unknown> = {};
    if (temperature !== undefined) config.temperature = temperature;
    if (topP !== undefined) config.topP = topP;
    if (maxOutputTokens !== undefined) config.maxOutputTokens = maxOutputTokens;
    if (request.system) config.systemInstruction = request.system;
    if (request.signal) config.abortSignal = request.signal;
    try {
      const result = await client.models.generateContent({ model: request.model, contents: request.prompt, config });
      const meta = result.usageMetadata;
      const usage: TokenUsage | undefined = meta
        ? { promptTokens: meta.promptTokenCount, outputTokens: meta.candidatesTokenCount, totalTokens: meta.totalTokenCount }
        : undefined;
      return { text: result.text ?? "", model: request.model, usage, applied: { ...request.params } };
    } catch (err) {
      // A signal aborted by a timeout surfaces as an AbortError from the SDK; the route decides whether it was a timeout or a disconnect.
      throw fromUpstream(this.name, err);
    }
  }
}
