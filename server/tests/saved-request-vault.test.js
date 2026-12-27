import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeSavedRequestInput,
  publicSavedRequest,
  savedRequestExecutionConfig,
} from "../utils/savedRequestConfig.js";
import { removeSensitiveBodyFields } from "../utils/savedRequestVault.js";

process.env.NODE_ENV ??= "test";
process.env.JWT_SECRET ??= "unit-test-jwt-secret-that-is-long-enough-32-bytes";
process.env.SAVED_REQUEST_ENCRYPTION_KEY ??= "unit-test-encryption-key-that-is-long-enough-32-bytes";

test("saved request credentials and bodies are encrypted at rest and masked in API views", () => {
  const protectedConfig = normalizeSavedRequestInput({
    method: "POST",
    url: "https://api.publicdomain.com/users?access_token=url-secret&page=1",
    headers: { Authorization: "Bearer auth-secret", Accept: "application/json" },
    queryParams: { api_key: "query-secret" },
    body: { username: "sample", nested: { password: "body-secret" } },
  });

  const serialized = JSON.stringify(protectedConfig);
  for (const secret of ["url-secret", "auth-secret", "query-secret", "body-secret"]) assert.equal(serialized.includes(secret), false);
  assert.doesNotMatch(protectedConfig.url, /access_token/);

  const document = {
    _id: "64b000000000000000000001",
    name: "Create user",
    ...protectedConfig,
    collection: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const publicView = publicSavedRequest(document);
  assert.equal(publicView.headers.find(({ key }) => key === "Authorization").value, "[REDACTED]");
  assert.equal(publicView.queryParams.find(({ key }) => key === "api_key").value, "[REDACTED]");
  assert.equal(publicView.body.nested.password, "[REDACTED]");
  assert.equal(JSON.stringify(publicView).includes("auth-secret"), false);

  const executionConfig = savedRequestExecutionConfig(document);
  assert.equal(executionConfig.headers.Authorization, "Bearer auth-secret");
  assert.equal(executionConfig.queryParams.api_key, "query-secret");
  assert.deepEqual(executionConfig.body, { username: "sample", nested: { password: "body-secret" } });
  assert.deepEqual(removeSensitiveBodyFields(document.body), { username: "sample", nested: {} });
});
