import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import http from "node:http";
import https from "node:https";
import axios from "axios";
import { MAX_RESPONSE_BYTES, validateApiRequest } from "../utils/validateApiRequest.js";

export class RequestExecutionError extends Error {
  constructor(code, message, statusCode) {
    super(message);
    this.name = "RequestExecutionError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

function isBlockedIpv4(address) {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = octets;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || (b === 0 && c <= 2) || (b === 88 && c === 99)))
    || (a === 198 && (b === 18 || b === 19 || b === 51))
    || (a === 203 && b === 0 && c === 113)
    || (a === 255 && b === 255);
}

function ipv6Words(address) {
  let normalized = address.toLowerCase().split("%")[0];
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    const v4 = normalized.slice(lastColon + 1).split(".").map(Number);
    if (v4.length !== 4 || v4.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    normalized = `${normalized.slice(0, lastColon)}:${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const fillCount = 8 - left.length - right.length;
  if ((halves.length === 1 && fillCount !== 0) || (halves.length === 2 && fillCount < 1)) return null;
  const words = [...left, ...Array(fillCount).fill("0"), ...right].map((part) => Number.parseInt(part, 16));
  return words.length === 8 && words.every((part) => Number.isInteger(part) && part >= 0 && part <= 0xffff) ? words : null;
}

function isBlockedIp(address) {
  const version = isIP(address);
  if (version === 4) return isBlockedIpv4(address);
  if (version !== 6) return true;
  const words = ipv6Words(address);
  if (!words) return true;
  // Only global unicast is accepted. Exclude documentation, transition, and NAT64 ranges.
  const globalUnicast = (words[0] & 0xe000) === 0x2000;
  const documentation = words[0] === 0x2001 && words[1] === 0x0db8;
  const teredo = words[0] === 0x2001 && words[1] === 0;
  const sixToFour = words[0] === 0x2002;
  const nat64 = words[0] === 0x0064 && words[1] === 0xff9b;
  return !globalUnicast || documentation || teredo || sixToFour || nat64;
}

async function resolvePinnedAddress(hostname, resolver = dnsLookup) {
  if (isIP(hostname)) {
    if (isBlockedIp(hostname)) throw new RequestExecutionError("INVALID_URL", "Requests to private or reserved network addresses are not allowed", 400);
    return { address: hostname, family: isIP(hostname) };
  }

  let records;
  try {
    records = await resolver(hostname, { all: true, verbatim: true });
  } catch (error) {
    if (error.code === "ENOTFOUND" || error.code === "EAI_AGAIN" || error.code === "ENODATA") {
      throw new RequestExecutionError("DNS_ERROR", "The destination hostname could not be resolved", 502);
    }
    throw new RequestExecutionError("DNS_ERROR", "The destination hostname could not be resolved", 502);
  }
  if (!records.length || records.some(({ address }) => isBlockedIp(address))) {
    throw new RequestExecutionError("INVALID_URL", "The destination resolves to a private or reserved network address", 400);
  }
  return records[0];
}

function pinnedLookup(addressRecord) {
  return (_hostname, options, callback) => {
    const result = { address: addressRecord.address, family: addressRecord.family };
    if (typeof options === "function") callback = options;
    if (typeof options === "object" && options?.all) callback(null, [result]);
    else callback(null, result.address, result.family);
  };
}

function parseResponseBody(buffer, contentType) {
  const text = buffer.toString("utf8");
  if (/\b(json|\+json)\b/i.test(contentType || "")) {
    try { return { body: JSON.parse(text), isJson: true }; } catch { return { body: text, isJson: false }; }
  }
  if (/^(text\/|application\/(xml|javascript|x-www-form-urlencoded))/i.test(contentType || "")) return { body: text, isJson: false };
  return { body: buffer.toString("base64"), isJson: false };
}

function mapAxiosError(error) {
  if (error.code === "ERR_BAD_RESPONSE" && /maxContentLength|content length/i.test(error.message)) {
    return new RequestExecutionError("RESPONSE_TOO_LARGE", "The external response exceeded the 5 MB limit", 502);
  }
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return new RequestExecutionError("REQUEST_TIMEOUT", "The external request timed out", 504);
  }
  if (error.code === "ENOTFOUND" || error.code === "EAI_AGAIN" || error.code === "ENODATA") {
    return new RequestExecutionError("DNS_ERROR", "The destination hostname could not be resolved", 502);
  }
  if (["ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH"].includes(error.code)) {
    return new RequestExecutionError("CONNECTION_ERROR", "Could not connect to the external API", 502);
  }
  return new RequestExecutionError("NETWORK_ERROR", "The external API request could not be completed", 502);
}

export async function executeApiRequest(input, dependencies = {}) {
  const request = validateApiRequest(input);
  const resolver = dependencies.resolveHost || dnsLookup;
  const client = dependencies.httpClient || axios;
  const address = await resolvePinnedAddress(request.url.hostname.replace(/^\[|\]$/g, ""), resolver);
  const lookup = pinnedLookup(address);
  const agentOptions = { lookup, keepAlive: false };
  const startedAt = process.hrtime.bigint();
  let response;

  try {
    response = await client.request({
      method: request.method,
      url: request.url.toString(),
      headers: request.headers,
      params: request.queryParams,
      data: request.body,
      timeout: request.timeout,
      maxRedirects: 0,
      maxContentLength: MAX_RESPONSE_BYTES,
      maxBodyLength: 1024 * 1024,
      responseType: "arraybuffer",
      validateStatus: () => true,
      proxy: false,
      httpAgent: new http.Agent(agentOptions),
      httpsAgent: new https.Agent(agentOptions),
    });
  } catch (error) {
    if (error instanceof RequestExecutionError) throw error;
    throw mapAxiosError(error);
  }

  const buffer = Buffer.isBuffer(response.data) ? response.data : Buffer.from(response.data || "");
  const responseTime = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
  const headers = Object.fromEntries(Object.entries(response.headers || {}).map(([key, value]) => [key, Array.isArray(value) ? value.join(", ") : String(value)]));
  const parsed = parseResponseBody(buffer, headers["content-type"]);

  return {
    status: response.status,
    statusText: response.statusText,
    responseTime: Math.round(responseTime * 100) / 100,
    responseSize: buffer.byteLength,
    headers,
    body: parsed.body,
    isJson: parsed.isJson,
  };
}
