import test from "node:test";
import assert from "node:assert/strict";
import { buildReportCsv, buildReportPdf } from "../src/utils/reportExports.js";

function report() {
  return {
    execution: {
      totalExecutions: 3,
      successfulExecutions: 2,
      failedExecutions: 1,
      errorExecutions: 0,
      successRate: 66.67,
      averageResponseTime: 120,
      activity: [{ date: "2025-03-02", executions: 3, successful: 2, failed: 1, averageResponseTime: 120 }],
      statusDistribution: [{ name: "2xx", value: 2 }, { name: "=HYPERLINK(\"bad\")", value: 1, token: "must-not-export" }],
      headers: { Authorization: "secret" },
      requestBody: "private",
    },
    quality: { scoredAnalyses: 1, averageScore: 84, activity: [{ date: "2025-03-02", averageScore: 84 }], responseBody: "private" },
  };
}

test("CSV exports aggregate totals and trends, neutralizes formula cells, and omits sensitive record fields", () => {
  const csv = buildReportCsv(report(), "Last 7 days");
  assert.match(csv, /API executions","3/);
  assert.match(csv, /2025-03-02","3","2","1","120","84/);
  assert.match(csv, /"'=HYPERLINK\(""bad""\)"/);
  assert.match(csv, /No per-record row limit applies/);
  for (const secret of ["must-not-export", "Authorization", "private"]) assert.equal(csv.includes(secret), false);
});

test("PDF export produces a multi-page capable PDF summary without request secrets", () => {
  const pdf = new TextDecoder().decode(buildReportPdf(report(), "Last 7 days"));
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.match(pdf, /APISentinel report/);
  assert.match(pdf, /2025-03-02 \| 3 \| 2 \| 1 \| 120 \| 84/);
  assert.match(pdf, /%%EOF$/);
  for (const secret of ["must-not-export", "Authorization", "private"]) assert.equal(pdf.includes(secret), false);
});
