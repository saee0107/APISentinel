import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../app.js";
import { getAllowedOrigins } from "../config/corsOptions.js";
import { isDatabaseConnected } from "../config/database.js";
import { errorMiddleware } from "../middleware/errorMiddleware.js";

process.env.NODE_ENV ??= "test";

async function withServer(app, callback) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();

  try {
    return await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
}

test("health route returns service status, environment, and an ISO timestamp", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, "APISentinel backend is running");
    assert.equal(typeof body.environment, "string");
    assert.equal(Number.isNaN(Date.parse(body.timestamp)), false);
  });
});

test("database health reflects the actual Mongoose connection state", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health/database`);
    const body = await response.json();

    if (isDatabaseConnected()) {
      assert.equal(response.status, 200);
      assert.equal(body.database, "connected");
      assert.equal(body.status, "connected");
    } else {
      assert.equal(response.status, 503);
      assert.equal(body.success, false);
      assert.equal(body.database, "disconnected");
      assert.equal(body.status, "disconnected");
    }
  });
});

test("unknown routes return a consistent 404 response", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/unknown`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.success, false);
    assert.match(body.message, /Route not found/);
  });
});

test("invalid JSON returns a controlled client error", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid-json",
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.deepEqual(body, { success: false, message: "Invalid JSON request body" });
  });
});

test("unexpected errors return a generic message without internal details", () => {
  let statusCode;
  let responseBody;
  const response = {
    headersSent: false,
    status(code) { statusCode = code; return this; },
    json(body) { responseBody = body; return this; },
  };
  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    errorMiddleware(new Error("private database connection detail"), {}, response, () => {});
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(statusCode, 500);
  assert.deepEqual(responseBody, { success: false, message: "Internal server error" });
});

test("database connectivity errors map to service unavailable", () => {
  let statusCode;
  let responseBody;
  const response = {
    headersSent: false,
    status(code) { statusCode = code; return this; },
    json(body) { responseBody = body; return this; },
  };

  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    errorMiddleware(Object.assign(new Error("database host detail"), { name: "MongoServerSelectionError" }), {}, response, () => {});
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(statusCode, 503);
  assert.deepEqual(responseBody, { success: false, message: "Database service is unavailable" });
});

test("CORS allows a configured client and rejects an unknown origin", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const allowedOrigin = getAllowedOrigins()[0];
    const allowed = await fetch(`${baseUrl}/api/health`, { headers: { Origin: allowedOrigin } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), allowedOrigin);
    assert.equal(allowed.headers.get("x-content-type-options"), "nosniff");

    const rejected = await fetch(`${baseUrl}/api/health`, { headers: { Origin: "https://untrusted.example" } });
    const body = await rejected.json();
    assert.equal(rejected.status, 403);
    assert.equal(body.success, false);
  });
});

test("collections route is registered and requires authentication", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/collections`);
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.success, false);
    assert.match(body.message, /authentication required/i);
  });
});

test("API execution route is registered and requires authentication", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/requests/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "GET", url: "https://api.publicdomain.com" }),
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.equal(body.success, false);
    assert.match(body.message, /authentication required/i);
  });
});

test("automated test endpoints require authentication", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/tests/results`);
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.success, false);
  });
});

test("history statistics endpoint is registered and requires authentication", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/history/stats`);
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.success, false);
  });
});

test("dashboard test and quality statistics endpoints require authentication", async () => {
  await withServer(createApp(), async (baseUrl) => {
    const tests = await fetch(`${baseUrl}/api/tests/results/stats`);
    const quality = await fetch(`${baseUrl}/api/quality/stats`);
    assert.equal(tests.status, 401);
    assert.equal(quality.status, 401);
  });
});

test("API rate limiting returns a controlled 429 response", async () => {
  const previousLimit = process.env.API_RATE_LIMIT_MAX;
  process.env.API_RATE_LIMIT_MAX = "2";

  try {
    await withServer(createApp(), async (baseUrl) => {
      await fetch(`${baseUrl}/api/health`);
      await fetch(`${baseUrl}/api/health`);
      const response = await fetch(`${baseUrl}/api/health`);
      const body = await response.json();

      assert.equal(response.status, 429);
      assert.equal(body.success, false);
    });
  } finally {
    if (previousLimit === undefined) delete process.env.API_RATE_LIMIT_MAX;
    else process.env.API_RATE_LIMIT_MAX = previousLimit;
  }
});
