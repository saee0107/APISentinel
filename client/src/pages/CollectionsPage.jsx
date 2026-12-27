import { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Braces, FolderPlus, Layers3, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState, Input, Modal, PageHeader, Button, LoadingState } from "../components/ui";
import { createCollection, deleteCollection, listCollections, renameCollection } from "../services/collections";

function message(error) {
  return error.response?.data?.message || error.response?.data?.error?.message || error.userMessage || error.message || "The collection could not be saved.";
}

export default function CollectionsPage() {
  const [collections, setCollections] = useState([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try { setCollections(await listCollections()); }
    catch (requestError) { setError(message(requestError)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const filtered = useMemo(() => collections.filter((item) => item.name.toLowerCase().includes(search.toLowerCase())), [collections, search]);
  const closeModal = () => { setOpen(false); setEditing(null); setName(""); setDescription(""); };
  const showCreate = () => { setEditing(null); setName(""); setDescription(""); setOpen(true); };
  const showRename = (item) => { setEditing(item); setName(item.name); setDescription(item.description || ""); setOpen(true); };

  const save = async (event) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (editing) {
        await renameCollection(editing.id, name.trim());
        setNotice("Collection renamed.");
      } else {
        await createCollection({ name: name.trim(), description: description.trim() });
        setNotice("Collection created.");
      }
      closeModal(); await refresh();
    } catch (requestError) { setError(message(requestError)); }
    finally { setBusy(false); }
  };

  const remove = async (item) => {
    if (!window.confirm(`Delete “${item.name}”? Saved requests will remain in your library without a collection.`)) return;
    setError(""); setNotice("");
    try { await deleteCollection(item.id); setNotice("Collection deleted. Its saved requests are now uncategorized."); await refresh(); }
    catch (requestError) { setError(message(requestError)); }
  };

  return <div className="page-stack"><PageHeader eyebrow="REQUEST LIBRARY" title="Collections" description="Keep related API requests organized and ready for your workspace." actions={<Button onClick={showCreate}><Plus size={16} /> Create collection</Button>} />
    {error && <div className="request-error" role="alert">{error}</div>}{notice && <div className="inline-notice" role="status">{notice}</div>}
    <div className="toolbar-row"><label className="inline-search"><Search size={15} /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search collections..." /></label><span className="muted-caption">{filtered.length} collections</span></div>
    {loading ? <LoadingState label="Loading your collections" /> : filtered.length ? <div className="collection-grid">{filtered.map((collection) => <article className="collection-card panel" key={collection.id}><Link className="collection-open" to={`/collections/${collection.id}`}><span className="collection-card-icon"><Layers3 size={19} /></span><div><h2>{collection.name}</h2><p>{collection.description || "Saved API requests"}</p></div><span className="collection-count"><Braces size={14} /> {collection.requestCount} requests</span></Link><div className="collection-actions"><Button variant="ghost" size="sm" aria-label={`Rename ${collection.name}`} onClick={() => showRename(collection)}><Pencil size={14} /></Button><Button variant="ghost" size="sm" aria-label={`Delete ${collection.name}`} onClick={() => remove(collection)}><Trash2 size={14} /></Button></div></article>)}</div> : <section className="panel empty-panel"><EmptyState icon={search ? Search : FolderPlus} title={search ? "No matching collections" : "Your request library starts here"} description={search ? `No collection matches “${search}”. Try another search.` : "Create a collection to organize saved API requests."} action={!search && <Button variant="secondary" onClick={showCreate}><Plus size={15} /> Create your first collection</Button>} /></section>}
    <div className="notice-line"><Box size={15} /> Collections and saved requests are stored in your account.</div>
    <Modal open={open} onClose={closeModal} title={editing ? "Rename collection" : "Create a collection"} description="Organize a set of related API requests."><form className="form-stack" onSubmit={save}><label className="form-label">Collection name<Input autoFocus maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Payments API" required /></label>{!editing && <label className="form-label">Description <span className="optional">Optional</span><textarea className="field textarea-field" maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What belongs in this collection?" rows={3} /></label>}<div className="modal-actions"><Button type="button" variant="secondary" onClick={closeModal} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving..." : editing ? "Save name" : "Create collection"}</Button></div></form></Modal>
  </div>;
}
