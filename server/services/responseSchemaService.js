import { createHmac } from "node:crypto";
import { getJwtSecret } from "../utils/generateToken.js";

export const MAX_SCHEMA_RESPONSE_BYTES = 900 * 1024;
export const MAX_SCHEMA_DEPTH = 32;
export const MAX_SCHEMA_NODES = 10_000;
export const MAX_SCHEMA_FIELD_NAME_LENGTH = 512;

export class ResponseSchemaError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ResponseSchemaError";
    this.code = code;
  }
}

export function isJsonContentType(contentType) {
  return typeof contentType === "string" && /(?:^|\/)json(?:\s*;|$)|\+json(?:\s*;|$)/i.test(contentType);
}

function responseBytes(value) {
  let json;
  try { json = JSON.stringify(value); }
  catch { throw new ResponseSchemaError("SCHEMA_UNSUPPORTED", "The JSON response could not be inspected safely."); }
  if (json === undefined) throw new ResponseSchemaError("SCHEMA_UNSUPPORTED", "The response is not JSON data.");
  if (Buffer.byteLength(json, "utf8") > MAX_SCHEMA_RESPONSE_BYTES) {
    throw new ResponseSchemaError("SCHEMA_TOO_LARGE", "Response is too large for schema analysis (maximum 1 MB). No partial schema was compared.");
  }
}

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value === "object" ? "object" : typeof value;
}

function mergeNodes(nodes, optional = false) {
  const types = [...new Set(nodes.flatMap((node) => node.types))].sort();
  const objectNodes = nodes.filter((node) => node.types.includes("object"));
  const names = [...new Set(objectNodes.flatMap((node) => node.fields.map(({ name }) => name)))].sort();
  const fields = names.map((name) => {
    const occurrences = objectNodes.map((node) => node.fields.find((field) => field.name === name)?.schema);
    const present = occurrences.filter(Boolean);
    return {
      name,
      schema: mergeNodes(present.map((schema) => ({ ...schema, optional: false })),
        optional || nodes.some((node) => !node.types.includes("object") || !node.fields.some((field) => field.name === name))
          || present.some((schema) => schema.optional)),
    };
  });
  const arrayNodes = nodes.filter((node) => node.types.includes("array"));
  const itemNodes = arrayNodes.map((node) => node.items).filter(Boolean);
  return {
    types,
    optional,
    fields,
    items: itemNodes.length ? mergeNodes(itemNodes) : null,
    hasUnknownArray: arrayNodes.some((node) => node.items === null),
  };
}

export function inferResponseSchema(value) {
  responseBytes(value);
  let visited = 0;
  const build = (item, depth) => {
    if (depth > MAX_SCHEMA_DEPTH) {
      throw new ResponseSchemaError("SCHEMA_TOO_DEEP", `Response is deeper than ${MAX_SCHEMA_DEPTH} levels. No partial schema was compared.`);
    }
    visited += 1;
    if (visited > MAX_SCHEMA_NODES) {
      throw new ResponseSchemaError("SCHEMA_TOO_LARGE", "Response contains too many fields for schema analysis. No partial schema was compared.");
    }
    const type = typeOf(item);
    if (type === "object") {
      const keys = Object.keys(item);
      if (keys.some((name) => Buffer.byteLength(name, "utf8") > MAX_SCHEMA_FIELD_NAME_LENGTH)) {
        throw new ResponseSchemaError("SCHEMA_TOO_LARGE", "A response field name is too long for schema analysis. No partial schema was compared.");
      }
      return { types: ["object"], optional: false, fields: keys.map((name) => ({ name, schema: build(item[name], depth + 1) })), items: null, hasUnknownArray: false };
    }
    if (type === "array") {
      const items = item.map((entry) => build(entry, depth + 1));
      return { types: ["array"], optional: false, fields: [], items: items.length ? mergeNodes(items) : null, hasUnknownArray: item.length === 0 || items.some((entry) => entry.hasUnknownArray) };
    }
    return { types: [type], optional: false, fields: [], items: null, hasUnknownArray: false };
  };
  return build(value, 0);
}

function flattenSchema(schema) {
  const fields = [];
  const unknownArrays = [];
  const visit = (node, path) => {
    fields.push({ path, types: node.types, optional: Boolean(node.optional) });
    if (node.types.includes("array")) {
      if (node.items) visit(node.items, [...path, { array: true }]);
      if (node.hasUnknownArray) unknownArrays.push(path);
    }
    for (const field of node.fields) visit(field.schema, [...path, { field: field.name }]);
  };
  visit(schema, []);
  return { fields, unknownArrays };
}

function pathKey(path) { return JSON.stringify(path); }

function isUnderUnknownArray(path, unknownArrays) {
  return unknownArrays.some((arrayPath) => {
    const itemPath = [...arrayPath, { array: true }];
    return path.length >= itemPath.length && itemPath.every((part, index) => pathKey([path[index]]) === pathKey([part]));
  });
}

export function compareResponseSchemas(baseline, current) {
  const before = flattenSchema(baseline);
  const after = flattenSchema(current);
  const oldFields = new Map(before.fields.map((field) => [pathKey(field.path), field]));
  const newFields = new Map(after.fields.map((field) => [pathKey(field.path), field]));
  const added = [];
  const removed = [];
  const typeChanged = [];

  for (const [key, field] of newFields) {
    const previous = oldFields.get(key);
    if (!previous) added.push(field);
    else if (JSON.stringify(previous.types) !== JSON.stringify(field.types)) typeChanged.push({ path: field.path, from: previous.types, to: field.types });
  }
  for (const [key, field] of oldFields) {
    if (!newFields.has(key) && !isUnderUnknownArray(field.path, after.unknownArrays)) removed.push(field);
  }
  return { added, removed, typeChanged };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

export function requestConfigurationSignature(configuration) {
  const relevant = {
    method: configuration.method,
    url: configuration.url,
    queryParams: configuration.queryParams || {},
    ...(Object.hasOwn(configuration, "body") ? { body: configuration.body } : {}),
  };
  return createHmac("sha256", getJwtSecret())
    .update("APISentinel schema baseline request signature v1\0")
    .update(JSON.stringify(canonical(relevant)))
    .digest("hex");
}

export function schemaFieldCount(schema) { return flattenSchema(schema).fields.length; }

export function schemaComparisonForResponse({ baseline, data, requestSignature }) {
  if (!baseline) return null;
  if (baseline.requestSignature !== requestSignature) {
    // The comparison is still useful, but the client must warn that the saved request changed.
  }
  if (!Number.isInteger(data.status) || data.status < 200 || data.status >= 300) {
    return { status: "unavailable", reason: "Only successful 2xx responses can be compared.", changes: null, requestChanged: baseline.requestSignature !== requestSignature };
  }
  const contentType = Object.entries(data.headers || {}).find(([name]) => name.toLowerCase() === "content-type")?.[1] || "";
  if (!isJsonContentType(contentType) || !data.isJson) {
    return { status: "unavailable", reason: "This response is not valid JSON, so its schema cannot be compared.", changes: null, requestChanged: baseline.requestSignature !== requestSignature };
  }
  try {
    const current = inferResponseSchema(data.body);
    return { status: "compared", reason: "", changes: compareResponseSchemas(baseline.schema, current), requestChanged: baseline.requestSignature !== requestSignature };
  } catch (error) {
    if (!(error instanceof ResponseSchemaError)) throw error;
    return { status: "unavailable", reason: error.message, changes: null, requestChanged: baseline.requestSignature !== requestSignature };
  }
}
