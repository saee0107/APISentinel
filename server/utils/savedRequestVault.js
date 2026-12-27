import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { getJwtSecret } from "./generateToken.js";

const ENCRYPTED_PREFIX = "apisentinel:v1:";
const MASKED_VALUE = "[REDACTED]";
const sensitiveName = /(authorization|proxy-authorization|password|secret|token|api[-_]?key|access[-_]?key|cookie|credential|signature|private[-_]?key)/i;

function encryptionKey() {
  const configured = process.env.SAVED_REQUEST_ENCRYPTION_KEY;
  let seed = getJwtSecret();
  if (typeof configured === "string" && configured.trim() && !/^replace_with_/i.test(configured.trim())) {
    if (Buffer.byteLength(configured, "utf8") < 32) {
      const error = new Error("SAVED_REQUEST_ENCRYPTION_KEY must contain at least 32 bytes");
      error.code = "SAVED_REQUEST_ENCRYPTION_CONFIGURATION_ERROR";
      throw error;
    }
    seed = configured;
  }
  return createHash("sha256").update("APISentinel saved request encryption v1\0").update(seed).digest();
}

function encryptText(text) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), nonce);
  const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `${ENCRYPTED_PREFIX}${nonce.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${ciphertext.toString("base64url")}`;
}

function decryptText(value) {
  if (typeof value !== "string" || !value.startsWith(ENCRYPTED_PREFIX)) return value;
  const [nonceText, tagText, ciphertextText] = value.slice(ENCRYPTED_PREFIX.length).split(":");
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(nonceText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    const error = new Error("Saved request credentials cannot be decrypted. Check SAVED_REQUEST_ENCRYPTION_KEY.");
    error.code = "SAVED_REQUEST_DECRYPTION_ERROR";
    throw error;
  }
}

export const isSensitiveRequestField = (name) => sensitiveName.test(String(name));

export function protectHeaderPairs(pairs) {
  return pairs.map(({ key, value }) => ({ key, value: isSensitiveRequestField(key) ? encryptText(String(value)) : String(value) }));
}

export function revealHeaderPairs(pairs = []) {
  return pairs.map(({ key, value }) => ({ key, value: isSensitiveRequestField(key) ? decryptText(value) : value }));
}

export function protectQueryPairs(pairs) {
  return pairs.map(({ key, value }) => ({ key, value: isSensitiveRequestField(key) ? encryptText(String(value)) : String(value) }));
}

export function revealQueryPairs(pairs = []) {
  return pairs.map(({ key, value }) => ({ key, value: isSensitiveRequestField(key) ? decryptText(value) : value }));
}

export function protectRequestBody(body) {
  if (body === undefined) return undefined;
  return encryptText(JSON.stringify({ value: body }));
}

export function revealRequestBody(body) {
  if (body === undefined) return undefined;
  const value = decryptText(body);
  if (typeof value !== "string") return value; // Legacy unencrypted body.
  try {
    const parsed = JSON.parse(value);
    return parsed && Object.hasOwn(parsed, "value") ? parsed.value : parsed;
  } catch {
    return value;
  }
}

function redactObject(value, { remove = false } = {}) {
  if (Array.isArray(value)) return value.map((entry) => redactObject(entry, { remove }));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
    if (isSensitiveRequestField(key)) return remove ? [] : [[key, MASKED_VALUE]];
    return [[key, redactObject(entry, { remove })]];
  }));
}

export function publicHeaderPairs(pairs = []) {
  return pairs.map(({ key, value }) => ({ key, value: isSensitiveRequestField(key) ? MASKED_VALUE : value }));
}

export function publicQueryPairs(pairs = []) {
  return pairs.map(({ key, value }) => ({ key, value: isSensitiveRequestField(key) ? MASKED_VALUE : value }));
}

export function publicRequestBody(body) {
  const value = revealRequestBody(body);
  if (typeof value === "string") return MASKED_VALUE;
  return redactObject(value);
}

export function removeSensitiveBodyFields(body) {
  const value = revealRequestBody(body);
  if (typeof value === "string") {
    try { return redactObject(JSON.parse(value), { remove: true }); } catch { return undefined; }
  }
  return redactObject(value, { remove: true });
}
