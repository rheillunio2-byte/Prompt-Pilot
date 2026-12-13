import { useMemo, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useWorkspace } from "./workspace";
import type { MigratedWorkspace } from "./migrations";
import { countsOf } from "./backup";
import { Button, Dialog, useToast } from "../components/ui";

const n = (c: number, w: string) => `${c} ${w}${c === 1 ? "" : "s"}`;

/** Hidden file input + preview dialog, shared by the Flight Deck, Library and empty states. Nothing is changed until the person confirms. */
export function useImporter() {
  const ws = useWorkspace();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<{ data: MigratedWorkspace; fileName: string } | null>(null);
  const [copies, setCopies] = useState(false);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [ack, setAck] = useState(false);
  const plan = useMemo(() => parsed ? ws.planImport(parsed.data, { duplicates: copies ? "copy" : "skip" }) : null, [parsed, copies, ws.allPrompts, ws.snapshots, ws.attempts, ws.collections, ws.comparisons]);
  const close = () => { setParsed(null); setCopies(false); setAck(false); };
  const replacing = mode === "replace";
  const now = countsOf({ prompts: ws.allPrompts, snapshots: ws.snapshots, runs: ws.attempts, comparisons: ws.comparisons, collections: ws.collections });
  const incoming = parsed ? countsOf(parsed.data) : null;
  const s = plan?.stats;
  const nothing = !!s && !s.newPrompts && !s.snapshots && !s.runs && !s.collections && !s.comparisons;
  const skippedTotal = s ? s.skipped.prompts + s.skipped.snapshots + s.skipped.runs + s.skipped.collections + s.skipped.comparisons : 0;

  const input = <>
    <input ref={ref} type="file" accept="application/json,.json" hidden aria-label="Import backup file" onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = "";
      if (!file) return;
      try { setParsed({ data: await ws.readBackup(file), fileName: file.name }); }
      catch (err) { toast(err instanceof Error ? err.message : "Could not read that backup.", "error"); }
    }} />
    <Dialog open={!!parsed} onClose={close} title="Import backup" description={parsed?.fileName} size="md"
      footer={<><Button onClick={close}>Cancel</Button>
        <Button variant={replacing ? "danger" : "primary"} data-autofocus disabled={ws.readOnly || (replacing ? !ack : !plan || nothing)} onClick={() => {
          if (replacing && parsed) { const r = ws.restoreWorkspace(parsed.data); toast(r.restorePointSaved ? "Workspace replaced. You can undo this from Data & backup." : "Workspace replaced. A copy of the previous workspace was downloaded."); close(); }
          else if (plan) { toast(ws.applyImport(plan)); close(); }
        }}>{replacing ? "Replace workspace" : nothing ? "Nothing to import" : "Import"}</Button></>}>
      {s && <div className="import-preview">
        <div className="mode-pick" role="radiogroup" aria-label="Import mode">
          <label className="check-row"><input type="radio" name="imp-mode" checked={!replacing} onChange={() => setMode("merge")} /> <span><b>Add to my workspace</b> <small className="muted-text">Keeps everything you have and skips duplicates.</small></span></label>
          <label className="check-row"><input type="radio" name="imp-mode" checked={replacing} onChange={() => setMode("replace")} /> <span><b>Replace my whole workspace</b> <small className="muted-text">Use this to restore a backup, for example on a new browser.</small></span></label>
        </div>
        {replacing ? <>
          <dl className="meta-list">
            <div><dt>Your workspace now</dt><dd>{now.prompts} prompts, {now.versions} versions, {now.experiments} experiments, {now.comparisons} comparisons</dd></div>
            <div><dt>After restoring</dt><dd>{incoming?.prompts} prompts, {incoming?.versions} versions, {incoming?.experiments} experiments, {incoming?.comparisons} comparisons</dd></div>
            <div><dt>Backup format</dt><dd>{s.fromVersion < 5 ? `${s.fromVersion}.x (upgraded on restore)` : "current"}</dd></div>
          </dl>
          <p className="field-error" role="alert"><AlertTriangle size={13} /> Everything in your workspace that isn't in this backup will be removed.</p>
          <p className="muted-text">First, a copy of your current workspace is downloaded. It is also kept in this browser, space permitting, so you can undo the restore.</p>
          {skippedTotal > 0 && <p className="field-error" role="alert"><AlertTriangle size={13} /> {n(skippedTotal, "item")} in the file couldn't be read and will be left out.</p>}
          <label className="check-row"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} /> I understand my current workspace will be replaced</label>
          {ws.readOnly && <p className="field-error" role="alert">This workspace is read-only because it was saved by a newer version, so it can't be replaced.</p>}
        </> : <>
        <p className="muted-text">Review what will be added. Your existing prompts are never overwritten.</p>
        <dl className="meta-list">
          <div><dt>New prompts</dt><dd>{s.newPrompts}</dd></div>
          <div><dt>Already in your library</dt><dd>{s.duplicatePrompts}{!copies && s.duplicatePrompts > 0 ? " (skipped)" : ""}</dd></div>
          {s.changedPrompts > 0 && <div><dt>Same id, different content</dt><dd>{s.changedPrompts} (added as new prompts)</dd></div>}
          <div><dt>Versions</dt><dd>{s.snapshots}{s.duplicateSnapshots ? ` new, ${s.duplicateSnapshots} already present` : ""}</dd></div>
          <div><dt>Experiments</dt><dd>{s.runs}{s.duplicateRuns ? ` new, ${s.duplicateRuns} already present` : ""}</dd></div>
          {(s.comparisons > 0 || s.duplicateComparisons > 0) && <div><dt>Saved comparisons</dt><dd>{s.comparisons}{s.duplicateComparisons ? ` new, ${s.duplicateComparisons} already present` : ""}</dd></div>}
          {s.collections > 0 && <div><dt>New collections</dt><dd>{s.collections}</dd></div>}
          <div><dt>Backup format</dt><dd>{s.fromVersion < 5 ? `${s.fromVersion}.x (upgraded on import)` : "current"}</dd></div>
        </dl>
        {skippedTotal > 0 && <p className="field-error" role="alert"><AlertTriangle size={13} /> {n(skippedTotal, "item")} in the file couldn't be read and will be left out.</p>}
        {s.duplicatePrompts > 0 && <label className="check-row"><input type="checkbox" checked={copies} onChange={e => setCopies(e.target.checked)} /> Import duplicates as separate copies instead of skipping them</label>}
        {ws.readOnly && <p className="field-error" role="alert">This workspace is read-only because it was saved by a newer version, so it can't be imported into.</p>}
        </>}
      </div>}
    </Dialog>
  </>;
  /** Opens the file picker. "replace" starts in restore mode; the mode can still be switched in the preview. */
  return { pick: (m?: unknown) => { setMode(m === "replace" ? "replace" : "merge"); ref.current?.click(); }, input };
}
