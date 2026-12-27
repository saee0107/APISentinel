import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { closeDatabase, connectDatabase, mongoose } from "../config/database.js";
import ExecutionHistory from "../models/ExecutionHistory.js";
import QualityAnalysis from "../models/QualityAnalysis.js";
import User from "../models/User.js";
import { generateToken } from "../utils/generateToken.js";

const runDatabaseTests = process.env.RUN_DB_TESTS === "1";
function isolatedDatabaseUri(source) { const uri = new URL(source); const base = uri.pathname.split("/").filter(Boolean).at(-1) || "apisentinel"; uri.pathname = `/${base}_phase11_quality_test_${process.pid}`; return uri.toString(); }
async function withServer(callback) { const server = createApp().listen(0, "127.0.0.1"); await once(server, "listening"); try { await callback(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve, reject) => { server.close((error) => error ? reject(error) : resolve()); server.closeAllConnections(); }); } }
async function call(base, path, token, body) { const response = await fetch(`${base}${path}`, { method: body ? "POST" : "GET", headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { response, data: await response.json() }; }

test("quality API requires auth, validates input, persists owned analysis, and blocks cross-account access", { skip: runDatabaseTests ? false : "Set RUN_DB_TESTS=1 and MONGODB_URI to run quality integration tests" }, async () => {
  assert.ok(process.env.MONGODB_URI);
  const oldSecret = process.env.JWT_SECRET;
  if (!oldSecret || oldSecret.length < 32 || oldSecret.startsWith("replace_with_")) process.env.JWT_SECRET = randomBytes(48).toString("base64url");
  try {
    assert.equal(await connectDatabase(isolatedDatabaseUri(process.env.MONGODB_URI)), true);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), ExecutionHistory.init(), QualityAnalysis.init()]);
    const owner = await User.create({ name: "Quality Owner", email: `quality-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const other = await User.create({ name: "Other Owner", email: `quality-other-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const token = generateToken(owner._id);
    const otherToken = generateToken(other._id);
    const history = await ExecutionHistory.create({ owner: owner._id, executionType: "request", method: "GET", url: "https://api.example.test/v1", responseStatus: 200, responseTime: 150, responseSize: 500, responseHeaderNames: ["content-type"], status: "success" });
    const otherHistory = await ExecutionHistory.create({ owner: other._id, executionType: "request", method: "GET", url: "https://api.example.test/private", responseStatus: 200, status: "success" });
    await withServer(async (base) => {
      assert.equal((await call(base, "/api/quality", null)).response.status, 401);
      assert.equal((await call(base, "/api/quality/analyze", token, {})).response.status, 400);
      assert.equal((await call(base, "/api/quality/analyze", token, { historyId: "not-an-id" })).response.status, 400);
      const analyzed = await call(base, "/api/quality/analyze", token, { historyId: String(history._id), responseBody: { profile: { api_key: "must-never-be-persisted" } } });
      assert.equal(analyzed.response.status, 201);
      assert.ok(analyzed.data.data.score >= 0 && analyzed.data.data.score <= 100);
      assert.ok(analyzed.data.data.findings.some(({ code }) => code === "sensitive_field_names"));
      const stored = await QualityAnalysis.findById(analyzed.data.data.id).lean();
      assert.equal(stored.owner.toString(), owner._id.toString());
      assert.equal(JSON.stringify(stored).includes("must-never-be-persisted"), false);
      assert.equal((await call(base, `/api/quality/analyze`, otherToken, { historyId: String(history._id) })).response.status, 404);
      assert.equal((await call(base, "/api/quality/analyze", token, { historyId: String(otherHistory._id), responseBody: "{broken" })).response.status, 400);
      assert.equal((await call(base, `/api/quality/${analyzed.data.data.id}`, otherToken)).response.status, 404);
      assert.equal((await call(base, "/api/quality", token)).data.pagination.total, 1);
      const qualityStats = await call(base, "/api/quality/stats", token);
      assert.equal(qualityStats.data.data.analyses, 1);
      assert.equal(qualityStats.data.data.averageScore, analyzed.data.data.score);
      assert.equal((await call(base, "/api/quality/stats", otherToken)).data.data.analyses, 0);
      assert.equal((await call(base, "/api/quality/stats?endDate=invalid", token)).response.status, 400);
    });
  } finally { await closeDatabase(); if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; }
});
