import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleHelp, Clock3, Gauge, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button, EmptyState, Input, PageHeader } from "../components/ui";
import { analyzeQuality } from "../services/quality";

const labels = { statusReliability: "Status reliability", performance: "Performance", responseSize: "Response size", responseHeaders: "Response headers", automatedTests: "Automated tests", securityIndicators: "Security indicators" };
const humanError = (error) => error?.response?.data?.message || error?.response?.data?.error?.message || error.userMessage || error.message || "Analysis could not be loaded.";

export default function QualityPage() {
  const location = useLocation();
  const [historyId, setHistoryId] = useState(location.state?.historyId || "");
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (location.state?.historyId) setHistoryId(location.state.historyId);
  }, [location.key]);

  async function submit(event) {
    event.preventDefault(); setError(""); setAnalysis(null);
    if (!historyId.trim()) { setError("Select or enter an execution history ID to analyze a real run."); return; }
    setLoading(true);
    try { setAnalysis(await analyzeQuality(historyId.trim())); }
    catch (failure) { setError(humanError(failure)); }
    finally { setLoading(false); }
  }

  return <div className="page-stack quality-page">
    <PageHeader eyebrow="API QUALITY" title="Quality analysis" description="Explainable quality scoring grounded in an owned API execution result." />
    <section className="panel quality-connect"><div><h2>Analyze a recorded execution</h2><p>Choose a real run from the API Tester or enter its execution history ID. Your authenticated session is used.</p></div><form onSubmit={submit}><Input aria-label="Execution history ID" placeholder="Execution history ID" value={historyId} onChange={(event) => setHistoryId(event.target.value)} /><Button type="submit" disabled={loading || !historyId.trim()}>{loading ? <><LoaderCircle size={15} className="quality-spin" /> Analyzing</> : <><Sparkles size={15} /> Analyze run</>}</Button></form>{error && <p className="quality-error" role="alert"><AlertTriangle size={15} />{error}</p>}</section>
    {loading ? <section className="panel empty-panel"><EmptyState icon={LoaderCircle} title="Analyzing execution" description="The rule-based quality engine is evaluating available metrics." /></section> : !analysis ? <section className="panel empty-panel"><EmptyState icon={Gauge} title="No analysis selected" description="Run an API request, then choose Analyze quality to see its recorded metrics and findings." /></section> : <>
      <section className="quality-hero panel"><div className="quality-score-ring" style={{ "--score": `${analysis.score ?? 0}%` }}><div><strong>{analysis.score ?? "—"}</strong><span>/ 100</span></div></div><div className="quality-score-copy"><span className="eyebrow">OVERALL QUALITY SCORE · STORED ANALYSIS</span><h2>{analysis.rating}</h2><p>{analysis.calculation}</p><div className="quality-score-meta"><span><ShieldCheck size={14} /> {analysis.availableWeight} weight points available</span><span><CircleHelp size={14} /> Rule-based indicators, not a complete security audit</span></div></div></section>
      <section><div className="quality-section-title"><div><span className="eyebrow">SCORING BREAKDOWN</span><h2>Analysis dimensions</h2></div><span>Configured weights · unavailable metrics excluded</span></div><div className="quality-dimensions">{Object.entries(analysis.dimensions || {}).map(([key, item]) => <article className="panel quality-dimension" key={key}><div className="quality-dimension-top"><span>{labels[key] || key}</span><span>{item.weight}% weight</span></div><div className="quality-dimension-score">{item.available ? `${item.score}/100` : "Unavailable"}</div><div className="quality-meter"><i style={{ width: item.available ? `${item.score}%` : "0%" }} /></div><p>{item.explanation}</p></article>)}</div></section>
      <div className="quality-bottom-grid"><section className="panel quality-list"><div className="panel-head"><div><h2>Findings</h2><p>Evidence observed in this analysis</p></div><AlertTriangle size={17} /></div>{analysis.findings?.length ? analysis.findings.map((item, index) => <div className="quality-item" key={`${item.code}-${index}`}><span className={`quality-severity severity-${item.severity}`}><AlertTriangle size={14} />{item.severity}</span><div><strong>{item.title}</strong><p>{item.description}</p><small>{labels[item.dimension] || item.dimension}</small></div></div>) : <div className="quality-empty"><CheckCircle2 size={17} />No findings in available checks.</div>}</section><section className="panel quality-list"><div className="panel-head"><div><h2>Recommendations</h2><p>Actions linked to observed findings</p></div><ArrowRight size={17} /></div>{analysis.recommendations?.length ? analysis.recommendations.map((item, index) => <div className="quality-item" key={`${item.title}-${index}`}><span className="quality-action-icon"><Gauge size={15} /></span><div><strong>{item.title}</strong><p>{item.description}</p><small>Why: {item.reason}</small><p className="quality-action-text"><b>Suggested action:</b> {item.action}</p></div></div>) : <div className="quality-empty">No recommendations from the available checks.</div>}</section></div>
      <div className="quality-footnote"><Clock3 size={14} /> The deterministic rule engine uses recorded execution metrics. No response body or credential values are stored in this analysis. {analysis.analyzedAt ? `Analyzed ${new Date(analysis.analyzedAt).toLocaleString()}.` : ""}</div>
    </>}
  </div>;
}
