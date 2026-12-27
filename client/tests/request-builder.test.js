import assert from "node:assert/strict";
import test from "node:test";
import { buildApiRequest } from "../src/utils/buildApiRequest.js";

const empty = { type: "none" };

test("builds a supported request with enabled headers and repeated query parameters", () => {
  const request = buildApiRequest({
    method: "GET",
    url: " https://api.example.org/items ",
    headerRows: [{ key: "Accept", value: "application/json", enabled: true }, { key: "X-Trace", value: "one", enabled: true }, { key: "x-trace", value: "two", enabled: true }, { key: "X-Off", value: "skip", enabled: false }],
    paramRows: [{ key: "tag", value: "red", enabled: true }, { key: "tag", value: "blue", enabled: true }, { key: "Page", value: "1", enabled: true }, { key: "page", value: "2", enabled: true }, { key: "", value: "", enabled: true }],
    body: "not JSON; GET does not send a body",
    auth: empty,
  });
  assert.equal(request.url, "https://api.example.org/items");
  assert.deepEqual(request.headers, { Accept: "application/json", "X-Trace": ["one", "two"] });
  assert.deepEqual(request.queryParams, { tag: ["red", "blue"], Page: "1", page: "2" });
  assert.equal(Object.hasOwn(request, "body"), false);
  assert.equal(request.timeout, 30_000);
});

test("parses JSON body for POST and keeps methods supported by the backend", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const request = buildApiRequest({ method, url: "https://api.example.org/items", body: method === "DELETE" ? "" : "{\"name\":\"sample\"}", headerRows: [], paramRows: [], auth: empty });
    assert.equal(request.method, method);
    if (method !== "DELETE") assert.deepEqual(request.body, { name: "sample" });
    else assert.equal(Object.hasOwn(request, "body"), false);
  }
});

test("rejects invalid URLs, URL credentials, invalid JSON, and incomplete pair rows", () => {
  const base = { method: "POST", headerRows: [], paramRows: [], auth: empty };
  assert.throws(() => buildApiRequest({ ...base, url: "" }), /request URL/i);
  assert.throws(() => buildApiRequest({ ...base, url: "ftp://api.example.org" }), /HTTP or HTTPS/i);
  assert.throws(() => buildApiRequest({ ...base, url: "https://user:password@api.example.org" }), /credentials in the URL/i);
  assert.throws(() => buildApiRequest({ ...base, url: "https://api.example.org", body: "{invalid" }), /valid JSON/i);
  assert.throws(() => buildApiRequest({ ...base, url: "https://api.example.org", headerRows: [{ key: "", value: "value", enabled: true }] }), /Header name is required/i);
  assert.throws(() => buildApiRequest({ ...base, method: "TRACE", url: "https://api.example.org" }), /supported HTTP method/i);
});

test("adds Bearer, Basic, and API key credentials as destination headers", () => {
  const common = { url: "https://api.example.org", method: "GET", headerRows: [{ key: "authorization", value: "manual", enabled: true }], paramRows: [] };
  const bearer = buildApiRequest({ ...common, auth: { type: "bearer", token: "abc" } });
  assert.deepEqual(bearer.headers, { Authorization: "Bearer abc" });
  const basic = buildApiRequest({ ...common, auth: { type: "basic", username: "user", password: "päss" } });
  assert.equal(basic.headers.Authorization, `Basic ${Buffer.from("user:päss", "utf8").toString("base64")}`);
  const key = buildApiRequest({ ...common, auth: { type: "apiKey", keyName: "x-api-key", keyValue: "secret" } });
  assert.deepEqual(key.headers, { authorization: "manual", "x-api-key": "secret" });
});
