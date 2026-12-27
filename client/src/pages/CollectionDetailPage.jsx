import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Braces, FolderOpen, Play, Trash2 } from "lucide-react";
import { Button, EmptyState, LoadingState, PageHeader } from "../components/ui";
import { getCollection } from "../services/collections";
import { deleteSavedRequest } from "../services/savedRequests";

function message(error) {
  return error.response?.data?.message || error.response?.data?.error?.message || error.userMessage || error.message || "The collection could not be loaded.";
}

export default function CollectionDetailPage() {
  const { collectionId } = useParams();
  const navigate = useNavigate();
  const [collection, setCollection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { setCollection(await getCollection(collectionId)); }
    catch (requestError) { setError(message(requestError)); setCollection(null); }
    finally { setLoading(false); }
  }, [collectionId]);

  useEffect(() => { refresh(); }, [refresh]);

  const removeRequest = async (item) => {
    if (!window.confirm(`Delete saved request “${item.name}”?`)) return;
    setBusyId(item.id); setError(""); setNotice("");
    try { await deleteSavedRequest(item.id); setNotice("Saved request deleted."); await refresh(); }
    catch (requestError) { setError(message(requestError)); }
    finally { setBusyId(""); }
  };

  return <div className="page-stack"><Link to="/collections" className="back-link"><ArrowLeft size={15} /> All collections</Link>
    {loading ? <LoadingState label="Loading collection" /> : error && !collection ? <section className="panel empty-panel"><EmptyState icon={FolderOpen} title="Collection unavailable" description={error} action={<Link className="button button-secondary button-sm" to="/collections">Back to collections</Link>} /></section> : collection && <>
      <PageHeader eyebrow="COLLECTION" title={collection.name} description={collection.description || "Saved requests in this collection."} actions={<Link className="button button-primary button-md" to="/tester"><Braces size={16} /> New API request</Link>} />
      {error && <div className="request-error" role="alert">{error}</div>}{notice && <div className="inline-notice" role="status">{notice}</div>}
      {collection.requests?.length ? <section className="panel collection-requests"><div className="panel-head"><div><h2>Saved requests</h2><p>{collection.requests.length} requests in this collection</p></div></div><div className="saved-request-list">{collection.requests.map((item) => <article className="saved-request-row" key={item.id}><span className={`method-pill method-${item.method.toLowerCase()}`}>{item.method}</span><div className="saved-request-info"><strong>{item.name}</strong><code title={item.url}>{item.url}</code></div><Button size="sm" onClick={() => navigate("/tester", { state: { savedRequestId: item.id } })}><Play size={14} /> Open in tester</Button><Button variant="ghost" size="sm" disabled={busyId === item.id} aria-label={`Delete ${item.name}`} onClick={() => removeRequest(item)}><Trash2 size={14} /></Button></article>)}</div></section> : <section className="panel empty-panel"><EmptyState icon={FolderOpen} title="No requests in this collection" description="Save a request from the API Tester to add it here." action={<span className="empty-meta"><Braces size={14} /> 0 requests</span>} /></section>}
    </>}
  </div>;
}
