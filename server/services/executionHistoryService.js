import ExecutionHistory from "../models/ExecutionHistory.js";
import { isDatabaseConnected } from "../config/database.js";
import { isSensitiveRequestField } from "../utils/savedRequestVault.js";

export function redactHistoryUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      if (isSensitiveRequestField(key)) url.searchParams.delete(key);
    }
    return url.toString().slice(0, 2048);
  } catch {
    return value.slice(0, 2048);
  }
}

export async function recordExecutionHistory(entry, dependencies = {}) {
  const ready = dependencies.isReady || isDatabaseConnected;
  const model = dependencies.model || ExecutionHistory;
  const logger = dependencies.logger || console;
  if (!ready()) return false;

  const safeEntry = {
    ...entry,
    method: typeof entry.method === "string" ? entry.method.toUpperCase() : null,
    url: redactHistoryUrl(entry.url),
  };
  try {
    const record = await model.create(safeEntry);
    return record?._id ? String(record._id) : true;
  } catch (error) {
    logger.error?.("Execution history could not be saved:", { errorType: error?.name || "Error" });
    return false;
  }
}

export function executionStatusFromHttpStatus(status) {
  return Number.isInteger(status) && status >= 100 && status < 400 ? "success" : "failed";
}

export function executionStatusFromTestStatus(status) {
  if (status === "passed") return "success";
  if (status === "failed") return "failed";
  return "error";
}
