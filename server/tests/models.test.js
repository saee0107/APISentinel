import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import Collection from "../models/Collection.js";
import ExecutionHistory from "../models/ExecutionHistory.js";
import QualityAnalysis from "../models/QualityAnalysis.js";
import SavedRequest from "../models/SavedRequest.js";
import TestResult from "../models/TestResult.js";
import TestSuite from "../models/TestSuite.js";
import User from "../models/User.js";

const ownerId = () => new mongoose.Types.ObjectId();

test("all model modules import and define timestamped schemas", () => {
  for (const Model of [User, Collection, SavedRequest, TestSuite, TestResult, ExecutionHistory, QualityAnalysis]) {
    assert.equal(typeof Model, "function");
    assert.equal(Model.schema.options.timestamps, true);
  }
});

test("user schema requires identity fields, normalizes email, and defaults role", async () => {
  const user = new User({ name: " Jordan Davis ", email: " JORDAN@EXAMPLE.COM ", password: "secret-value" });

  assert.equal(user.name, "Jordan Davis");
  assert.equal(user.email, "jordan@example.com");
  assert.equal(user.role, "user");
  assert.equal(user.theme, "Dark");
  assert.equal(user.defaultTimeout, 30000);
  await user.validate();

  await assert.rejects(new User().validate(), (error) => {
    assert.ok(error.errors.name);
    assert.ok(error.errors.email);
    assert.ok(error.errors.password);
    return true;
  });

  const emailIndex = User.schema.indexes().find(([keys, options]) => keys.email === 1 && options.unique);
  assert.ok(emailIndex, "email should have a unique index");
});

test("user preferences restrict themes and request timeouts to the supported range", async () => {
  const user = new User({ name: "Preferences", email: "preferences@example.test", password: "safe-password", theme: "System", defaultTimeout: 10000 });
  await user.validate();
  assert.equal(user.theme, "System");
  assert.equal(user.defaultTimeout, 10000);

  const tooLong = new User({ name: "Preferences", email: "timeout@example.test", password: "safe-password", defaultTimeout: 30001 });
  await assert.rejects(tooLong.validate(), (error) => Boolean(error.errors.defaultTimeout));
});

test("user password validation enforces the bcrypt-compatible length range", async () => {
  const shortPassword = new User({ name: "Short", email: "short@example.test", password: "short" });
  await assert.rejects(shortPassword.validate(), (error) => Boolean(error.errors.password));

  const longUtf8Password = new User({
    name: "Long",
    email: "long@example.test",
    password: "é".repeat(37),
  });
  await assert.rejects(longUtf8Password.validate(), (error) => Boolean(error.errors.password));
});

test("collection requires a name and owner and defaults its request list", async () => {
  const collection = new Collection({ name: " Public API ", owner: ownerId() });
  assert.equal(collection.name, "Public API");
  assert.deepEqual(collection.requests, []);
  await collection.validate();
  await assert.rejects(new Collection().validate());
});

test("saved requests require a valid method, URL, name, and owner", async () => {
  const collectionId = ownerId();
  const request = new SavedRequest({
    name: " List users ",
    method: "GET",
    url: "https://api.example.test/users",
    owner: ownerId(),
    collection: collectionId,
  });
  assert.equal(request.name, "List users");
  assert.equal(request.collection.toString(), collectionId.toString());
  assert.equal(request.timeout, 10_000);
  assert.deepEqual(request.headers, []);
  assert.deepEqual(request.queryParams, []);
  await request.validate();
  assert.ok(SavedRequest.schema.indexes().some(([keys]) => keys.owner === 1 && keys.createdAt === -1));

  const invalidMethod = new SavedRequest({
    name: "Trace request",
    method: "TRACE",
    url: "https://api.example.test/users",
    owner: ownerId(),
  });
  await assert.rejects(invalidMethod.validate(), (error) => Boolean(error.errors.method));
  await assert.rejects(new SavedRequest().validate());
});

test("test suites validate configuration objects and default an empty test list", async () => {
  const collectionId = ownerId();
  const suite = new TestSuite({ name: "Smoke checks", owner: ownerId(), collection: collectionId });
  assert.equal(suite.collection.toString(), collectionId.toString());
  assert.deepEqual(suite.tests, []);
  await suite.validate();
  await assert.rejects(new TestSuite().validate());

  suite.tests.push({ name: "Has status", target: "status", operator: "equals", expected: 200 });
  await suite.validate();
  suite.tests[0].target = "cookie";
  await assert.rejects(suite.validate(), (error) => Boolean(error.errors["tests.0.target"]));

  suite.tests[0].target = "status";
  suite.assertions.push({ type: "STATUS_CODE", expected: 200 });
  suite.request = { method: "GET", url: "https://api.example.com" };
  await suite.validate();
});

test("test results validate status and default execution time and assertions", async () => {
  const result = new TestResult({ owner: ownerId(), status: "passed" });
  assert.ok(result.executedAt instanceof Date);
  assert.deepEqual(result.assertions, []);
  assert.deepEqual(result.summary.toObject(), { total: 0, passed: 0, failed: 0 });
  await result.validate();

  const invalidResult = new TestResult({ owner: ownerId(), status: "unknown" });
  await assert.rejects(invalidResult.validate(), (error) => Boolean(error.errors.status));
  await assert.rejects(new TestResult().validate());
});
