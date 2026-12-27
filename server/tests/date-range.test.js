import assert from "node:assert/strict";
import test from "node:test";
import { dateBucket, dateRangeMatch, parseDateRange } from "../utils/parseDateRange.js";

test("dashboard date ranges validate single dates and ordering", () => {
  const range = parseDateRange({ startDate: "2025-01-01T00:00:00Z", endDate: "2025-01-02T00:00:00Z" });
  assert.deepEqual(dateRangeMatch(range, "executedAt"), { executedAt: { $gte: range.startDate, $lte: range.endDate } });
  assert.throws(() => parseDateRange({ startDate: ["2025-01-01"] }), /single date/);
  assert.throws(() => parseDateRange({ startDate: "invalid" }), /valid date/);
  assert.throws(() => parseDateRange({ startDate: "2025-02-01", endDate: "2025-01-01" }), /before or equal/);
});

test("date charts use daily buckets for bounded ranges and monthly buckets for all time", () => {
  assert.deepEqual(dateBucket("executedAt", { startDate: new Date() }), { $dateToString: { format: "%Y-%m-%d", date: "$executedAt", timezone: "UTC" } });
  assert.deepEqual(dateBucket("analyzedAt", {}), { $dateToString: { format: "%Y-%m", date: "$analyzedAt", timezone: "UTC" } });
});
