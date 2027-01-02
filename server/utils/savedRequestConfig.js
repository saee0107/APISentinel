import { validateApiRequest } from "./validateApiRequest.js";
import { requestConfigurationSignature } from "../services/responseSchemaService.js";
import {
  isSensitiveRequestField,
  protectHeaderPairs,
  protectQueryPairs,
  protectRequestBody,
  publicHeaderPairs,
  publicQueryPairs,
  publicRequestBody,
  revealHeaderPairs,
  revealQueryPairs,
  revealRequestBody,
} from "./savedRequestVault.js";

export function toPairs(input, label) {
  if (input === undefined || input === null) return [];
  if (Array.isArray(input)) {
    return input.map((pair) => {
      if (!pair || typeof pair !== "object" || Array.isArray(pair) || typeof pair.key !== "string" || !pair.key.trim()
        || !["string", "number", "boolean"].includes(typeof pair.value)) {
        throw new Error(`${label} must contain key-value pairs`);
      }
      return { key: pair.key.trim(), value: String(pair.value) };
    });
  }
  if (typeof input !== "object") throw new Error(`${label} must be an object or key-value array`);
  return Object.entries(input).flatMap(([key, value]) => {
    const values = Array.isArray(value) ? value : [value];
    return values.map((item) => ({ key, value: String(item) }));
  });
}

export function pairsToObject(pairs) {
  return pairs.reduce((result, { key, value }) => {
    if (Object.hasOwn(result, key)) result[key] = Array.isArray(result[key]) ? [...result[key], value] : [result[key], value];
    else result[key] = value;
    return result;
  }, {});
}

function sensitiveUrlQueryPairs(url) {
  const secretPairs = [];
  for (const [key, value] of [...url.searchParams.entries()]) {
    if (isSensitiveRequestField(key)) {
      secretPairs.push({ key, value });
      url.searchParams.delete(key);
    }
  }
  return secretPairs;
}

export function normalizeSavedRequestInput(input) {
  const headers = toPairs(input.headers, "Headers");
  const queryParams = toPairs(input.queryParams, "Query parameters");
  const normalized = validateApiRequest({
    method: input.method,
    url: input.url,
    headers: pairsToObject(headers),
    queryParams: pairsToObject(queryParams),
    ...(Object.hasOwn(input, "body") ? { body: input.body } : {}),
    timeout: input.timeout,
  });
  const url = new URL(normalized.url);
  const urlSecrets = sensitiveUrlQueryPairs(url);
  const normalizedHeaders = toPairs(normalized.headers, "Headers");
  const normalizedQueries = toPairs(normalized.queryParams, "Query parameters");

  return {
    method: normalized.method,
    url: url.toString(),
    headers: protectHeaderPairs(normalizedHeaders),
    queryParams: protectQueryPairs([...normalizedQueries, ...urlSecrets]),
    ...(Object.hasOwn(input, "body") ? { body: protectRequestBody(normalized.body) } : {}),
    timeout: normalized.timeout,
  };
}

export function savedRequestExecutionConfig(savedRequest) {
  return {
    method: savedRequest.method,
    url: savedRequest.url,
    headers: pairsToObject(revealHeaderPairs(savedRequest.headers)),
    queryParams: pairsToObject(revealQueryPairs(savedRequest.queryParams)),
    ...(savedRequest.body !== undefined ? { body: revealRequestBody(savedRequest.body) } : {}),
    timeout: savedRequest.timeout,
  };
}

export function publicSavedRequest(savedRequest) {
  const value = savedRequest.toObject ? savedRequest.toObject() : savedRequest;
  const configuration = savedRequestExecutionConfig(value);
  return {
    id: String(value._id),
    name: value.name,
    method: value.method,
    url: value.url,
    headers: publicHeaderPairs(value.headers),
    queryParams: publicQueryPairs(value.queryParams),
    ...(value.body !== undefined ? { body: publicRequestBody(value.body) } : {}),
    timeout: value.timeout,
    ...(value.schemaBaseline ? {
      schemaBaseline: {
        savedAt: value.schemaBaseline.savedAt,
        fieldCount: value.schemaBaseline.fieldCount,
        mayBeOutdated: value.schemaBaseline.requestSignature !== requestConfigurationSignature(configuration),
      },
    } : {}),
    collection: value.collection ? String(value.collection) : null,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export function preserveMaskedCredentialPairs(newPairs, existingPairs) {
  const existing = new Map(existingPairs.map(({ key, value }) => [key.toLowerCase(), { key, value }]));
  return newPairs.map((pair) => {
    if (pair.value === "[REDACTED]" && isSensitiveRequestField(pair.key) && existing.has(pair.key.toLowerCase())) {
      return existing.get(pair.key.toLowerCase());
    }
    return pair;
  });
}

export function restoreRedactedBodyValues(newValue, oldValue) {
  if (newValue === "[REDACTED]" && oldValue !== undefined) return oldValue;
  if (Array.isArray(newValue) && Array.isArray(oldValue)) {
    return newValue.map((value, index) => restoreRedactedBodyValues(value, oldValue[index]));
  }
  if (newValue && oldValue && typeof newValue === "object" && typeof oldValue === "object" && !Array.isArray(newValue) && !Array.isArray(oldValue)) {
    return Object.fromEntries(Object.entries(newValue).map(([key, value]) => [
      key,
      isSensitiveRequestField(key) && value === "[REDACTED]" && Object.hasOwn(oldValue, key)
        ? oldValue[key]
        : restoreRedactedBodyValues(value, oldValue[key]),
    ]));
  }
  return newValue;
}
