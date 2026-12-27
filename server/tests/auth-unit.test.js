import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { adminOnly, requireRole } from "../middleware/roleMiddleware.js";
import { generateToken, JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from "../utils/generateToken.js";

function mockResponse() {
  return {
    statusCode: undefined,
    body: undefined,
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("JWT generation requires a configured secret and signs a seven-day HS256 token", () => {
  const previousSecret = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  assert.throws(() => generateToken(new mongoose.Types.ObjectId()), /JWT_SECRET/);

  const secret = randomBytes(48).toString("base64url");
  process.env.JWT_SECRET = secret;
  try {
    const userId = new mongoose.Types.ObjectId().toString();
    const token = generateToken(userId);
    const payload = jwt.verify(token, secret, {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    assert.equal(payload.sub, userId);
    assert.ok(payload.exp - payload.iat >= 7 * 24 * 60 * 60 - 1);
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("role middleware returns 401 without authentication and 403 without the required role", () => {
  const unauthenticatedResponse = mockResponse();
  adminOnly({}, unauthenticatedResponse, () => assert.fail("next should not be called"));
  assert.equal(unauthenticatedResponse.statusCode, 401);

  const userResponse = mockResponse();
  requireRole("admin")({ user: { role: "user" } }, userResponse, () => assert.fail("next should not be called"));
  assert.equal(userResponse.statusCode, 403);
});

test("role middleware permits a matching role", () => {
  let nextCalled = false;
  const response = mockResponse();
  adminOnly({ user: { role: "admin" } }, response, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});
