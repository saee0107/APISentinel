import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { closeDatabase, connectDatabase, isDatabaseConnected, mongoose } from "../config/database.js";
import ExecutionHistory from "../models/ExecutionHistory.js";
import SavedRequest from "../models/SavedRequest.js";
import TestResult from "../models/TestResult.js";
import User from "../models/User.js";
import { normalizeSavedRequestInput } from "../utils/savedRequestConfig.js";
import { generateToken } from "../utils/generateToken.js";

const runDatabaseTests = process.env.RUN_DB_TESTS === "1";
function isolatedDatabaseUri(source) { const uri = new URL(source); const base = uri.pathname.split("/").filter(Boolean).at(-1) || "apisentinel"; uri.pathname = `/${base}_phase16_3_results_test_${process.pid}`; return uri.toString(); }
async function withServer(callback) { const server = createApp().listen(0, "127.0.0.1"); await once(server, "listening"); try { await callback(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve, reject) => { server.close((error) => error ? reject(error) : resolve()); server.closeAllConnections(); }); } }
async function api(base, path, token, body) { const response = await fetch(`${base}${path}`, { method: body ? "POST" : "GET", headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { response, data: await response.json() }; }

test("test execution loads owned saved requests, stores real outcomes, and retrieves results privately", { skip: runDatabaseTests ? false : "Set RUN_DB_TESTS=1 and MONGODB_URI to run test result integration tests" }, async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI is required when RUN_DB_TESTS=1");
  const previousSecret = process.env.JWT_SECRET;
  const previousEncryptionKey = process.env.SAVED_REQUEST_ENCRYPTION_KEY;
  if (!previousSecret || previousSecret.length < 32 || previousSecret.startsWith("replace_with_")) process.env.JWT_SECRET = randomBytes(48).toString("base64url");
  process.env.SAVED_REQUEST_ENCRYPTION_KEY = randomBytes(48).toString("base64url");
  try {
    assert.equal(await connectDatabase(isolatedDatabaseUri(process.env.MONGODB_URI)), true);
    assert.equal(isDatabaseConnected(), true);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), SavedRequest.init(), TestResult.init(), ExecutionHistory.init()]);
    const owner = await User.create({ name: "Test Runner", email: `test-runner-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const other = await User.create({ name: "Other Runner", email: `other-runner-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const ownerToken = generateToken(owner._id);
    const otherToken = generateToken(other._id);
    const requestConfig = normalizeSavedRequestInput({ method: "GET", url: "http://127.0.0.1/private?api_key=never-return-this", headers: { Authorization: "Bearer never-return-this" }, timeout: 1000 });
    const savedRequest = await SavedRequest.create({ ...requestConfig, name: "Blocked private target", owner: owner._id });

    await withServer(async (base) => {
      assert.equal((await api(base, "/api/tests/results", null)).response.status, 401);
      const missing = await api(base, "/api/tests/execute", ownerToken, { savedRequestId: String(savedRequest._id), assertions: [] });
      assert.equal(missing.response.status, 400);
      const invalidDefinition = await api(base, "/api/tests/execute", ownerToken, { savedRequestId: String(savedRequest._id), assertions: [{ type: "CUSTOM_JS", expected: "return true" }] });
      assert.equal(invalidDefinition.response.status, 400);
      const mismatched = await api(base, "/api/tests/execute", ownerToken, { savedRequestId: String(savedRequest._id), request: { method: "GET", url: "https://api.example.org" }, assertions: [{ type: "STATUS_CODE", expected: 200 }] });
      assert.equal(mismatched.response.status, 400);
      const crossUserRequest = await api(base, "/api/tests/execute", otherToken, { savedRequestId: String(savedRequest._id), assertions: [{ type: "STATUS_CODE", expected: 200 }] });
      assert.equal(crossUserRequest.response.status, 404);

      const executed = await api(base, "/api/tests/execute", ownerToken, { savedRequestId: String(savedRequest._id), assertions: [{ type: "STATUS_CODE", expected: 200 }] });
      assert.equal(executed.response.status, 200);
      assert.equal(executed.data.data.status, "error");
      assert.equal(executed.data.data.executionError.code, "INVALID_URL");
      assert.equal(executed.data.data.savedRequest, String(savedRequest._id));
      assert.doesNotMatch(JSON.stringify(executed.data), /never-return-this/);

      const stored = await TestResult.findById(executed.data.data.id).lean();
      assert.equal(String(stored.owner), String(owner._id));
      assert.equal(String(stored.savedRequest), String(savedRequest._id));
      const history = await ExecutionHistory.findOne({ owner: owner._id, testResult: stored._id }).lean();
      assert.equal(String(history.savedRequest), String(savedRequest._id));
      assert.equal(history.status, "error");
      assert.doesNotMatch(JSON.stringify(stored), /never-return-this/);

      const listed = await api(base, "/api/tests/results?page=1&limit=20", ownerToken);
      assert.equal(listed.response.status, 200);
      assert.equal(listed.data.pagination.total, 1);
      assert.equal(listed.data.data[0].id, executed.data.data.id);
      const otherList = await api(base, "/api/tests/results", otherToken);
      assert.equal(otherList.data.pagination.total, 0);
      const ownerStats = await api(base, "/api/tests/results/stats", ownerToken);
      assert.deepEqual({ total: ownerStats.data.data.totalTests, passed: ownerStats.data.data.passedTests, failed: ownerStats.data.data.failedTests, errors: ownerStats.data.data.errorTests }, { total: 1, passed: 0, failed: 1, errors: 1 });
      assert.equal((await api(base, "/api/tests/results/stats", otherToken)).data.data.totalTests, 0);
      assert.equal((await api(base, "/api/tests/results/stats?startDate=invalid", ownerToken)).response.status, 400);
      const crossUserResult = await api(base, `/api/tests/results/${executed.data.data.id}`, otherToken);
      assert.equal(crossUserResult.response.status, 404);
    });
  } finally {
    if (isDatabaseConnected()) { await mongoose.connection.dropDatabase(); await closeDatabase(); }
    if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret;
    if (previousEncryptionKey === undefined) delete process.env.SAVED_REQUEST_ENCRYPTION_KEY; else process.env.SAVED_REQUEST_ENCRYPTION_KEY = previousEncryptionKey;
  }
});
