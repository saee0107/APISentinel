import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, Eye, Search, Sparkles, Trash2 } from "lucide-react";
import api from "../services/api";
import DataTable from "../components/DataTable";
import StatusBadge from "../components/StatusBadge";
import { Button, EmptyState, Input, LoadingState, Modal, PageHeader } from "../components/ui";

const PAGE_SIZE = 20;
const periods = { "Last 24 hours": 1, "Last 7 days": 7, "Last 30 days": 30 };
const messageFrom = (error) => error.userMessage || error.response?.data?.message || "Execution history could not be loaded. Please try again.";
const dateLabel = (value) => value ? new Date(value).toLocaleString() : "—";

export default function HistoryPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("All methods");
  const [status, setStatus] = useState("Any status");
  const [period, setPeriod] = useState("Last 7 days");
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = { page, limit: PAGE_SIZE };
    if (search.trim()) params.search = search.trim();
    if (method !== "All methods") params.method = method;
    if (status !== "Any status") params.status = status;
    if (period !== "All time") params.startDate = new Date(Date.now() - periods[period] * 86400000).toISOString();
    try {
      const { data } = await api.get("/history", { params });
      setRecords(data.data || []);
      setPagination(data.pagination || { total: 0, pages: 0 });
    } catch (requestError) {
      setRecords([]);
      setPagination({ total: 0, pages: 0 });
      setError(messageFrom(requestError));
    } finally { setLoading(false); }
  }, [page, search, method, status, period]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [search, method, status, period]);

  const openDetail = async (record) => {
    setSelected(record);
    setDetailLoading(true);
    try {
      const { data } = await api.get(`/history/${record.id}`);
      setSelected(data.data);
    } catch (requestError) { setError(messageFrom(requestError)); }
    finally { setDetailLoading(false); }
  };

  const remove = async (record) => {
    setBusyId(record.id);
    try {
      await api.delete(`/history/${record.id}`);
      if (selected?.id === record.id) setSelected(null);
      await load();
    } catch (requestError) { setError(messageFrom(requestError)); }
    finally { setBusyId(""); }
  };

  const columns = useMemo(() => [
    { key: "url", label: "Request", render: (url, row) => <div className="history-request"><span className={`method-pill method-${(row.method || "GET").toLowerCase()}`}>{row.method || "—"}</span><code title={url}>{url || "Unknown endpoint"}</code></div> },
    { key: "responseStatus", label: "Status", render: (value, row) => <StatusBadge tone={row.status === "success" ? "passed" : "failed"}>{value ? `HTTP ${value}` : row.status === "error" ? "Error" : "No response"}</StatusBadge> },
    { key: "responseTime", label: "Response time", render: (value) => value == null ? "—" : `${value} ms` },
    { key: "executedAt", label: "Executed", render: (value) => dateLabel(value) },
    { key: "actions", label: "", render: (_value, row) => <div className="history-actions"><Button variant="ghost" size="sm" aria-label="View execution details" onClick={() => openDetail(row)}><Eye size={14} /></Button><Button variant="ghost" size="sm" aria-label="Delete execution" disabled={busyId === row.id} onClick={() => remove(row)}><Trash2 size={14} /></Button></div> },
  ], [busyId]);

  return <div className="page-stack"><PageHeader eyebrow="REQUEST LOG" title="History" description="Review past API executions, inspect outcomes, and trace failures." />
    <section className="panel"><div className="history-toolbar"><label className="inline-search"><Search size={15} /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by endpoint..." /></label>
      <label className="filter-select"><select value={method} onChange={(event) => setMethod(event.target.value)} aria-label="Filter by HTTP method">{["All methods", "GET", "POST", "PUT", "PATCH", "DELETE"].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></label>
      <label className="filter-select"><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status"><option value="Any status">Any status</option><option value="success">Successful</option><option value="failed">HTTP failure</option><option value="error">Execution error</option></select><ChevronDown size={13} /></label>
      <label className="filter-select"><CalendarDays size={14} /><select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Filter by date">{["Last 24 hours", "Last 7 days", "Last 30 days", "All time"].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={13} /></label>
      <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setMethod("All methods"); setStatus("Any status"); setPeriod("Last 7 days"); }}>Reset</Button></div>
      {error && <div className="history-error" role="alert"><AlertTriangle size={15} />{error}<Button size="sm" variant="secondary" onClick={load}>Retry</Button></div>}
      {loading ? <LoadingState label="Loading execution history" /> : error ? null : <>
        <DataTable columns={columns} rows={records} empty={<EmptyState icon={Clock3} title={pagination.total ? "No matching executions" : "No execution history yet"} description={pagination.total ? "Adjust the filters to see more records." : "Requests you execute will appear here with their status, response time, and timestamp."} />} />
        {pagination.total > 0 && <div className="history-pagination"><span>{pagination.total} execution{pagination.total === 1 ? "" : "s"}</span><div><Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} aria-label="Previous page"><ChevronLeft size={14} /></Button><span>Page {page} of {Math.max(1, pagination.pages)}</span><Button variant="secondary" size="sm" disabled={page >= pagination.pages} onClick={() => setPage((value) => value + 1)} aria-label="Next page"><ChevronRight size={14} /></Button></div></div>}
      </>}
    </section><div className="notice-line"><Clock3 size={15} /> History contains execution metadata only. Request bodies and credentials are not stored here.</div>
    <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Execution details" description="Recorded metadata for this API execution." footer={selected && <Button onClick={() => navigate("/quality", { state: { historyId: selected.id } })}><Sparkles size={14} /> Analyze quality</Button>}>{detailLoading ? <LoadingState label="Loading execution details" /> : selected && <div className="history-detail"><div><small>Request</small><strong>{selected.method || "—"}</strong><code>{selected.url || "Unknown endpoint"}</code></div><div><small>Outcome</small><StatusBadge tone={selected.status === "success" ? "passed" : "failed"}>{selected.responseStatus ? `HTTP ${selected.responseStatus} · ${selected.status}` : selected.status}</StatusBadge></div><div><small>Response time</small><strong>{selected.responseTime == null ? "—" : `${selected.responseTime} ms`}</strong></div><div><small>Executed</small><strong>{dateLabel(selected.executedAt)}</strong></div>{selected.errorCode && <div><small>Error</small><strong>{selected.errorCode}</strong><p>{selected.errorMessage}</p></div>}</div>}</Modal>
  </div>;
}
