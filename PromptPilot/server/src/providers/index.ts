import { GeminiProvider } from "./GeminiProvider.js";
import { AnthropicProvider } from "./AnthropicProvider.js";
import { OpenAICompatibleProvider } from "./OpenAICompatibleProvider.js";
import type { AIProvider } from "./types.js";

export const gemini = new GeminiProvider();
export const openai = new OpenAICompatibleProvider({
  id: "openai", name: "OpenAI", envVar: "OPENAI_API_KEY", defaultBaseUrl: "https://api.openai.com/v1", baseUrlEnv: "OPENAI_BASE_URL",
  modelsEnv: "OPENAI_MODELS", tokenParam: "max_completion_tokens",
  defaultModels: [{ id: "gpt-4o-mini", label: "GPT-4o mini" }, { id: "gpt-4o", label: "GPT-4o" }]
});
export const groq = new OpenAICompatibleProvider({
  id: "groq", name: "Groq", envVar: "GROQ_API_KEY", defaultBaseUrl: "https://api.groq.com/openai/v1", baseUrlEnv: "GROQ_BASE_URL",
  modelsEnv: "GROQ_MODELS", tokenParam: "max_tokens",
  defaultModels: [{ id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B" }, { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant" }]
});
export const openrouter = new OpenAICompatibleProvider({
  id: "openrouter", name: "OpenRouter", envVar: "OPENROUTER_API_KEY", defaultBaseUrl: "https://openrouter.ai/api/v1", baseUrlEnv: "OPENROUTER_BASE_URL",
  modelsEnv: "OPENROUTER_MODELS", tokenParam: "max_tokens", extraHeaders: { "X-Title": "PromptPilot" },
  defaultModels: [{ id: "openai/gpt-4o-mini", label: "GPT-4o mini (via OpenRouter)" }, { id: "meta-llama/llama-3.3-70b-instruct", label: "Llama 3.3 70B (via OpenRouter)" }]
});
export const anthropic = new AnthropicProvider();

/**
 * Registered providers. To add one, implement AIProvider (or reuse OpenAICompatibleProvider for any
 * /chat/completions service) and append it here; routes, validation and the status endpoint pick it up.
 */
export const providers: AIProvider[] = [gemini, openai, anthropic, groq, openrouter];

export type Registry = { list(): AIProvider[]; get(id: string): AIProvider | undefined; forModel(model: string): AIProvider | undefined };
export function createRegistry(list: AIProvider[]): Registry {
  return {
    list: () => list,
    get: id => list.find(p => p.id === id),
    // When a model id exists on several providers, prefer one that is configured so inference never lands on a provider that can't run it.
    forModel: model => { const hits = list.filter(p => p.models.some(m => m.id === model)); return hits.find(p => p.isConfigured()) ?? hits[0]; }
  };
}
export const registry = createRegistry(providers);
