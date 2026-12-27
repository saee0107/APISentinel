const DEFAULT_WEIGHTS = Object.freeze({ statusReliability: 25, performance: 20, responseSize: 10, responseHeaders: 15, automatedTests: 20, securityIndicators: 10 });
const HEADER_ALLOWLIST = new Set(["content-type", "content-encoding", "cache-control", "vary", "content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"]);
const DEFAULT_SENSITIVE_KEYS = new Set(["password", "passwd", "secret", "token", "access_token", "refresh_token", "api_key", "apikey", "authorization", "ssn"]);
const RATINGS = [[90, "Excellent"], [75, "Good"], [60, "Moderate"], [40, "Needs Improvement"], [0, "Poor"]];

function positiveNumber(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback; }
export function getQualityWeights(overrides = {}) {
  let configured = {};
  try { configured = JSON.parse(process.env.QUALITY_SCORE_WEIGHTS || "{}"); } catch { configured = {}; }
  const input = { ...configured, ...overrides };
  const weights = {};
  for (const [key, value] of Object.entries(DEFAULT_WEIGHTS)) weights[key] = Math.min(100, positiveNumber(input[key], value));
  return weights;
}

function addFinding(findings, recommendations, finding, recommendation) { findings.push(finding); recommendations.push(recommendation); }
function finding(code, dimension, severity, title, description) { return { code, dimension, severity, title, description }; }
function recommendation(dimension, severity, title, description, reason, action) { return { dimension, severity, title, description, reason, action }; }

function headerNames(value) {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((item) => typeof item === "string").map((item) => item.toLowerCase()).filter((name) => HEADER_ALLOWLIST.has(name)))];
}
function bodyKeyPaths(value, customKeys = []) {
  if (value === undefined || value === null || value === "") return null;
  let body = value;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { return []; } }
  if (typeof body !== "object" || body === null) return [];
  const keys = new Set([...DEFAULT_SENSITIVE_KEYS, ...customKeys.map((key) => key.toLowerCase())]);
  const paths = [];
  function visit(node, path, depth) {
    if (!node || typeof node !== "object" || depth > 12 || paths.length >= 20) return;
    for (const [key, child] of Object.entries(node)) {
      const next = path ? `${path}.${key}` : key;
      if (keys.has(key.toLowerCase())) paths.push(next);
      else visit(child, next, depth + 1);
    }
  }
  visit(body, "", 0);
  return paths;
}

export function analyzeApiQuality(input, options = {}) {
  const result = input || {};
  const weights = getQualityWeights(options.weights);
  const findings = [];
  const recommendations = [];
  const scores = {};
  const details = {};
  const thresholdMs = positiveNumber(options.responseTimeThresholdMs ?? process.env.QUALITY_RESPONSE_TIME_THRESHOLD_MS, 1000);
  const maxSizeBytes = positiveNumber(options.responseSizeThresholdBytes ?? process.env.QUALITY_RESPONSE_SIZE_THRESHOLD_BYTES, 1_048_576);
  const status = result.responseStatus;
  if (result.status === "error" && !Number.isInteger(status)) {
    scores.statusReliability = 0;
    details.statusReliability = "Execution failed before a usable HTTP status was recorded; scored 0.";
    addFinding(findings, recommendations, finding("execution_error", "statusReliability", "high", "Request execution failed", "No usable HTTP response was recorded for this execution."), recommendation("statusReliability", "high", "Investigate execution failure", "Review the execution error category and connectivity or timeout conditions.", "The execution ended without a usable HTTP status.", "Inspect the stored execution error and retry after addressing its cause."));
  }
  if (Number.isInteger(status) && status >= 100 && status <= 599) {
    scores.statusReliability = status < 300 ? 100 : status < 400 ? 80 : status < 500 ? 50 : 20;
    if (result.status === "error") scores.statusReliability = 0;
    if (status >= 500 || result.status === "error") addFinding(findings, recommendations, finding("server_error", "statusReliability", "high", "Server error response", `The execution returned HTTP ${status}${result.status === "error" ? " or an execution error" : ""}.`), recommendation("statusReliability", "high", "Investigate server failure", "Review server logs and the failed operation's dependencies.", `HTTP ${status} indicates a server-side failure.`, "Inspect the endpoint logs and reproduce the request with the same safe inputs."));
    else if (status >= 400) addFinding(findings, recommendations, finding("client_error", "statusReliability", "medium", "Client error response", `The execution returned HTTP ${status}.`), recommendation("statusReliability", "medium", "Review the client error", "Check request parameters, authentication, and endpoint expectations.", `HTTP ${status} indicates the request was rejected or could not be fulfilled.`, "Compare the request configuration with the API contract."));
    details.statusReliability = `HTTP ${status}; scoring uses status family (2xx 100, 3xx 80, 4xx 50, 5xx 20; execution error 0).`;
  }
  if (Number.isFinite(result.responseTime) && result.responseTime >= 0) {
    const ms = result.responseTime;
    scores.performance = ms <= thresholdMs ? 100 : ms <= thresholdMs * 2 ? 75 : ms <= thresholdMs * 5 ? 50 : 25;
    details.performance = `${ms} ms; configured target is ${thresholdMs} ms.`;
    if (ms > thresholdMs) addFinding(findings, recommendations, finding("slow_response", "performance", ms > thresholdMs * 3 ? "high" : "medium", "Slow response", `Response time ${ms} ms exceeds the ${thresholdMs} ms target.`), recommendation("performance", ms > thresholdMs * 3 ? "high" : "medium", "Investigate response latency", "Profile the endpoint and its downstream calls, then optimize the measured bottleneck.", `Response time was ${ms} ms against a ${thresholdMs} ms target.`, "Measure server-side processing and dependency latency for this endpoint."));
  }
  if (Number.isFinite(result.responseSize) && result.responseSize >= 0) {
    const size = result.responseSize;
    scores.responseSize = size <= maxSizeBytes ? 100 : size <= maxSizeBytes * 2.5 ? 70 : size <= maxSizeBytes * 5 ? 40 : 0;
    details.responseSize = `${size} bytes; configured target is ${maxSizeBytes} bytes.`;
    if (size > maxSizeBytes) addFinding(findings, recommendations, finding("large_response", "responseSize", size > maxSizeBytes * 2.5 ? "high" : "medium", "Large response payload", `Response size ${size} bytes exceeds the ${maxSizeBytes} byte target.`), recommendation("responseSize", size > maxSizeBytes * 2.5 ? "high" : "medium", "Reduce response payload size", "Consider pagination, field selection, and response compression where appropriate.", `The response used ${size} bytes.`, "Review the response schema and add pagination or compression if compatible with the API contract."));
  }
  const names = headerNames(options.responseHeaderNames ?? result.responseHeaderNames);
  if (names) {
    const expected = ["content-type", "cache-control"];
    const absent = expected.filter((name) => !names.includes(name));
    scores.responseHeaders = 100 - absent.length * 25;
    details.responseHeaders = absent.length ? `Not observed: ${absent.join(", ")}.` : "Content type and cache policy headers were observed.";
    if (absent.length) addFinding(findings, recommendations, finding("missing_response_headers", "responseHeaders", "low", "Recommended response headers are missing", `No ${absent.join(" or ")} header was recorded.`), recommendation("responseHeaders", "low", "Review response header policy", "Set a content type and an intentional cache policy for this endpoint.", `Header names were available and ${absent.join(", ")} was not present.`, "Review the endpoint's response header configuration."));
  }
  const suite = result.testResult || result.testSummary || null;
  if (suite && suite.summary && Number.isFinite(suite.summary.total) && suite.summary.total > 0 && Number.isFinite(suite.summary.passed)) {
    const passed = Math.min(suite.summary.total, Math.max(0, suite.summary.passed));
    scores.automatedTests = Math.round((passed / suite.summary.total) * 100);
    details.automatedTests = `${passed} of ${suite.summary.total} assertions passed (${scores.automatedTests}%).`;
    const failures = Array.isArray(suite.assertions) ? suite.assertions.filter((test) => test.passed === false) : [];
    if (failures.length) addFinding(findings, recommendations, finding("failed_assertions", "automatedTests", "high", "Automated assertions failed", `${failures.length} of ${suite.summary.total} assertions failed.`), recommendation("automatedTests", "high", "Review failed assertions", "Inspect each failed assertion against the response and expected API contract.", `${failures.length} assertion(s) did not pass.`, "Open the related test result and compare expected and actual outcomes."));
    if (failures.some((test) => test.type === "STATUS_CODE")) addFinding(findings, recommendations, finding("unexpected_status_code", "automatedTests", "high", "Unexpected HTTP status code", "A configured status-code assertion did not match the response."), recommendation("automatedTests", "high", "Check the expected status code", "Confirm the endpoint contract and the status expected by this test.", "At least one status-code assertion failed.", "Review the test's expected status code and endpoint behavior."));
  }
  const customNames = (process.env.QUALITY_SENSITIVE_FIELD_NAMES || "").split(",").map((item) => item.trim()).filter((item) => /^[a-zA-Z0-9_-]{1,64}$/.test(item));
  const bodyPaths = bodyKeyPaths(options.responseBody, customNames);
  const securityNames = names ? ["content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"] : null;
  if (securityNames || bodyPaths !== null) {
    const missing = securityNames ? securityNames.filter((name) => !names.includes(name)) : [];
    const securitySignals = [];
    if (securityNames) securitySignals.push(Math.round(((securityNames.length - missing.length) / securityNames.length) * 100));
    if (bodyPaths !== null) securitySignals.push(bodyPaths.length ? 0 : 100);
    scores.securityIndicators = Math.round(securitySignals.reduce((sum, score) => sum + score, 0) / securitySignals.length);
    details.securityIndicators = [missing.length ? `Recommended headers not observed: ${missing.join(", ")}.` : "", bodyPaths?.length ? `Sensitive-looking field names found: ${bodyPaths.join(", ")}. Values were not inspected or retained.` : bodyPaths !== null ? "No configured sensitive field names were found." : ""].filter(Boolean).join(" ") || "Available security checks raised no findings.";
    if (missing.length) addFinding(findings, recommendations, finding("missing_security_headers", "securityIndicators", "medium", "Recommended security headers are missing", `The recorded response did not include: ${missing.join(", ")}.`), recommendation("securityIndicators", "medium", "Review security header configuration", "Consider security headers appropriate to this API and its deployment context.", `The response did not include ${missing.join(", ")}.`, "Review the API gateway or application security-header policy."));
    if (bodyPaths?.length) addFinding(findings, recommendations, finding("sensitive_field_names", "securityIndicators", "high", "Potentially sensitive field names found", `The response contained field names matching configured rules: ${bodyPaths.join(", ")}. Values were not inspected or retained.`), recommendation("securityIndicators", "high", "Review exposed fields", "Confirm these fields are intended for this caller and remove or mask them if unnecessary.", `Field names matched the configured sensitive-data rules: ${bodyPaths.join(", ")}.`, "Review response field-level authorization and data minimization."));
  }
  const available = Object.keys(scores);
  const totalWeight = available.reduce((sum, key) => sum + weights[key], 0);
  const score = totalWeight ? Math.round(available.reduce((sum, key) => sum + scores[key] * weights[key], 0) / totalWeight) : null;
  const rating = score === null ? "Unavailable" : RATINGS.find(([minimum]) => score >= minimum)[1];
  const dimensions = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((key) => [key, { score: scores[key] ?? null, weight: weights[key], available: scores[key] !== undefined, explanation: details[key] || "Insufficient recorded data for this dimension." }]));
  return { score, rating, availableWeight: totalWeight, weights, dimensions, findings, recommendations, calculation: score === null ? "No scored dimensions are available." : `Rounded weighted mean: sum(dimension score × dimension weight) / ${totalWeight} available weight. Unavailable dimensions are excluded, not treated as successful.` };
}

export const qualityAnalysisInternals = { headerNames, bodyKeyPaths, DEFAULT_WEIGHTS };
