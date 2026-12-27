export const ASSERTION_OPTIONS = Object.freeze([
  { type: "STATUS_CODE", label: "Status code equals" },
  { type: "RESPONSE_TIME", label: "Response time below" },
  { type: "RESPONSE_SIZE", label: "Response size below" },
  { type: "RESPONSE_BODY_CONTAINS", label: "Response body contains" },
  { type: "RESPONSE_BODY_EXISTS", label: "JSON response has key" },
  { type: "RESPONSE_BODY_EQUALS", label: "JSON field equals" },
  { type: "RESPONSE_HEADER_EXISTS", label: "Response header exists" },
  { type: "RESPONSE_HEADER_EQUALS", label: "Response header equals" },
]);

const HEADER_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,256}$/;

export function buildTestAssertions(drafts) {
  if (!Array.isArray(drafts) || drafts.length < 1) throw new Error("Add at least one assertion before running the test.");
  if (drafts.length > 100) throw new Error("A test can contain at most 100 assertions.");
  return drafts.map((draft, index) => {
    const type = draft.type;
    if (!ASSERTION_OPTIONS.some((item) => item.type === type)) throw new Error(`Assertion ${index + 1} has an unsupported type.`);
    if (type === "STATUS_CODE") {
      const expected = Number(draft.expected);
      if (!Number.isInteger(expected) || expected < 100 || expected > 599) throw new Error(`Assertion ${index + 1}: enter an HTTP status from 100 to 599.`);
      return { type, expected };
    }
    if (type === "RESPONSE_TIME") {
      const expected = Number(draft.expected);
      if (!Number.isFinite(expected) || expected < 0 || expected > 30_000) throw new Error(`Assertion ${index + 1}: response time must be from 0 to 30000 milliseconds.`);
      return { type, expected };
    }
    if (type === "RESPONSE_SIZE") {
      const expected = Number(draft.expected);
      if (!Number.isFinite(expected) || expected < 0 || expected > 5 * 1024 * 1024) throw new Error(`Assertion ${index + 1}: response size must be from 0 to 5242880 bytes.`);
      return { type, expected };
    }
    if (type === "RESPONSE_BODY_CONTAINS") {
      if (typeof draft.expected !== "string" || !draft.expected.trim()) throw new Error(`Assertion ${index + 1}: enter expected response text.`);
      const path = draft.path?.trim();
      return { type, expected: draft.expected, ...(path ? { path } : {}) };
    }
    if (type === "RESPONSE_BODY_EXISTS") {
      if (!draft.path?.trim()) throw new Error(`Assertion ${index + 1}: enter a JSON path.`);
      return { type, path: draft.path.trim() };
    }
    if (type === "RESPONSE_BODY_EQUALS") {
      if (!draft.path?.trim()) throw new Error(`Assertion ${index + 1}: enter a JSON path.`);
      let expected;
      try { expected = JSON.parse(draft.expectedJson); } catch { throw new Error(`Assertion ${index + 1}: expected value must be valid JSON.`); }
      return { type, path: draft.path.trim(), expected };
    }
    if (!draft.header?.trim() || !HEADER_PATTERN.test(draft.header.trim())) throw new Error(`Assertion ${index + 1}: enter a valid response header name.`);
    if (type === "RESPONSE_HEADER_EXISTS") return { type, header: draft.header.trim() };
    if (typeof draft.expected !== "string" || !draft.expected.length) throw new Error(`Assertion ${index + 1}: enter an expected header value.`);
    return { type, header: draft.header.trim(), expected: draft.expected };
  });
}
