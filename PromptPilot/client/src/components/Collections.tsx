import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "../lib/workspace";
import { Button, Dialog, IconButton, Input, useConfirm, useToast } from "./ui";

/** Create, rename and delete collections. Deleting a collection never deletes its prompts. */
export function ManageCollectionsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ws = useWorkspace(); const toast = useToast(); const confirm = useConfirm();
  const [name, setName] = useState(""); const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const count = (id: string) => ws.allPrompts.filter(p => p.collectionIds.includes(id)).length;
  const add = () => {
    if (!name.trim()) return;
    const exists = ws.collections.some(c => c.name.toLowerCase() === name.trim().toLowerCase());
    ws.createCollection(name); setName(""); toast(exists ? "That collection already exists." : "Collection created.", exists ? "error" : "success");
  };
  return <Dialog open={open} onClose={onClose} title="Collections" description="Group prompts for a project, course or workflow. A prompt can be in several collections." size="sm" footer={<Button onClick={onClose}>Done</Button>}>
    <div className="coll-add"><Input aria-label="New collection name" placeholder="New collection name" value={name} maxLength={60} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") add(); }} />
      <Button icon={<Plus size={14} />} onClick={add} disabled={!name.trim()}>Add</Button></div>
    {ws.collections.length === 0 ? <p className="muted-text">No collections yet.</p> : <ul className="coll-list">{ws.collections.map(c => <li key={c.id}>
      {editing?.id === c.id
        ? <Input aria-label={`Rename ${c.name}`} value={editing.name} maxLength={60} autoFocus onChange={e => setEditing({ id: c.id, name: e.target.value })}
            onKeyDown={e => { if (e.key === "Enter") { if (ws.renameCollection(c.id, editing.name)) setEditing(null); else toast("Use a unique, non-empty name.", "error"); } else if (e.key === "Escape") { e.stopPropagation(); setEditing(null); } }} />
        : <span className="coll-name"><b>{c.name}</b><small>{count(c.id)} prompt{count(c.id) === 1 ? "" : "s"}</small></span>}
      <span className="coll-actions">
        <IconButton label={`Rename ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil size={14} /></IconButton>
        <IconButton label={`Delete ${c.name}`} onClick={async () => { if (await confirm({ title: `Delete “${c.name}”?`, body: "The collection is removed. The prompts in it stay in your library.", confirmLabel: "Delete collection", danger: true })) { ws.deleteCollection(c.id); toast("Collection deleted."); } }}><Trash2 size={14} /></IconButton>
      </span></li>)}</ul>}
  </Dialog>;
}

/** Tick the collections a prompt belongs to. */
export function AssignCollectionsDialog({ promptId, onClose }: { promptId: string | null; onClose: () => void }) {
  const ws = useWorkspace(); const [name, setName] = useState("");
  const prompt = promptId ? ws.allPrompts.find(p => p.id === promptId) : undefined;
  if (!prompt) return null;
  const toggle = (id: string) => ws.setPromptCollections(prompt.id, prompt.collectionIds.includes(id) ? prompt.collectionIds.filter(c => c !== id) : [...prompt.collectionIds, id]);
  const add = () => { const c = ws.createCollection(name); if (c && !prompt.collectionIds.includes(c.id)) ws.setPromptCollections(prompt.id, [...prompt.collectionIds, c.id]); setName(""); };
  return <Dialog open onClose={onClose} title="Add to collections" description={prompt.title} size="sm" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
    {ws.collections.length === 0 && <p className="muted-text">You don't have any collections yet. Create one below.</p>}
    <div className="coll-checks">{ws.collections.map(c => <label key={c.id} className="check-row"><input type="checkbox" checked={prompt.collectionIds.includes(c.id)} onChange={() => toggle(c.id)} /> {c.name}</label>)}</div>
    <div className="coll-add"><Input aria-label="New collection name" placeholder="New collection" value={name} maxLength={60} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") add(); }} />
      <Button icon={<Plus size={14} />} onClick={add} disabled={!name.trim()}>Create</Button></div>
  </Dialog>;
}
