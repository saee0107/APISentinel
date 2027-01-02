import test from "node:test";
import assert from "node:assert/strict";
import { defaultRequestTimeout } from "../src/utils/userPreferences.js";

test("API Tester default timeout uses a valid saved preference", () => {
  assert.equal(defaultRequestTimeout({ defaultTimeout: 10000 }), 10000);
  assert.equal(defaultRequestTimeout({ defaultTimeout: 30000 }), 30000);
});

test("API Tester timeout falls back safely for missing or out-of-range preferences", () => {
  assert.equal(defaultRequestTimeout(null), 30000);
  assert.equal(defaultRequestTimeout({ defaultTimeout: 30001 }), 30000);
  assert.equal(defaultRequestTimeout({ defaultTimeout: 1000.5 }), 30000);
});
