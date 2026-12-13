import { AlertTriangle, Database, Download, RotateCcw, Upload } from "lucide-react";
import { useWorkspace } from "../lib/workspace";
import { useImporter } from "../lib/importer";
import { countsOf } from "../lib/backup";
import { QUOTA_ESTIMATE_CHARS, storageUsage } from "../lib/storage";
import { fullDate, relativeTime } from "../lib/format";
import { Button, Dialog, useConfirm, useToast } from "./ui";

const STALE_DAYS = 30;
const kb = (chars: number) => chars >= 1_000_000 ? `${(chars / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(chars / 1000))} KB`;

/** What is stored, where, and how to back it up or restore it. Opened from the account menu and the command palette. */
export function DataDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace(); const toast = useToast(); const confirm = useConfirm(); const importer = useImporter();
  if (!open) return <>{importer.input}</>;
  const c = countsOf({ prompts: ws.allPrompts, snapshots: ws.snapshots, runs: ws.attempts, comparisons: ws.comparisons, collections: ws.collections });
  const usage = storageUsage();
  const archived = ws.allPrompts.filter(p => p.archived).length;
  const hasData = c.prompts + c.versions + c.experiments + c.comparisons > 0;
  const age = ws.lastExport ? (Date.now() - Date.parse(ws.lastExport)) / 86_400_000 : Infinity;
  const stale = hasData && age > STALE_DAYS;
  const undo = async () => {
    if (!ws.restoreInfo) return;
    if (await confirm({ title: "Undo the last restore?", body: `Your workspace goes back to how it was on ${fullDate(ws.restoreInfo.savedAt)} (${ws.restoreInfo.prompts} prompts). Anything you've changed since the restore is replaced.`, confirmLabel: "Undo restore", danger: true })) {
      const ok = ws.undoRestore();
      toast(ok ? "Restore undone." : "The saved copy couldn't be read, so nothing was changed.", ok ? "success" : "error");
    }
  };
  return <>{importer.input}
    <Dialog open onClose={onClose} title="Data & backup" description="Where your workspace lives and how to keep it safe." size="md" footer={<Button onClick={onClose}>Done</Button>}>
      <div className="data-dialog">
        <p className="data-note"><Database size={15} aria-hidden /><span><b>Everything is stored in this browser only.</b> PromptPilot has no cloud sync and no account, so clearing site data or switching browsers loses it unless you have a backup. Prompts are sent out only when you run them, to the AI provider you picked, through your PromptPilot server.</span></p>
        <dl className="meta-list">
          <div><dt>Prompts</dt><dd>{c.prompts}{archived ? ` (${archived} archived)` : ""}</dd></div>
          <div><dt>Versions</dt><dd>{c.versions}</dd></div>
          <div><dt>Experiments</dt><dd>{c.experiments}</dd></div>
          <div><dt>Saved comparisons</dt><dd>{c.comparisons}</dd></div>
          <div><dt>Collections</dt><dd>{c.collections}</dd></div>
          <div><dt>Space used</dt><dd>{kb(usage.chars)} of roughly {kb(QUOTA_ESTIMATE_CHARS)}<span className="meter" aria-hidden><i style={{ width: `${Math.min(100, usage.fraction * 100)}%` }} className={usage.fraction > 0.8 ? "is-high" : ""} /></span></dd></div>
          <div><dt>Last backup</dt><dd>{ws.lastExport ? `${relativeTime(ws.lastExport)} (${fullDate(ws.lastExport)})` : "Never exported from this browser"}</dd></div>
        </dl>
        {usage.fraction > 0.8 && <p className="field-error" role="alert"><AlertTriangle size={13} /> Browser storage is nearly full. Export a backup, then clear experiment history in Analytics to free space. The limit varies by browser.</p>}
        {stale && <p className="field-error" role="alert"><AlertTriangle size={13} /> {ws.lastExport ? `Your last backup is over ${STALE_DAYS} days old.` : "You haven't backed up this workspace yet."} Export one so a browser reset can't take your prompts with it.</p>}
        <div className="data-actions">
          <Button variant="primary" icon={<Download size={14} />} onClick={ws.exportBackup}>Export backup</Button>
          <Button icon={<Upload size={14} />} onClick={() => importer.pick("merge")}>Import and merge…</Button>
          <Button icon={<Upload size={14} />} onClick={() => importer.pick("replace")}>Restore a backup…</Button>
        </div>
        <p className="muted-text">Backups are JSON files you can keep anywhere. “Import and merge” adds a backup's prompts without touching yours and skips duplicates. “Restore” replaces your whole workspace.</p>
        {ws.restoreInfo && <div className="restore-point"><div><b>Undo is available</b><p className="muted-text">Before the last restore, your workspace ({ws.restoreInfo.prompts} prompts) was saved on {fullDate(ws.restoreInfo.savedAt)}.</p></div>
          <div className="panel-actions"><Button size="sm" icon={<RotateCcw size={13} />} onClick={undo}>Undo restore</Button><Button size="sm" variant="ghost" onClick={() => { ws.discardRestorePoint(); toast("Saved copy discarded."); }}>Discard saved copy</Button></div></div>}
      </div>
    </Dialog></>;
}
