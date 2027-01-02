import assert from "node:assert/strict";
import test from "node:test";
import {
  compareResponseSchemas,
  inferResponseSchema,
  MAX_SCHEMA_DEPTH,
  requestConfigurationSignature,
  ResponseSchemaError,
  schemaComparisonForResponse,
} from "../services/responseSchemaService.js";
import { executeRequestConfiguration } from "../controllers/requestController.js";

process.env.JWT_SECRET ??= "unit-test-jwt-secret-that-is-long-enough-32-bytes";

const typesAt = (schema, path) => {
  let node = schema;
  for (const name of path) node = node.fields.find((field) => field.name === name).schema;
  return node;
};

test("schema inference merges nested array fields and marks partially present fields optional", () => {
  const schema = inferResponseSchema({ items: [{ id: 1, detail: { ok: true } }, { id: "2", label: "item" }] });
  const item = typesAt(schema, ["items"]).items;
  assert.deepEqual(item.types, ["object"]);
  assert.equal(item.fields.find(({ name }) => name === "id").schema.optional, false);
  assert.equal(item.fields.find(({ name }) => name === "label").schema.optional, true);
  assert.deepEqual(item.fields.find(({ name }) => name === "id").schema.types, ["number", "string"]);
  assert.equal(item.fields.find(({ name }) => name === "detail").schema.optional, true);
  assert.deepEqual(item.fields.find(({ name }) => name === "detail").schema.fields[0].schema.types, ["boolean"]);
});

test("empty arrays are unknown and do not report baseline item fields removed", () => {
  const baseline = inferResponseSchema({ items: [{ id: 1, nested: { name: "value" } }] });
  const current = inferResponseSchema({ items: [] });
  const changes = compareResponseSchemas(baseline, current);
  assert.deepEqual(changes.removed, []);
  assert.deepEqual(changes.added, []);
});

test("schema comparison reports added, removed, and type-changed fields", () => {
  const baseline = inferResponseSchema({ keep: 1, removed: true, nested: { count: 1 }, list: [{ value: 1 }] });
  const current = inferResponseSchema({ keep: "1", added: false, nested: {}, list: [{ value: "1" }] });
  const changes = compareResponseSchemas(baseline, current);
  assert.ok(changes.added.some(({ path }) => JSON.stringify(path) === JSON.stringify([{ field: "added" }])));
  assert.ok(changes.removed.some(({ path }) => JSON.stringify(path) === JSON.stringify([{ field: "removed" }])));
  assert.ok(changes.removed.some(({ path }) => JSON.stringify(path) === JSON.stringify([{ field: "nested" }, { field: "count" }])));
  assert.ok(changes.typeChanged.some(({ path }) => JSON.stringify(path) === JSON.stringify([{ field: "keep" }])));
  assert.ok(changes.typeChanged.some(({ path }) => JSON.stringify(path) === JSON.stringify([{ field: "list" }, { array: true }, { field: "value" }])));
});

test("field names containing dots and __proto__ are preserved as safe path data", () => {
  const input = JSON.parse('{"a.b":{"__proto__":{"safe":true}}}');
  const schema = inferResponseSchema(input);
  assert.equal(schema.fields[0].name, "a.b");
  assert.equal(schema.fields[0].schema.fields[0].name, "__proto__");
  assert.equal(Object.hasOwn(Object.prototype, "safe"), false);
});

test("schema inference rejects oversized and too-deep responses without returning a partial schema", () => {
  assert.throws(() => inferResponseSchema({ value: "x".repeat(901 * 1024) }), (error) => error instanceof ResponseSchemaError && error.code === "SCHEMA_TOO_LARGE");
  let deep = 1;
  for (let index = 0; index <= MAX_SCHEMA_DEPTH; index += 1) deep = { child: deep };
  assert.throws(() => inferResponseSchema(deep), (error) => error instanceof ResponseSchemaError && error.code === "SCHEMA_TOO_DEEP");
});

test("schema comparison reports non-JSON and unsuccessful responses as unavailable", () => {
  const baseline = { schema: inferResponseSchema({ ok: true }), requestSignature: "same" };
  const textResponse = schemaComparisonForResponse({ baseline, requestSignature: "same", data: { status: 200, headers: { "content-type": "text/plain" }, isJson: false, body: "secret value" } });
  const failedResponse = schemaComparisonForResponse({ baseline, requestSignature: "same", data: { status: 503, headers: { "content-type": "application/json" }, isJson: true, body: { ok: false } } });
  assert.equal(textResponse.status, "unavailable");
  assert.match(textResponse.reason, /not valid JSON/);
  assert.equal(failedResponse.status, "unavailable");
  assert.match(failedResponse.reason, /successful 2xx/);
  assert.doesNotMatch(JSON.stringify(textResponse), /secret value/);
});

test("request fingerprint changes with method, URL, query, or body without storing values", () => {
  const configuration = { method: "POST", url: "https://api.example.test/items", queryParams: { page: "1" }, body: { secret: "private-value" }, headers: { authorization: "private-header" } };
  const signature = requestConfigurationSignature(configuration);
  assert.equal(requestConfigurationSignature({ ...configuration, headers: { authorization: "different-header" } }), signature);
  assert.notEqual(requestConfigurationSignature({ ...configuration, method: "PUT" }), signature);
  assert.notEqual(requestConfigurationSignature({ ...configuration, url: `${configuration.url}/2` }), signature);
  assert.notEqual(requestConfigurationSignature({ ...configuration, queryParams: { page: "2" } }), signature);
  assert.notEqual(requestConfigurationSignature({ ...configuration, body: { secret: "different-value" } }), signature);
  assert.doesNotMatch(signature, /private-value|private-header/);
});

test("saved request execution returns structural differences only", async () => {
  const response = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await executeRequestConfiguration({ method: "GET", url: "https://api.example.test" }, response, {
    schemaBaseline: { schema: inferResponseSchema({ old: "private", gone: true }), requestSignature: "same" },
    requestSignature: "same",
  }, {
    executeApiRequest: async () => ({ status: 200, responseTime: 1, responseSize: 10, headers: { "content-type": "application/json" }, isJson: true, body: { added: "private", old: 3 } }),
    recordExecutionHistory: async () => null,
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.schemaComparison.status, "compared");
  assert.equal(response.body.data.schemaComparison.changes.added[0].path[0].field, "added");
  assert.ok(response.body.data.schemaComparison.changes.removed.some(({ path }) => path[0].field === "gone"));
  assert.ok(response.body.data.schemaComparison.changes.typeChanged.some(({ path }) => path[0].field === "old"));
  assert.doesNotMatch(JSON.stringify(response.body.data.schemaComparison), /private/);
});
