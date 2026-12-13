import { useMemo, useState } from "react";
import { AlertTriangle, Copy, Save, Sparkles, Square, Terminal, X } from "lucide-react";
import { useApp } from "../lib/app";
import { useWorkspace } from "../lib/workspace";
import { formatDuration, nowIso, uid, wordCount } from "../lib/format";
import { diffLines, diffStats } from "../lib/diff";
import { pickModel, providerOf } from "../lib/models";
import { OPTIMIZE_MODES, buildOptimizeRequest, parseOptimizerReply, toggleMode, validateOptimize, variableDelta, type OptimizeMode } from "../lib/optimizer";
import { useRun } from "../lib/useRun";
import type { GenParams } from "../types";
import { Badge, Button, EmptyState, Input, PageHeader, Panel, Select, useConfirm, useToast } from "../components/ui";
import { PromptField, PromptPreview } from "../components/PromptField";
import { CopyButton, ModelSelect, OutputView, SettingsUsed } from "../components/RunParts";

type Result = { original: string; improved: string; changes: string[]; model: string; provider?: string; applied?: GenParams; notes?: string[]; system: string; durationMs: number };
const REASONS = { missing: "The model replied, but not in the expected format, so nothing was applied.", truncated: "The reply was cut off before the improved prompt finished, so nothing was applied. Try a model with a higher output limit.", empty: "The model returned an empty improved prompt, so nothing was applied." } as const;

export default function Optimizer({ promptId }: { promptId?: string }) {
  const app = useApp(); const ws = useWorkspace(); const toast = useToast(); const confirm = useConfirm();
  const initial = promptId ? ws.allPrompts.find(p => p.id === promptId) : undefined;
  const [srcId, setSrcId] = useState<string | undefined>(initial?.id);
  const [text, setText] = useState(initial?.body ?? "");
  const [modes, setModes] = useState<OptimizeMode[]>(["clearer"]);
  const [task, setTask] = useState("");
  const [model, setModel] = useState(pickModel(app.models));
  const modelId = pickModel(app.models, model);
  const { state, elapsed, run, stop, reset } = useRun();
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState<{ reason: keyof typeof REASONS; raw: string } | null>(null);
  const [edited, setEdited] = useState("");
  const [showDiff, setShowDiff] = useState(false);
  const source = srcId ? ws.allPrompts.find(p => p.id === srcId) : undefined;
  const busy = state.status === "running";
  const configured = app.models.some(m => m.configured !== false);

  const go = async () => {
    if (busy) return;
    const problem = validateOptimize(text, modes, task);
    if (problem) { toast(problem, "error"); return; }
    const req = buildOptimizeRequest(text, modes, task), provider = providerOf(app.models, modelId);
    setResult(null); setFailed(null); setShowDiff(false);
    const base = { kind: "optimize" as const, prompt: req.prompt, template: text, system: req.system, provider, promptId: srcId };
    const res = await run({ prompt: req.prompt, model: modelId, provider, system: req.system,
      onError: f => ws.addRuns([{ ...base, id: uid(), model: f.model, output: "", createdAt: nowIso(), durationMs: f.durationMs, status: "error", error: f.message.slice(0, 500), errorCode: f.code }]) });
    if (!res) return;
    ws.addRuns([{ ...base, id: uid(), model: res.model || modelId, provider: res.provider ?? provider, notes: res.notes, output: res.text, createdAt: nowIso(), durationMs: res.durationMs, params: res.applied, usage: res.usage }]);
    const parsed = parseOptimizerReply(res.text);
    if (!parsed.ok) { setFailed({ reason: parsed.reason, raw: res.text }); return; }
    setResult({ original: text, improved: parsed.improved, changes: parsed.changes, model: res.model || modelId, provider: res.provider ?? provider, applied: res.applied, notes: res.notes, system: req.system, durationMs: res.durationMs });
    setEdited(parsed.improved);
  };

  const delta = useMemo(() => result ? variableDelta(result.original, edited) : null, [result, edited]);
  const diff = useMemo(() => result && showDiff ? diffLines(result.original, edited) : [], [result, showDiff, edited]);
  const ds = diffStats(diff);
  const clearResult = () => { setResult(null); setFailed(null); reset(); };

  const replaceOriginal = async () => {
    if (!source || !result) return;
    if (!await confirm({ title: `Replace the text of “${source.title}”?`, body: "The current text is saved as a version first, so you can restore it from Versions at any time.", confirmLabel: "Replace text" })) return;
    ws.savePrompt({ id: source.id, title: source.title, body: edited, category: source.category, tags: source.tags });
    toast("Prompt updated. The previous text is in Versions.");
    app.navigate({ name: "editor", id: source.id });
  };
  const saveAsNew = () => {
    const p = ws.savePrompt({ title: source ? `${source.title} (improved)` : "Improved prompt", body: edited, category: source?.category ?? "General", tags: source?.tags ?? [], description: source?.description });
    toast("Saved as a new prompt."); app.navigate({ name: "editor", id: p.id });
  };

  return <div>
    <PageHeader title="Prompt Optimizer" description="Ask an AI model to improve a prompt, then review every change before you keep anything."
      actions={busy ? <Button icon={<Square size={13} fill="currentColor" />} onClick={stop}>Stop</Button> : <Button variant="primary" icon={<Sparkles size={14} />} onClick={go} disabled={!configured}>Improve prompt</Button>} />
    {!configured && <p className="out-error" role="alert"><AlertTriangle size={16} /><span>No AI provider is configured on the server, so the optimizer can't run. Add an API key to <code>server/.env</code> and restart the server.</span></p>}
    <div className="lab-grid">
      <Panel title="Prompt to improve" actions={<Select aria-label="Load from library" value="" disabled={!ws.prompts.length} onChange={e => { const p = ws.prompts.find(x => x.id === e.target.value); if (p) { setSrcId(p.id); setText(p.body); clearResult(); } }}>
        <option value="">{ws.prompts.length ? "Load from library" : "Library is empty"}</option>{ws.prompts.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</Select>}>
        <PromptField label="Prompt to improve" value={text} minHeight={180} placeholder="Paste or write the prompt you want to improve." onChange={v => setText(v)} />
        <div className="editor-foot"><span>{wordCount(text)} words</span><span>{text.length.toLocaleString("en-US")} characters</span>{source && <span>From “{source.title}”</span>}</div>
      </Panel>
      <Panel title="What should improve?" description="Pick one or more. Shorter and more detailed can't be combined.">
        <div className="coll-checks">{OPTIMIZE_MODES.map(m => <label key={m.id} className="check-row"><input type="checkbox" checked={modes.includes(m.id)} onChange={() => setModes(cur => toggleMode(cur, m.id))} />
          <span><b>{m.label}</b> <small className="muted-text">{m.hint}</small></span></label>)}</div>
        {modes.includes("adapt") && <div className="field"><label className="field-label" htmlFor="opt-task">Task or audience</label><Input id="opt-task" value={task} maxLength={500} placeholder="For example: onboarding emails for new nurses" onChange={e => setTask(e.target.value)} /></div>}
        <div className="run-bar"><ModelSelect models={app.models} value={modelId} onChange={setModel} /><span className="toolbar-spacer" /></div>
        <p className="cmp-note">Your prompt is sent to the selected provider through your PromptPilot server. Variables like <code>{"{{topic}}"}</code> are kept as written.</p>
      </Panel>
    </div>

    {busy && <Panel title="Improving"><OutputView state={state} elapsed={elapsed} idleText="" /></Panel>}
    {state.status === "error" && <Panel title="Improvement failed"><OutputView state={state} elapsed={elapsed} idleText="" /></Panel>}
    {failed && <Panel title="The reply couldn't be used"><p className="muted-text">{REASONS[failed.reason]}</p>
      <details className="preview-details"><summary>Show the raw reply</summary><PromptPreview text={failed.raw} /></details>
      <div className="verdict-row"><Button onClick={go}>Try again</Button><CopyButton text={failed.raw} label="Copy raw reply" /></div></Panel>}

    {result && <>
      {delta && (delta.missing.length > 0 || delta.added.length > 0) && <div className="out-error" role="alert"><AlertTriangle size={16} /><div><b>The variables changed</b>
        {delta.missing.length > 0 && <p>No longer in the improved prompt: {delta.missing.map(v => `{{${v}}}`).join(", ")}. Anything that fills these in will have no effect.</p>}
        {delta.added.length > 0 && <p>New in the improved prompt: {delta.added.map(v => `{{${v}}}`).join(", ")}. These will need values.</p>}</div></div>}
      <div className="compare-grid">
        <Panel title="Original" actions={<Badge>{wordCount(result.original)} words</Badge>}><PromptPreview text={result.original} /></Panel>
        <Panel title="Improved" description="Edit freely before you keep it." actions={<Badge tone={edited === result.improved ? "accent" : "warn"}>{edited === result.improved ? `${wordCount(edited)} words` : "Edited"}</Badge>}>
          <PromptField label="Improved prompt" value={edited} onChange={setEdited} minHeight={180} /></Panel>
      </div>
      <Panel title="What changed" description="As described by the model. Check it against the text above, since the model can be wrong about its own edits.">
        {result.changes.length ? <ul className="settings-notes plain">{result.changes.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p className="muted-text">The model didn't list its changes. Use the comparison below to see them.</p>}
        <div className="verdict-row"><Button size="sm" aria-expanded={showDiff} onClick={() => setShowDiff(v => !v)}>{showDiff ? "Hide line comparison" : "Show line comparison"}</Button>
          {showDiff && <span className="cmp-note">{ds.removed} line{ds.removed === 1 ? "" : "s"} removed or changed, {ds.added} added, {ds.same} unchanged</span>}</div>
        {showDiff && <div className="diff-view" role="group" aria-label="Line differences between original and improved prompt">{diff.map((o, i) => <div key={i} className={o.type === "del" ? "d-del" : o.type === "add" ? "d-add" : ""}>{o.type === "del" ? "−  " : o.type === "add" ? "+  " : "   "}{o.text || " "}</div>)}</div>}
        <SettingsUsed model={result.model} provider={result.provider} params={result.applied} system={result.system} notes={result.notes} />
        <p className="cmp-note">Took {formatDuration(result.durationMs)}.</p>
      </Panel>
      <div className="action-bar">
        <Button variant="primary" icon={<Save size={14} />} disabled={!source} onClick={replaceOriginal} title={source ? undefined : "Load a library prompt to replace it"}>Replace original text</Button>
        <Button icon={<Save size={14} />} onClick={saveAsNew}>Save as new prompt</Button>
        <Button icon={<Terminal size={14} />} onClick={() => app.runInPlayground({ text: edited, promptId: source?.id })}>Try in Playground</Button>
        <Button icon={<Copy size={14} />} onClick={() => navigator.clipboard.writeText(edited).then(() => toast("Improved prompt copied."), () => toast("Couldn't copy to the clipboard.", "error"))}>Copy</Button>
        <Button variant="ghost" icon={<X size={14} />} onClick={clearResult}>Discard</Button>
      </div></>}
    {!result && !failed && !busy && state.status !== "error" && <EmptyState level={2} icon={<Sparkles size={18} />} title="Nothing improved yet" text="Choose what to improve and run it. You'll see the original and the improved prompt side by side, and nothing changes until you decide." />}
  </div>;
}
