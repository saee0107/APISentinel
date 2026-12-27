import assert from "node:assert/strict";
import test from "node:test";
import { analyzeApiQuality, getQualityWeights } from "../services/qualityAnalysisService.js";

test("scores a successful execution deterministically and reports available dimensions", () => {
  const input = { responseStatus: 200, status: "success", responseTime: 120, responseSize: 1000, responseHeaderNames: ["content-type", "cache-control", "content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"] };
  const a = analyzeApiQuality(input);
  const b = analyzeApiQuality(input);
  assert.equal(a.score, 100);
  assert.equal(a.rating, "Excellent");
  assert.deepEqual(a, b);
  assert.equal(a.dimensions.automatedTests.available, false);
});

test("slow response is scored against configurable threshold and creates a linked recommendation", () => {
  const report = analyzeApiQuality({ responseStatus: 200, responseTime: 2200 }, { responseTimeThresholdMs: 1000 });
  assert.equal(report.dimensions.performance.score, 50);
  assert.ok(report.findings.some(({ code }) => code === "slow_response"));
  assert.ok(report.recommendations.some(({ dimension }) => dimension === "performance"));
});

test("HTTP 4xx and 5xx responses receive distinct deductions and actionable findings", () => {
  const client = analyzeApiQuality({ responseStatus: 404, responseStatusText: "Not Found" });
  const server = analyzeApiQuality({ responseStatus: 503 });
  assert.equal(client.dimensions.statusReliability.score, 50);
  assert.equal(server.dimensions.statusReliability.score, 20);
  assert.ok(client.findings.some(({ code }) => code === "client_error"));
  assert.ok(server.recommendations.some(({ title }) => title === "Investigate server failure"));
});

test("large responses, missing headers, and failed assertions are identified", () => {
  const report = analyzeApiQuality({ responseStatus: 200, responseSize: 3_000_000, responseHeaderNames: ["content-type"], testResult: { summary: { total: 4, passed: 2, failed: 2 }, assertions: [{ passed: false }, { passed: false }] } });
  assert.equal(report.dimensions.responseSize.score, 40);
  assert.equal(report.dimensions.automatedTests.score, 50);
  assert.ok(report.findings.some(({ code }) => code === "missing_response_headers"));
  assert.ok(report.findings.some(({ code }) => code === "failed_assertions"));
});

test("sensitive-data scan reports paths but never values and ignores absent optional metrics", () => {
  const report = analyzeApiQuality({ responseStatus: 200 }, { responseBody: { account: { access_token: "super-secret-value" } }, responseHeaderNames: ["content-type"] });
  assert.equal(report.dimensions.performance.available, false);
  assert.equal(report.dimensions.responseSize.available, false);
  assert.ok(report.findings.some(({ code }) => code === "sensitive_field_names"));
  assert.equal(JSON.stringify(report).includes("super-secret-value"), false);
});

test("no available metrics yields no invented score and weights are configurable", () => {
  const report = analyzeApiQuality({});
  assert.equal(report.score, null);
  assert.equal(report.rating, "Unavailable");
  assert.equal(report.availableWeight, 0);
  assert.equal(getQualityWeights({ performance: 30 }).performance, 30);
});

test("execution errors with no HTTP status score zero reliability", () => {
  const report = analyzeApiQuality({ status: "error", responseStatus: null });
  assert.equal(report.dimensions.statusReliability.score, 0);
  assert.ok(report.findings.some(({ code }) => code === "execution_error"));
});
