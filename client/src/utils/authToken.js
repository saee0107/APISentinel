export const AUTH_TOKEN_KEY = "apisentinel.session.token";

export function readAuthToken() {
  try { return window.sessionStorage.getItem(AUTH_TOKEN_KEY); } catch { return null; }
}

export function writeAuthToken(token) {
  try { window.sessionStorage.setItem(AUTH_TOKEN_KEY, token); } catch { /* The current in-memory session still works if storage is unavailable. */ }
}

export function clearAuthToken() {
  try { window.sessionStorage.removeItem(AUTH_TOKEN_KEY); } catch { /* Ignore unavailable browser storage. */ }
}
