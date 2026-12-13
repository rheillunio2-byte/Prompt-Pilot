export type Prompt = {
  id: string; title: string; body: string; category: string; tags: string[];
  favorite: boolean; createdAt: string; updatedAt: string;
  /** Added in schema 5. */
  description: string; pinned: boolean; archived: boolean; collectionIds: string[];
  /** Optional per-variable descriptions, keyed by variable name. */
  variableNotes: Record<string, string>;
  /** Number of successful runs started from this prompt in the Playground. */
  usageCount: number; lastUsedAt?: string;
};
export type Collection = { id: string; name: string; createdAt: string };
export type Snapshot = {
  id: string; promptId: string; title: string; body: string; category: string; createdAt: string;
  /** A description of the version. `manual` marks versions the person created, as opposed to automatic snapshots. */
  note?: string; manual?: boolean;
};
export type GenParams = { temperature?: number; topP?: number; maxOutputTokens?: number };
export type Usage = { promptTokens?: number; outputTokens?: number; totalTokens?: number };
export type RunRecord = {
  id: string; kind: "playground" | "compare" | "optimize"; prompt: string; model: string; output: string;
  createdAt: string; durationMs: number;
  template?: string; values?: Record<string, string>; instructions?: string;
  params?: GenParams; usage?: Usage; promptId?: string;
  compareId?: string; side?: "A" | "B"; pinned?: boolean;
  /** Absent on records written before 4.1, which only ever stored successful runs. */
  status?: "ok" | "error"; error?: string; errorCode?: string;
  /** Provider id, system instructions and provider notes (e.g. a setting that was not sent). Added in 4.2. */
  provider?: string; system?: string; notes?: string[]; compareMode?: "shared" | "separate";
};
export type CompareSide = { output: string; durationMs: number; model: string; provider?: string; usage?: Usage; params?: GenParams; system?: string; notes?: string[] };
/** A saved Compare Lab experiment: the setup, both results (kept independent of run history) and the person's own verdict. */
export type ComparisonSession = {
  id: string; title: string; createdAt: string; updatedAt: string;
  mode: "shared" | "separate"; base: string; a: string; b: string; sysA: string; sysB: string;
  modelA: string; modelB: string; paramsA: GenParams; paramsB: GenParams; values: Record<string, string>;
  resultA?: CompareSide; resultB?: CompareSide;
  preference?: "A" | "B" | "tie"; ratingA?: number; ratingB?: number; note?: string;
};
export type ModelInfo = { id: string; label: string; provider?: string; providerName?: string; /** False when the server has no key for this model's provider. Undefined when status is unknown. */ configured?: boolean };
export type ProviderInfo = { id: string; name: string; configured: boolean; envVar?: string; models: ModelInfo[] };
export type ApiStatus =
  | { state: "checking" }
  | { state: "offline" }
  | { state: "ready"; providers: ProviderInfo[] };
export type GenerateResult = { text: string; model: string; provider?: string; usage?: Usage; applied?: GenParams; notes?: string[] };
