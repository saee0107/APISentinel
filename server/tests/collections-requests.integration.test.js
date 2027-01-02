import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { closeDatabase, connectDatabase, isDatabaseConnected, mongoose } from "../config/database.js";
import Collection from "../models/Collection.js";
import SavedRequest from "../models/SavedRequest.js";
import User from "../models/User.js";
import { generateToken } from "../utils/generateToken.js";

process.env.NODE_ENV = "test";
const runDatabaseTests = process.env.RUN_DB_TESTS === "1";

function isolatedDatabaseUri(sourceUri) {
  const uri = new URL(sourceUri);
  const currentName = uri.pathname.split("/").filter(Boolean).at(-1) || "apisentinel";
  uri.pathname = `/${currentName}_phase9_collections_test_${process.pid}`;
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

async function api(baseUrl, path, token, { method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { response, body: await response.json() };
}

test("collections and saved requests are owned, linked, encrypted, and manageable in MongoDB", {
  skip: runDatabaseTests ? false : "Set RUN_DB_TESTS=1 and MONGODB_URI to run collections integration tests",
}, async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI is required when RUN_DB_TESTS=1");
  const previousSecret = process.env.JWT_SECRET;
  const previousEncryptionKey = process.env.SAVED_REQUEST_ENCRYPTION_KEY;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith("replace_with_")) {
    process.env.JWT_SECRET = randomBytes(48).toString("base64url");
  }
  process.env.SAVED_REQUEST_ENCRYPTION_KEY = randomBytes(48).toString("base64url");
  const uri = isolatedDatabaseUri(process.env.MONGODB_URI);

  try {
    assert.equal(await connectDatabase(uri), true);
    assert.equal(isDatabaseConnected(), true);
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Collection.init(), SavedRequest.init()]);
    const owner = await User.create({ name: "Collection Owner", email: `owner-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const other = await User.create({ name: "Other Owner", email: `other-${randomUUID()}@example.test`, password: "correct-horse-8" });
    const ownerToken = generateToken(owner._id);
    const otherToken = generateToken(other._id);

    await withServer(createApp(), async (baseUrl) => {
      const createdCollection = await api(baseUrl, "/api/collections", ownerToken, {
        method: "POST", body: { name: "  Smoke checks  ", description: "Basic API requests" },
      });
      assert.equal(createdCollection.response.status, 201);
      assert.equal(createdCollection.body.data.name, "Smoke checks");
      const collectionId = createdCollection.body.data.id;
      const emptyCollection = await api(baseUrl, `/api/collections/${collectionId}`, ownerToken);
      assert.equal(emptyCollection.response.status, 200);
      assert.deepEqual(emptyCollection.body.data.requests, []);
      assert.equal(emptyCollection.body.data.requestCount, 0);
      const updatedCollection = await api(baseUrl, `/api/collections/${collectionId}`, ownerToken, {
        method: "PUT", body: { name: "Updated smoke checks", description: "Updated description" },
      });
      assert.equal(updatedCollection.response.status, 200);
      assert.equal(updatedCollection.body.data.name, "Updated smoke checks");
      const otherCollectionRequest = await api(baseUrl, "/api/requests", otherToken, {
        method: "POST",
        body: { name: "Cross-user request", method: "GET", url: "https://api.publicdomain.com", collection: collectionId },
      });
      assert.equal(otherCollectionRequest.response.status, 404);

      const createdRequest = await api(baseUrl, "/api/requests", ownerToken, {
        method: "POST",
        body: {
          name: "Create sample user",
          method: "POST",
          url: "https://api.example.com/users?access_token=url-secret",
          headers: { "Content-Type": "application/json", Authorization: "Bearer header-secret" },
          queryParams: { api_key: "query-secret", page: 2 },
          body: { username: "sample", password: "body-secret" },
          collection: collectionId,
          timeout: 5000,
        },
      });
      assert.equal(createdRequest.response.status, 201);
      assert.equal(createdRequest.body.data.headers.find(({ key }) => key.toLowerCase() === "authorization").value, "[REDACTED]");
      assert.equal(createdRequest.body.data.queryParams.find(({ key }) => key === "api_key").value, "[REDACTED]");
      assert.equal(createdRequest.body.data.body.password, "[REDACTED]");
      assert.doesNotMatch(createdRequest.body.data.url, /url-secret/);
      const requestId = createdRequest.body.data.id;

      const setBaseline = await api(baseUrl, `/api/requests/${requestId}/schema-baseline`, ownerToken, {
        method: "POST",
        body: {
          responseBody: { customer: { id: 17, name: "SENTINEL_RESPONSE_VALUE_946d" }, items: [{ code: "ITEM_ALPHA_51" }, { code: "ITEM_BETA_72", active: true }] },
          responseStatus: 200,
          contentType: "application/json",
          isJson: true,
        },
      });
      assert.equal(setBaseline.response.status, 200);
      assert.equal(setBaseline.body.data.schemaBaseline.fieldCount > 0, true);
      assert.equal(setBaseline.body.data.schemaBaseline.mayBeOutdated, false);
      assert.equal((await api(baseUrl, `/api/requests/${requestId}/schema-baseline`, otherToken, {
        method: "POST", body: { responseBody: { private: true }, responseStatus: 200, contentType: "application/json", isJson: true },
      })).response.status, 404);
      const baselineStored = await SavedRequest.findById(requestId).lean();
      assert.match(baselineStored.schemaBaseline.requestSignature, /^[a-f0-9]{64}$/);
      assert.match(JSON.stringify(baselineStored.schemaBaseline.schema), /customer|active/);
      assert.doesNotMatch(JSON.stringify(baselineStored.schemaBaseline), /SENTINEL_RESPONSE_VALUE_946d|ITEM_ALPHA_51|ITEM_BETA_72/);
      const updatedBaseline = await api(baseUrl, `/api/requests/${requestId}/schema-baseline`, ownerToken, {
        method: "POST",
        body: { responseBody: { customer: { id: "new-shape" }, updated: true }, responseStatus: 201, contentType: "application/json", isJson: true },
      });
      assert.equal(updatedBaseline.response.status, 200);
      assert.equal(updatedBaseline.body.data.schemaBaseline.mayBeOutdated, false);
      assert.match(JSON.stringify((await SavedRequest.findById(requestId).lean()).schemaBaseline.schema), /updated/);
      const invalidBaseline = await api(baseUrl, `/api/requests/${requestId}/schema-baseline`, ownerToken, {
        method: "POST", body: { responseBody: "plain text", responseStatus: 200, contentType: "text/plain", isJson: false },
      });
      assert.equal(invalidBaseline.response.status, 400);

      const stored = await SavedRequest.findById(requestId).lean();
      assert.doesNotMatch(JSON.stringify(stored), /header-secret|query-secret|url-secret|body-secret/);
      assert.match(stored.headers.find(({ key }) => key === "Authorization").value, /^apisentinel:v1:/);
      assert.match(stored.body, /^apisentinel:v1:/);

      const listedCollections = await api(baseUrl, "/api/collections?page=1&limit=10", ownerToken);
      assert.equal(listedCollections.response.status, 200);
      assert.equal(listedCollections.body.data[0].requestCount, 1);
      const collectionDetail = await api(baseUrl, `/api/collections/${collectionId}`, ownerToken);
      assert.equal(collectionDetail.response.status, 200);
      assert.equal(collectionDetail.body.data.requests[0].id, requestId);
      const otherCollection = await api(baseUrl, `/api/collections/${collectionId}`, otherToken);
      assert.equal(otherCollection.response.status, 404);
      const malformedCollection = await api(baseUrl, "/api/collections/not-an-id", ownerToken);
      assert.equal(malformedCollection.response.status, 404);

      const filteredByCollection = await api(baseUrl, `/api/requests?collection=${collectionId}&method=post`, ownerToken);
      assert.equal(filteredByCollection.response.status, 200);
      assert.equal(filteredByCollection.body.pagination.total, 1);
      const filteredByMethod = await api(baseUrl, "/api/requests?method=GET", ownerToken);
      assert.equal(filteredByMethod.body.pagination.total, 0);
      const invalidFilter = await api(baseUrl, "/api/requests?collection=invalid", ownerToken);
      assert.equal(invalidFilter.response.status, 400);
      const requestDetail = await api(baseUrl, `/api/requests/${requestId}`, ownerToken);
      assert.equal(requestDetail.response.status, 200);
      assert.equal((await api(baseUrl, "/api/requests/not-an-id", ownerToken)).response.status, 404);
      assert.equal((await api(baseUrl, `/api/requests/${requestId}`, otherToken)).response.status, 404);

      const updateRequest = await api(baseUrl, `/api/requests/${requestId}`, ownerToken, {
        method: "PUT",
        body: {
          name: "Updated sample user",
          headers: requestDetail.body.data.headers,
          queryParams: requestDetail.body.data.queryParams,
          body: requestDetail.body.data.body,
        },
      });
      assert.equal(updateRequest.response.status, 200);
      const preserved = await SavedRequest.findById(requestId).lean();
      assert.doesNotMatch(JSON.stringify(preserved), /header-secret|query-secret|body-secret/);

      const movedCollection = await api(baseUrl, "/api/collections", ownerToken, {
        method: "POST", body: { name: "Moved requests" },
      });
      const movedCollectionId = movedCollection.body.data.id;
      const moveRequest = await api(baseUrl, `/api/requests/${requestId}`, ownerToken, {
        method: "PUT", body: { collection: movedCollectionId },
      });
      assert.equal(moveRequest.response.status, 200);
      const oldCollectionDoc = await Collection.findById(collectionId).lean();
      const newCollectionDoc = await Collection.findById(movedCollectionId).lean();
      assert.equal(oldCollectionDoc.requests.some((id) => String(id) === requestId), false);
      assert.equal(newCollectionDoc.requests.some((id) => String(id) === requestId), true);

      const duplicate = await api(baseUrl, `/api/requests/${requestId}/duplicate`, ownerToken, { method: "POST", body: {} });
      assert.equal(duplicate.response.status, 201);
      assert.match(duplicate.body.data.name, /^Copy of Updated sample user/);
      assert.equal(duplicate.body.data.headers.some(({ key }) => key.toLowerCase() === "authorization"), false);
      assert.equal(duplicate.body.data.queryParams.some(({ key }) => key === "api_key"), false);
      assert.equal(Object.hasOwn(duplicate.body.data.body, "password"), false);
      assert.equal((await api(baseUrl, `/api/requests/${requestId}/duplicate`, otherToken, { method: "POST", body: {} })).response.status, 404);

      const unsafeUrlUpdate = await api(baseUrl, `/api/requests/${requestId}`, ownerToken, {
        method: "PUT", body: { url: "http://127.0.0.1/admin" },
      });
      assert.equal(unsafeUrlUpdate.response.status, 200);
      const outdatedBaseline = await api(baseUrl, `/api/requests/${requestId}`, ownerToken);
      assert.equal(outdatedBaseline.body.data.schemaBaseline.mayBeOutdated, true);
      const deleteBaseline = await api(baseUrl, `/api/requests/${requestId}/schema-baseline`, ownerToken, { method: "DELETE" });
      assert.equal(deleteBaseline.response.status, 200);
      assert.equal((await SavedRequest.findById(requestId).lean()).schemaBaseline, undefined);
      const executeSaved = await api(baseUrl, `/api/requests/${requestId}/execute`, ownerToken, { method: "POST", body: {} });
      assert.equal(executeSaved.response.status, 400);
      assert.equal(executeSaved.body.error.code, "INVALID_URL");
      assert.equal((await api(baseUrl, `/api/requests/${requestId}/execute`, otherToken, { method: "POST", body: {} })).response.status, 404);

      const deletedRequest = await api(baseUrl, `/api/requests/${requestId}`, ownerToken, { method: "DELETE" });
      assert.equal(deletedRequest.response.status, 200);
      assert.equal(await SavedRequest.exists({ _id: requestId }), null);
      assert.equal(String((await Collection.findById(movedCollectionId)).requests[0]), duplicate.body.data.id);

      const deleteCollection = await api(baseUrl, `/api/collections/${movedCollectionId}`, ownerToken, { method: "DELETE" });
      assert.equal(deleteCollection.response.status, 200);
      const duplicatedRequest = await SavedRequest.findById(duplicate.body.data.id);
      assert.equal(duplicatedRequest.collection, null);
      const uncategorized = await api(baseUrl, "/api/requests?collection=none", ownerToken);
      assert.equal(uncategorized.body.pagination.total, 1);
      assert.equal((await api(baseUrl, "/api/collections/not-an-id", ownerToken)).response.status, 404);
    });
  } finally {
    if (isDatabaseConnected()) {
      await mongoose.connection.dropDatabase();
      await closeDatabase();
    }
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousEncryptionKey === undefined) delete process.env.SAVED_REQUEST_ENCRYPTION_KEY;
    else process.env.SAVED_REQUEST_ENCRYPTION_KEY = previousEncryptionKey;
  }
});
