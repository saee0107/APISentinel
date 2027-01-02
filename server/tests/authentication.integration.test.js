import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createApp } from "../app.js";
import { closeDatabase, connectDatabase, isDatabaseConnected, mongoose } from "../config/database.js";
import User from "../models/User.js";
import TestResult from "../models/TestResult.js";
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from "../utils/generateToken.js";

process.env.NODE_ENV = "test";
const runDatabaseTests = process.env.RUN_DB_TESTS === "1";

function isolatedDatabaseUri(sourceUri) {
  const uri = new URL(sourceUri);
  const currentName = uri.pathname.split("/").filter(Boolean).at(-1) || "apisentinel";
  uri.pathname = `/${currentName}_phase6_auth_test_${process.pid}`;
  return uri.toString();
}

async function withServer(app, callback) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    return await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
}

async function postJson(baseUrl, path, body, extraHeaders = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  return { response, body: await response.json() };
}

async function putJson(baseUrl, path, body, token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { response, body: await response.json() };
}

test("registration, login, bearer profile, and safe user responses work with MongoDB", {
  skip: runDatabaseTests ? false : "Set RUN_DB_TESTS=1 and MONGODB_URI to run authentication integration tests",
}, async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI is required when RUN_DB_TESTS=1");
  const previousSecret = process.env.JWT_SECRET;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith("replace_with_")) {
    process.env.JWT_SECRET = randomBytes(48).toString("base64url");
  }
  const uri = isolatedDatabaseUri(process.env.MONGODB_URI);

  try {
    assert.equal(await connectDatabase(uri), true);
    assert.equal(isDatabaseConnected(), true);
    await mongoose.connection.dropDatabase();
    await User.init();

    await withServer(createApp(), async (baseUrl) => {
      const password = "correct-horse-8";
      const email = `auth-${randomUUID()}@example.test`;

      const missing = await postJson(baseUrl, "/api/auth/register", {});
      assert.equal(missing.response.status, 400);

      const invalidEmail = await postJson(baseUrl, "/api/auth/register", {
        name: "Invalid email", email: "not-an-email", password,
      });
      assert.equal(invalidEmail.response.status, 400);

      const shortPassword = await postJson(baseUrl, "/api/auth/register", {
        name: "Short password", email, password: "short",
      });
      assert.equal(shortPassword.response.status, 400);

      const registration = await postJson(baseUrl, "/api/auth/register", {
        name: " Auth Test User ", email: email.toUpperCase(), password, role: "admin",
      });
      assert.equal(registration.response.status, 201);
      assert.equal(registration.body.success, true);
      assert.equal(registration.body.user.name, "Auth Test User");
      assert.equal(registration.body.user.email, email);
      assert.equal(registration.body.user.role, "user");
      assert.equal(registration.body.user.theme, "Dark");
      assert.equal(registration.body.user.defaultTimeout, 30000);
      assert.equal(Object.hasOwn(registration.body.user, "password"), false);
      assert.equal(typeof registration.body.token, "string");

      const duplicate = await postJson(baseUrl, "/api/auth/register", {
        name: "Duplicate", email, password,
      });
      assert.equal(duplicate.response.status, 409);

      const storedUser = await User.findById(registration.body.user.id).select("+password");
      assert.match(storedUser.password, /^\$2[aby]\$/);
      assert.equal(await bcrypt.compare(password, storedUser.password), true);
      assert.equal(await bcrypt.compare("different-password", storedUser.password), false);

      const login = await postJson(baseUrl, "/api/auth/login", { email: email.toUpperCase(), password });
      assert.equal(login.response.status, 200);
      assert.equal(Object.hasOwn(login.body.user, "password"), false);
      assert.equal(typeof login.body.token, "string");

      const wrongPassword = await postJson(baseUrl, "/api/auth/login", { email, password: "incorrect-password" });
      const unknownEmail = await postJson(baseUrl, "/api/auth/login", { email: "missing@example.test", password });
      assert.equal(wrongPassword.response.status, 401);
      assert.equal(unknownEmail.response.status, 401);
      assert.equal(wrongPassword.body.message, "Invalid email or password");
      assert.equal(unknownEmail.body.message, wrongPassword.body.message);

      const noToken = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(noToken.status, 401);
      const invalidToken = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: "Bearer not-a-jwt" } });
      assert.equal(invalidToken.status, 401);

      const current = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${registration.body.token}` },
      });
      const currentBody = await current.json();
      assert.equal(current.status, 200);
      assert.equal(currentBody.user.id, registration.body.user.id);
      assert.equal(Object.hasOwn(currentBody.user, "password"), false);

      const unauthenticatedUpdate = await fetch(`${baseUrl}/api/auth/me`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "No token" }),
      });
      assert.equal(unauthenticatedUpdate.status, 401);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { name: "   " }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { email: "bad-email" }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { theme: "Neon" }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { defaultTimeout: 30001 }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { defaultTimeout: 1500.5 }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { name: "No role", role: "admin" }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", { name: "No password", password: "changed-password" }, registration.body.token)).response.status, 400);
      assert.equal((await putJson(baseUrl, "/api/auth/me", {}, registration.body.token)).response.status, 400);

      const originalPasswordHash = (await User.findById(registration.body.user.id).select("+password")).password;
      const emailOwner = await User.create({ name: "Email Owner", email: `email-owner-${randomUUID()}@example.test`, password });
      const duplicateEmail = await putJson(baseUrl, "/api/auth/me", { email: emailOwner.email }, registration.body.token);
      assert.equal(duplicateEmail.response.status, 409);
      assert.equal((await User.findOne({ email }))._id.toString(), registration.body.user.id);

      const updatedProfile = await putJson(baseUrl, "/api/auth/me", {
        name: " Updated Account ", email: `UPDATED-${randomUUID()}@example.test`, theme: "System", defaultTimeout: 10000,
      }, registration.body.token);
      assert.equal(updatedProfile.response.status, 200);
      assert.equal(updatedProfile.body.user.name, "Updated Account");
      assert.equal(updatedProfile.body.user.email, updatedProfile.body.user.email.toLowerCase());
      assert.equal(updatedProfile.body.user.theme, "System");
      assert.equal(updatedProfile.body.user.defaultTimeout, 10000);
      assert.equal(updatedProfile.body.user.role, "user");
      assert.equal(Object.hasOwn(updatedProfile.body.user, "password"), false);
      const persistedProfile = await User.findById(registration.body.user.id).select("+password");
      assert.equal(persistedProfile.password, originalPasswordHash);
      assert.equal(persistedProfile.theme, "System");
      assert.equal(persistedProfile.defaultTimeout, 10000);
      const unchangedEmailOwner = await User.findById(emailOwner._id);
      assert.equal(unchangedEmailOwner.name, "Email Owner");

      const blockedExecution = await fetch(`${baseUrl}/api/requests/execute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${registration.body.token}`,
        },
        body: JSON.stringify({ method: "GET", url: "http://127.0.0.1/admin" }),
      });
      const blockedExecutionBody = await blockedExecution.json();
      assert.equal(blockedExecution.status, 400);
      assert.equal(blockedExecutionBody.error.code, "INVALID_URL");

      const testRun = await postJson(baseUrl, "/api/tests/execute", {
        request: {
          method: "POST",
          url: "http://127.0.0.1/admin",
          headers: { Authorization: "Bearer request-secret", "X-Api-Key": "api-key-secret" },
          body: { password: "body-secret" },
        },
        assertions: [{ type: "STATUS_CODE", expected: 200 }],
      }, { Authorization: `Bearer ${registration.body.token}` });
      assert.equal(testRun.response.status, 200, JSON.stringify(testRun.body));
      assert.equal(testRun.body.data.status, "error");
      assert.equal(testRun.body.data.executionError.code, "INVALID_URL");
      assert.ok(testRun.body.data.id);
      const storedTestRun = await TestResult.findById(testRun.body.data.id).lean();
      assert.equal(Object.hasOwn(storedTestRun, "headers"), false);
      assert.equal(Object.hasOwn(storedTestRun, "body"), false);
      assert.doesNotMatch(JSON.stringify(storedTestRun), /request-secret|api-key-secret|body-secret/);

      const otherUser = await User.create({ name: "Other User", email: `other-${randomUUID()}@example.test`, password });
      const otherResult = await TestResult.create({ owner: otherUser._id, status: "passed", summary: { total: 1, passed: 1, failed: 0 } });
      const ownResultsResponse = await fetch(`${baseUrl}/api/tests/results?page=1&limit=10`, {
        headers: { Authorization: `Bearer ${registration.body.token}` },
      });
      const ownResults = await ownResultsResponse.json();
      assert.equal(ownResultsResponse.status, 200);
      assert.equal(ownResults.pagination.total, 1);
      assert.equal(ownResults.data[0].id, testRun.body.data.id);

      const ownResultResponse = await fetch(`${baseUrl}/api/tests/results/${testRun.body.data.id}`, {
        headers: { Authorization: `Bearer ${registration.body.token}` },
      });
      assert.equal(ownResultResponse.status, 200);

      const otherResultResponse = await fetch(`${baseUrl}/api/tests/results/${otherResult._id}`, {
        headers: { Authorization: `Bearer ${registration.body.token}` },
      });
      assert.equal(otherResultResponse.status, 404);

      const expiredToken = jwt.sign(
        { sub: registration.body.user.id },
        process.env.JWT_SECRET,
        { algorithm: JWT_ALGORITHM, issuer: JWT_ISSUER, audience: JWT_AUDIENCE, expiresIn: "-1s" },
      );
      const expired = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${expiredToken}` } });
      assert.equal(expired.status, 401);

      await User.findByIdAndDelete(registration.body.user.id);
      const deletedUserToken = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${registration.body.token}` },
      });
      assert.equal(deletedUserToken.status, 401);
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
