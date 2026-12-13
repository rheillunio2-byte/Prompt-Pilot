import { useMemo, useState } from "react";
import { Gauge, Trash2 } from "lucide-react";
import { useApp } from "../lib/app";
import { useWorkspace } from "../lib/workspace";
import { RUN_LIMIT } from "../lib/storage";
import { formatDuration, formatTokens, fullDate, relativeTime } from "../lib/format";
import { computeAnalytics, resolveRange, summarizeComparisons, type RangePreset } from "../lib/analytics";
import { Button, EmptyState, Input, PageHeader, Panel, Select, useConfirm, useToast } from "../components/ui";

export default function Analytics() {
  const app = useApp(); const ws = useWorkspace(); const confirm = useConfirm(); const toast = useToast();
  const attempts = ws.attempts;
  const [preset, setPreset] = useState<RangePreset>("all");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const resolved = useMemo(() => resolveRange(preset, Date.now(), custom), [preset, custom]);
  const data = useMemo(() => computeAnalytics(attempts, ws.allPrompts, Date.now(), resolved.range), [attempts, ws.allPrompts, resolved]);
  const oldest = useMemo(() => attempts.reduce((m, r) => Math.min(m, Date.parse(r.createdAt)), Infinity), [attempts]);
  const newest = useMemo(() => attempts.reduce((m, r) => Math.max(m, Date.parse(r.createdAt)), 0), [attempts]);
  const runs = ws.runs;
  const verdicts = useMemo(() => summarizeComparisons(ws.comparisons), [ws.comparisons]);

  const clear = async () => {
    if (await confirm({ title: "Clear experiment history?", body: "All runs are removed from this browser except saved experiments. Your prompts and versions are not affected.", confirmLabel: "Clear history", danger: true })) { ws.clearRuns(); toast("Experiment history cleared."); }
  };
  if (!attempts.length) return <><PageHeader title="Analytics" description="Usage insights from your own experiments." />
    <EmptyState level={2} icon={<Gauge size={18} />} title="No experiment data yet" text="Run a prompt in the Playground or compare two approaches. Charts and totals will build from your real runs.">
      <Button variant="primary" onClick={() => app.navigate({ name: "playground" })}>Open Playground</Button><Button onClick={() => app.navigate({ name: "compare" })}>Open Compare Lab</Button></EmptyState></>;

  const max = Math.max(...data.buckets.map(d => d.n), 1);
  const W = 560, H = 120, bw = W / data.buckets.length;
  const unit = data.bucketDays === 1 ? "day" : data.bucketDays === 7 ? "week" : "month";
  const label = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(data.bucketDays === 30 ? { year: "2-digit" } : {}) });
  return <>
    <PageHeader title="Analytics" description={`${data.executions} of ${attempts.length} stored executions in the selected range. The browser keeps the latest ${RUN_LIMIT} plus saved experiments, so history runs from ${fullDate(new Date(oldest).toISOString())} to ${fullDate(new Date(newest).toISOString())}.`} actions={<Button icon={<Trash2 size={14} />} onClick={clear}>Clear history</Button>} />
    <div className="range-bar" role="group" aria-label="Date range">
      <label className="field-label" htmlFor="an-range">Date range</label>
      <Select id="an-range" value={preset} onChange={e => setPreset(e.target.value as RangePreset)}>
        <option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All recorded history</option><option value="custom">Custom range…</option></Select>
      {preset === "custom" && <>
        <label className="field-label" htmlFor="an-from">From</label><Input id="an-from" type="date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
        <label className="field-label" htmlFor="an-to">To</label><Input id="an-to" type="date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} /></>}
      {resolved.error && <span className="field-error" role="alert">{resolved.error}</span>}
    </div>
    {data.executions === 0 ? <EmptyState level={2} icon={<Gauge size={18} />} title="No executions in this range" text={`Nothing was recorded in the selected dates. Recorded history runs from ${fullDate(new Date(oldest).toISOString())} to ${fullDate(new Date(newest).toISOString())}.`}><Button onClick={() => setPreset("all")}>Show all recorded history</Button></EmptyState> : <>
    <dl className="stat-row">
      <div><dd>{data.executions}</dd><dt>Executions</dt></div><div><dd>{data.succeeded}</dd><dt>Succeeded</dt></div><div><dd>{data.failed}</dd><dt>Failed{data.successRate !== null && data.failed > 0 ? ` (${Math.round(data.successRate * 100)}% succeeded)` : ""}</dt></div><div><dd>{data.comparisons}</dd><dt>Comparisons</dt></div>
      <div><dd>{data.avgMs ? formatDuration(data.avgMs) : "–"}</dd><dt>Average run time</dt></div>
      <div><dd>{data.tokenRuns ? data.tokens.toLocaleString() : "–"}</dd><dt>{data.tokenRuns ? `Tokens (${data.tokenRuns} runs reported usage)` : "Tokens (not reported yet)"}</dt></div></dl>
    <div className="split">
      <div className="stack">
        <Panel title={`Executions per ${unit}`} description={data.failed ? "Failed executions are shown in red." : undefined}>
          {data.activeDays >= 2 ? <svg className="chart" viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={`Executions per ${unit} in the selected range. Peak ${max} in one ${unit}.`}>
            {data.buckets.map((d, i) => { const h = d.n ? Math.max(3, (d.n / max) * H) : 1, fh = d.failed ? Math.max(2, (d.failed / max) * H) : 0; const gap = Math.min(4, bw / 4); return <g key={d.t}><title>{`${unit === "day" ? "" : `${unit[0].toUpperCase()}${unit.slice(1)} of `}${new Date(d.t).toLocaleDateString()}: ${d.n} execution${d.n === 1 ? "" : "s"}${d.failed ? `, ${d.failed} failed` : ""}`}</title>
              <rect x={i * bw + gap} y={H - h} width={Math.max(1, bw - 2 * gap)} height={h} rx="2" className={d.n ? "bar" : "bar-empty"} />
              {fh > 0 && <rect x={i * bw + gap} y={H - fh} width={Math.max(1, bw - 2 * gap)} height={fh} rx="2" className="bar-fail" />}
              {(i === 0 || i === data.buckets.length - 1 || i === Math.floor((data.buckets.length - 1) / 2)) && <text x={i * bw + bw / 2} y={H + 16} textAnchor="middle">{label(d.t)}</text>}</g>; })}</svg>
            : <p className="muted-text">Executions happened on {data.activeDays} day in this range. A timeline appears once there is activity on at least two different days.</p>}
        </Panel>
        <Panel title="Models" flush><div className="table-wrap"><table className="table is-compact"><thead><tr><th>Model</th><th className="num">Runs</th><th className="num">Average time</th><th className="num">Average tokens</th></tr></thead>
          <tbody>{data.models.map(m => <tr key={m.model}><td className="col-title"><b>{m.model}</b><span className="share"><i style={{ width: `${(m.n / Math.max(1, runs.length)) * 100}%` }} /></span></td><td className="num">{m.n}</td>
            <td className="num">{m.timed ? formatDuration(m.ms / m.timed) : "–"}</td><td className="num">{m.tokRuns ? formatTokens(Math.round(m.tok / m.tokRuns)) : "–"}</td></tr>)}</tbody></table></div></Panel>
        <Panel title="Comparison history" description={verdicts.saved ? `${verdicts.saved} saved. Your verdicts: A preferred ${verdicts.aPreferred}, B preferred ${verdicts.bPreferred}, about equal ${verdicts.tie}, no verdict ${verdicts.noVerdict}.` : undefined} flush>{data.comparisonGroups.length ? <ul className="rows">{data.comparisonGroups.slice(0, 5).map(g => <li key={g[0].compareId}><button className="row-btn" onClick={() => app.navigate({ name: "compare" })}>
          <span className="row-main"><b>{(g[0].template ?? g[0].prompt).replace(/\s+/g, " ").slice(0, 90)}</b><small>{g.map(r => `${r.side ?? "?"}: ${r.model}, ${formatDuration(r.durationMs)}`).join("   ")}</small></span><span className="row-time">{relativeTime(g[0].createdAt)}</span></button></li>)}</ul>
          : <EmptyState title="No comparisons yet" text="Runs from Compare Lab are listed here." />}</Panel>
      </div>
      <div className="stack">
        <Panel title="Most-used prompts" description="Runs started from a library prompt" flush>{data.topPrompts.length ? <ul className="rows">{data.topPrompts.map(p => <li key={p.id}><button className="row-btn" onClick={() => app.navigate({ name: "editor", id: p.id })}>
          <span className="row-main"><b>{p.title}</b></span><span className="row-time">{p.n} run{p.n === 1 ? "" : "s"}</span></button></li>)}</ul>
          : <EmptyState title="Nothing to rank yet" text="Open a library prompt in the Playground and run it to see it here." />}</Panel>
        <Panel title="Saved experiments" description="Kept beyond the history limit" flush>{data.saved.length ? <ul className="rows">{data.saved.slice(0, 6).map(r => <li key={r.id}><button className="row-btn" onClick={() => app.runInPlayground({ text: r.template ?? r.prompt, values: r.values, promptId: r.promptId })}>
          <span className="row-main"><b>{(r.template ?? r.prompt).replace(/\s+/g, " ").slice(0, 70)}</b><small>{r.model}, {formatDuration(r.durationMs)}</small></span><span className="row-time">{relativeTime(r.createdAt)}</span></button></li>)}</ul>
          : <EmptyState title="None saved" text="Use “Save experiment” in the Playground to keep a run." />}</Panel>
      </div>
    </div>
    <Panel title="How to read these numbers" description="What is recorded, what is calculated from it, and what isn't available.">
      <dl className="meta-list">
        <div><dt>Recorded</dt><dd>Each execution's model, provider, date, duration, success or failure, and the token counts the provider reported.</dd></div>
        <div><dt>Calculated</dt><dd>Totals, success rate, averages and charts. They use only the recorded values in the selected range. Averages leave out failed runs and runs that didn't report the value.</dd></div>
        <div><dt>Not available</dt><dd>Cost, because PromptPilot has no verified pricing data and never estimates it. Token counts for runs where the provider didn't report usage. Anything before the earliest record above.</dd></div>
      </dl></Panel></>}
  </>;
}
