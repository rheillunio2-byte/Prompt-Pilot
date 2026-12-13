import { useEffect, useMemo, useRef, useState } from "react";
import { FlaskConical, Play, Save, Square, Trash2 } from "lucide-react";
import { useApp, type CompareDraft } from "../lib/app";
import { useWorkspace } from "../lib/workspace";
import { KEYS } from "../lib/storage";
import { extractVariables, formatDuration, formatTokens, missingVariables, nowIso, relativeTime, resolveVariables, uid, wordCount } from "../lib/format";
import { diffLines, diffStats } from "../lib/diff";
import { pickModel, providerOf } from "../lib/models";
import { useRun, usePersistentState, type RunState } from "../lib/useRun";
import type { CompareSide, ComparisonSession, GenParams, RunRecord } from "../types";
import { Badge, Button, EmptyState, Input, PageHeader, Panel, Tabs, Tooltip, modKey, useConfirm, useToast } from "../components/ui";
import { PromptField, VariableInputs } from "../components/PromptField";
import { CopyButton, LibraryPicker, ModelSelect, OutputView, ParamsPopover, SettingsUsed, UsageMeta } from "../components/RunParts";

type Side = "A" | "B"; type Mode = "shared" | "separate";
type Judge = { preference?: "A" | "B" | "tie"; ratingA?: number; ratingB?: number; note: string };
const DEFAULTS: Omit<CompareDraft, "modelA" | "modelB"> = {
  mode: "shared", sysA: "", sysB: "",
  base: "Compare these two approaches to {{topic}}: explain trade-offs, complexity, and use cases.",
  a: "Give a concise answer with three practical examples.",
  b: "Explain the topic step by step, include context, examples, and a short summary.",
  paramsA: {}, paramsB: {}, values: {}
};
const buildPrompt = (mode: Mode, base: string, ins: string, values: Record<string, string>) => {
  if (mode === "separate") return resolveVariables(ins, values);
  const shared = resolveVariables(base, values);
  return ins.trim() ? `${shared}\n\nAdditional instructions:\n${ins}` : shared;
};
const stateOfSide = (s: CompareSide): RunState => ({ status: "done", output: s.output, durationMs: s.durationMs, usage: s.usage, model: s.model, provider: s.provider, applied: s.params, notes: s.notes, system: s.system });
const stateOfRun = (r?: RunRecord): RunState => r ? { status: "done", output: r.output, durationMs: r.durationMs, usage: r.usage, model: r.model, provider: r.provider, applied: r.params, notes: r.notes, system: r.system } : { status: "idle" };
const sideOf = (st: RunState, model: string, params: GenParams): CompareSide | undefined =>
  st.status === "done" ? { output: st.output ?? "", durationMs: st.durationMs ?? 0, model: st.model ?? model, provider: st.provider, usage: st.usage, params: st.applied ?? params, system: st.system, notes: st.notes } : undefined;
const settingsText = (p?: GenParams) => `temperature ${p?.temperature ?? "default"} · top-p ${p?.topP ?? "default"} · max tokens ${p?.maxOutputTokens?.toLocaleString("en-US") ?? "default"}`;
const prefLabel = (p?: string) => p === "A" ? "A preferred" : p === "B" ? "B preferred" : p === "tie" ? "About equal" : "No verdict";

function Stars({ label, value, onChange }: { label: string; value?: number; onChange: (n: number | undefined) => void }) {
  return <div className="verdict-row" role="group" aria-label={label}><span className="field-label">{label}</span>
    <span className="stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-pressed={value === n} aria-label={`${n} out of 5`} onClick={() => onChange(value === n ? undefined : n)}>{n}</button>)}</span></div>;
}

export default function CompareLab() {
  const app = useApp(); const ws = useWorkspace(); const toast = useToast(); const confirm = useConfirm();
  const [d, setD] = usePersistentState<CompareDraft>(KEYS.compareDraft, { ...DEFAULTS, modelA: pickModel(app.models), modelB: pickModel(app.models) });
  const mode: Mode = d.mode ?? "shared"; const sysA = d.sysA ?? "", sysB = d.sysB ?? "";
  const modelA = pickModel(app.models, d.modelA), modelB = pickModel(app.models, d.modelB);
  const A = useRun(); const B = useRun();
  const [missing, setMissing] = useState<string[]>([]);
  const [judge, setJudge] = useState<Judge>({ note: "" });
  const [title, setTitle] = useState(""); const [sessionId, setSessionId] = useState<string | undefined>();
  const [showDiff, setShowDiff] = useState(false);
  const round = useRef(uid());
  const names = useMemo(() => mode === "shared" ? extractVariables(d.base) : [...new Set([...extractVariables(d.a), ...extractVariables(d.b)])], [mode, d.base, d.a, d.b]);
  const groups = useMemo(() => {
    const map = new Map<string, RunRecord[]>();
    ws.runs.filter(r => r.compareId).forEach(r => map.set(r.compareId!, [...(map.get(r.compareId!) ?? []), r]));
    return [...map.values()].slice(0, 6);
  }, [ws.runs]);

  const validate = (needBoth: boolean) => {
    if (mode === "shared" && !d.base.trim()) { toast("Write the shared prompt first.", "error"); return false; }
    if (mode === "separate" && (needBoth ? !d.a.trim() || !d.b.trim() : false)) { toast("Write both prompts first.", "error"); return false; }
    const text = mode === "shared" ? d.base : `${d.a}\n${d.b}`;
    const miss = missingVariables(text, d.values); setMissing(miss);
    if (miss.length) { toast(`Fill in ${miss.map(m => `{{${m}}}`).join(", ")} before running.`, "error"); return false; }
    return true;
  };
  const runSide = async (side: Side, compareId: string) => {
    const r = side === "A" ? A : B;
    const ins = side === "A" ? d.a : d.b, model = side === "A" ? modelA : modelB, params: GenParams = side === "A" ? d.paramsA : d.paramsB;
    const system = (side === "A" ? sysA : sysB).trim() || undefined, provider = providerOf(app.models, model);
    const prompt = buildPrompt(mode, d.base, ins, d.values);
    setJudge(j => ({ ...j, preference: undefined, [side === "A" ? "ratingA" : "ratingB"]: undefined }));
    const common = { kind: "compare" as const, compareId, side, prompt, template: mode === "shared" ? d.base : ins, instructions: mode === "shared" ? ins : undefined, compareMode: mode, values: d.values, provider, system };
    const res = await r.run({ prompt, model, provider, system, params, onError: f => ws.addRuns([{ ...common, id: uid(), model: f.model, output: "", createdAt: nowIso(), durationMs: f.durationMs, params, status: "error", error: f.message.slice(0, 500), errorCode: f.code }]) });
    if (!res) return;
    ws.addRuns([{ ...common, id: uid(), model: res.model || model, provider: res.provider ?? provider, notes: res.notes, output: res.text, createdAt: nowIso(), durationMs: res.durationMs, params: res.applied ?? params, usage: res.usage }]);
  };
  const runOne = (side: Side) => { if (validate(false)) { if (mode === "separate" && !(side === "A" ? d.a : d.b).trim()) { toast(`Write prompt ${side} first.`, "error"); return; } runSide(side, uid()); } };
  const runBoth = () => { if (A.state.status === "running" || B.state.status === "running" || !validate(true)) return; round.current = uid(); runSide("A", round.current); runSide("B", round.current); };
  const stopAll = () => { A.stop(); B.stop(); };
  const anyBusy = A.state.status === "running" || B.state.status === "running";

  const restoreRuns = (g: RunRecord[]) => {
    const a = g.find(r => r.side === "A"), b = g.find(r => r.side === "B"), any = g[0];
    const m: Mode = any.compareMode ?? "shared";
    setMissing([]); setJudge({ note: "" }); setTitle(""); setSessionId(undefined); setShowDiff(false);
    setD({ mode: m, sysA: a?.system ?? "", sysB: b?.system ?? "", base: m === "shared" ? any.template ?? any.prompt : d.base, a: (m === "shared" ? a?.instructions : a?.template) ?? d.a, b: (m === "shared" ? b?.instructions : b?.template) ?? d.b,
      modelA: a?.model ?? modelA, modelB: b?.model ?? modelB, paramsA: a?.params ?? {}, paramsB: b?.params ?? {}, values: any.values ?? {} });
    A.show(stateOfRun(a)); B.show(stateOfRun(b));
  };
  const openSession = (s: ComparisonSession) => {
    setMissing([]); setShowDiff(false); setSessionId(s.id); setTitle(s.title);
    setJudge({ preference: s.preference, ratingA: s.ratingA, ratingB: s.ratingB, note: s.note ?? "" });
    setD({ mode: s.mode, sysA: s.sysA, sysB: s.sysB, base: s.base, a: s.a, b: s.b, modelA: s.modelA, modelB: s.modelB, paramsA: s.paramsA, paramsB: s.paramsB, values: s.values });
    A.show(s.resultA ? stateOfSide(s.resultA) : { status: "idle" }); B.show(s.resultB ? stateOfSide(s.resultB) : { status: "idle" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const autoTitle = (mode === "shared" ? d.base : d.a).replace(/\s+/g, " ").trim().slice(0, 60) || "Untitled comparison";
  const saveSession = (asNew: boolean) => {
    const s = ws.saveComparison({ id: asNew ? undefined : sessionId, title: title.trim() || autoTitle, mode, base: d.base, a: d.a, b: d.b, sysA, sysB, modelA, modelB, paramsA: d.paramsA, paramsB: d.paramsB, values: d.values,
      resultA: sideOf(A.state, modelA, d.paramsA), resultB: sideOf(B.state, modelB, d.paramsB), preference: judge.preference, ratingA: judge.ratingA, ratingB: judge.ratingB, note: judge.note.trim() || undefined });
    setSessionId(s.id); if (!title.trim()) setTitle(s.title);
    toast(asNew || !sessionId ? "Comparison saved." : "Saved comparison updated.");
  };
  const removeSession = async (s: ComparisonSession) => {
    if (await confirm({ title: `Delete “${s.title}”?`, body: "This removes the saved comparison and its stored results. Run history is not affected.", confirmLabel: "Delete comparison", danger: true })) {
      ws.deleteComparison(s.id); if (sessionId === s.id) setSessionId(undefined); toast("Comparison deleted.");
    }
  };

  const bothDone = A.state.status === "done" && B.state.status === "done";
  const anyDone = A.state.status === "done" || B.state.status === "done";
  const diff = useMemo(() => bothDone && showDiff ? diffLines(A.state.output ?? "", B.state.output ?? "") : [], [bothDone, showDiff, A.state.output, B.state.output]);
  const ds = diffStats(diff);

  const sideCard = (side: Side, r: ReturnType<typeof useRun>, ins: string, sys: string, model: string, params: GenParams) => {
    const k = side === "A";
    const set = (key: "a" | "b" | "sysA" | "sysB" | "modelA" | "modelB", v: string) => setD(x => ({ ...x, [key]: v }));
    return <section className={`side side-${k ? "a" : "b"}`} aria-label={`Approach ${side}`}>
      <header><span className="side-letter">{side}</span><h2>Approach {side}</h2>
        <Button size="sm" variant={r.state.status === "running" ? "secondary" : "ghost"} icon={r.state.status === "running" ? <Square size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
          onClick={() => r.state.status === "running" ? r.stop() : runOne(side)}>{r.state.status === "running" ? "Stop" : `Run ${side}`}</Button></header>
      <div className="side-controls">
        <ModelSelect label={`Model for approach ${side}`} models={app.models} value={model} onChange={id => set(k ? "modelA" : "modelB", id)} />
        <ParamsPopover params={params} onChange={p => setD(x => ({ ...x, [k ? "paramsA" : "paramsB"]: p }))} />
        <LibraryPicker prompts={ws.prompts} snapshots={ws.snapshots} label={mode === "shared" ? "Load instructions…" : "Load prompt or version…"} onPick={body => set(k ? "a" : "b", body)} />
      </div>
      <PromptField label={mode === "shared" ? `Instructions for approach ${side}` : `Prompt ${side}`} value={ins} minHeight={110}
        placeholder={mode === "shared" ? "Extra instructions added after the shared prompt." : `The full prompt for approach ${side}. Use {{variables}} for shared inputs.`} onChange={v => set(k ? "a" : "b", v)} />
      <details className="preview-details sys-details" open={!!sys.trim() || undefined}><summary>System instructions{sys.trim() ? " (set)" : " (optional)"}</summary>
        <textarea className="input" rows={2} aria-label={`System instructions for approach ${side}`} maxLength={10000} value={sys} placeholder="Sent separately from the prompt." onChange={e => set(k ? "sysA" : "sysB", e.target.value)} /></details>
      <div className="side-out">
        <div className="side-out-head"><b>Output</b>
          {r.state.status === "running" && <Badge tone="accent">Running {formatDuration(r.elapsed)}</Badge>}{r.state.status === "done" && <><Badge tone="success">{formatDuration(r.state.durationMs ?? 0)}</Badge><CopyButton text={r.state.output ?? ""} label={`Copy result ${side}`} /></>}{r.state.status === "error" && <Badge tone="danger">Failed</Badge>}</div>
        <OutputView state={r.state} elapsed={r.elapsed} idleText={`Run ${side} to see its output.`} />
        {r.state.status === "done" && <><UsageMeta usage={r.state.usage} model={r.state.model} output={r.state.output} />
          <SettingsUsed model={r.state.model} provider={r.state.provider} params={r.state.applied} system={r.state.system} notes={r.state.notes} /></>}
      </div></section>;
  };

  const runRef = useRef<() => void>(() => {}); runRef.current = runBoth;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !document.querySelector('[role="dialog"]')) { e.preventDefault(); runRef.current(); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);

  const varPanel = names.length > 0 && <div className="var-section"><h3>{mode === "shared" ? "Shared variables" : "Variables used by either prompt"} <Badge tone="accent">{names.length}</Badge></h3>
    <VariableInputs names={names} values={d.values} missing={missing} onChange={(n, v) => { setD(x => ({ ...x, values: { ...x.values, [n]: v } })); setMissing(m => m.filter(y => y !== n)); }} /></div>;
  const rowsOf = (label: string, fa: string, fb: string) => <tr key={label}><th scope="row">{label}</th><td>{fa}</td><td>{fb}</td></tr>;
  const sa = A.state, sb = B.state;

  return <div>
    <PageHeader title="Compare Lab" description="Run two approaches side by side. Change one thing at a time for a fair comparison."
      actions={anyBusy ? <Button icon={<Square size={13} fill="currentColor" />} onClick={stopAll}>Stop both</Button>
        : <Tooltip label={`${modKey}+Enter`}><Button variant="primary" icon={<FlaskConical size={14} />} onClick={runBoth}>Run both</Button></Tooltip>} />
    <div className="mode-switch"><Tabs label="Comparison type" value={mode} onChange={m => { setD(x => ({ ...x, mode: m })); setMissing([]); }}
      items={[{ value: "shared", label: "One prompt, two approaches" }, { value: "separate", label: "Two separate prompts" }]} /></div>
    {mode === "shared"
      ? <Panel title="Shared prompt" description="Both approaches receive this text and the same variable values." actions={<LibraryPicker prompts={ws.prompts} snapshots={ws.snapshots} onPick={body => { setMissing([]); setD(x => ({ ...x, base: body, values: {} })); }} />}>
          <PromptField label="Shared prompt" value={d.base} minHeight={110} onChange={v => { setD(x => ({ ...x, base: v })); setMissing([]); }} placeholder="The task both approaches should work on." />
          {varPanel}</Panel>
      : names.length > 0 && <Panel title="Variables" description="Values are shared by both prompts.">{varPanel}</Panel>}
    <div className="compare-grid">{sideCard("A", A, d.a, sysA, modelA, d.paramsA)}{sideCard("B", B, d.b, sysB, modelB, d.paramsB)}</div>

    {bothDone && <Panel title="Results at a glance" description="Recorded values only. Nothing here is estimated.">
      <div className="table-wrap"><table className="cmp-metrics"><thead><tr><th><span className="sr-only">Metric</span></th><th>A</th><th>B</th></tr></thead><tbody>
        {rowsOf("Model", `${sa.provider ? sa.provider + " / " : ""}${sa.model ?? "–"}`, `${sb.provider ? sb.provider + " / " : ""}${sb.model ?? "–"}`)}
        {rowsOf("Time", formatDuration(sa.durationMs ?? 0), formatDuration(sb.durationMs ?? 0))}
        {rowsOf("Words", wordCount(sa.output ?? "").toLocaleString("en-US"), wordCount(sb.output ?? "").toLocaleString("en-US"))}
        {rowsOf("Characters", (sa.output ?? "").length.toLocaleString("en-US"), (sb.output ?? "").length.toLocaleString("en-US"))}
        {rowsOf("Input tokens", formatTokens(sa.usage?.promptTokens), formatTokens(sb.usage?.promptTokens))}
        {rowsOf("Output tokens", formatTokens(sa.usage?.outputTokens), formatTokens(sb.usage?.outputTokens))}
        {rowsOf("Total tokens", formatTokens(sa.usage?.totalTokens), formatTokens(sb.usage?.totalTokens))}
        {rowsOf("Settings", settingsText(sa.applied), settingsText(sb.applied))}
        {rowsOf("System instructions", sa.system?.trim() ? "yes" : "none", sb.system?.trim() ? "yes" : "none")}
      </tbody></table></div>
      <p className="cmp-note">Cost isn't shown: PromptPilot has no verified pricing data, and it never guesses.</p>
      <div className="verdict-row"><Button size="sm" aria-expanded={showDiff} onClick={() => setShowDiff(v => !v)}>{showDiff ? "Hide differences" : "Show differences"}</Button>
        {showDiff && <span className="cmp-note">{ds.removed} line{ds.removed === 1 ? "" : "s"} only in A, {ds.added} only in B, {ds.same} in common</span>}</div>
      {showDiff && <div className="diff-view" role="group" aria-label="Line differences between outputs A and B">{diff.map((o, i) => <div key={i} className={o.type === "del" ? "d-del" : o.type === "add" ? "d-add" : ""}>{o.type === "del" ? "A  " : o.type === "add" ? "B  " : "   "}{o.text || " "}</div>)}</div>}
    </Panel>}

    {anyDone && <Panel title="Your verdict" description="Judge the content yourself. Speed and length can't tell you which answer is better.">
      <div className="verdict">
        {bothDone && <div className="verdict-row" role="group" aria-label="Which answer did you prefer?"><span className="field-label">Preferred</span>
          {(["A", "B", "tie"] as const).map(p => <Button key={p} size="sm" variant={judge.preference === p ? "primary" : "secondary"} aria-pressed={judge.preference === p} onClick={() => setJudge(j => ({ ...j, preference: j.preference === p ? undefined : p }))}>{p === "tie" ? "About equal" : `${p} is better`}</Button>)}</div>}
        {sa.status === "done" && <Stars label="Rate A" value={judge.ratingA} onChange={n => setJudge(j => ({ ...j, ratingA: n }))} />}
        {sb.status === "done" && <Stars label="Rate B" value={judge.ratingB} onChange={n => setJudge(j => ({ ...j, ratingB: n }))} />}
        <Input aria-label="Notes about this comparison" placeholder="Notes (optional)" maxLength={2000} value={judge.note} onChange={e => setJudge(j => ({ ...j, note: e.target.value }))} />
        <div className="verdict-row">
          <Input aria-label="Comparison title" className="grow" placeholder={autoTitle} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} />
          <Button variant="primary" icon={<Save size={14} />} onClick={() => saveSession(false)}>{sessionId ? "Update saved comparison" : "Save comparison"}</Button>
          {sessionId && <Button onClick={() => saveSession(true)}>Save as new</Button>}</div>
      </div></Panel>}

    <Panel title="Saved comparisons" description="Saved with their results, so they stay available even after run history is trimmed." flush className="runs-panel">
      {ws.comparisons.length ? <ul className="rows">{ws.comparisons.map(s => <li key={s.id}><div className="row-with-action">
        <button className="row-btn" onClick={() => openSession(s)}>
          <span className="row-main"><b>{s.title}</b><small>A: {s.modelA}{s.ratingA ? ` (${s.ratingA}/5)` : ""}   B: {s.modelB}{s.ratingB ? ` (${s.ratingB}/5)` : ""}   {s.mode === "separate" ? "Separate prompts" : "Shared prompt"}</small></span>
          <span className="row-time"><Badge tone={s.preference === "A" ? "accent" : s.preference === "B" ? "b" : "neutral"}>{prefLabel(s.preference)}</Badge> {relativeTime(s.updatedAt)}</span></button>
        <button className="icon-btn" aria-label={`Delete ${s.title}`} onClick={() => removeSession(s)}><Trash2 size={15} /></button></div></li>)}</ul>
        : <EmptyState title="No saved comparisons" text="Run both sides, record your verdict, and save it to revisit later." />}
    </Panel>
    <Panel title="Recent runs" description="Every comparison run is kept briefly. Reopen one to restore its setup and results." flush className="runs-panel">
      {groups.length ? <ul className="rows">{groups.map(g => { const a = g.find(r => r.side === "A"), b = g.find(r => r.side === "B"); const first = g[0];
        return <li key={first.compareId}><button className="row-btn" onClick={() => restoreRuns(g)}>
          <span className="row-main"><b>{(first.template ?? first.prompt).replace(/\s+/g, " ").slice(0, 90)}</b>
            <small>{a ? `A: ${a.model}, ${formatDuration(a.durationMs)}` : "A: not run"}   {b ? `B: ${b.model}, ${formatDuration(b.durationMs)}` : "B: not run"}</small></span>
          <span className="row-time">{relativeTime(first.createdAt)}</span></button></li>; })}</ul>
        : <EmptyState title="No comparisons yet" text="Run both approaches to start a history you can reopen later." />}
    </Panel>
  </div>;
}
