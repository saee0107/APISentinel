import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { closeDatabase, connectDatabase, isDatabaseConnected, mongoose } from "../config/database.js";
import Collection from "../models/Collection.js";
import SavedRequest from "../models/SavedRequest.js";
import TestResult from "../models/TestResult.js";
import TestSuite from "../models/TestSuite.js";
import User from "../models/User.js";

const runDatabaseTests = process.env.RUN_DB_TESTS === "1";

function isolatedDatabaseUri(sourceUri) {
  const uri = new URL(sourceUri);
  const currentName = uri.pathname.split("/").filter(Boolean).at(-1) || "apisentinel";
  uri.pathname = `/${currentName}_phase5_test_${process.pid}`;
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

test("MongoDB models build indexes, hash passwords, enforce unique email, and report connection health", {
  skip: runDatabaseTests ? false : "Set RUN_DB_TESTS=1 and MONGODB_URI to run the isolated MongoDB integration test",
}, async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI is required when RUN_DB_TESTS=1");
  const uri = isolatedDatabaseUri(process.env.MONGODB_URI);

  try {
    assert.equal(await connectDatabase(uri), true);
    assert.equal(isDatabaseConnected(), true);

    await Promise.all([User, Collection, SavedRequest, TestSuite, TestResult].map((Model) => Model.init()));
    const email = `phase5-${process.pid}@example.test`;
    const user = await User.create({ name: "Phase Five Test", email, password: "test-password-value" });
    const storedUser = await User.findById(user._id).select("+password");
    assert.match(storedUser.password, /^\$2[aby]\$/);

    await assert.rejects(
      User.create({ name: "Duplicate", email: email.toUpperCase(), password: "another-test-password" }),
      (error) => error.code === 11000,
    );

    await withServer(createApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health/database`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.deepEqual(body, {
        success: true,
        database: "connected",
        message: "MongoDB is connected",
        status: "connected",
      });
    });
  } finally {
    if (isDatabaseConnected()) {
      await mongoose.connection.dropDatabase();
      await closeDatabase();
    }
  }
});
