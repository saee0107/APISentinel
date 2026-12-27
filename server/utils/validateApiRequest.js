import { isIP } from "node:net";

export const SUPPORTED_METHODS = Object.freeze(["GET", "POST", "PUT", "PATCH", "DELETE"]);
export const DEFAULT_TIMEOUT_MS = 10_000;
export const MAX_TIMEOUT_MS = 30_000;
export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const MAX_BODY_BYTES = 1024 * 1024;
const FORBIDDEN_HEADERS = new Set([
  "connection", "content-length", "host", "keep-alive", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade",
]);

export class RequestInputError extends Error {
  constructor(message, code = "INVALID_REQUEST") {
    super(message);
    this.name = "RequestInputError";
    this.code = code;
  }
}

function invalid(message, code) {
  throw new RequestInputError(message, code);
}

function normalizePairs(value, label, { headers = false } = {}) {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) invalid(`${label} must be an object`);
  const entries = Object.entries(value);
  if (entries.length > 100) invalid(`${label} cannot contain more than 100 entries`);

  const result = {};
  for (const [key, item] of entries) {
    if (!key.trim() || /[\r\n\0]/.test(key)) invalid(`${label} contains an invalid key`);
    if (headers && (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) || FORBIDDEN_HEADERS.has(key.toLowerCase()))) {
      invalid(`Header “${key}” is not allowed`);
    }
    const values = Array.isArray(item) ? item : [item];
    if (values.some((entry) => !["string", "number", "boolean"].includes(typeof entry) || /[\r\n\0]/.test(String(entry)))) {
      invalid(`${label} values must be strings, numbers, booleans, or arrays of those values`);
    }
    result[key] = Array.isArray(item) ? item.map(String) : String(item);
  }
  return result;
}

export function validateApiRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid("Request body must be a JSON object");

  const method = typeof input.method === "string" ? input.method.toUpperCase() : "";
  if (!SUPPORTED_METHODS.includes(method)) invalid("Method must be GET, POST, PUT, PATCH, or DELETE", "UNSUPPORTED_METHOD");

  if (typeof input.url !== "string" || input.url.length > 2048 || /[\r\n\0]/.test(input.url)) {
    invalid("A valid HTTP or HTTPS URL is required", "INVALID_URL");
  }

  let url;
  try {
    url = new URL(input.url);
  } catch {
    invalid("A valid HTTP or HTTPS URL is required", "INVALID_URL");
  }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) {
    invalid("URL must use HTTP or HTTPS and cannot include credentials", "INVALID_URL");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isIp = isIP(hostname);
  const blockedSuffixes = ["localhost", "local", "internal", "test", "invalid", "example"];
  if (!isIp && (hostname.split(".").length < 2 || blockedSuffixes.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)))) {
    invalid("Internal or non-public hostnames are not allowed", "INVALID_URL");
  }
  if (url.hash) url.hash = "";

  const headers = normalizePairs(input.headers, "Headers", { headers: true });
  const queryParams = normalizePairs(input.queryParams, "Query parameters");
  const timeout = input.timeout === undefined ? DEFAULT_TIMEOUT_MS : input.timeout;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > MAX_TIMEOUT_MS) {
    invalid(`Timeout must be an integer between 1 and ${MAX_TIMEOUT_MS} milliseconds`);
  }

  let body = input.body;
  if (body !== undefined) {
    if (method === "GET" || method === "DELETE") invalid(`${method} requests cannot include a body`);
    if (typeof body !== "string" && (body === null || typeof body !== "object" || body instanceof Date)) {
      invalid("Body must be a JSON object, array, or string");
    }
    let encoded;
    try {
      encoded = Buffer.byteLength(typeof body === "string" ? body : JSON.stringify(body));
    } catch {
      invalid("Body must be valid JSON input");
    }
    if (encoded > MAX_BODY_BYTES) invalid("Request body cannot exceed 1 MB");
  }

  return { method, url, headers, queryParams, body, timeout };
}
