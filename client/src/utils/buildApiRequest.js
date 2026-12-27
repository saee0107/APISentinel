const SUPPORTED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

function rowsToObject(rows, label, { caseInsensitive = false } = {}) {
  const output = {};
  for (const row of rows || []) {
    if (!row.enabled) continue;
    const key = typeof row.key === "string" ? row.key.trim() : "";
    const value = row.value == null ? "" : String(row.value);
    if (!key) {
      if (value.trim()) throw new Error(`${label} name is required when a value is entered.`);
      continue;
    }
    const existingKey = Object.keys(output).find((item) => caseInsensitive ? item.toLowerCase() === key.toLowerCase() : item === key);
    if (existingKey) output[existingKey] = Array.isArray(output[existingKey]) ? [...output[existingKey], value] : [output[existingKey], value];
    else output[key] = value;
  }
  return output;
}

function base64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary);
}

function applyAuthorization(headers, auth = {}) {
  const output = { ...headers };
  const set = (name, value) => {
    for (const existing of Object.keys(output)) if (existing.toLowerCase() === name.toLowerCase()) delete output[existing];
    output[name] = value;
  };
  if (auth.type === "bearer") {
    if (!auth.token?.trim()) throw new Error("Enter a bearer token or choose No authorization.");
    set("Authorization", `Bearer ${auth.token.trim()}`);
  }
  if (auth.type === "basic") {
    if (!auth.username || !auth.password) throw new Error("Enter both a username and password for Basic authentication.");
    set("Authorization", `Basic ${base64Utf8(`${auth.username}:${auth.password}`)}`);
  }
  if (auth.type === "apiKey") {
    if (!auth.keyName?.trim() || !auth.keyValue) throw new Error("Enter an API key name and value.");
    set(auth.keyName.trim(), auth.keyValue);
  }
  return output;
}

export function buildApiRequest({ method, url, headerRows, paramRows, body, auth, timeout = 30_000 }) {
  if (!SUPPORTED_METHODS.has(method)) throw new Error("Choose a supported HTTP method.");
  const requestUrl = typeof url === "string" ? url.trim() : "";
  if (!requestUrl) throw new Error("Enter a request URL.");
  let parsedUrl;
  try { parsedUrl = new URL(requestUrl); } catch { throw new Error("Enter a valid HTTP or HTTPS URL."); }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("Use an HTTP or HTTPS URL.");
  if (parsedUrl.username || parsedUrl.password) throw new Error("Do not put credentials in the URL. Add them in Headers or Authorization.");

  const headers = applyAuthorization(rowsToObject(headerRows, "Header", { caseInsensitive: true }), auth);
  const queryParams = rowsToObject(paramRows, "Query parameter");
  let requestBody;
  if (method !== "GET" && method !== "DELETE" && body?.trim()) {
    try { requestBody = JSON.parse(body); } catch { throw new Error("Request body must be valid JSON."); }
    if (!requestBody || typeof requestBody !== "object") throw new Error("JSON request body must be an object or array.");
  }
  return { method, url: requestUrl, headers, queryParams, ...(requestBody === undefined ? {} : { body: requestBody }), timeout };
}
