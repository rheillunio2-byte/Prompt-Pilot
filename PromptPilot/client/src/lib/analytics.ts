import type { ComparisonSession, Prompt, RunRecord } from "../types";

const DAY = 86_400_000;
export const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const endOfDay = (t: number) => { const d = new Date(t); d.setHours(23, 59, 59, 999); return d.getTime(); };

export type RangePreset = "7" | "14" | "30" | "90" | "all" | "custom";
export type DateRange = { from?: number; to?: number };
/** Turns a preset (or custom yyyy-mm-dd dates, read as local days) into a time range. Returns an error message for unusable custom dates. */
export function resolveRange(preset: RangePreset, now = Date.now(), custom?: { from: string; to: string }): { range: DateRange; error?: string } {
  if (preset === "all") return { range: {} };
  if (preset !== "custom") return { range: { from: startOfDay(now) - (Number(preset) - 1) * DAY } };
  const parse = (v: string | undefined) => { const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : NaN; };
  const f = parse(custom?.from), t = parse(custom?.to);
  if (Number.isNaN(f) && Number.isNaN(t)) return { range: {}, error: "Choose a start or end date." };
  if (!Number.isNaN(f) && !Number.isNaN(t) && f > t) return { range: {}, error: "The start date is after the end date." };
  return { range: { from: Number.isNaN(f) ? undefined : f, to: Number.isNaN(t) ? undefined : endOfDay(t) } };
}

export type ModelStat = { model: string; n: number; ms: number; timed: number; tok: number; tokRuns: number };
export type Bucket = { t: number; n: number; failed: number };
export type Analytics = {
  executions: number; succeeded: number; failed: number;
  /** Share of executions that succeeded, or null when there are no executions. */
  successRate: number | null;
  /** Failed executions grouped by server error code ("unknown" when none was recorded). */
  failuresByCode: { code: string; n: number }[];
  avgMs: number; tokens: number; tokenRuns: number;
  models: ModelStat[];
  topPrompts: { id: string; n: number; title: string }[];
  comparisonGroups: RunRecord[][]; comparisons: number;
  /** Activity over the selected range: one bar per `bucketDays` days. */
  buckets: Bucket[]; bucketDays: 1 | 7 | 30; activeDays: number;
  saved: RunRecord[];
};

/**
 * Computes dashboard figures from recorded executions only, restricted to `range` (by when each ran).
 * Averages and token totals use successful runs (a failed request has no meaningful duration or usage);
 * runs without usage data are excluded, never estimated. `attempts` is every recorded execution, successful or failed.
 */
export function computeAnalytics(all: RunRecord[], prompts: Pick<Prompt, "id" | "title">[], now = Date.now(), range: DateRange = {}): Analytics {
  const attempts = all.filter(r => { const t = Date.parse(r.createdAt); return (range.from === undefined || t >= range.from) && (range.to === undefined || t <= range.to); });
  const ok = attempts.filter(r => r.status !== "error");
  const failedRuns = attempts.filter(r => r.status === "error");
  const timed = ok.filter(r => r.durationMs > 0);
  const avgMs = timed.length ? timed.reduce((s, r) => s + r.durationMs, 0) / timed.length : 0;
  const withUsage = ok.filter(r => r.usage?.totalTokens !== undefined);
  const tokens = withUsage.reduce((s, r) => s + (r.usage?.totalTokens ?? 0), 0);

  const byModel = new Map<string, ModelStat>();
  ok.forEach(r => {
    const m = byModel.get(r.model) ?? { model: r.model, n: 0, ms: 0, timed: 0, tok: 0, tokRuns: 0 };
    m.n++;
    if (r.durationMs > 0) { m.ms += r.durationMs; m.timed++; }
    if (r.usage?.totalTokens !== undefined) { m.tok += r.usage.totalTokens; m.tokRuns++; }
    byModel.set(r.model, m);
  });

  const byPrompt = new Map<string, number>();
  ok.forEach(r => { if (r.promptId && r.kind === "playground") byPrompt.set(r.promptId, (byPrompt.get(r.promptId) ?? 0) + 1); });
  const titles = new Map(prompts.map(p => [p.id, p.title]));
  const topPrompts = [...byPrompt.entries()].flatMap(([id, n]) => { const title = titles.get(id); return title ? [{ id, n, title }] : []; }).sort((a, b) => b.n - a.n).slice(0, 5);

  const pairs = new Map<string, RunRecord[]>();
  ok.filter(r => r.compareId).forEach(r => pairs.set(r.compareId!, [...(pairs.get(r.compareId!) ?? []), r]));
  const groups = [...pairs.values()];
  const complete = groups.filter(g => g.some(r => r.side === "A") && g.some(r => r.side === "B"));

  // Chart window: the selected range, or for open-ended ranges from the earliest activity (default two weeks) to today.
  const times = attempts.map(r => Date.parse(r.createdAt));
  const endDay = startOfDay(Math.min(range.to ?? now, now));
  const firstDay = range.from !== undefined ? startOfDay(range.from) : startOfDay(times.length ? Math.min(...times) : now - 13 * DAY);
  const spanDays = Math.max(1, Math.round((endDay - Math.min(firstDay, endDay)) / DAY) + 1);
  const bucketDays: 1 | 7 | 30 = spanDays <= 45 ? 1 : spanDays <= 400 ? 7 : 30;
  const start = Math.min(firstDay, endDay);
  const buckets: Bucket[] = Array.from({ length: Math.ceil(spanDays / bucketDays) }, (_, i) => ({ t: start + i * bucketDays * DAY, n: 0, failed: 0 }));
  const activeDaySet = new Set<number>();
  attempts.forEach(r => {
    const day = startOfDay(Date.parse(r.createdAt)); activeDaySet.add(day);
    const b = buckets[Math.floor(Math.round((day - start) / DAY) / bucketDays)];
    if (b) { b.n++; if (r.status === "error") b.failed++; }
  });

  const codes = new Map<string, number>();
  failedRuns.forEach(r => { const c = r.errorCode ?? "unknown"; codes.set(c, (codes.get(c) ?? 0) + 1); });

  return {
    executions: attempts.length, succeeded: ok.length, failed: failedRuns.length,
    successRate: attempts.length ? ok.length / attempts.length : null,
    failuresByCode: [...codes.entries()].map(([code, n]) => ({ code, n })).sort((a, b) => b.n - a.n),
    avgMs, tokens, tokenRuns: withUsage.length,
    models: [...byModel.values()].sort((a, b) => b.n - a.n),
    topPrompts, comparisonGroups: groups, comparisons: complete.length,
    buckets, bucketDays, activeDays: activeDaySet.size,
    saved: ok.filter(r => r.pinned)
  };
}

export type ComparisonSummary = { saved: number; aPreferred: number; bPreferred: number; tie: number; noVerdict: number };
/** Tallies the person's own verdicts on saved comparisons. Nothing is inferred from speed or length. */
export function summarizeComparisons(sessions: Pick<ComparisonSession, "preference">[]): ComparisonSummary {
  const c = (p: string) => sessions.filter(s => s.preference === p).length;
  return { saved: sessions.length, aPreferred: c("A"), bPreferred: c("B"), tie: c("tie"), noVerdict: sessions.filter(s => !s.preference).length };
}
