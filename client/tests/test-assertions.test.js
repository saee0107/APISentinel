import assert from "node:assert/strict";
import test from "node:test";
import { buildTestAssertions } from "../src/utils/buildTestAssertions.js";

test("builds status, response-time, and size assertion configurations", () => {
  assert.deepEqual(buildTestAssertions([
    { type: "STATUS_CODE", expected: "201" },
    { type: "RESPONSE_TIME", expected: "250.5" },
    { type: "RESPONSE_SIZE", expected: "4096" },
  ]), [
    { type: "STATUS_CODE", expected: 201 },
    { type: "RESPONSE_TIME", expected: 250.5 },
    { type: "RESPONSE_SIZE", expected: 4096 },
  ]);
});

test("builds body contains, JSON path exists/equals, and header assertions", () => {
  assert.deepEqual(buildTestAssertions([
    { type: "RESPONSE_BODY_CONTAINS", expected: "ready", path: "data.message" },
    { type: "RESPONSE_BODY_EXISTS", path: "data.id" },
    { type: "RESPONSE_BODY_EQUALS", path: "data.active", expectedJson: "true" },
    { type: "RESPONSE_HEADER_EXISTS", header: "content-type" },
    { type: "RESPONSE_HEADER_EQUALS", header: "cache-control", expected: "no-cache" },
  ]), [
    { type: "RESPONSE_BODY_CONTAINS", expected: "ready", path: "data.message" },
    { type: "RESPONSE_BODY_EXISTS", path: "data.id" },
    { type: "RESPONSE_BODY_EQUALS", path: "data.active", expected: true },
    { type: "RESPONSE_HEADER_EXISTS", header: "content-type" },
    { type: "RESPONSE_HEADER_EQUALS", header: "cache-control", expected: "no-cache" },
  ]);
});

test("rejects missing assertions, invalid status, invalid JSON expected value, and malformed headers", () => {
  assert.throws(() => buildTestAssertions([]), /at least one assertion/i);
  assert.throws(() => buildTestAssertions([{ type: "STATUS_CODE", expected: "700" }]), /HTTP status/i);
  assert.throws(() => buildTestAssertions([{ type: "RESPONSE_BODY_EQUALS", path: "id", expectedJson: "{broken" }]), /valid JSON/i);
  assert.throws(() => buildTestAssertions([{ type: "RESPONSE_HEADER_EXISTS", header: "bad header" }]), /valid response header/i);
});
