import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAssertion, getJsonPathValue, redactSensitiveAssertionData, validateAssertionDefinitions } from "../services/assertionEngine.js";
import { executeTest } from "../services/testExecutionService.js";
import { RequestExecutionError } from "../services/requestExecutionService.js";

process.env.NODE_ENV ??= "test";

const response = {
  status: 201,
  responseTime: 82.5,
  responseSize: 128,
  headers: { "Content-Type": "application/json", etag: "abc123" },
  body: { user: { name: "Riley Park", active: true }, tags: ["api", "quality"] },
};

test("status code assertions pass and fail with clear actual values", () => {
  assert.deepEqual(evaluateAssertion({ type: "STATUS_CODE", expected: 201 }, response), {
    type: "STATUS_CODE", expected: 201, actual: 201, passed: true, message: "Expected status code matched.",
  });
  const failed = evaluateAssertion({ type: "STATUS_CODE", expected: 200 }, response);
  assert.equal(failed.passed, false);
  assert.equal(failed.actual, 201);
});

test("response time and size assertions enforce maximum values", () => {
  assert.equal(evaluateAssertion({ type: "RESPONSE_TIME", expected: 100 }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_TIME", expected: 50 }, response).passed, false);
  assert.equal(evaluateAssertion({ type: "RESPONSE_SIZE", expected: 129 }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_SIZE", expected: 127 }, response).passed, false);
});

test("response body equality, containment, and existence use safe JSON paths", () => {
  assert.equal(evaluateAssertion({ type: "RESPONSE_BODY_EQUALS", path: "user.active", expected: true }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_BODY_CONTAINS", path: "user.name", expected: "Park" }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_BODY_CONTAINS", path: "tags", expected: "api" }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_BODY_EXISTS", path: "user.name" }, response).passed, true);
  const missing = evaluateAssertion({ type: "RESPONSE_BODY_EXISTS", path: "user.id" }, response);
  assert.equal(missing.passed, false);
  assert.match(missing.message, /not found/);
  assert.deepEqual(getJsonPathValue(null, "value"), { exists: false, value: undefined });
  assert.throws(() => getJsonPathValue(response.body, "user.__proto__.polluted"), /disallowed/);
  assert.deepEqual(getJsonPathValue({ users: [{ name: "A" }] }, "users[0].name"), { exists: true, value: "A" });
});

test("response headers are looked up case-insensitively", () => {
  assert.equal(evaluateAssertion({ type: "RESPONSE_HEADER_EXISTS", header: "ETag" }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_HEADER_EQUALS", header: "content-type", expected: "application/json" }, response).passed, true);
  assert.equal(evaluateAssertion({ type: "RESPONSE_HEADER_EXISTS", header: "x-missing" }, response).passed, false);
});

test("unsupported or malformed assertion definitions are rejected", () => {
  assert.throws(() => validateAssertionDefinitions([{ type: "CUSTOM_JS", expected: "return true" }]), { code: "INVALID_ASSERTION" });
  assert.throws(() => validateAssertionDefinitions([{ type: "STATUS_CODE", expected: 700 }]), /100 to 599/);
  assert.throws(() => validateAssertionDefinitions([{ type: "RESPONSE_BODY_EQUALS", path: "constructor.prototype.x", expected: 1 }]), /disallowed/);
  assert.throws(() => validateAssertionDefinitions([]), /1 to 100/);
});

test("multiple assertions produce passed and failed totals", async () => {
  const result = await executeTest({ method: "GET", url: "https://api.publicdomain.com" }, [
    { type: "STATUS_CODE", expected: 201 },
    { type: "RESPONSE_BODY_EQUALS", path: "user.active", expected: true },
    { type: "RESPONSE_TIME", expected: 10 },
  ], { executeRequest: async () => response });

  assert.equal(result.status, "failed");
  assert.deepEqual(result.summary, { total: 3, passed: 2, failed: 1 });
  assert.equal(result.assertions.length, 3);
});

test("all successful assertions produce passed status", async () => {
  const result = await executeTest({ method: "GET", url: "https://api.publicdomain.com" }, [
    { type: "STATUS_CODE", expected: 201 },
    { type: "RESPONSE_HEADER_EXISTS", header: "etag" },
  ], { executeRequest: async () => response });

  assert.equal(result.status, "passed");
  assert.deepEqual(result.summary, { total: 2, passed: 2, failed: 0 });
});

test("request execution errors produce a persisted-ready error result", async () => {
  const result = await executeTest({ method: "GET", url: "https://api.publicdomain.com" }, [
    { type: "STATUS_CODE", expected: 200 },
  ], { executeRequest: async () => { throw new RequestExecutionError("REQUEST_TIMEOUT", "The external request timed out", 504); } });

  assert.equal(result.status, "error");
  assert.deepEqual(result.summary, { total: 0, passed: 0, failed: 0 });
  assert.deepEqual(result.executionError, { code: "REQUEST_TIMEOUT", message: "The external request timed out" });
});

test("sensitive assertion values are redacted before persistence", () => {
  const redacted = redactSensitiveAssertionData({
    type: "RESPONSE_BODY_EQUALS",
    path: "$.access_token",
    expected: "secret-token",
    actual: "secret-token",
  });
  assert.equal(redacted.expected, "[REDACTED]");
  assert.equal(redacted.actual, "[REDACTED]");

  const nested = redactSensitiveAssertionData({ type: "RESPONSE_BODY_EXISTS", actual: { user: "A", password: "secret" } });
  assert.deepEqual(nested.actual, { user: "A", password: "[REDACTED]" });
});
