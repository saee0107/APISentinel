import mongoose from "mongoose";
import Collection from "../models/Collection.js";
import SavedRequest from "../models/SavedRequest.js";
import { executeRequestConfiguration } from "./requestController.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  normalizeSavedRequestInput,
  pairsToObject,
  preserveMaskedCredentialPairs,
  publicSavedRequest,
  restoreRedactedBodyValues,
  savedRequestExecutionConfig,
  toPairs,
} from "../utils/savedRequestConfig.js";
import { isSensitiveRequestField, removeSensitiveBodyFields } from "../utils/savedRequestVault.js";
import {
  inferResponseSchema,
  isJsonContentType,
  requestConfigurationSignature,
  schemaFieldCount,
  ResponseSchemaError,
} from "../services/responseSchemaService.js";

const ALLOWED_FIELDS = new Set(["name", "method", "url", "headers", "queryParams", "body", "collection", "timeout"]);
const PAGE_SIZE_MAX = 100;

function isConfigurationError(error) {
  return typeof error.code === "string" && error.code.endsWith("_CONFIGURATION_ERROR");
}

function bodyError(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Request body must be a JSON object";
  if (Object.keys(body).some((key) => !ALLOWED_FIELDS.has(key))) return "Request contains unsupported fields";
  if (!partial || Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 120) return "Request name is required and must be at most 120 characters";
  }
  if (!partial && (typeof body.method !== "string" || typeof body.url !== "string")) return "Method and URL are required";
  return null;
}

function pageOptions(query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  return Number.isInteger(page) && page > 0 && Number.isInteger(limit) && limit > 0 && limit <= PAGE_SIZE_MAX ? { page, limit } : null;
}

async function findOwnedRequest(id, owner) {
  if (!mongoose.isValidObjectId(id)) return null;
  return SavedRequest.findOne({ _id: id, owner });
}

async function ownedCollectionId(collectionId, owner) {
  if (collectionId === undefined || collectionId === null || collectionId === "") return null;
  if (!mongoose.isValidObjectId(collectionId)) return false;
  const collection = await Collection.findOne({ _id: collectionId, owner }).select("_id").lean();
  return collection?._id || false;
}

function validateCollectionResult(value) {
  if (value === false) return { error: "Collection not found" };
  return { collection: value };
}

function configFields(body) {
  return Object.fromEntries(["method", "url", "headers", "queryParams", "body", "timeout"]
    .filter((key) => Object.hasOwn(body, key)).map((key) => [key, body[key]]));
}

function mergeRedactedFields(input, current) {
  const merged = { ...current, ...input };
  if (Object.hasOwn(input, "headers")) {
    const incoming = toPairs(input.headers, "Headers");
    const existing = toPairs(current.headers, "Headers");
    merged.headers = pairsToObject(preserveMaskedCredentialPairs(incoming, existing));
  }
  if (Object.hasOwn(input, "queryParams")) {
    const incoming = toPairs(input.queryParams, "Query parameters");
    const existing = toPairs(current.queryParams, "Query parameters");
    merged.queryParams = pairsToObject(preserveMaskedCredentialPairs(incoming, existing));
  }
  if (Object.hasOwn(input, "body") && Object.hasOwn(current, "body")) {
    merged.body = restoreRedactedBodyValues(input.body, current.body);
  }
  return merged;
}

async function linkRequest(collectionId, requestId, owner) {
  if (!collectionId) return;
  const result = await Collection.updateOne({ _id: collectionId, owner }, { $addToSet: { requests: requestId } });
  if (result.matchedCount !== 1) throw Object.assign(new Error("Collection not found"), { status: 404 });
}

async function unlinkRequest(collectionId, requestId, owner) {
  if (collectionId) await Collection.updateOne({ _id: collectionId, owner }, { $pull: { requests: requestId } });
}

export const createSavedRequest = asyncHandler(async (request, response) => {
  const error = bodyError(request.body);
  if (error) return response.status(400).json({ success: false, message: error });
  const requestedCollection = await ownedCollectionId(request.body.collection, request.user.id);
  const collectionResult = validateCollectionResult(requestedCollection);
  if (collectionResult.error) return response.status(404).json({ success: false, message: collectionResult.error });

  let configuration;
  try { configuration = normalizeSavedRequestInput(configFields(request.body)); }
  catch (validationError) {
    if (isConfigurationError(validationError)) throw validationError;
    return response.status(400).json({ success: false, message: validationError.message });
  }

  const savedRequest = await SavedRequest.create({
    ...configuration,
    name: request.body.name.trim(),
    collection: collectionResult.collection,
    owner: request.user.id,
  });
  try {
    await linkRequest(savedRequest.collection, savedRequest._id, request.user.id);
  } catch (error) {
    await SavedRequest.deleteOne({ _id: savedRequest._id, owner: request.user.id });
    throw error;
  }
  return response.status(201).json({ success: true, data: publicSavedRequest(savedRequest) });
});

export const listSavedRequests = asyncHandler(async (request, response) => {
  const paging = pageOptions(request.query);
  if (!paging) return response.status(400).json({ success: false, message: "Page must be positive and limit must be between 1 and 100" });
  const filter = { owner: request.user.id };
  if (request.query.collection !== undefined) {
    if (["none", "null", "uncategorized"].includes(request.query.collection)) filter.collection = null;
    else if (!mongoose.isValidObjectId(request.query.collection)) return response.status(400).json({ success: false, message: "Collection filter must be a valid id or 'none'" });
    else {
      const collection = await Collection.findOne({ _id: request.query.collection, owner: request.user.id }).select("_id").lean();
      if (!collection) return response.status(404).json({ success: false, message: "Collection not found" });
      filter.collection = collection._id;
    }
  }
  if (request.query.method !== undefined) {
    const method = request.query.method.toUpperCase();
    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) return response.status(400).json({ success: false, message: "Method filter is not supported" });
    filter.method = method;
  }
  const [savedRequests, total] = await Promise.all([
    SavedRequest.find(filter).sort({ createdAt: -1, _id: -1 }).skip((paging.page - 1) * paging.limit).limit(paging.limit).lean(),
    SavedRequest.countDocuments(filter),
  ]);
  return response.json({
    success: true,
    data: savedRequests.map(publicSavedRequest),
    pagination: { ...paging, total, pages: Math.ceil(total / paging.limit) },
  });
});

export const getSavedRequest = asyncHandler(async (request, response) => {
  const savedRequest = await findOwnedRequest(request.params.id, request.user.id);
  if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });
  return response.json({ success: true, data: publicSavedRequest(savedRequest) });
});

export const updateSavedRequest = asyncHandler(async (request, response) => {
  const error = bodyError(request.body, { partial: true });
  if (error) return response.status(400).json({ success: false, message: error });
  if (Object.keys(request.body).length === 0) return response.status(400).json({ success: false, message: "At least one request field must be provided" });
  const savedRequest = await findOwnedRequest(request.params.id, request.user.id);
  if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });

  const current = savedRequestExecutionConfig(savedRequest);
  const incomingConfig = configFields(request.body);
  const merged = mergeRedactedFields(incomingConfig, current);
  let configuration;
  try { configuration = normalizeSavedRequestInput(merged); }
  catch (validationError) {
    if (isConfigurationError(validationError)) throw validationError;
    return response.status(400).json({ success: false, message: validationError.message });
  }

  let targetCollection = savedRequest.collection;
  if (Object.hasOwn(request.body, "collection")) {
    targetCollection = await ownedCollectionId(request.body.collection, request.user.id);
    if (targetCollection === false) return response.status(404).json({ success: false, message: "Collection not found" });
  }
  const oldCollection = savedRequest.collection;
  const collectionChanged = String(oldCollection || "") !== String(targetCollection || "");
  if (collectionChanged && targetCollection) await linkRequest(targetCollection, savedRequest._id, request.user.id);

  const update = { ...configuration };
  if (Object.hasOwn(request.body, "name")) update.name = request.body.name.trim();
  update.collection = targetCollection;
  let updated;
  try {
    updated = await SavedRequest.findOneAndUpdate(
      { _id: savedRequest._id, owner: request.user.id },
      { $set: update },
      { returnDocument: "after", runValidators: true },
    );
  } catch (error) {
    if (collectionChanged && targetCollection) await unlinkRequest(targetCollection, savedRequest._id, request.user.id);
    throw error;
  }
  if (!updated) {
    if (collectionChanged && targetCollection) await unlinkRequest(targetCollection, savedRequest._id, request.user.id);
    return response.status(404).json({ success: false, message: "Saved request not found" });
  }
  if (collectionChanged) {
    try {
      await unlinkRequest(oldCollection, savedRequest._id, request.user.id);
    } catch (error) {
      await SavedRequest.updateOne({ _id: savedRequest._id, owner: request.user.id }, { $set: { collection: oldCollection } });
      await unlinkRequest(targetCollection, savedRequest._id, request.user.id);
      throw error;
    }
  }
  return response.json({ success: true, data: publicSavedRequest(updated) });
});

export const deleteSavedRequest = asyncHandler(async (request, response) => {
  const savedRequest = await findOwnedRequest(request.params.id, request.user.id);
  if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });
  await unlinkRequest(savedRequest.collection, savedRequest._id, request.user.id);
  try {
    await SavedRequest.deleteOne({ _id: savedRequest._id, owner: request.user.id });
  } catch (error) {
    await linkRequest(savedRequest.collection, savedRequest._id, request.user.id);
    throw error;
  }
  return response.json({ success: true, message: "Saved request deleted" });
});

export const duplicateSavedRequest = asyncHandler(async (request, response) => {
  const original = await findOwnedRequest(request.params.id, request.user.id);
  if (!original) return response.status(404).json({ success: false, message: "Saved request not found" });
  const config = savedRequestExecutionConfig(original);
  config.headers = Object.fromEntries(Object.entries(config.headers).filter(([key]) => !isSensitiveRequestField(key)));
  config.queryParams = Object.fromEntries(Object.entries(config.queryParams).filter(([key]) => !isSensitiveRequestField(key)));
  if (Object.hasOwn(config, "body")) config.body = removeSensitiveBodyFields(original.body);

  const ownedCollection = original.collection
    ? await Collection.findOne({ _id: original.collection, owner: request.user.id }).select("_id").lean()
    : null;
  const name = `Copy of ${original.name}`.slice(0, 120);
  const savedRequest = await SavedRequest.create({
    ...normalizeSavedRequestInput(config),
    name,
    collection: ownedCollection?._id || null,
    owner: request.user.id,
  });
  try { await linkRequest(savedRequest.collection, savedRequest._id, request.user.id); }
  catch (error) {
    await SavedRequest.deleteOne({ _id: savedRequest._id, owner: request.user.id });
    throw error;
  }
  return response.status(201).json({ success: true, data: publicSavedRequest(savedRequest) });
});

export const executeSavedRequest = asyncHandler(async (request, response) => {
  const savedRequest = await findOwnedRequest(request.params.id, request.user.id);
  if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });
  const configuration = savedRequestExecutionConfig(savedRequest);
  return executeRequestConfiguration(
    configuration,
    response,
    {
      owner: request.user.id,
      savedRequest: savedRequest._id,
      schemaBaseline: savedRequest.schemaBaseline,
      requestSignature: requestConfigurationSignature(configuration),
    },
  );
});

export const saveResponseSchemaBaseline = asyncHandler(async (request, response) => {
  const savedRequest = await findOwnedRequest(request.params.id, request.user.id);
  if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });
  const input = request.body;
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some((key) => !["responseBody", "responseStatus", "contentType", "isJson"].includes(key))) {
    return response.status(400).json({ success: false, message: "A JSON response is required to save a schema baseline" });
  }
  if (!Number.isInteger(input.responseStatus) || input.responseStatus < 200 || input.responseStatus >= 300) {
    return response.status(400).json({ success: false, message: "Only successful 2xx responses can be saved as a baseline" });
  }
  if (typeof input.contentType !== "string" || input.contentType.length > 256 || !isJsonContentType(input.contentType) || input.isJson !== true) {
    return response.status(400).json({ success: false, message: "Only valid JSON responses can be saved as a baseline" });
  }
  let schema;
  try { schema = inferResponseSchema(input.responseBody); }
  catch (error) {
    if (!(error instanceof ResponseSchemaError)) throw error;
    const status = error.code === "SCHEMA_TOO_LARGE" || error.code === "SCHEMA_TOO_DEEP" ? 413 : 400;
    return response.status(status).json({ success: false, error: { code: error.code, message: error.message } });
  }
  const configuration = savedRequestExecutionConfig(savedRequest);
  savedRequest.schemaBaseline = {
    schema,
    fieldCount: schemaFieldCount(schema),
    requestSignature: requestConfigurationSignature(configuration),
    savedAt: new Date(),
  };
  await savedRequest.save();
  return response.json({ success: true, data: publicSavedRequest(savedRequest) });
});

export const deleteResponseSchemaBaseline = asyncHandler(async (request, response) => {
  const savedRequest = await findOwnedRequest(request.params.id, request.user.id);
  if (!savedRequest) return response.status(404).json({ success: false, message: "Saved request not found" });
  savedRequest.schemaBaseline = undefined;
  await savedRequest.save();
  return response.json({ success: true, message: "Response schema baseline deleted" });
});
