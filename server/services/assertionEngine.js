import { isDeepStrictEqual } from "node:util";

export const ASSERTION_TYPES = Object.freeze([
  "STATUS_CODE",
  "RESPONSE_TIME",
  "RESPONSE_BODY_EQUALS",
  "RESPONSE_BODY_CONTAINS",
  "RESPONSE_BODY_EXISTS",
  "RESPONSE_HEADER_EXISTS",
  "RESPONSE_HEADER_EQUALS",
  "RESPONSE_SIZE",
]);

const MAX_ASSERTIONS = 100;
const MAX_EXPECTED_BYTES = 16 * 1024;
const MAX_RESPONSE_TIME_MS = 30_000;
const MAX_RESPONSE_SIZE_BYTES = 5 * 1024 * 1024;
const safeKey = (key) => !["__proto__", "prototype", "constructor"].includes(key);

export class AssertionDefinitionError extends Error {
  constructor(message) {
    super(message);
    this.name = "AssertionDefinitionError";
    this.code = "INVALID_ASSERTION";
  }
}

function definitionError(message) {
  throw new AssertionDefinitionError(message);
}

function isJsonValue(value, depth = 0) {
  if (depth > 10) return false;
  if (value === null || ["string", "boolean"].includes(typeof value)) return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((entry) => isJsonValue(entry, depth + 1));
  if (typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.entries(value).every(([key, entry]) => safeKey(key) && isJsonValue(entry, depth + 1));
  }
  return false;
}

function validatePath(path, label) {
  if (typeof path !== "string" || path.length < 1 || path.length > 256) definitionError(`${label} requires a JSON path (1 to 256 characters)`);
  const expression = path.startsWith("$") ? path.slice(1) : path;
  if (path.startsWith("$") && path !== "$" && !path.startsWith("$.") && !path.startsWith("$[")) {
    definitionError(`${label} contains an invalid JSON path`);
  }
  const keys = [];
  let index = expression.startsWith(".") ? 1 : 0;
  while (index < expression.length) {
    if (expression[index] === "[") {
      const end = expression.indexOf("]", index + 1);
      const item = expression.slice(index + 1, end);
      if (end < 0 || !/^\d+$/.test(item)) definitionError(`${label} contains an invalid JSON path`);
      keys.push(item);
      index = end + 1;
    } else {
      const start = index;
      while (index < expression.length && expression[index] !== "." && expression[index] !== "[") index += 1;
      const key = expression.slice(start, index);
      if (!key || key.includes("]")) definitionError(`${label} contains an invalid JSON path`);
      keys.push(key);
    }
    if (index < expression.length && expression[index] === ".") {
      index += 1;
      if (index >= expression.length || expression[index] === ".") definitionError(`${label} contains an invalid JSON path`);
    } else if (index < expression.length && expression[index] !== "[") {
      definitionError(`${label} contains an invalid JSON path`);
    }
  }
  if (keys.some((key) => !safeKey(key))) definitionError(`${label} contains a disallowed JSON path segment`);
  return { path, keys };
}

function validateExpected(assertion, type) {
  if (["RESPONSE_BODY_EXISTS", "RESPONSE_HEADER_EXISTS"].includes(type)) return;
  if (!Object.hasOwn(assertion, "expected")) definitionError(`${type} requires an expected value`);
  const expected = assertion.expected;
  if (!isJsonValue(expected)) definitionError(`${type} expected value must be JSON data with a maximum depth of 10`);
  if (Buffer.byteLength(JSON.stringify(expected)) > MAX_EXPECTED_BYTES) definitionError(`${type} expected value cannot exceed 16 KB`);

  if (type === "STATUS_CODE" && (!Number.isInteger(expected) || expected < 100 || expected > 599)) {
    definitionError("STATUS_CODE expected value must be an HTTP status from 100 to 599");
  }
  if (["RESPONSE_TIME", "RESPONSE_SIZE"].includes(type) && (typeof expected !== "number" || expected < 0 || !Number.isFinite(expected))) {
    definitionError(`${type} expected value must be a non-negative number`);
  }
  if (type === "RESPONSE_TIME" && expected > MAX_RESPONSE_TIME_MS) definitionError(`RESPONSE_TIME cannot exceed ${MAX_RESPONSE_TIME_MS} ms`);
  if (type === "RESPONSE_SIZE" && expected > MAX_RESPONSE_SIZE_BYTES) definitionError(`RESPONSE_SIZE cannot exceed ${MAX_RESPONSE_SIZE_BYTES} bytes`);
  if (type === "RESPONSE_BODY_CONTAINS" && typeof expected !== "string") {
    definitionError("RESPONSE_BODY_CONTAINS expected value must be a string");
  }
  if (["RESPONSE_HEADER_EQUALS", "RESPONSE_HEADER_EXISTS"].includes(type) && typeof assertion.header !== "string") {
    definitionError(`${type} requires a header name`);
  }
  if (type === "RESPONSE_HEADER_EQUALS" && !["string", "number", "boolean"].includes(typeof expected)) {
    definitionError("RESPONSE_HEADER_EQUALS expected value must be a string, number, or boolean");
  }
  if (type === "RESPONSE_BODY_EQUALS" && typeof assertion.path !== "string") {
    definitionError("RESPONSE_BODY_EQUALS requires a JSON path");
  }
  if (type === "RESPONSE_BODY_EXISTS" && typeof assertion.path !== "string") {
    definitionError("RESPONSE_BODY_EXISTS requires a JSON path");
  }
}

export function validateAssertionDefinitions(assertions) {
  if (!Array.isArray(assertions) || assertions.length < 1 || assertions.length > MAX_ASSERTIONS) {
    definitionError(`Assertions must be an array containing 1 to ${MAX_ASSERTIONS} definitions`);
  }
  return assertions.map((assertion, index) => {
    if (!assertion || typeof assertion !== "object" || Array.isArray(assertion)) definitionError(`Assertion ${index + 1} must be an object`);
    const type = assertion.type;
    if (!ASSERTION_TYPES.includes(type)) definitionError(`Assertion ${index + 1} has an unsupported type`);

    let path;
    if (["RESPONSE_BODY_EQUALS", "RESPONSE_BODY_EXISTS"].includes(type)) path = validatePath(assertion.path, type).path;
    if (type === "RESPONSE_BODY_CONTAINS" && assertion.path !== undefined) path = validatePath(assertion.path, type).path;
    if (["RESPONSE_HEADER_EQUALS", "RESPONSE_HEADER_EXISTS"].includes(type)) {
      if (typeof assertion.header !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,256}$/.test(assertion.header)) {
        definitionError(`${type} requires a valid header name`);
      }
    }
    validateExpected(assertion, type);
    return { type, ...(path !== undefined ? { path } : {}), ...(assertion.header ? { header: assertion.header.toLowerCase() } : {}), ...(Object.hasOwn(assertion, "expected") ? { expected: assertion.expected } : {}) };
  });
}

export function getJsonPathValue(root, path) {
  const parsed = validatePath(path, "JSON path");
  let value = root;
  for (const segment of parsed.keys) {
    if (value === null || (typeof value !== "object" && typeof value !== "string")) return { exists: false, value: undefined };
    if (Array.isArray(value)) {
      if (!/^\d+$/.test(segment) || Number(segment) >= value.length || !Object.hasOwn(value, Number(segment))) return { exists: false, value: undefined };
      value = value[Number(segment)];
    } else {
      if (!safeKey(segment) || !Object.hasOwn(value, segment)) return { exists: false, value: undefined };
      value = value[segment];
    }
  }
  return { exists: true, value };
}

function result(assertion, passed, actual, message) {
  return {
    type: assertion.type,
    ...(assertion.path ? { path: assertion.path } : {}),
    ...(assertion.header ? { header: assertion.header } : {}),
    ...(Object.hasOwn(assertion, "expected") ? { expected: assertion.expected } : {}),
    actual: actual === undefined ? null : actual,
    passed,
    message,
  };
}

export function evaluateAssertion(definition, response) {
  const assertion = validateAssertionDefinitions([definition])[0];
  const headers = Object.fromEntries(Object.entries(response?.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
  switch (assertion.type) {
    case "STATUS_CODE": {
      const actual = response?.status ?? null;
      const passed = actual === assertion.expected;
      return result(assertion, passed, actual, passed ? "Expected status code matched." : `Expected status ${assertion.expected}; received ${actual ?? "no response"}.`);
    }
    case "RESPONSE_TIME": {
      const actual = response?.responseTime ?? null;
      const passed = typeof actual === "number" && actual < assertion.expected;
      return result(assertion, passed, actual, passed ? "Response time is below the maximum." : `Expected response time below ${assertion.expected} ms; received ${actual ?? "no response"}.`);
    }
    case "RESPONSE_SIZE": {
      const actual = response?.responseSize ?? null;
      const passed = typeof actual === "number" && actual < assertion.expected;
      return result(assertion, passed, actual, passed ? "Response size is below the maximum." : `Expected response size below ${assertion.expected} bytes; received ${actual ?? "no response"}.`);
    }
    case "RESPONSE_BODY_EQUALS": {
      const { exists, value } = getJsonPathValue(response?.body, assertion.path);
      const passed = exists && isDeepStrictEqual(value, assertion.expected);
      return result(assertion, passed, exists ? value : null, passed ? "Response body field matched." : exists ? "Response body field did not match the expected value." : `Response body field “${assertion.path}” was not found.`);
    }
    case "RESPONSE_BODY_EXISTS": {
      const { exists, value } = getJsonPathValue(response?.body, assertion.path);
      return result(assertion, exists, exists ? value : null, exists ? "Response body field exists." : `Response body field “${assertion.path}” was not found.`);
    }
    case "RESPONSE_BODY_CONTAINS": {
      const field = assertion.path ? getJsonPathValue(response?.body, assertion.path) : { exists: true, value: response?.body };
      const actual = field.exists ? field.value : null;
      const passed = field.exists && (typeof actual === "string" ? actual.includes(assertion.expected) : Array.isArray(actual) && actual.some((entry) => typeof entry === "string" && entry.includes(assertion.expected)));
      return result(assertion, passed, actual, passed ? "Response body contains the expected text." : field.exists ? "Response body does not contain the expected text." : `Response body field “${assertion.path}” was not found.`);
    }
    case "RESPONSE_HEADER_EXISTS": {
      const actual = headers[assertion.header] ?? null;
      const passed = actual !== null;
      return result(assertion, passed, actual, passed ? "Response header exists." : `Response header “${assertion.header}” was not found.`);
    }
    case "RESPONSE_HEADER_EQUALS": {
      const actual = headers[assertion.header] ?? null;
      const expected = String(assertion.expected);
      const passed = actual !== null && String(actual) === expected;
      return result(assertion, passed, actual, passed ? "Response header matched." : `Response header “${assertion.header}” did not match the expected value.`);
    }
    default:
      return result(assertion, false, null, "Unsupported assertion type.");
  }
}

export function runAssertions(assertions, response) {
  return validateAssertionDefinitions(assertions).map((assertion) => evaluateAssertion(assertion, response));
}

export function redactSensitiveAssertionData(assertion) {
  const sensitive = /(authorization|password|secret|token|api[-_]?key|cookie|credential)/i;
  const redactValue = (value) => {
    if (Array.isArray(value)) return value.map(redactValue);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, sensitive.test(key) ? "[REDACTED]" : redactValue(entry)]));
    }
    return value;
  };
  const resultValue = { ...assertion };
  if (sensitive.test(assertion.path || "") || sensitive.test(assertion.header || "")) {
    if (Object.hasOwn(resultValue, "expected")) resultValue.expected = "[REDACTED]";
    if (Object.hasOwn(resultValue, "actual")) resultValue.actual = "[REDACTED]";
  } else {
    if (Object.hasOwn(resultValue, "expected")) resultValue.expected = redactValue(resultValue.expected);
    if (Object.hasOwn(resultValue, "actual")) resultValue.actual = redactValue(resultValue.actual);
  }
  return resultValue;
}
