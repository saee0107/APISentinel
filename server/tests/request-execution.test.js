import assert from "node:assert/strict";
import test from "node:test";
import { executeApiRequest, RequestExecutionError } from "../services/requestExecutionService.js";
import { MAX_RESPONSE_BYTES, validateApiRequest } from "../utils/validateApiRequest.js";

process.env.NODE_ENV ??= "test";

const safeResolver = async () => [{ address: "93.184.216.34", family: 4 }];
function mockClient(response = {}) {
  const calls = [];
  return {
    calls,
    async request(config) {
      calls.push(config);
      return {
        status: 200,
        statusText: "OK",
        headers: { "content-type": "application/json" },
        data: Buffer.from('{"ok":true}'),
        ...response,
      };
    },
  };
}

for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
  test(`${method} requests use Axios and return structured external responses`, async () => {
    const client = mockClient();
    const result = await executeApiRequest({
      method,
      url: "https://api.publicdomain.com/resource",
      ...(method === "POST" || method === "PUT" || method === "PATCH" ? { body: { test: true } } : {}),
    }, { httpClient: client, resolveHost: safeResolver });

    assert.equal(client.calls.length, 1);
    assert.equal(client.calls[0].method, method);
    assert.equal(client.calls[0].maxRedirects, 0);
    assert.equal(client.calls[0].proxy, false);
    assert.equal(client.calls[0].maxContentLength, MAX_RESPONSE_BYTES);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { ok: true });
    assert.equal(result.isJson, true);
    assert.equal(result.responseSize, Buffer.byteLength('{"ok":true}'));
    assert.equal(typeof result.responseTime, "number");
  });
}

test("POST sends JSON body and query parameters", async () => {
  const client = mockClient();
  await executeApiRequest({
    method: "POST",
    url: "https://api.publicdomain.com/resource",
    headers: { "content-type": "application/json" },
    queryParams: { page: 2 },
    body: { name: "sample" },
  }, { httpClient: client, resolveHost: safeResolver });

  assert.deepEqual(client.calls[0].data, { name: "sample" });
  assert.deepEqual(client.calls[0].params, { page: "2" });
});

test("HTTP 404 is returned as a completed external response", async () => {
  const client = mockClient({ status: 404, statusText: "Not Found", data: Buffer.from('{"error":"missing"}') });
  const result = await executeApiRequest({ method: "GET", url: "https://api.publicdomain.com/missing" }, { httpClient: client, resolveHost: safeResolver });

  assert.equal(result.status, 404);
  assert.deepEqual(result.body, { error: "missing" });
});

test("HTTP 500 is returned as a completed external response", async () => {
  const client = mockClient({ status: 500, statusText: "Internal Server Error", data: Buffer.from('{"error":"unavailable"}') });
  const result = await executeApiRequest({ method: "GET", url: "https://api.publicdomain.com/status" }, { httpClient: client, resolveHost: safeResolver });
  assert.equal(result.status, 500);
  assert.equal(result.statusText, "Internal Server Error");
  assert.deepEqual(result.body, { error: "unavailable" });
});

test("response parsing marks malformed JSON and non-JSON bodies as unavailable for schema baselines", async () => {
  const text = await executeApiRequest({ method: "GET", url: "https://api.publicdomain.com/text" }, {
    httpClient: mockClient({ headers: { "content-type": "text/plain" }, data: Buffer.from("plain text") }),
    resolveHost: safeResolver,
  });
  const malformedJson = await executeApiRequest({ method: "GET", url: "https://api.publicdomain.com/bad-json" }, {
    httpClient: mockClient({ headers: { "content-type": "application/json" }, data: Buffer.from("{bad") }),
    resolveHost: safeResolver,
  });
  assert.equal(text.isJson, false);
  assert.equal(text.body, "plain text");
  assert.equal(malformedJson.isJson, false);
  assert.equal(malformedJson.body, "{bad");
});

test("input validation rejects unsupported methods and invalid URLs", () => {
  assert.throws(() => validateApiRequest({ method: "TRACE", url: "https://api.publicdomain.com" }), { code: "UNSUPPORTED_METHOD" });
  assert.throws(() => validateApiRequest({ method: "GET", url: "file:///etc/passwd" }), { code: "INVALID_URL" });
  assert.throws(() => validateApiRequest({ method: "GET", url: "not a url" }), { code: "INVALID_URL" });
  assert.throws(() => validateApiRequest({ method: "GET", url: "https://api.publicdomain.com", timeout: 30_001 }), /Timeout/);
  assert.throws(() => validateApiRequest({ method: "GET", url: "https://api.publicdomain.com", headers: { Host: "localhost" } }), /not allowed/);
});

test("localhost and private IPv4 destinations are blocked before execution", async () => {
  const client = mockClient();
  for (const url of ["http://localhost/admin", "http://127.0.0.1/admin", "http://10.0.0.8/admin", "http://169.254.169.254/latest/meta-data"]) {
    await assert.rejects(executeApiRequest({ method: "GET", url }, { httpClient: client, resolveHost: safeResolver }), { code: "INVALID_URL" });
  }
  assert.equal(client.calls.length, 0);
});

test("DNS results containing a private address are rejected", async () => {
  const client = mockClient();
  const resolver = async () => [
    { address: "93.184.216.34", family: 4 },
    { address: "192.168.1.10", family: 4 },
  ];
  await assert.rejects(executeApiRequest({ method: "GET", url: "https://api.publicdomain.com" }, { httpClient: client, resolveHost: resolver }), { code: "INVALID_URL" });
  assert.equal(client.calls.length, 0);
});

test("redirects are not followed, including redirects to private addresses", async () => {
  const client = mockClient({ status: 302, statusText: "Found", headers: { location: "http://127.0.0.1/admin" }, data: Buffer.alloc(0) });
  const result = await executeApiRequest({ method: "GET", url: "https://api.publicdomain.com" }, { httpClient: client, resolveHost: safeResolver });

  assert.equal(result.status, 302);
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].maxRedirects, 0);
});

test("timeout and response-size failures use safe error categories", async () => {
  const timeoutClient = { async request() { throw Object.assign(new Error("socket timeout"), { code: "ECONNABORTED" }); } };
  await assert.rejects(executeApiRequest({ method: "GET", url: "https://api.publicdomain.com", timeout: 25 }, { httpClient: timeoutClient, resolveHost: safeResolver }), (error) => error.code === "REQUEST_TIMEOUT" && error.statusCode === 504);

  const sizeClient = { async request(config) {
    assert.equal(config.maxContentLength, MAX_RESPONSE_BYTES);
    throw Object.assign(new Error("maxContentLength size of 5242880 exceeded"), { code: "ERR_BAD_RESPONSE" });
  } };
  await assert.rejects(executeApiRequest({ method: "GET", url: "https://api.publicdomain.com" }, { httpClient: sizeClient, resolveHost: safeResolver }), (error) => error instanceof RequestExecutionError && error.code === "RESPONSE_TOO_LARGE" && error.statusCode === 502);
});

test("DNS and connection errors are categorized without exposing low-level detail", async () => {
  const resolver = async () => { throw Object.assign(new Error("host details"), { code: "ENOTFOUND" }); };
  await assert.rejects(executeApiRequest({ method: "GET", url: "https://api.publicdomain.com" }, { httpClient: mockClient(), resolveHost: resolver }), (error) => error.code === "DNS_ERROR" && !error.message.includes("host details"));

  const connectClient = { async request() { throw Object.assign(new Error("private socket detail"), { code: "ECONNREFUSED" }); } };
  await assert.rejects(executeApiRequest({ method: "GET", url: "https://api.publicdomain.com" }, { httpClient: connectClient, resolveHost: safeResolver }), (error) => error.code === "CONNECTION_ERROR" && !error.message.includes("private socket detail"));
});
