import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Clock3, Gauge, ShieldCheck } from "lucide-react";
import ChartCard from "../components/ChartCard";
import StatCard from "../components/StatCard";
import { Button, EmptyState, LoadingState, PageHeader } from "../components/ui";
import { PerformanceChart, QualityGauge, StatusDistribution, SuccessChart } from "../components/charts";
import { getAnalyticsData } from "../services/dashboard";
import { ANALYTICS_RANGES, analyticsDateRange, buildAnalyticsActivity } from "../utils/analytics";

const errorText = (error) => error.userMessage || error.response?.data?.message || "Analytics could not be loaded. Please try again.";
const number = (value) => value == null ? "—" : new Intl.NumberFormat().format(value);

export default function AnalyticsPage() {
  const [rangeLabel, setRangeLabel] = useState("Last 7 days");
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const range = useMemo(() => analyticsDateRange(rangeLabel), [rangeLabel]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setAnalytics(null);
    try { setAnalytics(await getAnalyticsData(range)); }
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

  const execution = analytics?.execution;
  const quality = analytics?.quality;
  const executionActivity = useMemo(() => buildAnalyticsActivity(execution?.activity, rangeLabel, range), [execution, rangeLabel, range]);
  const qualityActivity = useMemo(() => buildAnalyticsActivity(quality?.activity, rangeLabel, range), [quality, rangeLabel, range]);

  return <div className="page-stack">
    <PageHeader eyebrow="API QUALITY" title="Analytics" description="Understand performance, reliability, and response quality across your APIs."
      actions={<label className="filter-select"><select value={rangeLabel} onChange={(event) => setRangeLabel(event.target.value)} aria-label="Analytics date range">{Object.keys(ANALYTICS_RANGES).map((item) => <option key={item}>{item}</option>)}</select></label>} />
    {error && <div className="dashboard-error" role="alert"><AlertTriangle size={15} />{error}<Button size="sm" variant="secondary" onClick={refresh}>Retry</Button></div>}
    {loading && !analytics && <LoadingState label="Loading analytics" />}
    <div className="stat-grid">
      <StatCard label="API executions" value={loading && !analytics ? "…" : number(execution?.totalExecutions)} change={null} icon={Activity} color="blue" note={rangeLabel} />
      <StatCard label="Success rate" value={execution?.successRate == null ? "—" : `${execution.successRate}%`} change={null} icon={ShieldCheck} color="green" note="Recorded request executions" />
      <StatCard label="Average response time" value={execution?.averageResponseTime == null ? "—" : `${number(execution.averageResponseTime)} ms`} change={null} icon={Clock3} color="purple" note="HTTP responses with timing data" />
      <StatCard label="Average quality score" value={quality?.averageScore == null ? "—" : `${quality.averageScore}/100`} change={null} icon={Gauge} color="blue" note={`${number(quality?.scoredAnalyses)} analyzed runs`} />
    </div>
    <div className="dashboard-grid">
      <ChartCard title="Response time trend" subtitle={`Daily average · ${rangeLabel.toLowerCase()}`}>
        {loading && !analytics ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Trend unavailable" description="Analytics data could not be retrieved." /> : execution?.averageResponseTime == null ? <EmptyState icon={Clock3} title="No response-time data" description="Recorded HTTP responses with timing data will appear here." /> : <PerformanceChart data={executionActivity} dataKey="averageResponseTime" />}
      </ChartCard>
      <ChartCard title="Success and failed executions" subtitle={`Recorded API requests · ${rangeLabel.toLowerCase()}`}>
        {loading && !analytics ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Trend unavailable" description="Analytics data could not be retrieved." /> : !execution?.totalExecutions ? <EmptyState icon={Activity} title="No API executions" description="Recorded API requests will appear here." /> : <SuccessChart data={executionActivity.map((item) => ({ ...item, success: item.successful }))} />}
      </ChartCard>
    </div>
    <div className="dashboard-grid dashboard-grid-equal">
      <ChartCard title="Response status distribution" subtitle="Recorded API response status families">
        {loading && !analytics ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Status data unavailable" description="Analytics data could not be retrieved." /> : !execution?.statusDistribution?.length ? <EmptyState icon={Activity} title="No response data" description="Status distribution appears after API executions." /> : <StatusDistribution data={execution.statusDistribution} countMode />}
      </ChartCard>
      <ChartCard title="Quality score trend" subtitle={`Daily average for analyzed runs · ${rangeLabel.toLowerCase()}`}>
        {loading && !analytics ? <LoadingState /> : error ? <EmptyState icon={AlertTriangle} title="Quality data unavailable" description="Analytics data could not be retrieved." /> : !quality?.scoredAnalyses ? <EmptyState icon={Gauge} title="No analyzed runs" description="Quality scores appear after you analyze recorded executions." /> : <><QualityGauge score={Math.round(quality.averageScore)} /><p className="chart-caption">Based on {number(quality.scoredAnalyses)} analyzed runs in this period.</p><PerformanceChart data={qualityActivity} dataKey="averageScore" /></>}
      </ChartCard>
    </div>
  </div>;
}
