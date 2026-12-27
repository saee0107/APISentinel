import mongoose from "mongoose";
import ExecutionHistory from "../models/ExecutionHistory.js";
import TestResult from "../models/TestResult.js";
import QualityAnalysis from "../models/QualityAnalysis.js";
import { analyzeApiQuality } from "../services/qualityAnalysisService.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { dateBucket, dateRangeMatch, parseDateRange } from "../utils/parseDateRange.js";

const MAX_LIMIT = 100;
export const analyzeQuality = asyncHandler(async (request, response) => {
  const { historyId, testResultId, responseHeaderNames, responseBody } = request.body || {};
  if (Boolean(historyId) === Boolean(testResultId)) return response.status(400).json({ success: false, message: "Provide exactly one of historyId or testResultId" });
  if (historyId !== undefined && (typeof historyId !== "string" || !mongoose.isValidObjectId(historyId))) return response.status(400).json({ success: false, message: "historyId must be a valid identifier" });
  if (testResultId !== undefined && (typeof testResultId !== "string" || !mongoose.isValidObjectId(testResultId))) return response.status(400).json({ success: false, message: "testResultId must be a valid identifier" });
  if (responseHeaderNames !== undefined && (!Array.isArray(responseHeaderNames) || responseHeaderNames.length > 100 || responseHeaderNames.some((name) => typeof name !== "string" || name.length > 100))) return response.status(400).json({ success: false, message: "responseHeaderNames must be an array of header names" });
  if (responseBody !== undefined) {
    const bodyText = typeof responseBody === "string" ? responseBody : JSON.stringify(responseBody);
    if (Buffer.byteLength(bodyText || "") > 65536) return response.status(400).json({ success: false, message: "responseBody must be no larger than 64 KB" });
    if (typeof responseBody === "string") { try { JSON.parse(responseBody); } catch { return response.status(400).json({ success: false, message: "responseBody must contain valid JSON" }); } }
    if (typeof responseBody !== "string" && (typeof responseBody !== "object" || responseBody === null)) return response.status(400).json({ success: false, message: "responseBody must be JSON data" });
  }
  let history = null;
  let testResult = null;
  if (historyId) {
    history = await ExecutionHistory.findOne({ _id: historyId, owner: request.user.id }).lean();
    if (!history) return response.status(404).json({ success: false, message: "Execution history not found" });
    if (history.testResult) testResult = await TestResult.findOne({ _id: history.testResult, owner: request.user.id }).lean();
  } else {
    testResult = await TestResult.findOne({ _id: testResultId, owner: request.user.id }).lean();
    if (!testResult) return response.status(404).json({ success: false, message: "Test result not found" });
    history = await ExecutionHistory.findOne({ testResult: testResult._id, owner: request.user.id }).lean();
  }
  const source = history || testResult;
  const result = analyzeApiQuality({ ...source, testResult }, { responseHeaderNames, responseBody });
  const record = await QualityAnalysis.create({ owner: request.user.id, executionHistory: history?._id || null, testResult: testResult?._id || null, ...result, analyzedAt: new Date() });
  return response.status(201).json({ success: true, data: { ...record.toObject(), id: String(record._id) } });
});

export const listQualityAnalyses = asyncHandler(async (request, response) => {
  const page = request.query.page === undefined ? 1 : Number(request.query.page);
  const limit = request.query.limit === undefined ? 20 : Number(request.query.limit);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return response.status(400).json({ success: false, message: "Page must be positive and limit must be between 1 and 100" });
  const filter = { owner: request.user.id };
  const [data, total] = await Promise.all([QualityAnalysis.find(filter).sort({ analyzedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), QualityAnalysis.countDocuments(filter)]);
  return response.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

export const getQualityStats = asyncHandler(async (request, response) => {
  let range;
  try { range = parseDateRange(request.query); }
  catch (error) { return response.status(400).json({ success: false, message: error.message }); }
  const match = { owner: new mongoose.Types.ObjectId(request.user.id), ...dateRangeMatch(range, "analyzedAt") };
  const [stats] = await QualityAnalysis.aggregate([
    { $match: match },
    { $group: { _id: null, analyses: { $sum: 1 }, scoredAnalyses: { $sum: { $cond: [{ $ne: ["$score", null] }, 1, 0] } }, averageScore: { $avg: "$score" } } },
  ]);
  const scoredMatch = { ...match, score: { $ne: null } };
  const [distribution, trend] = await Promise.all([
    QualityAnalysis.aggregate([
      { $match: scoredMatch },
      { $bucket: { groupBy: "$score", boundaries: [0, 40, 60, 75, 90, 101], default: "other", output: { count: { $sum: 1 } } } },
    ]),
    QualityAnalysis.aggregate([
      { $match: scoredMatch },
      { $group: { _id: dateBucket("analyzedAt", range), averageScore: { $avg: "$score" } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const labels = { 0: "Poor (0–39)", 40: "Needs improvement (40–59)", 60: "Moderate (60–74)", 75: "Good (75–89)", 90: "Excellent (90–100)", other: "Other" };
  return response.json({ success: true, data: {
    analyses: stats?.analyses || 0,
    scoredAnalyses: stats?.scoredAnalyses || 0,
    averageScore: stats?.averageScore == null ? null : Math.round(stats.averageScore * 100) / 100,
    scoreDistribution: distribution.filter((item) => item.count > 0).map((item) => ({ name: labels[item._id] || labels.other, value: item.count })),
    activity: trend.map((item) => ({ date: item._id, averageScore: Math.round(item.averageScore * 100) / 100 })),
  } });
});

export const getQualityAnalysis = asyncHandler(async (request, response) => {
  if (!mongoose.isValidObjectId(request.params.id)) return response.status(404).json({ success: false, message: "Quality analysis not found" });
  const data = await QualityAnalysis.findOne({ _id: request.params.id, owner: request.user.id }).lean();
  if (!data) return response.status(404).json({ success: false, message: "Quality analysis not found" });
  return response.json({ success: true, data });
});
