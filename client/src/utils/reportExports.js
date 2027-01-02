function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function csvRow(values) {
  return values.map(csvCell).join(",");
}

export function buildReportCsv(report, period) {
  const rows = [
    ["APISentinel report", period],
    ["Metric", "Value"],
    ["API executions", report.execution.totalExecutions],
    ["Successful executions", report.execution.successfulExecutions],
    ["HTTP failures", report.execution.failedExecutions],
    ["Execution errors", report.execution.errorExecutions],
    ["Success rate (%)", report.execution.successRate],
    ["Average response time (ms)", report.execution.averageResponseTime],
    ["Analyzed runs", report.quality.scoredAnalyses],
    ["Average quality score", report.quality.averageScore],
    [],
    ["Daily trend", "Executions", "Successful", "Failed", "Average response time (ms)", "Average quality score"],
    ...report.execution.activity.map((item) => [item.date, item.executions, item.successful, item.failed, item.averageResponseTime, report.quality.activity.find((quality) => quality.date === item.date)?.averageScore ?? ""]),
    [],
    ["Response status", "Count"],
    ...report.execution.statusDistribution.map((item) => [item.name, item.value]),
    ["CSV contains aggregate data for the selected period. No per-record row limit applies."],
  ];
  return `\uFEFF${rows.map(csvRow).join("\r\n")}`;
}

function pdfText(value) {
  return String(value ?? "—").replace(/[^\x20-\x7E]/g, "?").replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function makePageContent(lines) {
  return ["BT", "/F1 11 Tf", "48 750 Td", ...lines.flatMap((line, index) => [index ? "0 -16 Td" : "", `(${pdfText(line)}) Tj`]).filter(Boolean), "ET"].join("\n");
}

export function buildReportPdf(report, period) {
  const lines = [
    "APISentinel report",
    `Period: ${period}`,
    "",
    `API executions: ${report.execution.totalExecutions}`,
    `Successful executions: ${report.execution.successfulExecutions}`,
    `HTTP failures: ${report.execution.failedExecutions}`,
    `Execution errors: ${report.execution.errorExecutions}`,
    `Success rate: ${report.execution.successRate == null ? "No data" : `${report.execution.successRate}%`}`,
    `Average response time: ${report.execution.averageResponseTime == null ? "No data" : `${report.execution.averageResponseTime} ms`}`,
    `Analyzed runs: ${report.quality.scoredAnalyses}`,
    `Average quality score: ${report.quality.averageScore == null ? "No data" : `${report.quality.averageScore}/100`}`,
    "",
    "Daily aggregates",
    "Date | Runs | Passed | Failed | Avg ms | Avg quality",
    ...report.execution.activity.map((item) => {
      const quality = report.quality.activity.find((entry) => entry.date === item.date)?.averageScore;
      return `${item.date} | ${item.executions} | ${item.successful} | ${item.failed} | ${item.averageResponseTime ?? "—"} | ${quality ?? "—"}`;
    }),
    "",
    "Response status distribution",
    ...report.execution.statusDistribution.map((item) => `${item.name}: ${item.value}`),
  ];
  const pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / 42)) }, (_item, index) => lines.slice(index * 42, (index + 1) * 42));
  const objects = [];
  const pageIds = pages.map((_page, index) => 3 + index * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  pages.forEach((page, index) => {
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    const content = makePageContent(page);
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  const fontId = 3 + pages.length * 2;
  objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = new TextEncoder().encode(pdf).length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}
