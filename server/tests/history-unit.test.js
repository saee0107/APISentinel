import assert from "node:assert/strict";
import test from "node:test";
import { executeRequestConfiguration } from "../controllers/requestController.js";
import {
  executionStatusFromHttpStatus,
  executionStatusFromTestStatus,
  recordExecutionHistory,
  redactHistoryUrl,
} from "../services/executionHistoryService.js";
import { RequestExecutionError } from "../services/requestExecutionService.js";
import { sanitizeResponseHeaders } from "../utils/safeResponse.js";

process.env.NODE_ENV ??= "test";

function responseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

test("history status mapping separates external failures from execution errors", () => {
  assert.equal(executionStatusFromHttpStatus(200), "success");
  assert.equal(executionStatusFromHttpStatus(399), "success");
  assert.equal(executionStatusFromHttpStatus(404), "failed");
  assert.equal(executionStatusFromHttpStatus(503), "failed");
  assert.equal(executionStatusFromTestStatus("passed"), "success");
  assert.equal(executionStatusFromTestStatus("failed"), "failed");
  assert.equal(executionStatusFromTestStatus("error"), "error");
});

test("history URLs omit sensitive query parameters", () => {
  assert.equal(redactHistoryUrl("https://api.example.com/items?id=1&access_token=private&api_key=secret"), "https://api.example.com/items?id=1");
  assert.equal(redactHistoryUrl("not a URL"), "not a URL");
});

test("response headers hide cookies and credentials before they reach the client", () => {
  assert.deepEqual(sanitizeResponseHeaders({
    "content-type": "application/json",
    "set-cookie": "session=secret",
    "www-authenticate": "Bearer realm=private",
    "x-access-token": "secret-value",
    "x-api-key": "private-key",
    "x-rate-limit": "100",
  }), { "content-type": "application/json", "x-rate-limit": "100" });
});

test("completed HTTP 404 execution is returned normally and recorded as failed", async () => {
  const response = responseRecorder();
  let history;
  await executeRequestConfiguration({ method: "GET", url: "https://api.example.com/items?token=secret" }, response, { owner: "owner-id" }, {
    executeApiRequest: async () => ({ status: 404, statusText: "Not Found", responseTime: 34, responseSize: 18 }),
    recordExecutionHistory: async (entry) => { history = entry; },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.status, 404);
  assert.equal(history.status, "failed");
  assert.equal(history.responseStatus, 404);
  assert.equal(history.responseTime, 34);
});

test("API execution responses redact sensitive response headers but retain ordinary metadata", async () => {
  const response = responseRecorder();
  await executeRequestConfiguration({ method: "GET", url: "https://api.example.com/items" }, response, {}, {
    executeApiRequest: async () => ({ status: 200, statusText: "OK", responseTime: 4, responseSize: 2, headers: { "content-type": "application/json", "set-cookie": "session=private", "www-authenticate": "Bearer", "x-access-token": "private", "x-rate-limit": "20" }, body: { ok: true } }),
    recordExecutionHistory: async () => {},
  });
  assert.deepEqual(response.body.data.headers, { "content-type": "application/json", "x-rate-limit": "20" });
});

test("successful POST execution records request metadata and response metrics", async () => {
  const response = responseRecorder();
  let history;
  await executeRequestConfiguration({ method: "POST", url: "https://api.example.com/users" }, response, { owner: "owner-id" }, {
    executeApiRequest: async () => ({ status: 201, statusText: "Created", responseTime: 19, responseSize: 72 }),
    recordExecutionHistory: async (entry) => { history = entry; },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(history.method, "POST");
  assert.equal(history.responseStatus, 201);
  assert.equal(history.status, "success");
  assert.equal(history.responseSize, 72);
});

test("successful GET execution creates a success history entry", async () => {
  const response = responseRecorder();
  let history;
  await executeRequestConfiguration({ method: "GET", url: "https://api.example.com/health" }, response, { owner: "owner-id" }, {
    executeApiRequest: async () => ({ status: 200, responseTime: 8, responseSize: 12 }),
    recordExecutionHistory: async (entry) => { history = entry; },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(history.executionType, "request");
  assert.equal(history.status, "success");
  assert.equal(history.method, "GET");
});

test("successful execution returns its saved history ID for quality analysis", async () => {
  const response = responseRecorder();
  await executeRequestConfiguration({ method: "GET", url: "https://api.example.com/health" }, response, { owner: "owner-id" }, {
    executeApiRequest: async () => ({ status: 200, responseTime: 8, responseSize: 12 }),
    recordExecutionHistory: async () => "owned-history-id",
  });
  assert.equal(response.body.historyId, "owned-history-id");
  assert.equal(response.body.data.historyId, "owned-history-id");
});

test("execution timeout is logged as error without changing its API response", async () => {
  const response = responseRecorder();
  let history;
  await executeRequestConfiguration({ method: "POST", url: "https://api.example.com" }, response, { owner: "owner-id" }, {
    executeApiRequest: async () => { throw new RequestExecutionError("REQUEST_TIMEOUT", "The external request timed out", 504); },
    recordExecutionHistory: async (entry) => { history = entry; },
  });

  assert.equal(response.statusCode, 504);
  assert.equal(response.body.error.code, "REQUEST_TIMEOUT");
  assert.equal(history.status, "error");
  assert.equal(history.errorCode, "REQUEST_TIMEOUT");
});

test("history persistence failures do not change an executed response", async () => {
  const response = responseRecorder();
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    await executeRequestConfiguration({ method: "POST", url: "https://api.example.com" }, response, { owner: "owner-id" }, {
      executeApiRequest: async () => ({ status: 201, responseTime: 12, responseSize: 30 }),
      recordExecutionHistory: async () => { throw new Error("database down"); },
    });
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.status, 201);
});

test("history writer fails open when persistence rejects the record", async () => {
  const saved = await recordExecutionHistory({ owner: "owner-id", executionType: "request", status: "success" }, {
    isReady: () => true,
    model: { async create() { throw new Error("private database detail"); } },
    logger: { error() {} },
  });
  assert.equal(saved, false);
});
