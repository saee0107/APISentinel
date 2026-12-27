const SENSITIVE_HEADER_NAME = /^(?:set-cookie2?|www-authenticate|proxy-authenticate|authorization|proxy-authorization|cookie|x-api-key|api-key|x-auth-token|x-access-token|x-refresh-token|x-session-token)$/i;
const SENSITIVE_HEADER_FRAGMENT = /(?:^|[-_])(?:authorization|proxy-authorization|cookie|api[-_]?key|access[-_]?token|refresh[-_]?token|auth[-_]?token|session[-_]?token|secret|credential)(?:$|[-_])/i;

export function sanitizeResponseHeaders(headers = {}) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !SENSITIVE_HEADER_NAME.test(name) && !SENSITIVE_HEADER_FRAGMENT.test(name)));
}
