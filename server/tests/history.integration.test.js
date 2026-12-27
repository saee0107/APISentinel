import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { closeDatabase, connectDatabase, isDatabaseConnected, mongoose } from "../config/database.js";
import ExecutionHistory from "../models/ExecutionHistory.js";
import User from "../models/User.js";
import { generateToken } from "../utils/generateToken.js";

process.env.NODE_ENV = "test";
const runDatabaseTests = process.env.RUN_DB_TESTS === "1";

function isolatedDatabaseUri(sourceUri) {
  const uri = new URL(sourceUri);
  const currentName = uri.pathname.split("/").filter(Boolean).at(-1) || "apisentinel";
  uri.pathname = `/${currentName}_phase10_history_test_${process.pid}`;
  return uri.toString();
}

async function withServer(app, callback) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try { return await callback(`http://127.0.0.1:${server.address().port}`); }
  finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
}

async function api(baseUrl, path, token, { method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { response, body: await response.json() };
}

test("execution history is private, filterable, pageable, searchable, and clearable", {
  skip: runDatabaseTests ? false : "Set RUN_DB_TESTS=1 and MONGODB_URI to run execution history integration tests",
}, async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI is required when RUN_DB_TESTS=1");
  const previousSecret = process.env.JWT_SECRET;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith("replace_with_")) {
    process.env.JWT_SECRET = randomBytes(48).toString("base64url");
  }
  try {
    assert.equal(await connectDatabase(isolatedDatabaseUri(process.env.MONGODB_URI)), true);
    assert.equal(isDatabaseConnected(), true);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), ExecutionHistory.init()]);

    const owner = await User.create({ name: "History Owner", email: `history-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const other = await User.create({ name: "Other User", email: `history-other-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const ownerToken = generateToken(owner._id);
    const otherToken = generateToken(other._id);
    const savedRequestId = new mongoose.Types.ObjectId();
    const testResultId = new mongoose.Types.ObjectId();
    const jan1 = new Date("2025-01-01T10:00:00.000Z");
    const jan2 = new Date("2025-01-02T10:00:00.000Z");
    const jan3 = new Date("2025-01-03T10:00:00.000Z");

    const seeded = await ExecutionHistory.create([
      { owner: owner._id, executionType: "request", method: "GET", url: "https://api.example.com/users", responseStatus: 200, responseTime: 100, responseSize: 40, status: "success", executedAt: jan1, savedRequest: savedRequestId },
      { owner: owner._id, executionType: "request", method: "POST", url: "https://api.example.com/users", responseStatus: 404, responseTime: 200, responseSize: 32, status: "failed", executedAt: jan2 },
      { owner: owner._id, executionType: "request", method: "GET", url: "https://api.example.com/slow", status: "error", errorCode: "REQUEST_TIMEOUT", errorMessage: "The external request timed out", executedAt: jan3 },
      { owner: owner._id, executionType: "test", method: "PATCH", url: "https://api.example.com/profile", responseStatus: 500, responseTime: 300, responseSize: 88, status: "failed", executedAt: jan3, testResult: testResultId },
    ]);
    const otherHistory = await ExecutionHistory.create({ owner: other._id, executionType: "request", method: "GET", url: "https://other.example.com/", responseStatus: 200, responseTime: 20, responseSize: 4, status: "success" });

    await withServer(createApp(), async (baseUrl) => {
      const testExecution = await api(baseUrl, "/api/tests/execute", ownerToken, {
        method: "POST",
        body: { request: { method: "GET", url: "http://127.0.0.1/admin" }, assertions: [{ type: "STATUS_CODE", expected: 200 }] },
      });
      assert.equal(testExecution.response.status, 200);
      assert.equal(testExecution.body.data.status, "error");
      const testHistory = await ExecutionHistory.findOne({ testResult: testExecution.body.data.id, owner: owner._id }).lean();
      assert.equal(testHistory.executionType, "test");
      assert.equal(testHistory.status, "error");
      assert.equal(testHistory.errorCode, "INVALID_URL");

      const requestExecution = await api(baseUrl, "/api/requests/execute", ownerToken, {
        method: "POST",
        body: { method: "POST", url: "http://127.0.0.1/admin?access_token=do-not-store", body: { sample: true } },
      });
      assert.equal(requestExecution.response.status, 400);
      const requestHistory = await ExecutionHistory.findOne({ owner: owner._id, executionType: "request" }).lean();
      assert.equal(requestHistory.status, "error");
      assert.doesNotMatch(requestHistory.url, /do-not-store|access_token/);

      const all = await api(baseUrl, "/api/history?page=1&limit=2", ownerToken);
      assert.equal(all.response.status, 200);
      assert.equal(all.body.pagination.total, 6);
      assert.equal(all.body.data.length, 2);
      const secondPage = await api(baseUrl, "/api/history?page=2&limit=2", ownerToken);
      assert.equal(secondPage.body.data.length, 2);

      const getOnly = await api(baseUrl, "/api/history?method=get", ownerToken);
      assert.equal(getOnly.body.data.every(({ method }) => method === "GET"), true);
      const failedOnly = await api(baseUrl, "/api/history?status=failed", ownerToken);
      assert.equal(failedOnly.body.pagination.total, 2);
      const testsOnly = await api(baseUrl, "/api/history?executionType=test", ownerToken);
      assert.equal(testsOnly.body.pagination.total, 2);
      const bySavedRequest = await api(baseUrl, `/api/history?savedRequest=${savedRequestId}`, ownerToken);
      assert.equal(bySavedRequest.body.pagination.total, 1);
      const dateRange = await api(baseUrl, "/api/history?startDate=2025-01-02T00:00:00Z&endDate=2025-01-02T23:59:59Z", ownerToken);
      assert.equal(dateRange.body.pagination.total, 1);
      const reverseDateRange = await api(baseUrl, "/api/history?startDate=2025-01-04&endDate=2025-01-01", ownerToken);
      assert.equal(reverseDateRange.response.status, 400);
      const invalidDate = await api(baseUrl, "/api/history?startDate=not-a-date", ownerToken);
      assert.equal(invalidDate.response.status, 400);
      const search = await api(baseUrl, "/api/history?search=users", ownerToken);
      assert.equal(search.body.pagination.total, 2);

      const stats = await api(baseUrl, "/api/history/stats", ownerToken);
      assert.deepEqual(stats.body.data, {
        totalExecutions: 6,
        successfulExecutions: 1,
        failedExecutions: 2,
        errorExecutions: 3,
        averageResponseTime: 200,
        successRate: 16.67,
      });
      const dashboardStats = await api(baseUrl, "/api/history/stats?executionType=request&startDate=2025-01-01T00:00:00Z&endDate=2025-01-02T23:59:59Z&includeCharts=true", ownerToken);
      assert.equal(dashboardStats.body.data.totalExecutions, 2);
      assert.equal(dashboardStats.body.data.successfulExecutions, 1);
      assert.equal(dashboardStats.body.data.failedExecutions, 1);
      assert.equal(dashboardStats.body.data.successRate, 50);
      assert.deepEqual(dashboardStats.body.data.activity.map(({ date }) => date), ["2025-01-01", "2025-01-02"]);
      assert.equal(dashboardStats.body.data.statusDistribution.reduce((sum, item) => sum + item.value, 0), 2);
      const otherDashboardStats = await api(baseUrl, "/api/history/stats?executionType=request&includeCharts=true", otherToken);
      assert.equal(otherDashboardStats.body.data.totalExecutions, 1);
      assert.equal(otherDashboardStats.body.data.averageResponseTime, 20);
      assert.equal((await api(baseUrl, "/api/history/stats?startDate=invalid", ownerToken)).response.status, 400);

      const detail = await api(baseUrl, `/api/history/${seeded[0]._id}`, ownerToken);
      assert.equal(detail.response.status, 200);
      assert.equal(detail.body.data.responseStatus, 200);
      assert.equal(detail.body.data.savedRequest, String(savedRequestId));
      const anotherUsersDetail = await api(baseUrl, `/api/history/${otherHistory._id}`, ownerToken);
      assert.equal(anotherUsersDetail.response.status, 404);
      const invalidId = await api(baseUrl, "/api/history/not-an-id", ownerToken);
      assert.equal(invalidId.response.status, 404);

      const deleted = await api(baseUrl, `/api/history/${seeded[0]._id}`, ownerToken, { method: "DELETE" });
      assert.equal(deleted.response.status, 200);
      assert.equal((await api(baseUrl, `/api/history/${seeded[0]._id}`, ownerToken)).response.status, 404);
      const cleared = await api(baseUrl, "/api/history", ownerToken, { method: "DELETE" });
      assert.equal(cleared.body.deletedCount, 5);
      assert.equal(await ExecutionHistory.countDocuments({ owner: owner._id }), 0);
      assert.equal(await ExecutionHistory.countDocuments({ owner: other._id }), 1);
    });
  } finally {
    if (isDatabaseConnected()) {
      await mongoose.connection.dropDatabase();
      await closeDatabase();
    }
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
