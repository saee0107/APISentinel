import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, CircleAlert, Clock3, FlaskConical, LoaderCircle, Plus, Search, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import DataTable from "../components/DataTable";
import StatusBadge from "../components/StatusBadge";
import { Button, EmptyState, Input, LoadingState, PageHeader } from "../components/ui";
import { executeTestRun, getTestResult, listTestRequests, listTestResults } from "../services/tests";
import { ASSERTION_OPTIONS, buildTestAssertions } from "../utils/buildTestAssertions";

function newAssertion() {
  return { id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, type: "STATUS_CODE", expected: "200", expectedJson: "200", path: "", header: "" };
}

function errorText(error) {
  return error.response?.data?.error?.message || error.response?.data?.message || error.userMessage || error.message || "The test request could not be completed.";
}

function valueText(value) {
  if (value === null || value === undefined) return "(none)";
  if (typeof value === "string") return value;
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function formattedDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

const resultColumns = (requestNames, onView, viewingId) => [
  { key: "requestName", label: "API request", render: (name, row) => <div className="test-name"><span className="test-glyph"><FlaskConical size={15} /></span><div><strong>{name}</strong><small>{row.responseStatus ? `HTTP ${row.responseStatus}` : row.executionError?.code || "No HTTP response"}</small></div></div> },
  { key: "assertionSummary", label: "Assertions" },
  { key: "status", label: "Result", render: (status) => <StatusBadge tone={status}>{status}</StatusBadge> },
  { key: "executedAt", label: "Executed", render: formattedDate },
  { key: "actions", label: "", render: (_value, row) => <Button size="sm" variant="ghost" disabled={viewingId === row.id} onClick={() => onView(row.id)}>{viewingId === row.id ? "Loading" : "Details"}</Button> },
];

export default function AutomatedTestsPage() {
  const [requests, setRequests] = useState([]);
  const [results, setResults] = useState([]);
  const [selectedRequest, setSelectedRequest] = useState("");
  const [assertions, setAssertions] = useState([newAssertion()]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All results");
  const [currentResult, setCurrentResult] = useState(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [viewingId, setViewingId] = useState("");
  const [pageError, setPageError] = useState("");
  const [runError, setRunError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([listTestRequests(), listTestResults()])
      .then(([savedRequests, savedResults]) => {
        if (!active) return;
        setRequests(savedRequests);
        setResults(savedResults);
      })
      .catch((error) => { if (active) setPageError(errorText(error)); })
      .finally(() => { if (active) setInitialLoading(false); });
    return () => { active = false; };
  }, []);

  const requestNames = useMemo(() => new Map(requests.map((item) => [item.id, item.name])), [requests]);
  const resultRows = useMemo(() => results
    .map((result) => ({
      ...result,
      requestName: requestNames.get(result.savedRequest) || "Saved API request",
      assertionSummary: `${result.summary?.passed || 0} passed · ${result.summary?.failed || 0} failed`,
    }))
    .filter((result) => result.requestName.toLowerCase().includes(query.toLowerCase())
      && (filter === "All results" || (filter === "Passed" ? result.status === "passed" : filter === "Failed" ? result.status === "failed" : result.status === "error"))), [results, requestNames, query, filter]);
  const selectedRequestRecord = requests.find((item) => item.id === selectedRequest);
  const passedRuns = results.filter(({ status }) => status === "passed").length;
  const failedRuns = results.filter(({ status }) => status === "failed" || status === "error").length;
  const columns = useMemo(() => resultColumns(requestNames, viewSavedResult, viewingId), [requestNames, viewingId]);

    async function viewSavedResult(id) {
    setViewingId(id); setRunError("");
    try {
      setCurrentResult(await getTestResult(id));
      setTimeout(() => document.querySelector(".test-result-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
    }
    catch (error) { setRunError(errorText(error)); }
    finally { setViewingId(""); }
  }

  function updateAssertion(id, patch) {
    setAssertions((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  async function runTest(event) {
    event?.preventDefault();
    if (running) return;
    setRunError("");
    if (!selectedRequest) { setRunError("Choose one of your saved API requests first."); return; }
    let assertionPayload;
    try { assertionPayload = buildTestAssertions(assertions); }
    catch (error) { setRunError(error.message); return; }
    setRunning(true);
    try {
      const result = await executeTestRun({ savedRequestId: selectedRequest, assertions: assertionPayload });
      setCurrentResult(result);
      setResults((current) => [result, ...current.filter((item) => item.id !== result.id)].slice(0, 100));
    } catch (error) { setRunError(errorText(error)); }
    finally { setRunning(false); }
  }

  function focusRunner() {
    document.getElementById("automated-test-runner")?.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("saved-request-select")?.focus({ preventScroll: true });
  }

  return <div className="page-stack">
    <PageHeader eyebrow="QUALITY AUTOMATION" title="Automated tests" description="Run validated assertions against an owned saved API request and inspect persisted results." actions={<Button onClick={focusRunner}><Plus size={16} /> Configure test run</Button>} />

    {pageError && <div className="test-error-banner" role="alert"><AlertTriangle size={15} />{pageError}<Button size="sm" variant="ghost" onClick={() => window.location.reload()}>Retry</Button></div>}

    <div className="test-summary-grid"><div className="summary-tile"><span className="summary-icon blue-bg"><FlaskConical size={17} /></span><div><small>Saved runs loaded</small><strong>{initialLoading ? "—" : results.length}</strong></div><span className="summary-caption">latest 100</span></div><div className="summary-tile"><span className="summary-icon green-bg"><Check size={17} /></span><div><small>Passed runs</small><strong>{initialLoading ? "—" : passedRuns}</strong></div><span className="summary-caption">loaded results</span></div><div className="summary-tile"><span className="summary-icon rose-bg"><CircleAlert size={17} /></span><div><small>Failed or errored</small><strong>{initialLoading ? "—" : failedRuns}</strong></div><span className="summary-caption">loaded results</span></div></div>

    <section className="panel assertion-panel" id="automated-test-runner"><div className="panel-head"><div><h2>Configure a test run</h2><p>Assertions are validated by the backend and results are saved to your account.</p></div><span className="section-kicker">REAL EXECUTION</span></div>
      {initialLoading ? <div className="test-loading"><LoadingState label="Loading your saved requests and test results" /></div> : <form id="test-runner-form" onSubmit={runTest}>
        <div className="test-request-select"><label className="form-label" htmlFor="saved-request-select">API request</label><label className="select-wrap full"><select id="saved-request-select" value={selectedRequest} onChange={(event) => setSelectedRequest(event.target.value)} disabled={running}><option value="">Select a saved request</option>{requests.map((item) => <option value={item.id} key={item.id}>{item.method} · {item.name}</option>)}</select><ChevronDown size={14} /></label>
          {selectedRequestRecord && <div className="selected-request-detail"><span className={`method-label method-${selectedRequestRecord.method?.toLowerCase()}`}>{selectedRequestRecord.method}</span><code>{selectedRequestRecord.url}</code></div>}
          {!requests.length && <div className="test-no-requests"><EmptyState icon={Search} title="No saved requests" description="Save an API request before creating an automated test run." action={<Link className="button button-secondary button-sm" to="/collections">Open saved requests</Link>} /></div>}
        </div>
        <div className="test-assertion-heading"><div><h3>Assertions <span className="count-pill">{assertions.length}</span></h3><p>Select an assertion, fill its expected value, then run the saved request.</p></div><Button type="button" variant="secondary" size="sm" disabled={running || assertions.length >= 100} onClick={() => setAssertions((current) => [...current, newAssertion()])}><Plus size={14} /> Add assertion</Button></div>
        <div className="test-assertion-list">{assertions.map((assertion, index) => <div className="test-assertion-row" key={assertion.id}><span className="test-assertion-number">{index + 1}</span><label className="select-wrap test-assertion-type"><select aria-label={`Assertion ${index + 1} type`} disabled={running} value={assertion.type} onChange={(event) => updateAssertion(assertion.id, { type: event.target.value })}>{ASSERTION_OPTIONS.map((option) => <option key={option.type} value={option.type}>{option.label}</option>)}</select><ChevronDown size={13} /></label>
            {assertion.type === "STATUS_CODE" && <Input aria-label="Expected HTTP status" type="number" min="100" max="599" value={assertion.expected} disabled={running} onChange={(event) => updateAssertion(assertion.id, { expected: event.target.value })} placeholder="200" />}
            {assertion.type === "RESPONSE_TIME" && <Input aria-label="Maximum response time in milliseconds" type="number" min="0" max="30000" step="any" value={assertion.expected} disabled={running} onChange={(event) => updateAssertion(assertion.id, { expected: event.target.value })} placeholder="1000 ms" />}
            {assertion.type === "RESPONSE_SIZE" && <Input aria-label="Maximum response size in bytes" type="number" min="0" max="5242880" step="any" value={assertion.expected} disabled={running} onChange={(event) => updateAssertion(assertion.id, { expected: event.target.value })} placeholder="5242880 bytes" />}
            {assertion.type === "RESPONSE_BODY_CONTAINS" && <div className="test-assertion-fields"><Input aria-label="Expected body text" value={assertion.expected} disabled={running} onChange={(event) => updateAssertion(assertion.id, { expected: event.target.value })} placeholder="Expected text" /><Input aria-label="Optional JSON path" value={assertion.path} disabled={running} onChange={(event) => updateAssertion(assertion.id, { path: event.target.value })} placeholder="Optional JSON path, e.g. data.name" /></div>}
            {assertion.type === "RESPONSE_BODY_EXISTS" && <Input aria-label="JSON path expected to exist" value={assertion.path} disabled={running} onChange={(event) => updateAssertion(assertion.id, { path: event.target.value })} placeholder="JSON path, e.g. data.id" />}
            {assertion.type === "RESPONSE_BODY_EQUALS" && <div className="test-assertion-fields"><Input aria-label="JSON field path" value={assertion.path} disabled={running} onChange={(event) => updateAssertion(assertion.id, { path: event.target.value })} placeholder="JSON path, e.g. data.active" /><Input aria-label="Expected JSON value" value={assertion.expectedJson} disabled={running} onChange={(event) => updateAssertion(assertion.id, { expectedJson: event.target.value })} placeholder={'Expected JSON, e.g. "ready"'} /></div>}
            {assertion.type === "RESPONSE_HEADER_EXISTS" && <Input aria-label="Header name expected to exist" value={assertion.header} disabled={running} onChange={(event) => updateAssertion(assertion.id, { header: event.target.value })} placeholder="Header name, e.g. content-type" />}
            {assertion.type === "RESPONSE_HEADER_EQUALS" && <div className="test-assertion-fields"><Input aria-label="Response header name" value={assertion.header} disabled={running} onChange={(event) => updateAssertion(assertion.id, { header: event.target.value })} placeholder="Header name" /><Input aria-label="Expected response header value" value={assertion.expected} disabled={running} onChange={(event) => updateAssertion(assertion.id, { expected: event.target.value })} placeholder="Expected value" /></div>}
            <button type="button" className="icon-button tiny test-remove-assertion" aria-label={`Remove assertion ${index + 1}`} disabled={running} onClick={() => setAssertions((current) => current.filter((item) => item.id !== assertion.id))}><Trash2 size={14} /></button>
          </div>)}</div>
        <div className="test-runner-footer"><span><ShieldCheckIcon /> No user code is executed; assertion types are fixed and server-validated.</span><Button type="submit" disabled={running}>{running ? <><LoaderCircle size={15} className="test-spin" /> Running test</> : <><FlaskConical size={15} /> Run test</>}</Button></div>
      </form>}
      {runError && <div className="test-error-banner test-run-error" role="alert"><AlertTriangle size={15} />{runError}</div>}
    </section>

    {currentResult && <section className="panel test-result-detail"><div className="panel-head"><div><h2>Test result</h2><p>{formattedDate(currentResult.executedAt)}{currentResult.responseTime !== null && currentResult.responseTime !== undefined ? ` · ${currentResult.responseTime} ms` : ""}</p></div><StatusBadge tone={currentResult.status}>{currentResult.status}</StatusBadge></div>
      <div className="test-result-summary"><div><small>Overall status</small><strong>{currentResult.status}</strong></div><div><small>Total assertions</small><strong>{currentResult.summary?.total ?? 0}</strong></div><div><small>Passed</small><strong className="test-pass-text">{currentResult.summary?.passed ?? 0}</strong></div><div><small>Failed</small><strong className="test-fail-text">{currentResult.summary?.failed ?? 0}</strong></div><div><small>HTTP status</small><strong>{currentResult.responseStatus ?? "—"}</strong></div></div>
      {currentResult.executionError && <div className="test-execution-error"><AlertTriangle size={15} /><span><strong>{currentResult.executionError.code}</strong>{currentResult.executionError.message}</span></div>}
      {currentResult.assertions?.length > 0 ? <div className="test-result-assertions">{currentResult.assertions.map((item, index) => <article className={`test-result-assertion ${item.passed ? "assertion-passed" : "assertion-failed"}`} key={`${item.type}-${index}`}><span className="test-result-icon">{item.passed ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />}</span><div className="test-result-assertion-copy"><div className="test-result-assertion-title"><strong>{ASSERTION_OPTIONS.find(({ type }) => type === item.type)?.label || item.type}</strong><StatusBadge tone={item.passed ? "passed" : "failed"}>{item.passed ? "Passed" : "Failed"}</StatusBadge></div><p>{item.message}</p><div className="test-expected-actual"><span><small>Expected</small><code>{valueText(item.expected)}</code></span><span><small>Actual</small><code>{valueText(item.actual)}</code></span></div></div></article>)}</div> : !currentResult.executionError && <div className="test-no-assertions">No assertion results were returned.</div>}
    </section>}

    <section className="panel"><div className="panel-head list-head"><div><h2>Recent test results <span className="count-pill">{initialLoading ? "…" : resultRows.length}</span></h2><p>Persisted results for your account</p></div><div className="list-tools"><label className="inline-search small"><Search size={14} /><Input placeholder="Search saved requests..." value={query} onChange={(event) => setQuery(event.target.value)} /></label><label className="filter-select"><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter test results"><option>All results</option><option>Passed</option><option>Failed</option><option>Errors</option></select><ChevronDown size={13} /></label></div></div>
      {initialLoading ? <div className="test-loading"><LoadingState label="Loading saved test results" /></div> : <DataTable columns={columns} rows={resultRows} empty={<EmptyState icon={Clock3} title={results.length ? "No results match" : "No test results yet"} description={results.length ? "Change the search or result filter." : "Run assertions against a saved API request to create a real test result."} />} />}
      <div className="table-footnote">{initialLoading ? "" : `Showing ${resultRows.length} of ${results.length} loaded results.`}</div>
    </section>
  </div>;
}

function ShieldCheckIcon() { return <CheckCircle2 size={14} />; }
