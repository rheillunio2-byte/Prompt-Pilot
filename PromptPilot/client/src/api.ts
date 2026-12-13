import type { GenerateResult, GenParams, ProviderInfo } from "./types";

export const FALLBACK_MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "gemini" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", provider: "gemini" }
];
const OFFLINE = "Can't reach the PromptPilot server. Start it with `npm run dev` and check that it is listening on port 3001.";

export async function fetchStatus(): Promise<ProviderInfo[]> {
  const res = await fetch("/api/status");
  if (!res.ok) throw new Error("Status unavailable");
  const data = await res.json();
  return Array.isArray(data.providers) ? data.providers as ProviderInfo[] : [];
}

/** Error from the PromptPilot API. `code` is the server's machine-readable error code when one was returned. */
export class GenerateError extends Error {
  constructor(message: string, public code?: string, public status?: number) { super(message); this.name = "GenerateError"; }
}

export async function generate(opts: { prompt: string; model?: string; provider?: string; system?: string; params?: GenParams; signal?: AbortSignal }): Promise<GenerateResult> {
  let response: Response;
  try {
    response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: opts.prompt, model: opts.model, provider: opts.provider, system: opts.system, params: opts.params }),
      signal: opts.signal
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new GenerateError(OFFLINE, "offline");
  }
  let data: { text?: unknown; model?: unknown; provider?: unknown; usage?: GenerateResult["usage"]; applied?: GenParams; notes?: unknown; error?: unknown; code?: unknown } | null = null;
  try { data = await response.json(); } catch { /* non-JSON error body */ }
  if (!response.ok) throw new GenerateError(typeof data?.error === "string" ? data.error : `Generation failed (HTTP ${response.status}).`, typeof data?.code === "string" ? data.code : undefined, response.status);
  return { text: String(data?.text ?? ""), model: String(data?.model ?? opts.model ?? ""), provider: typeof data?.provider === "string" ? data.provider : undefined, usage: data?.usage, applied: data?.applied,
    notes: Array.isArray(data?.notes) ? data.notes.filter((n): n is string => typeof n === "string") : undefined };
}

/** Kept for backwards compatibility with 3.0 imports. */
export const generateWithGemini = (prompt: string, model?: string) => generate({ prompt, model });
