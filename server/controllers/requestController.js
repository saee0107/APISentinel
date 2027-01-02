import { executeApiRequest } from "../services/requestExecutionService.js";
import { RequestInputError } from "../utils/validateApiRequest.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { executionStatusFromHttpStatus, recordExecutionHistory } from "../services/executionHistoryService.js";
import { sanitizeResponseHeaders } from "../utils/safeResponse.js";
import { schemaComparisonForResponse } from "../services/responseSchemaService.js";

async function safelyRecord(history, recorder) {
  if (!history.owner) return null;
  try {
    const saved = await recorder(history);
    return typeof saved === "string" ? saved : saved?._id ? String(saved._id) : null;
  }
  catch (error) { console.error("Execution history could not be saved:", { errorType: error?.name || "Error" }); }
  return null;
}

export async function executeRequestConfiguration(configuration, response, context = {}, dependencies = {}) {
  const execute = dependencies.executeApiRequest || executeApiRequest;
  const recorder = dependencies.recordExecutionHistory || recordExecutionHistory;
  try {
    const data = await execute(configuration);
    const historyId = await safelyRecord({
      owner: context.owner,
      savedRequest: context.savedRequest || null,
      executionType: "request",
      method: configuration?.method,
      url: configuration?.url,
      responseStatus: data.status,
      responseTime: data.responseTime,
      responseSize: data.responseSize,
      responseHeaderNames: Object.keys(data.headers || {}).map((name) => name.toLowerCase()).filter((name) => ["content-type", "content-encoding", "cache-control", "vary", "content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"].includes(name)),
      status: executionStatusFromHttpStatus(data.status),
    }, recorder);
    const schemaComparison = context.schemaBaseline
      ? schemaComparisonForResponse({ baseline: context.schemaBaseline, data, requestSignature: context.requestSignature })
      : null;
    return response.status(200).json({
      success: true,
      historyId,
      data: {
        ...data,
        historyId,
        headers: sanitizeResponseHeaders(data.headers),
        ...(schemaComparison ? { schemaComparison } : {}),
      },
    });
  } catch (error) {
    if (error instanceof RequestInputError) {
      return response.status(400).json({ success: false, error: { code: error.code, message: error.message } });
    }
    if (Number.isInteger(error.statusCode) && typeof error.code === "string") {
      const historyId = await safelyRecord({
        owner: context.owner,
        savedRequest: context.savedRequest || null,
        executionType: "request",
        method: configuration?.method,
        url: configuration?.url,
        status: "error",
        errorCode: error.code,
        errorMessage: error.message,
      }, recorder);
      return response.status(error.statusCode).json({ success: false, historyId, error: { code: error.code, message: error.message } });
    }
    throw error;
  }
}

export const executeRequest = asyncHandler(async (request, response) => {
  return executeRequestConfiguration(request.body, response, { owner: request.user.id });
});
