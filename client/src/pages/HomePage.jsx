import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Clock3, FlaskConical, Gauge, Plus, Send, ShieldCheck, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ChartCard from "../components/ChartCard";
import DataTable from "../components/DataTable";
import StatCard from "../components/StatCard";
import StatusBadge from "../components/StatusBadge";
import { Button, EmptyState, LoadingState } from "../components/ui";
import { PerformanceChart, StatusDistribution, SuccessChart } from "../components/charts";
import { getDashboardData } from "../services/dashboard";
import { useAuth } from "../context/AuthContext";

const methodColors = { GET: "get", POST: "post", PUT: "put", PATCH: "patch", DELETE: "delete" };
const ranges = { "Last 7 days": 7, "Last 30 days": 30, "Last 90 days": 90, "All time": null };
const errorText = (error) => error.userMessage || error.response?.data?.message || "Dashboard data could not be loaded. Please try again.";
const number = (value) => value == null ? "—" : new Intl.NumberFormat().format(value);

function selectedRange(label) {
  const days = ranges[label];
  if (!days) return {};
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { startDate: start.toISOString(), endDate: today.toISOString() };
}

function rangeTimeline(label, range) {
  if (!ranges[label]) return null;
  const days = ranges[label];
  const start = new Date(range.startDate);
  return Array.from({ length: days }, (_item, index) => {
    const day = new Date(start);
    day.setUTCDate(day.getUTCDate() + index);
    return day.toISOString().slice(0, 10);
  });
}

function chartRows(records, label, range, keys) {
  const byDate = new Map(records.map((item) => [item.date, item]));
  const dates = rangeTimeline(label, range) || records.map((item) => item.date);
  return dates.map((date) => {
    const item = byDate.get(date) || {};
    const time = label === "All time" ? date : date.slice(5);
    return { ...Object.fromEntries(keys.map((key) => [key, item[key] ?? (key === "averageResponseTime" || key === "averageScore" ? null : 0)])), date, time };
  });
}

function recentDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

const activityColumns = [
  { key: "method", label: "Method", render: (method) => <span className={`method-label ${methodColors[method] || ""}`}>{method || "—"}</span> },
  { key: "url", label: "Endpoint", render: (url) => <code className="endpoint-code" title={url}>{url || "Unknown endpoint"}</code> },
  { key: "responseStatus", label: "Status", render: (status, row) => <StatusBadge tone={row.status === "success" ? "passed" : "failed"}>{status ? `HTTP ${status}` : row.status === "error" ? "Error" : "No response"}</StatusBadge> },
  { key: "responseTime", label: "Response time", render: (value) => value == null ? "—" : `${value} ms` },
  { key: "executedAt", label: "Executed", render: recentDate },
];

export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [rangeLabel, setRangeLabel] = useState("Last 7 days");
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const today = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase();
  const range = useMemo(() => selectedRange(rangeLabel), [rangeLabel]);

  const refresh = useCallback(async () => {
    setLoading(true); setError(""); setDashboard(null);
    try { setDashboard(await getDashboardData(range)); }
    catch (failure) { setError(errorText(failure)); }
    finally { setLoading(false); }
  }, [range]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onChange = () => refresh();
    window.addEventListener("apisentinel:dashboard-data-changed", onChange);
    window.addEventListener("focus", onChange);
    return () => { window.removeEventListener("apisentinel:dashboard-data-changed", onChange); window.removeEventListener("focus", onChange); };
  }, [refresh]);

  const execution = dashboard?.execution;
  const tests = dashboard?.tests;
  const quality = dashboard?.quality;
  const activity = useMemo(() => chartRows(execution?.activity || [], rangeLabel, range, ["executions", "successful", "failed", "averageResponseTime"]), [execution, rangeLabel, range]);
  const testActivity = useMemo(() => chartRows(tests?.activity || [], rangeLabel, range, ["passed", "failed"]).map((item) => ({ ...item, success: item.passed })), [tests, rangeLabel, range]);
  const qualityActivity = useMemo(() => chartRows(quality?.activity || [], rangeLabel, range, ["averageScore"]), [quality, rangeLabel, range]);
  const rangeDescription = rangeLabel.toLowerCase();

  return <div className="page-stack">
    <div className="welcome-row"><div><div className="eyebrow">{today}</div><h2>Good afternoon, {user?.name?.trim().split(/\s+/)[0] || "there"} <span className="wave">✦</span></h2><p>Here’s what’s happening across your API workspace {rangeDescription}.</p></div><div className="dashboard-controls"><label className="filter-select"><select value={rangeLabel} onChange={(event) => setRangeLabel(event.target.value)} aria-label="Dashboard date range">{Object.keys(ranges).map((item) => <option key={item}>{item}</option>)}</select></label><Button onClick={() => navigate("/tester")}><Plus size={16} /> New request</Button></div></div>
    {error && <div className="dashboard-error" role="alert"><AlertTriangle size={15} />{error}<Button size="sm" variant="secondary" onClick={refresh}>Retry</Button></div>}
    {loading && !dashboard && <LoadingState label="Loading your dashboard" />}
    <div className="stat-grid">
      <StatCard label="Total API executions" value={loading && !dashboard ? "…" : number(execution?.totalExecutions)} change={null} icon={Activity} color="blue" note={execution?.totalExecutions ? rangeLabel : "No recorded executions"} />
      <StatCard label="Successful executions" value={loading && !dashboard ? "…" : number(execution?.successfulExecutions)} change={null} icon={ShieldCheck} color="green" note={execution?.successRate == null ? "No response records" : `${execution.successRate}% success rate`} />
      <StatCard label="Failed executions" value={loading && !dashboard ? "…" : number((execution?.failedExecutions || 0) + (execution?.errorExecutions || 0))} change={null} icon={Zap} color="rose" note={`${number(execution?.failedExecutions)} HTTP failures · ${number(execution?.errorExecutions)} execution errors`} />
      <StatCard label="API success rate" value={execution?.successRate == null ? "—" : `${execution.successRate}%`} change={null} icon={CheckCircle2} color="green" note="Successful / all executions" />
      <StatCard label="Avg. response time" value={execution?.averageResponseTime == null ? "—" : `${execution.averageResponseTime} ms`} change={null} icon={Clock3} color="purple" note="Recorded HTTP responses" />
      <StatCard label="Automated tests" value={number(tests?.totalTests)} change={null} icon={FlaskConical} color="blue" note={`${number(tests?.errorTests)} execution errors`} />
      <StatCard label="Passed tests" value={number(tests?.passedTests)} change={null} icon={ShieldCheck} color="green" note="Persisted test results" />
      <StatCard label="Failed tests" value={number(tests?.failedTests)} change={null} icon={AlertTriangle} color="rose" note="Failed or errored test runs" />
      <StatCard label="Avg. quality score" value={quality?.averageScore == null ? "—" : `${quality.averageScore}/100`} change={null} icon={Gauge} color="purple" note={`${number(quality?.scoredAnalyses)} scored analyses`} />
    </div>
    <div className="dashboard-grid dashboard-grid-wide"><ChartCard title="API request activity" subtitle={`Actual executions · ${rangeDescription}`} action={<span className="chart-legend"><i /> Requests</span>}>{loading && !dashboard ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Activity unavailable" description="Dashboard data could not be retrieved." /> : execution?.totalExecutions ? <PerformanceChart data={activity} dataKey="executions" /> : <EmptyState icon={Activity} title="No API executions" description="Recorded API requests will appear in this chart." />}</ChartCard><ChartCard title="Response status" subtitle="Actual HTTP response families">{loading && !dashboard ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Status data unavailable" description="Dashboard data could not be retrieved." /> : execution?.totalExecutions ? <StatusDistribution data={execution.statusDistribution || []} countMode /> : <EmptyState icon={Activity} title="No response data" description="Status distribution appears after API executions." />}</ChartCard></div>
    <div className="dashboard-grid dashboard-grid-equal"><ChartCard title="Successful vs. failed" subtitle={`API execution outcomes · ${rangeDescription}`} action={<span className="chart-legend duo"><i /> Success <i className="rose-dot" /> Failed</span>}>{loading && !dashboard ? <LoadingState /> : execution?.totalExecutions ? <SuccessChart data={activity.map((item) => ({ ...item, success: item.successful, failed: item.failed }))} /> : <EmptyState icon={Activity} title="No execution outcomes" description="Execution outcomes appear after API requests are recorded." />}</ChartCard><section className="panel quick-panel"><div className="panel-head"><div><h2>Quick actions</h2><p>Jump into your workflow</p></div><span className="quick-icon"><Zap size={16} /></span></div><div className="quick-actions"><Link to="/tester"><span className="action-icon blue-bg"><Send size={17} /></span><span><strong>Create API request</strong><small>Test an endpoint</small></span><ArrowRight size={16} /></Link><Link to="/collections"><span className="action-icon purple-bg"><Plus size={17} /></span><span><strong>Create collection</strong><small>Organize your requests</small></span><ArrowRight size={16} /></Link><Link to="/tests"><span className="action-icon green-bg"><ShieldCheck size={17} /></span><span><strong>Run tests</strong><small>Validate your APIs</small></span><ArrowRight size={16} /></Link></div></section></div>
    <div className="dashboard-grid dashboard-grid-equal"><ChartCard title="API response-time trend" subtitle={`Daily average response time · ${rangeDescription}`}>{loading && !dashboard ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Response-time data unavailable" description="Dashboard data could not be retrieved." /> : execution?.activity?.some((item) => item.averageResponseTime != null) ? <PerformanceChart data={activity} dataKey="averageResponseTime" /> : <EmptyState icon={Clock3} title="No response-time data" description="Response-time trends require recorded HTTP responses." />}</ChartCard><ChartCard title="Automated test results" subtitle={`Passed and failed runs · ${rangeDescription}`} action={<span className="chart-legend duo"><i /> Passed <i className="rose-dot" /> Failed</span>}>{loading && !dashboard ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Test data unavailable" description="Dashboard data could not be retrieved." /> : tests?.totalTests ? <SuccessChart data={testActivity} /> : <EmptyState icon={FlaskConical} title="No automated tests" description="Run an automated test to populate this chart." />}</ChartCard></div>
    <ChartCard title="API quality score trend" subtitle={`Daily average of saved quality analyses · ${rangeDescription}`} action={<span className="chart-legend"><i /> Score / 100</span>}>{loading && !dashboard ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Quality data unavailable" description="Dashboard data could not be retrieved." /> : quality?.scoredAnalyses ? <PerformanceChart data={qualityActivity} dataKey="averageScore" /> : <EmptyState icon={Gauge} title="No quality analyses" description="Analyze a recorded execution to see quality scores here." />}</ChartCard>
    <section className="panel activity-panel"><div className="panel-head"><div><h2>Recent API activity</h2><p>Latest recorded executions for {rangeDescription}</p></div><Link className="subtle-link" to="/history">View history <ArrowRight size={14} /></Link></div>{loading && !dashboard ? <LoadingState label="Loading recent activity" /> : error ? <EmptyState icon={AlertTriangle} title="Recent activity unavailable" description="Dashboard data could not be retrieved." /> : <DataTable columns={activityColumns} rows={dashboard?.recent || []} empty={<EmptyState icon={Clock3} title="No recent API activity" description="Your recorded API executions will appear here." />} />}</section>
  </div>;
}
