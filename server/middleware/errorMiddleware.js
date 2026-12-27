export function errorMiddleware(error, _request, response, _next) {
  if (response.headersSent) return;

  const isInvalidJson = error.type === "entity.parse.failed";
  const isPayloadTooLarge = error.type === "entity.too.large";
  const isValidationError = error.name === "ValidationError";
  const isCastError = error.name === "CastError";
  const isDuplicateKey = error.code === 11000;
  const isDatabaseUnavailable = ["MongoNetworkError", "MongoServerSelectionError", "MongooseServerSelectionError"].includes(error.name);
  const isVersionConflict = error.name === "VersionError";
  const statusCode = isInvalidJson || isPayloadTooLarge || isValidationError || isCastError
    ? 400
    : isDuplicateKey
      ? 409
      : isDatabaseUnavailable
      ? 503
      : isVersionConflict
        ? 409
        : Number.isInteger(error.status) && error.status >= 400 && error.status < 600
          ? error.status
          : 500;

  let message = "Internal server error";
  if (isInvalidJson) message = "Invalid JSON request body";
  else if (isPayloadTooLarge) message = "Request body is too large";
  else if (isValidationError) message = "Request validation failed";
  else if (isCastError) message = "Invalid resource identifier";
  else if (isDuplicateKey) message = "A record with this value already exists";
  else if (isDatabaseUnavailable) message = "Database service is unavailable";
  else if (isVersionConflict) message = "The record changed before the update completed";
  else if (statusCode !== 500) message = error.message || "Request could not be completed";

  if (statusCode >= 500) {
    console.error("Request failed:", { statusCode, errorType: error.name || "Error" });
  }

  response.status(statusCode).json({ success: false, message });
}
