import mongoose from "mongoose";
import SavedRequest from "../models/SavedRequest.js";
import TestResult from "../models/TestResult.js";
import TestSuite from "../models/TestSuite.js";
import { executeTest } from "../services/testExecutionService.js";
import { redactSensitiveAssertionData } from "../services/assertionEngine.js";
import { AssertionDefinitionError } from "../services/assertionEngine.js";
import { RequestExecutionError } from "../services/requestExecutionService.js";
import { RequestInputError } from "../utils/validateApiRequest.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { executionStatusFromTestStatus, recordExecutionHistory } from "../services/executionHistoryService.js";
import { savedRequestExecutionConfig } from "../utils/savedRequestConfig.js";
import { dateBucket, dateRangeMatch, parseDateRange } from "../utils/parseDateRange.js";

const RESULT_FIELDS = "status responseStatus responseTime responseSize responseHeaderNames summary assertions executionError executedAt savedRequest testSuite createdAt";

function publicResult(result) {
  const value = result.toObject ? result.toObject() : result;
  return {
    id: String(value._id),
    status: value.status,
    responseStatus: value.responseStatus ?? null,
    responseTime: value.responseTime ?? null,
    responseSize: value.responseSize ?? null,
    responseHeaderNames: value.responseHeaderNames || [],
    summary: value.summary,
    assertions: (value.assertions || []).map(redactSensitiveAssertionData),
    executionError: value.executionError?.code ? value.executionError : null,
    executedAt: value.executedAt,
    savedRequest: value.savedRequest ? String(value.savedRequest) : null,
    testSuite: value.testSuite ? String(value.testSuite) : null,
  };
}

export const executeTestRun = asyncHandler(async (request, response) => {
  const body = request.body;
  let requestConfiguration = body?.request || body;
  const assertions = body?.assertions;
  const owner = request.user.id;
  let savedRequestId = null;
  let testSuiteId = null;

  try {
    if (body?.savedRequestId !== undefined) {
      if (!mongoose.isValidObjectId(body.savedRequestId)) return response.status(404).json({ success: false, message: "Saved request not found" });
      if (body.request !== undefined || body.method !== undefined || body.url !== undefined) {
        return response.status(400).json({ success: false, message: "Choose a saved request or provide a request configuration, not both" });
      }
      const savedRequest = await SavedRequest.findOne({ _id: body.savedRequestId, owner }).lean();
      if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });
      savedRequestId = savedRequest._id;
      requestConfiguration = savedRequestExecutionConfig(savedRequest);
    }
    if (body?.testSuiteId !== undefined) {
      if (!mongoose.isValidObjectId(body.testSuiteId)) return response.status(404).json({ success: false, message: "Test suite not found" });
      const testSuite = await TestSuite.findOne({ _id: body.testSuiteId, owner }).select("_id").lean();
      if (!testSuite) return response.status(404).json({ success: false, message: "Test suite not found" });
      testSuiteId = testSuite._id;
    }

    const result = await executeTest(requestConfiguration, assertions);
    const storedAssertions = result.assertions.map((assertion) => redactSensitiveAssertionData({ name: assertion.type, ...assertion }));
    const historyEntry = {
      owner,
      savedRequest: savedRequestId,
      testSuite: testSuiteId,
      executionType: "test",
      method: requestConfiguration?.method,
      url: requestConfiguration?.url,
      responseStatus: result.responseStatus,
      responseTime: result.responseTime,
      responseSize: result.responseSize,
      responseHeaderNames: result.responseHeaderNames || [],
      status: executionStatusFromTestStatus(result.status),
      errorCode: result.executionError?.code || "",
      errorMessage: result.executionError?.message || "",
    };
    let created;
    try {
      created = await TestResult.create({
        owner,
        savedRequest: savedRequestId,
        testSuite: testSuiteId,
        status: result.status,
        responseStatus: result.responseStatus,
        responseTime: result.responseTime,
        responseSize: result.responseSize,
        responseHeaderNames: result.responseHeaderNames || [],
        summary: result.summary,
        assertions: storedAssertions,
        executionError: result.executionError || undefined,
      });
    } catch (error) {
      await safelyRecordHistory(historyEntry);
      throw error;
    }
    await safelyRecordHistory({ ...historyEntry, testResult: created._id });

    return response.status(200).json({ success: true, data: publicResult(created) });
  } catch (error) {
    if (error instanceof RequestInputError || error instanceof AssertionDefinitionError) {
      return response.status(400).json({ success: false, error: { code: error.code || "INVALID_REQUEST", message: error.message } });
    }
    if (error instanceof RequestExecutionError) {
      const failedRun = await TestResult.create({
        owner,
        savedRequest: savedRequestId,
        testSuite: testSuiteId,
        status: "error",
        summary: { total: 0, passed: 0, failed: 0 },
        assertions: [],
        executionError: { code: error.code, message: error.message },
      });
      await safelyRecordHistory({
        owner,
        savedRequest: savedRequestId,
        testSuite: testSuiteId,
        testResult: failedRun._id,
        executionType: "test",
        method: requestConfiguration?.method,
        url: requestConfiguration?.url,
        status: "error",
        errorCode: error.code,
        errorMessage: error.message,
      });
      return response.status(200).json({ success: true, data: publicResult(failedRun) });
    }
    throw error;
  }
});

async function safelyRecordHistory(entry) {
  try { await recordExecutionHistory(entry); }
  catch (error) { console.error("Execution history could not be saved:", { errorType: error?.name || "Error" }); }
}

export const listTestResults = asyncHandler(async (request, response) => {
  const page = request.query.page === undefined ? 1 : Number(request.query.page);
  const limit = request.query.limit === undefined ? 20 : Number(request.query.limit);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return response.status(400).json({ success: false, message: "Page must be a positive integer and limit must be between 1 and 100" });
  }

  const filter = { owner: request.user.id };
  const [results, total] = await Promise.all([
    TestResult.find(filter).select(RESULT_FIELDS).sort({ executedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    TestResult.countDocuments(filter),
  ]);

  return response.json({
    success: true,
    data: results.map(publicResult),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

export const getTestResultStats = asyncHandler(async (request, response) => {
  let range;
  try { range = parseDateRange(request.query); }
  catch (error) { return response.status(400).json({ success: false, message: error.message }); }
  const match = { owner: new mongoose.Types.ObjectId(request.user.id), ...dateRangeMatch(range, "executedAt") };
  const [stats] = await TestResult.aggregate([
    { $match: match },
    { $group: { _id: null, totalTests: { $sum: 1 }, passedTests: { $sum: { $cond: [{ $eq: ["$status", "passed"] }, 1, 0] } }, failedTests: { $sum: { $cond: [{ $ne: ["$status", "passed"] }, 1, 0] } }, errorTests: { $sum: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] } } } },
  ]);
  const activity = await TestResult.aggregate([
    { $match: match },
    { $group: { _id: dateBucket("executedAt", range), passed: { $sum: { $cond: [{ $eq: ["$status", "passed"] }, 1, 0] } }, failed: { $sum: { $cond: [{ $ne: ["$status", "passed"] }, 1, 0] } } } },
    { $sort: { _id: 1 } },
  ]);
  return response.json({ success: true, data: { totalTests: stats?.totalTests || 0, passedTests: stats?.passedTests || 0, failedTests: stats?.failedTests || 0, errorTests: stats?.errorTests || 0, activity: activity.map((item) => ({ date: item._id, passed: item.passed, failed: item.failed })) } });
});

export const getTestResult = asyncHandler(async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(404).json({ success: false, message: "Test result not found" });
  const result = await TestResult.findOne({ _id: request.params.id, owner: request.user.id }).select(RESULT_FIELDS).lean();
  if (!result) return response.status(404).json({ success: false, message: "Test result not found" });
  return response.json({ success: true, data: publicResult(result) });
});
