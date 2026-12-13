import type { GenParams, ModelInfo } from "../types";

/** Provider id for a model id, preferring a provider that has a key configured. */
export function providerOf(models: ModelInfo[], id: string): string | undefined {
  return (models.find(m => m.id === id && m.configured !== false) ?? models.find(m => m.id === id))?.provider;
}
/** Keeps a saved model choice only while it can actually run; otherwise falls back to the first configured model. */
export function pickModel(models: ModelInfo[], id?: string): string {
  const usable = models.filter(m => m.configured !== false);
  if (id && usable.some(m => m.id === id)) return id;
  return (usable[0] ?? models[0])?.id ?? "";
}

/** The settings of a run as label/value pairs, with unset values shown as the provider default (never as a guessed number). */
export function describeParams(params: GenParams | undefined): { label: string; value: string }[] {
  const p = params ?? {};
  const f = (v: number | undefined, suffix = "") => v === undefined ? "provider default" : `${v}${suffix}`;
  return [
    { label: "Temperature", value: f(p.temperature) },
    { label: "Top-p", value: f(p.topP) },
    { label: "Max output tokens", value: p.maxOutputTokens === undefined ? "provider default" : p.maxOutputTokens.toLocaleString("en-US") }
  ];
}
