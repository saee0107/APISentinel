import test from "node:test";
import assert from "node:assert/strict";
import { analyticsDateRange, buildAnalyticsActivity } from "../src/utils/analytics.js";

test("analytics date ranges cover the selected number of UTC calendar days", () => {
  const range = analyticsDateRange("Last 7 days", new Date("2025-03-08T15:30:00.000Z"));
  assert.equal(range.startDate, "2025-03-02T00:00:00.000Z");
  assert.equal(range.endDate, "2025-03-08T15:30:00.000Z");
});

test("analytics activity fills missing dates without inventing metrics", () => {
  const range = { startDate: "2025-03-02T00:00:00.000Z" };
  const rows = buildAnalyticsActivity([
    { date: "2025-03-02", executions: 3, successful: 2, failed: 1, averageResponseTime: 120 },
  ], "Last 7 days", range);

  assert.equal(rows.length, 7);
  assert.deepEqual(rows[0], {
    date: "2025-03-02", time: "03-02", executions: 3, successful: 2, failed: 1, averageResponseTime: 120, averageScore: null,
  });
  assert.equal(rows[1].executions, 0);
  assert.equal(rows[1].averageResponseTime, null);
  assert.equal(rows[1].averageScore, null);
});

test("unbounded analytics activity keeps only dates returned by backend", () => {
  const rows = buildAnalyticsActivity([{ date: "2025-03", averageScore: 84 }], "All time");
  assert.deepEqual(rows, [{ date: "2025-03", averageScore: 84, time: "2025-03", executions: 0, successful: 0, failed: 0, averageResponseTime: null }]);
});
