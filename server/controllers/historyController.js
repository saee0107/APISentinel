import mongoose from "mongoose";
import ExecutionHistory from "../models/ExecutionHistory.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { redactHistoryUrl } from "../services/executionHistoryService.js";
import { dateBucket, dateRangeMatch, parseDateRange } from "../utils/parseDateRange.js";

const MAX_LIMIT = 100;
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const TYPES = new Set(["request", "test"]);
const STATUSES = new Set(["success", "failed", "error"]);

function scalarQuery(value, name) {
  if (typeof value !== "string") throw new Error(`${name} must be a single value`);
  return value;
}

function pageOptions(query) {
  const pageText = query.page === undefined ? "1" : scalarQuery(query.page, "page");
  const limitText = query.limit === undefined ? "20" : scalarQuery(query.limit, "limit");
  const page = Number(pageText);
  const limit = Number(limitText);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return null;
  return { page, limit };
}

function dateValue(value, label) {
  if (value === undefined) return undefined;
  const input = scalarQuery(value, label);
  const result = new Date(input);
  if (!Number.isFinite(result.getTime())) throw new Error(`${label} must be a valid date`);
  return result;
}

function escapedRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function publicHistoryRecord(record) {
  return {
    id: String(record._id),
    savedRequest: record.savedRequest ? String(record.savedRequest) : null,
    testSuite: record.testSuite ? String(record.testSuite) : null,
    testResult: record.testResult ? String(record.testResult) : null,
    executionType: record.executionType,
    method: record.method,
    url: redactHistoryUrl(record.url),
    responseStatus: record.responseStatus ?? null,
    responseTime: record.responseTime ?? null,
    responseSize: record.responseSize ?? null,
    status: record.status,
    errorCode: record.errorCode || "",
    errorMessage: record.errorMessage || "",
    executedAt: record.executedAt,
  };
}

export const listExecutionHistory = asyncHandler(async (request, response) => {
  let paging;
  let startDate;
  let endDate;
  let search;
  try {
    paging = pageOptions(request.query);
    startDate = dateValue(request.query.startDate, "startDate");
    endDate = dateValue(request.query.endDate, "endDate");
    search = request.query.search === undefined ? "" : scalarQuery(request.query.search, "search").trim();
  } catch (error) {
    return response.status(400).json({ success: false, message: error.message });
  }
  if (!paging) return response.status(400).json({ success: false, message: "Page must be positive and limit must be between 1 and 100" });
  if (search.length > 120) return response.status(400).json({ success: false, message: "Search cannot exceed 120 characters" });
  if (startDate && endDate && startDate > endDate) return response.status(400).json({ success: false, message: "startDate must be before or equal to endDate" });

  const filter = { owner: request.user.id };
  const executedAt = {};
  if (startDate) executedAt.$gte = startDate;
  if (endDate) executedAt.$lte = endDate;
  if (Object.keys(executedAt).length) filter.executedAt = executedAt;
  if (request.query.executionType !== undefined) {
    let executionType;
    try { executionType = scalarQuery(request.query.executionType, "executionType"); }
    catch (error) { return response.status(400).json({ success: false, message: error.message }); }
    if (!TYPES.has(executionType)) return response.status(400).json({ success: false, message: "executionType must be request or test" });
    filter.executionType = executionType;
  }
  if (request.query.method !== undefined) {
    let method;
    try { method = scalarQuery(request.query.method, "method").toUpperCase(); }
    catch (error) { return response.status(400).json({ success: false, message: error.message }); }
    if (!METHODS.has(method)) return response.status(400).json({ success: false, message: "method is not supported" });
    filter.method = method;
  }
  if (request.query.status !== undefined) {
    let status;
    try { status = scalarQuery(request.query.status, "status"); }
    catch (error) { return response.status(400).json({ success: false, message: error.message }); }
    if (!STATUSES.has(status)) return response.status(400).json({ success: false, message: "status must be success, failed, or error" });
    filter.status = status;
  }
  if (request.query.savedRequest !== undefined) {
    let savedRequest;
    try { savedRequest = scalarQuery(request.query.savedRequest, "savedRequest"); }
    catch (error) { return response.status(400).json({ success: false, message: error.message }); }
    if (!mongoose.isValidObjectId(savedRequest)) return response.status(400).json({ success: false, message: "savedRequest must be a valid id" });
    filter.savedRequest = savedRequest;
  }
  if (search) {
    const regex = new RegExp(escapedRegex(search), "i");
    filter.$or = [{ url: regex }, { method: regex }];
  }

  const [records, total] = await Promise.all([
    ExecutionHistory.find(filter).sort({ executedAt: -1, _id: -1 }).skip((paging.page - 1) * paging.limit).limit(paging.limit).lean(),
    ExecutionHistory.countDocuments(filter),
  ]);
  return response.json({
    success: true,
    data: records.map(publicHistoryRecord),
    pagination: { ...paging, total, pages: Math.ceil(total / paging.limit) },
  });
});

export const getExecutionHistory = asyncHandler(async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(404).json({ success: false, message: "Execution history record not found" });
  const record = await ExecutionHistory.findOne({ _id: request.params.id, owner: request.user.id }).lean();
  if (!record) return response.status(404).json({ success: false, message: "Execution history record not found" });
  return response.json({ success: true, data: publicHistoryRecord(record) });
});

export const deleteExecutionHistory = asyncHandler(async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(404).json({ success: false, message: "Execution history record not found" });
  const result = await ExecutionHistory.deleteOne({ _id: request.params.id, owner: request.user.id });
  if (result.deletedCount !== 1) return response.status(404).json({ success: false, message: "Execution history record not found" });
  return response.json({ success: true, message: "Execution history record deleted" });
});

export const clearExecutionHistory = asyncHandler(async (request, response) => {
  const result = await ExecutionHistory.deleteMany({ owner: request.user.id });
  return response.json({ success: true, deletedCount: result.deletedCount || 0 });
});

export const getExecutionHistoryStats = asyncHandler(async (request, response) => {
  let range;
  try { range = parseDateRange(request.query); }
  catch (error) { return response.status(400).json({ success: false, message: error.message }); }
  let executionType;
  if (request.query.executionType !== undefined) {
    try { executionType = scalarQuery(request.query.executionType, "executionType"); }
    catch (error) { return response.status(400).json({ success: false, message: error.message }); }
    if (!TYPES.has(executionType)) return response.status(400).json({ success: false, message: "executionType must be request or test" });
  }
  if (request.query.includeCharts !== undefined && !["true", "false"].includes(request.query.includeCharts)) return response.status(400).json({ success: false, message: "includeCharts must be true or false" });
  const match = { owner: new mongoose.Types.ObjectId(request.user.id), ...dateRangeMatch(range, "executedAt") };
  if (executionType) match.executionType = executionType;
  const [stats] = await ExecutionHistory.aggregate([
    { $match: match },
    { $group: {
      _id: null,
      totalExecutions: { $sum: 1 },
      successfulExecutions: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
      failedExecutions: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
      errorExecutions: { $sum: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] } },
      averageResponseTime: { $avg: "$responseTime" },
    } },
  ]);
  const totalExecutions = stats?.totalExecutions || 0;
  const successfulExecutions = stats?.successfulExecutions || 0;
  const data = {
      totalExecutions,
      successfulExecutions,
      failedExecutions: stats?.failedExecutions || 0,
      errorExecutions: stats?.errorExecutions || 0,
      averageResponseTime: stats?.averageResponseTime == null ? null : Math.round(stats.averageResponseTime * 100) / 100,
      successRate: totalExecutions ? Math.round((successfulExecutions / totalExecutions) * 10_000) / 100 : null,
    };
  if (request.query.includeCharts === "true") {
    const bucket = dateBucket("executedAt", range);
    const [activity, distribution] = await Promise.all([
      ExecutionHistory.aggregate([
        { $match: match },
        { $group: { _id: bucket, executions: { $sum: 1 }, successful: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } }, failed: { $sum: { $cond: [{ $ne: ["$status", "success"] }, 1, 0] } }, averageResponseTime: { $avg: "$responseTime" } } },
        { $sort: { _id: 1 } },
      ]),
      ExecutionHistory.aggregate([
        { $match: match },
        { $group: { _id: { $cond: [{ $eq: [{ $ifNull: ["$responseStatus", null] }, null] }, "No HTTP response", { $concat: [{ $toString: { $floor: { $divide: ["$responseStatus", 100] } } }, "xx"] }] }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);
    data.activity = activity.map((item) => ({ date: item._id, executions: item.executions, successful: item.successful, failed: item.failed, averageResponseTime: item.averageResponseTime == null ? null : Math.round(item.averageResponseTime * 100) / 100 }));
    data.statusDistribution = distribution.map((item) => ({ name: item._id, value: item.count }));
  }
  return response.json({
    success: true,
    data,
  });
});
