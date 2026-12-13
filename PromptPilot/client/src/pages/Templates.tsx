import { useMemo, useState } from "react";
import { Layers3, Pencil, Plus, RotateCcw, Save, Search } from "lucide-react";
import { useApp } from "../lib/app";
import { useWorkspace } from "../lib/workspace";
import { TEMPLATES, TEMPLATE_CATEGORIES, notesForBody, seedFromTemplate } from "../lib/templates";
import { extractVariables } from "../lib/format";
import { Badge, Button, EmptyState, Input, PageHeader, useToast } from "../components/ui";
import { PromptField, PromptPreview } from "../components/PromptField";

export default function Templates() {
  const app = useApp(); const ws = useWorkspace(); const toast = useToast();
  const [cat, setCat] = useState<string>("All");
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<string>(TEMPLATES[0].id);
  // Customized text is kept per template for this visit only; the template itself never changes.
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TEMPLATES.filter(t => (cat === "All" || t.category === cat) && (!q || `${t.title} ${t.summary} ${t.description} ${t.category} ${t.tags.join(" ")} ${t.body}`.toLowerCase().includes(q)));
  }, [cat, query]);
  const current = list.find(t => t.id === sel) ?? list[0];
  const body = current ? custom[current.id] ?? current.body : "";
  const changed = !!current && body !== current.body;
  const names = extractVariables(body);
  const notes = notesForBody(body);
  const pick = (id: string) => { setSel(id); setEditing(false); };

  const customize = () => current && app.newPrompt(seedFromTemplate(current, body));
  const saveNow = () => {
    if (!current) return;
    const s = seedFromTemplate(current, body);
    const p = ws.savePrompt({ title: s.title, body: s.body, category: s.category, tags: s.tags, description: s.description, variableNotes: s.variableNotes });
    toast(`Saved “${p.title}” to your library.`);
  };
  return <>
    <PageHeader title="Templates" description={`${TEMPLATES.length} starting points. Customize one, then save it to your library as your own prompt.`} />
    <div className="tpl-layout">
      <nav className="tpl-cats" aria-label="Template categories">
        {["All", ...TEMPLATE_CATEGORIES].map(c => <button key={c} className={cat === c ? "is-active" : ""} aria-pressed={cat === c} onClick={() => setCat(c)}>
          <span>{c}</span><small>{c === "All" ? TEMPLATES.length : TEMPLATES.filter(t => t.category === c).length}</small></button>)}
      </nav>
      <div className="tpl-middle">
        <div className="tpl-search"><Search size={14} aria-hidden /><Input aria-label="Search templates" placeholder="Search templates" value={query} onChange={e => setQuery(e.target.value)} /></div>
        {list.length ? <ul className="tpl-list" aria-label="Templates">{list.map(t => <li key={t.id}><button className={current?.id === t.id ? "is-active" : ""} onClick={() => pick(t.id)}>
          <b>{t.title}</b><span>{t.summary}</span>{cat === "All" && <small>{t.category}</small>}</button></li>)}</ul>
          : <p className="muted-text">No templates match “{query}”.</p>}
      </div>
      <section className="tpl-preview" aria-label="Template preview">
        {current ? <>
          <header><div><h2>{current.title}</h2><p>{current.summary}</p></div>
            <div className="panel-actions"><Button icon={<Save size={14} />} onClick={saveNow}>Save to library</Button>
              <Button variant="primary" icon={<Plus size={14} />} onClick={customize}>{changed ? "Open customized copy" : "Use template"}</Button></div></header>
          <div className="tpl-meta"><Badge tone="accent">{current.category}</Badge>{current.tags.map(t => <Badge key={t}>{t}</Badge>)}<span>{names.length} variable{names.length === 1 ? "" : "s"}</span></div>
          <p className="tpl-desc">{current.description}</p>
          <h3 className="tpl-h">Example uses</h3>
          <ul className="tpl-examples">{current.examples.map(e => <li key={e}>{e}</li>)}</ul>
          {names.length > 0 && <><h3 className="tpl-h">Variables to fill in</h3>
            <dl className="tpl-vars">{names.map(n => <div key={n}><dt><code>{`{{${n}}}`}</code></dt><dd>{notes[n] ?? "Your own variable"}</dd></div>)}</dl></>}
          <div className="tpl-body-head"><h3 className="tpl-h">Prompt</h3>
            <span className="panel-actions">{changed && <Button size="sm" variant="ghost" icon={<RotateCcw size={13} />} onClick={() => { setCustom(c => { const { [current.id]: _gone, ...rest } = c; return rest; }); setEditing(false); }}>Reset to original</Button>}
              <Button size="sm" icon={<Pencil size={13} />} aria-pressed={editing} onClick={() => setEditing(v => !v)}>{editing ? "Done editing" : "Customize text"}</Button></span></div>
          {editing ? <PromptField label={`Customize ${current.title}`} value={body} minHeight={200} onChange={v => setCustom(c => ({ ...c, [current.id]: v }))} /> : <PromptPreview text={body} />}
          {changed && <p className="cmp-note">You've customized this copy. The built-in template is unchanged.</p>}
        </> : <EmptyState level={2} icon={<Layers3 size={18} />} title="No templates" text="Pick another category or clear the search."><Button onClick={() => { setCat("All"); setQuery(""); }}>Show all templates</Button></EmptyState>}
      </section>
    </div>
  </>;
}
