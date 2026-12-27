import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { fill: "#737f96", fontSize: 11 };
const tooltipStyle = { background: "#111827", border: "1px solid #29354b", borderRadius: 10, color: "#e6edf7", fontSize: 12 };

export function PerformanceChart({ data, dataKey = "requests" }) {
  return <div className="chart-plot"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}><defs><linearGradient id="requestsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7187ff" stopOpacity={0.28} /><stop offset="100%" stopColor="#7187ff" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#202a3a" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="time" tick={axis} axisLine={false} tickLine={false} /><YAxis tick={axis} axisLine={false} tickLine={false} /><Tooltip contentStyle={tooltipStyle} /><Area type="monotone" dataKey={dataKey} stroke="#8295ff" strokeWidth={2.5} fill="url(#requestsFill)" /></AreaChart></ResponsiveContainer></div>;
}

export function SuccessChart({ data }) {
  return <div className="chart-plot"><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}><CartesianGrid stroke="#202a3a" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="time" tick={axis} axisLine={false} tickLine={false} /><YAxis tick={axis} axisLine={false} tickLine={false} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="success" fill="#44d3a3" radius={[4, 4, 0, 0]} /><Bar dataKey="failed" fill="#fb7185" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>;
}

export function StatusDistribution({ data, countMode = false }) {
  const colors = ["#7187ff", "#44d3a3", "#a78bfa", "#f6ad55", "#fb7185"];
  const total = data.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);
  return <div className="distribution-wrap"><div className="distribution-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={78} paddingAngle={4} stroke="none">{data.map((entry, index) => <Cell key={entry.name} fill={colors[index % colors.length]} />)}</Pie><Tooltip contentStyle={tooltipStyle} /></PieChart></ResponsiveContainer><div className="donut-center"><strong>{countMode ? total.toLocaleString() : "2.4k"}</strong><span>{countMode ? "responses" : "responses"}</span></div></div><div className="legend-list">{data.map((entry, index) => <div className="legend-item" key={entry.name}><span className="legend-key"><i style={{ background: colors[index % colors.length] }} />{entry.name}</span><strong>{countMode ? entry.value : `${entry.value}%`}</strong></div>)}</div></div>;
}

export function QualityGauge({ score = 96 }) {
  return <div className="quality-gauge"><div className="gauge-track"><div className="gauge-value" style={{ "--score": `${score}%` }} /></div><strong>{score}</strong><span>/ 100</span><small>Quality score</small></div>;
}
