import { ApiError } from "./errors.js";
import type { Registry } from "../providers/index.js";
import type { AIProvider, GenerationParams } from "../providers/types.js";

export const LIMITS = { prompt: 30_000, system: 10_000, maxOutputTokens: 65_536 } as const;

export type ValidGenerate = { provider: AIProvider; model: string; prompt: string; system?: string; params: GenerationParams };

const bad = (msg: string) => new ApiError(400, "invalid_request", msg);
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

export function parseParams(raw: unknown): GenerationParams {
  if (raw === undefined || raw === null) return {};
  if (!isRecord(raw)) throw bad("Generation parameters must be an object.");
  const { temperature, topP, maxOutputTokens } = raw;
  const params: GenerationParams = {};
  if (temperature !== undefined) {
    if (typeof temperature !== "number" || !(temperature >= 0 && temperature <= 2)) throw bad("Temperature must be a number between 0 and 2.");
    params.temperature = temperature;
  }
  if (topP !== undefined) {
    if (typeof topP !== "number" || !(topP >= 0 && topP <= 1)) throw bad("Top-p must be a number between 0 and 1.");
    params.topP = topP;
  }
  if (maxOutputTokens !== undefined) {
    if (typeof maxOutputTokens !== "number" || !Number.isInteger(maxOutputTokens) || maxOutputTokens < 1 || maxOutputTokens > LIMITS.maxOutputTokens) {
      throw bad(`Max output tokens must be a whole number between 1 and ${LIMITS.maxOutputTokens.toLocaleString("en-US")}.`);
    }
    params.maxOutputTokens = maxOutputTokens;
  }
  return params;
}

/** Validates a generate request body and resolves it to a registered provider and model. Throws ApiError. */
export function parseGenerateBody(body: unknown, registry: Registry, forcedProvider?: string): ValidGenerate {
  if (!isRecord(body)) throw bad("Request body must be a JSON object.");
  const { prompt, model, system, provider: providerId, params } = body;
  if (typeof prompt !== "string" || !prompt.trim()) throw bad("A non-empty prompt is required.");
  if (prompt.length > LIMITS.prompt) throw new ApiError(413, "payload_too_large", `Prompt exceeds the ${LIMITS.prompt.toLocaleString("en-US")}-character limit.`);
  if (system !== undefined && system !== null) {
    if (typeof system !== "string") throw bad("System instructions must be text.");
    if (system.length > LIMITS.system) throw new ApiError(413, "payload_too_large", `System instructions exceed the ${LIMITS.system.toLocaleString("en-US")}-character limit.`);
  }
  if (model !== undefined && typeof model !== "string") throw bad("Model must be a string.");
  if (providerId !== undefined && typeof providerId !== "string") throw bad("Provider must be a string.");

  const wanted = forcedProvider ?? providerId;
  let provider: AIProvider | undefined;
  if (wanted) {
    provider = registry.get(wanted);
    if (!provider) throw new ApiError(400, "unknown_provider", `Unknown provider “${wanted.slice(0, 40)}”.`);
  } else if (model) {
    provider = registry.forModel(model);
    if (!provider) throw new ApiError(400, "unknown_model", "The selected model is not available.");
  } else {
    provider = registry.list().find(p => p.isConfigured()) ?? registry.list()[0];
  }
  if (!provider) throw new ApiError(503, "provider_not_configured", "No AI provider is registered.");

  const resolvedModel = model ?? provider.models[0]?.id;
  if (!resolvedModel || !provider.models.some(m => m.id === resolvedModel)) {
    throw new ApiError(400, "unknown_model", `The model is not available for ${provider.name}.`);
  }
  if (!provider.isConfigured()) {
    throw new ApiError(503, "provider_not_configured", `${provider.name} is not configured. Add ${provider.envVar} to server/.env.`);
  }
  return { provider, model: resolvedModel, prompt, system: system?.trim() ? system : undefined, params: parseParams(params) };
}
