import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, AlertTriangle, Check, Copy, CopyPlus, FlaskConical, History, LayoutTemplate, Pin, Save, Sparkles, Star, Terminal, X } from "lucide-react";
import { useApp } from "../lib/app";
import { useWorkspace } from "../lib/workspace";
import { CATEGORIES, extractVariables, fullDate, relativeTime, resolveVariables, wordCount } from "../lib/format";
import { analyzeVariables } from "../lib/variables";
import { SECTIONS, composeStructured, emptyStructure, parseStructured, type StructureFields } from "../lib/structure";
import { Badge, Button, Dialog, EmptyState, Field, Input, Menu, PageHeader, Select, Tooltip, modKey, useToast } from "../components/ui";
import { PromptField, PromptPreview, VariableInputs } from "../components/PromptField";

const cleanNotes = (notes: Record<string, string>, names: string[]) => Object.fromEntries(names.filter(n => notes[n]?.trim()).map(n => [n, notes[n].trim().slice(0, 300)]));

export default function Editor({ id }: { id: string }) {
  const app = useApp(); const ws = useWorkspace(); const toast = useToast();
  const isNew = id === "new";
  const prompt = isNew ? undefined : ws.allPrompts.find(p => p.id === id);
  const seed = useRef(isNew ? app.takeSeed() : null).current;
  const [title, setTitle] = useState(prompt?.title ?? seed?.title ?? "");
  const [body, setBody] = useState(prompt?.body ?? seed?.body ?? "");
  const [category, setCategory] = useState(prompt?.category ?? seed?.category ?? "General");
  const [tags, setTags] = useState<string[]>(prompt?.tags ?? seed?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [description, setDescription] = useState(prompt?.description ?? seed?.description ?? "");
  const [notes, setNotes] = useState<Record<string, string>>(prompt?.variableNotes ?? seed?.variableNotes ?? {});
  const [structure, setStructure] = useState<StructureFields | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [triedSave, setTriedSave] = useState(false);

  const dirty = prompt
    ? title.trim() !== prompt.title || body !== prompt.body || category !== prompt.category || tags.join("\u0000") !== prompt.tags.join("\u0000")
    || description.trim() !== prompt.description || JSON.stringify(cleanNotes(notes, extractVariables(body))) !== JSON.stringify(prompt.variableNotes)
    : Boolean(title.trim() || body.trim());
  useEffect(() => { app.setDirty(dirty); }, [dirty]);
  useEffect(() => () => app.setDirty(false), []);

  const saveRef = useRef<() => void>(() => {});
  const playRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveRef.current(); }
      else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); playRef.current(); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  const names = useMemo(() => extractVariables(body), [body]);
  const issues = useMemo(() => analyzeVariables(body), [body]);
  const versionCount = prompt ? ws.snapshots.filter(s => s.promptId === prompt.id).length + 1 : 0;
  const categories = CATEGORIES.includes(category) ? CATEGORIES : [...CATEGORIES, category];

  if (!isNew && !prompt) return <EmptyState level={2} title="Prompt not found" text="It may have been deleted. Its saved versions, if any, are still in Versions.">
    <Button onClick={() => app.navigate({ name: "library" })}>Back to library</Button><Button onClick={() => app.navigate({ name: "versions" })}>Open versions</Button></EmptyState>;

  const addTag = (raw: string) => {
    const t = raw.trim().toLowerCase().replace(/[,]+/g, "");
    if (t && !tags.includes(t) && tags.length < 8) setTags([...tags, t]);
    setTagInput("");
  };
  const valid = title.trim() && body.trim();
  const doSave = () => {
    setTriedSave(true);
    if (!valid) { toast("Add a title and some instructions before saving.", "error"); return; }
    const saved = ws.savePrompt({ id: prompt?.id, title, body, category, tags, description, variableNotes: cleanNotes(notes, names) });
    toast("Prompt saved.");
    if (!prompt) { app.setDirty(false); app.navigate({ name: "editor", id: saved.id }, { replace: true }); }
  };
  saveRef.current = doSave;
  playRef.current = () => { if (body.trim()) app.runInPlayground({ text: body, promptId: prompt?.id, values }); };
  const copyText = () => navigator.clipboard.writeText(body).then(() => toast("Prompt text copied."), () => toast("Couldn't copy to the clipboard.", "error"));
  const duplicate = () => {
    if (!prompt) return;
    const copy = ws.duplicatePrompt(prompt.id);
    if (copy) { toast(dirty ? "Duplicated the last saved version." : "Prompt duplicated."); app.setDirty(false); app.navigate({ name: "editor", id: copy.id }); }
  };
  const openStructure = () => setStructure(parseStructured(body) ?? { ...emptyStructure(), Instructions: body });
  const filled = names.filter(n => values[n]?.trim()).length;
  const status = !prompt ? "Not saved yet" : dirty ? "Unsaved changes" : `Saved ${relativeTime(prompt.updatedAt)}`;

  return <div>
    <PageHeader title={prompt ? "Edit prompt" : "New prompt"} description="Write instructions and mark reusable inputs with {{variables}}."
      actions={<>
        <span className={`save-status ${dirty ? "is-dirty" : ""}`} role="status">{!dirty && prompt ? <Check size={13} /> : <i className="dot dot-warn" />}{status}</span>
        {prompt && <Button icon={<History size={14} />} onClick={() => app.navigate({ name: "versions", id: prompt.id })}>History{versionCount > 1 ? ` (${versionCount})` : ""}</Button>}
        <Button icon={<Terminal size={14} />} disabled={!body.trim()} onClick={() => playRef.current()}>Playground</Button>
        <Tooltip label={`${modKey}+S`}><Button variant="primary" icon={<Save size={14} />} onClick={doSave} disabled={!dirty && !!prompt}>Save</Button></Tooltip>
        <Menu label="More actions" items={[
          { label: "Copy prompt text", icon: <Copy size={14} />, onSelect: copyText, disabled: !body.trim() },
          { label: "Structure helper…", icon: <LayoutTemplate size={14} />, onSelect: openStructure },
          ...(prompt ? [{ label: "Improve with AI…", icon: <Sparkles size={14} />, onSelect: () => app.navigate({ name: "optimize", id: prompt.id }) }] : []),
          ...(prompt ? [
            { label: "Duplicate", icon: <CopyPlus size={14} />, onSelect: duplicate },
            { label: prompt.pinned ? "Unpin" : "Pin to top", icon: <Pin size={14} />, onSelect: () => ws.togglePin(prompt.id), disabled: prompt.archived },
            prompt.archived ? { label: "Restore from archive", icon: <ArchiveRestore size={14} />, onSelect: () => { ws.setArchived(prompt.id, false); toast("Prompt restored."); } }
              : { label: "Archive", icon: <Archive size={14} />, onSelect: () => { ws.setArchived(prompt.id, true); toast("Prompt archived."); } }] : [])
        ]} /></>} />
    <div className="editor-layout">
      <section className="editor-main" aria-label="Prompt content">
        <input className="title-input" aria-label="Prompt title" placeholder="Untitled prompt" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} aria-invalid={triedSave && !title.trim() || undefined} />
        <PromptField label="Prompt instructions" value={body} onChange={setBody} minHeight={360} autoFocus={isNew && !seed} placeholder={"Write your prompt here.\nUse {{variables}} for anything that changes between runs."} invalid={triedSave && !body.trim()} />
        <div className="editor-foot"><span>{wordCount(body)} words</span><span>{body.length.toLocaleString()} characters</span><span>{names.length} variable{names.length === 1 ? "" : "s"}</span></div>
        {issues.length > 0 && <ul className="var-issues" aria-label="Variable problems">{issues.map(i => <li key={i.message} className={i.level === "error" ? "is-error" : "is-warn"}><AlertTriangle size={13} />{i.message}</li>)}</ul>}
      </section>
      <aside className="editor-side" aria-label="Prompt details">
        <section><h2>Details</h2>
          <Field label="Description" hint="Optional. Shown in the library and searchable." htmlFor="desc"><Input id="desc" value={description} maxLength={500} placeholder="What is this prompt for?" onChange={e => setDescription(e.target.value)} /></Field>
          <Field label="Category" htmlFor="cat"><Select id="cat" value={category} onChange={e => setCategory(e.target.value)}>{categories.map(c => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Tags" hint="Press Enter or comma to add. Up to 8.">
            <div className="tag-input">{tags.map(t => <span className="tag tag-removable" key={t}>{t}<button type="button" aria-label={`Remove tag ${t}`} onClick={() => setTags(tags.filter(x => x !== t))}><X size={11} /></button></span>)}
              <input aria-label="Add tag" value={tagInput} placeholder={tags.length ? "" : "Add a tag"} onChange={e => setTagInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagInput); } else if (e.key === "Backspace" && !tagInput && tags.length) setTags(tags.slice(0, -1)); }} onBlur={() => addTag(tagInput)} /></div>
          </Field>
          {prompt && <Button size="sm" icon={<Star size={13} fill={prompt.favorite ? "currentColor" : "none"} />} aria-pressed={prompt.favorite} onClick={() => ws.toggleFavorite(prompt.id)}>{prompt.favorite ? "Favorited" : "Add to favorites"}</Button>}
          {prompt && <div className="tpl-meta">{prompt.archived && <Badge tone="warn">Archived</Badge>}{prompt.pinned && <Badge tone="accent">Pinned</Badge>}</div>}
          {prompt && <dl className="meta-list"><div><dt>Created</dt><dd>{fullDate(prompt.createdAt)}</dd></div><div><dt>Last saved</dt><dd>{fullDate(prompt.updatedAt)}</dd></div><div><dt>Versions</dt><dd>{versionCount}</dd></div><div><dt>Runs</dt><dd>{prompt.usageCount || "None yet"}</dd></div></dl>}
        </section>
        <section><div className="side-head"><h2>Variables</h2><Badge tone={names.length ? "accent" : "neutral"}>{names.length}</Badge></div>
          {names.length ? <><p className="muted-text">Preview values only. They aren't saved with the prompt.</p>
            <VariableInputs names={names} values={values} notes={notes} onChange={(n, v) => setValues(s => ({ ...s, [n]: v }))} />
            <details className="preview-details"><summary>Describe variables ({names.filter(n => notes[n]?.trim()).length}/{names.length})</summary>
              <div className="var-notes">{names.map(n => <label key={n} className="var-field"><span className="var-name">{`{{${n}}}`}</span><Input aria-label={`Description of ${n}`} value={notes[n] ?? ""} maxLength={300} placeholder="What should this contain?" onChange={e => setNotes(m => ({ ...m, [n]: e.target.value }))} /></label>)}</div></details>
            {filled > 0 && <details className="preview-details" open><summary>Preview with values ({filled} of {names.length} filled)</summary><PromptPreview text={resolveVariables(body, Object.fromEntries(names.map(n => [n, values[n] || `{{${n}}}`])))} /></details>}
            <Button size="sm" icon={<FlaskConical size={13} />} onClick={() => app.openCompare({ base: body })}>Use in Compare Lab</Button></>
            : <p className="muted-text">No variables yet. Type <code>{"{{topic}}"}</code> in your prompt to create one.</p>}
        </section>
      </aside>
    </div>
    <Dialog open={!!structure} onClose={() => setStructure(null)} title="Structure helper" size="lg"
      description="Optional. Fill in the parts you need; empty parts are left out. Your prompt becomes headed sections you can keep editing freely."
      footer={structure && <><Button onClick={() => setStructure(null)}>Cancel</Button>
        <Button variant="primary" disabled={!composeStructured(structure)} onClick={() => { setBody(composeStructured(structure)); setStructure(null); toast("Structured prompt applied. Review it, then save."); }}>Apply to prompt</Button></>}>
      {structure && <div className="structure-grid">{SECTIONS.map(sec => <label key={sec} className="field">
        <span className="field-label">{sec}</span>
        <textarea className="input" rows={sec === "Instructions" ? 5 : 3} value={structure[sec]} onChange={e => setStructure({ ...structure, [sec]: e.target.value })}
          placeholder={{ Role: "Who should the model act as?", Context: "Background the model needs.", Instructions: "What to do. Use {{variables}} for inputs.", Constraints: "Limits, tone, things to avoid.", "Output format": "Exact shape of the answer.", Examples: "One or two sample inputs and outputs." }[sec]} />
      </label>)}</div>}
    </Dialog>
  </div>;
}
