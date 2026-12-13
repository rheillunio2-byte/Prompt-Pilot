export type ModelInfo = { id: string; label: string };
export type GenerationParams = { temperature?: number; topP?: number; maxOutputTokens?: number };
export type TokenUsage = { promptTokens?: number; outputTokens?: number; totalTokens?: number };
export type GenerationRequest = {
  prompt: string;
  model: string;
  system?: string;
  params?: GenerationParams;
  /** Aborted on timeout or when the client disconnects. */
  signal?: AbortSignal;
};
export type GenerationResponse = {
  text: string; model: string; usage?: TokenUsage;
  /** The generation settings actually sent to the provider, which can differ from the request (defaults filled in, unsupported combinations dropped). */
  applied?: GenerationParams;
  /** Plain-language notes about differences between what was requested and what was applied. */
  notes?: string[];
};
export interface AIProvider {
  id: string;
  name: string;
  /** Environment variable that holds this provider's API key. */
  envVar: string;
  models: ModelInfo[];
  isConfigured(): boolean;
  generate(request: GenerationRequest): Promise<GenerationResponse>;
}
