import type { ModelInfo } from "./types.js";

const ID = /^[\w./:@-]{1,120}$/;

/**
 * Reads a model list from an environment variable: comma-separated ids, each optionally "id|Label".
 * Provider catalogues change often, so every provider's list can be overridden without a code change.
 * Invalid entries are ignored; an empty or missing variable yields the defaults.
 */
export function parseModelList(raw: string | undefined, defaults: ModelInfo[]): ModelInfo[] {
  if (!raw?.trim()) return defaults;
  const seen = new Set<string>(), out: ModelInfo[] = [];
  for (const part of raw.split(",")) {
    const [idRaw, ...label] = part.split("|");
    const id = idRaw.trim();
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id); out.push({ id, label: label.join("|").trim() || id });
  }
  return out.length ? out : defaults;
}
