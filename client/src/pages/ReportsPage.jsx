import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDownToLine, CalendarDays, FileText, ShieldCheck } from "lucide-react";
import { Button, EmptyState, LoadingState, PageHeader } from "../components/ui";
import { getAnalyticsData } from "../services/dashboard";
import { analyticsDateRange } from "../utils/analytics";
import { buildReportCsv, buildReportPdf } from "../utils/reportExports";

const periods = ["Last 7 days", "Last 30 days", "Last 90 days"];
const errorText = (error) => error.userMessage || error.response?.data?.message || "Report data could not be loaded. Please try again.";
const formatted = (value) => value == null ? "—" : new Intl.NumberFormat().format(value);

function downloadFile(contents, type, extension, period) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `apisentinel-report-${period.toLowerCase().replaceAll(" ", "-")}.${extension}`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [period, setPeriod] = useState("Last 7 days");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const range = useMemo(() => analyticsDateRange(period), [period]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setReport(null);
    try { setReport(await getAnalyticsData(range)); }
    catch (failure) { setError(errorText(failure)); }
    finally { setLoading(false); }
  }, [range]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onChange = () => refresh();
    window.addEventListener("apisentinel:dashboard-data-changed", onChange);
    window.addEventListener("focus", onChange);
    return () => {
      window.removeEventListener("apisentinel:dashboard-data-changed", onChange);
      window.removeEventListener("focus", onChange);
    };
  }, [refresh]);

  const hasData = Boolean(report && (report.execution.totalExecutions || report.quality.scoredAnalyses));
  const exportCsv = () => downloadFile(buildReportCsv(report, period), "text/csv;charset=utf-8", "csv", period);
  const exportPdf = () => downloadFile(buildReportPdf(report, period), "application/pdf", "pdf", period);

  return <div className="page-stack">
    <PageHeader eyebrow="WORKSPACE INSIGHTS" title="Reports" description="Summarize request quality and share a snapshot with your team."
      actions={<label className="filter-select"><CalendarDays size={14} /><select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Report date range">{periods.map((item) => <option key={item}>{item}</option>)}</select></label>} />
    {error && <div className="dashboard-error" role="alert"><AlertTriangle size={15} />{error}<Button size="sm" variant="secondary" onClick={refresh}>Retry</Button></div>}
    {loading && !report && <LoadingState label="Loading report data" />}
    {report && !hasData && <section className="panel"><EmptyState icon={FileText} title="No report data for this period" description="Recorded API executions and analyzed quality scores will appear here." /></section>}
    {report && hasData && <section className="report-hero panel"><div className="report-glow" /><div className="report-copy"><span className="section-kicker">QUALITY AND EXECUTION SUMMARY</span><h2>Your API workspace at a glance</h2><p>Real activity for {period.toLowerCase()}, aggregated from your account records.</p><div className="report-highlights"><div><small>API executions</small><strong>{formatted(report.execution.totalExecutions)}</strong></div><div><small>Success rate</small><strong>{report.execution.successRate == null ? "—" : `${report.execution.successRate}%`}</strong></div><div><small>Average latency</small><strong>{report.execution.averageResponseTime == null ? "—" : `${formatted(report.execution.averageResponseTime)} ms`}</strong></div><div><small>Analyzed runs</small><strong>{formatted(report.quality.scoredAnalyses)}</strong></div><div><small>Average quality</small><strong>{report.quality.averageScore == null ? "—" : `${report.quality.averageScore}/100`}</strong></div></div></div><div className="report-emblem"><FileText size={38} /></div></section>}
    <div className="section-title-row"><div><h2>Export report</h2><p>Download aggregate data for {period.toLowerCase()}.</p></div></div>
    <div className="export-grid"><article className="panel export-card"><span className="export-icon csv">CSV</span><div><h3>CSV spreadsheet</h3><p>Period totals, daily aggregates, and response status counts. No per-record row limit.</p></div><Button variant="secondary" disabled={loading || !report} onClick={exportCsv}><ArrowDownToLine size={15} /> Export CSV</Button><span className="disabled-note"><ShieldCheck size={13} /> Aggregate data only; no tokens, headers, bodies, or query values.</span></article><article className="panel export-card"><span className="export-icon pdf">PDF</span><div><h3>PDF summary</h3><p>A printable summary with period totals, daily trends, and status distribution.</p></div><Button variant="secondary" disabled={loading || !report} onClick={exportPdf}><ArrowDownToLine size={15} /> Export PDF</Button><span className="disabled-note"><ShieldCheck size={13} /> Contains aggregate metrics only; excludes request details and secrets.</span></article></div>
  </div>;
}
