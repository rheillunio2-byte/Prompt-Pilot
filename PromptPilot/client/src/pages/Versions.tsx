import { useMemo, useState } from "react";
import { ArrowUpRight, Diff, Eye, History, Pencil, Plus, RotateCcw } from "lucide-react";
import { useApp } from "../lib/app";
import { versionsFor, useWorkspace, type VersionEntry } from "../lib/workspace";
import { fullDate, lineDiff, relativeTime } from "../lib/format";
import { diffLines, diffStats } from "../lib/diff";
import { Badge, Button, Dialog, EmptyState, Input, PageHeader, Select, useConfirm, useToast } from "../components/ui";
import { PromptPreview } from "../components/PromptField";

export default function Versions({ promptId }: { promptId?: string }) {
  const app = useApp(); const ws = useWorkspace(); const toast = useToast(); const confirm = useConfirm();
  const [filter, setFilter] = useState(promptId ?? "");
  const [preview, setPreview] = useState<{ groupId: string; v: VersionEntry } | null>(null);
  const [noteDlg, setNoteDlg] = useState<{ groupId: string; snapshotId?: string; value: string } | null>(null);
  const [cmp, setCmp] = useState<{ groupId: string; from: string; to: string } | null>(null);

  const groups = useMemo(() => {
    const ids = [...new Set([...ws.allPrompts.map(p => p.id), ...ws.snapshots.map(s => s.promptId)])];
    return ids.map(id => {
      const prompt = ws.allPrompts.find(p => p.id === id);
      const vs = versionsFor(id, prompt, ws.snapshots);
      return { id, prompt, vs, hasHistory: vs.some(v => !v.current), name: prompt?.title ?? vs[0]?.title ?? "Untitled prompt" };
    }).filter(g => g.vs.length && (filter ? g.id === filter : g.hasHistory))
      .sort((a, b) => Date.parse(b.vs[0].at) - Date.parse(a.vs[0].at));
  }, [ws.allPrompts, ws.snapshots, filter]);
  const selectable = useMemo(() => {
    const ids = new Set(ws.snapshots.map(s => s.promptId));
    return [...ids].map(id => ({ id, name: ws.allPrompts.find(p => p.id === id)?.title ?? ws.snapshots.find(s => s.promptId === id)?.title ?? "Untitled prompt" })).sort((a, b) => a.name.localeCompare(b.name));
  }, [ws.allPrompts, ws.snapshots]);

  const restore = async (groupId: string, v: VersionEntry) => {
    if (!v.snapshotId) return;
    const live = ws.allPrompts.some(p => p.id === groupId);
    const ok = await confirm({
      title: live ? `Restore version ${v.number}?` : "Restore as a new prompt?",
      body: live ? "The current text is saved as a new version first, so you can always come back to it." : "The original prompt was deleted, so this version will be added to your library as a new prompt.",
      confirmLabel: live ? "Restore version" : "Create prompt"
    });
    if (!ok) return;
    const p = ws.restoreSnapshot(v.snapshotId, "in-place");
    setPreview(null);
    if (p) { toast(live ? `Restored version ${v.number}.` : "Prompt restored to your library."); if (!live) app.navigate({ name: "editor", id: p.id }); }
  };

  const saveNote = () => {
    if (!noteDlg) return;
    if (noteDlg.snapshotId) { ws.updateVersionNote(noteDlg.snapshotId, noteDlg.value); toast("Version note updated."); }
    else { const s = ws.createVersion(noteDlg.groupId, noteDlg.value); toast(s ? "Version saved." : "Couldn't save a version of that prompt.", s ? "success" : "error"); }
    setNoteDlg(null);
  };
  const cmpGroup = cmp ? groups.find(g => g.id === cmp.groupId) : undefined;
  const cmpFrom = cmpGroup?.vs.find(v => v.key === cmp?.from), cmpTo = cmpGroup?.vs.find(v => v.key === cmp?.to);
  const cmpOps = useMemo(() => cmpFrom && cmpTo ? diffLines(cmpFrom.body, cmpTo.body) : [], [cmpFrom, cmpTo]);
  const cmpStats = diffStats(cmpOps);
  const label = (v: VersionEntry) => `Version ${v.number}${v.current ? " (current)" : ""}${v.note ? `: ${v.note}` : ""} · ${relativeTime(v.at)}`;
  const openCompare = (g: { id: string; vs: VersionEntry[] }, from?: VersionEntry) => setCmp({ groupId: g.id, from: (from ?? g.vs[1] ?? g.vs[0]).key, to: g.vs[0].key });

  return <>
    <PageHeader title="Versions" description="Every time you save changes to a prompt, the previous text is kept here. You can also save a named version at any point."
      actions={selectable.length > 0 && <Select aria-label="Filter by prompt" value={filter} onChange={e => setFilter(e.target.value)}><option value="">All prompts with history</option>{selectable.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} />
    {groups.length === 0 ? <EmptyState level={2} icon={<History size={18} />} title="No version history yet" text="Edit and save an existing prompt and its earlier text will appear here.">
      <Button onClick={() => app.navigate({ name: "library" })}>Open library</Button></EmptyState> :
      <div className="stack">{groups.map(g => <section className="panel" key={g.id} aria-label={g.name}>
        <header className="panel-head"><div><h2>{g.name}</h2><p>{g.hasHistory ? `${g.vs.length} versions` : "No earlier versions yet. Saved changes will appear here."}{!g.prompt && "  This prompt was deleted."}</p></div>
          <div className="panel-actions">{!g.prompt && <Badge tone="warn">Deleted</Badge>}{g.vs.length > 1 && <Button size="sm" icon={<Diff size={13} />} onClick={() => openCompare(g)}>Compare</Button>}{g.prompt && <Button size="sm" icon={<Plus size={13} />} onClick={() => setNoteDlg({ groupId: g.id, value: "" })}>Save version…</Button>}{g.prompt && <Button size="sm" variant="ghost" icon={<ArrowUpRight size={13} />} onClick={() => app.navigate({ name: "editor", id: g.id })}>Open prompt</Button>}</div></header>
        <ol className="timeline">{g.vs.map((v, i) => {
          const older = g.vs[i + 1];
          const diff = older ? lineDiff(older.body, v.body) : null;
          const notes = [older ? (diff && (diff.added || diff.removed) ? `+${diff.added} −${diff.removed} lines` : older.body === v.body ? "" : "Wording changed") : "Earliest saved version", older && older.title !== v.title ? "Renamed" : "", older && older.category !== v.category ? "Category changed" : ""].filter(Boolean);
          return <li key={v.key} className={v.current ? "is-current" : ""}>
            <span className="tl-dot" aria-hidden />
            <div className="tl-main"><div className="tl-title"><b>Version {v.number}</b>{v.current && <Badge tone="accent">Current</Badge>}{v.manual && <Badge>Saved by you</Badge>}<span className="tl-time" title={fullDate(v.at)}>{relativeTime(v.at)}</span></div>
              {v.note && <p className="tl-note"><b>{v.note}</b></p>}<p className="tl-notes">{notes.join(", ") || "No text changes"}</p><p className="tl-excerpt">{v.body.replace(/\s+/g, " ").slice(0, 140)}</p></div>
            <div className="tl-actions"><Button size="sm" icon={<Eye size={13} />} onClick={() => setPreview({ groupId: g.id, v })}>Preview</Button>
              {!v.current && <Button size="sm" icon={<Diff size={13} />} onClick={() => openCompare(g, v)}>Compare</Button>}
              {v.snapshotId && <Button size="sm" variant="ghost" icon={<Pencil size={13} />} aria-label={`Edit note for version ${v.number}`} onClick={() => setNoteDlg({ groupId: g.id, snapshotId: v.snapshotId, value: v.note ?? "" })}>Note</Button>}
              {!v.current && <Button size="sm" icon={<RotateCcw size={13} />} onClick={() => restore(g.id, v)}>{g.prompt ? "Restore" : "Restore as new"}</Button>}</div>
          </li>; })}</ol>
      </section>)}</div>}
    <Dialog open={!!noteDlg} onClose={() => setNoteDlg(null)} size="sm" title={noteDlg?.snapshotId ? "Edit version note" : "Save a version"}
      description={noteDlg?.snapshotId ? undefined : "Keeps the prompt's current text as a named version you can return to."}
      footer={<><Button onClick={() => setNoteDlg(null)}>Cancel</Button><Button variant="primary" onClick={saveNote}>{noteDlg?.snapshotId ? "Save note" : "Save version"}</Button></>}>
      {noteDlg && <div className="field"><label className="field-label" htmlFor="ver-note">Description (optional)</label>
        <Input id="ver-note" data-autofocus value={noteDlg.value} maxLength={300} placeholder="For example: before shortening for the demo" onChange={e => setNoteDlg({ ...noteDlg, value: e.target.value })} onKeyDown={e => { if (e.key === "Enter") saveNote(); }} /></div>}
    </Dialog>
    <Dialog open={!!cmp && !!cmpGroup} onClose={() => setCmp(null)} size="lg" title="Compare versions" description={cmpGroup?.name}
      footer={<Button onClick={() => setCmp(null)}>Close</Button>}>
      {cmp && cmpGroup && <div className="stack">
        <div className="verdict-row"><label className="field-label" htmlFor="cmp-from">From</label>
          <Select id="cmp-from" value={cmp.from} onChange={e => setCmp({ ...cmp, from: e.target.value })}>{cmpGroup.vs.map(v => <option key={v.key} value={v.key}>{label(v)}</option>)}</Select>
          <label className="field-label" htmlFor="cmp-to">To</label>
          <Select id="cmp-to" value={cmp.to} onChange={e => setCmp({ ...cmp, to: e.target.value })}>{cmpGroup.vs.map(v => <option key={v.key} value={v.key}>{label(v)}</option>)}</Select></div>
        {cmpFrom && cmpTo && (cmpFrom.title !== cmpTo.title || cmpFrom.category !== cmpTo.category) && <p className="cmp-note">{cmpFrom.title !== cmpTo.title && <>Title: “{cmpFrom.title}” → “{cmpTo.title}”. </>}{cmpFrom.category !== cmpTo.category && <>Category: {cmpFrom.category} → {cmpTo.category}.</>}</p>}
        {cmp.from === cmp.to || cmpFrom?.body === cmpTo?.body ? <p className="muted-text">These two versions have identical text.</p>
          : <><p className="cmp-note">{cmpStats.removed} line{cmpStats.removed === 1 ? "" : "s"} removed or changed, {cmpStats.added} added, {cmpStats.same} unchanged</p>
            <div className="diff-view" role="group" aria-label="Line differences between the selected versions">{cmpOps.map((o, i) => <div key={i} className={o.type === "del" ? "d-del" : o.type === "add" ? "d-add" : ""}>{o.type === "del" ? "−  " : o.type === "add" ? "+  " : "   "}{o.text || " "}</div>)}</div></>}
      </div>}
    </Dialog>
    <Dialog open={!!preview} onClose={() => setPreview(null)} size="lg" title={preview ? `${preview.v.title}, version ${preview.v.number}` : ""} description={preview ? `${fullDate(preview.v.at)}  ${preview.v.category}` : undefined}
      footer={preview && <><Button onClick={() => setPreview(null)}>Close</Button>{!preview.v.current && <Button variant="primary" icon={<RotateCcw size={14} />} onClick={() => restore(preview.groupId, preview.v)}>{ws.allPrompts.some(p => p.id === preview.groupId) ? "Restore this version" : "Restore as new prompt"}</Button>}</>}>
      {preview && <PromptPreview text={preview.v.body} />}
    </Dialog>
  </>;
}
