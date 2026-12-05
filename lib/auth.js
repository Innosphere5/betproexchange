/**
 * Shared auth utility for BetProExchange
 * Works on the client side (browser only)
 */

export const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes absolute session lifetime

/**
 * Decode JWT exp claim (in ms) without external dependencies.
 */
export function getTokenExpiresAt(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (payload && typeof payload.exp === 'number') {
      return payload.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Compute absolute expiration timestamp (ms) for a session object.
 */
export function getSessionExpiresAt(session) {
  if (!session || typeof session !== 'object') return 0;
  const candidates = [];
  if (typeof session.expiresAt === 'number' && Number.isFinite(session.expiresAt)) {
    candidates.push(session.expiresAt);
  }
  const tokenExp = getTokenExpiresAt(session.token);
  if (typeof tokenExp === 'number' && Number.isFinite(tokenExp)) {
    candidates.push(tokenExp);
  }
  if (session.loggedInAt) {
    const loggedMs = new Date(session.loggedInAt).getTime();
    if (Number.isFinite(loggedMs)) {
      candidates.push(loggedMs + SESSION_TTL_MS);
    }
  }
  if (candidates.length === 0) return 0;
  return Math.min(...candidates);
}

export function isSessionExpired(session) {
  if (!session || !session.token) return true;
  const expiresAt = getSessionExpiresAt(session);
  if (!expiresAt) return true;
  return Date.now() >= expiresAt;
}

export function getSessionRemainingMs(session) {
  if (!session || !session.token) return 0;
  const expiresAt = getSessionExpiresAt(session);
  if (!expiresAt) return 0;
  return Math.max(0, expiresAt - Date.now());
}

export function clearSessionStorage() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('user_session');
  localStorage.removeItem('last_activity');
  document.cookie = 'user_session=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax';
}

/**
 * Read session from localStorage. Automatically clears and returns null if expired.
 * @returns {object|null} session object or null
 */
export function getSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('user_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isSessionExpired(parsed)) {
      clearSessionStorage();
      return null;
    }
    return parsed;
  } catch {
    clearSessionStorage();
    return null;
  }
}

/**
 * Returns the JWT token from the session, or null.
 */
export function getToken() {
  return getSession()?.token ?? null;
}

/**
 * Clear the session from both localStorage and the cookie,
 * then redirect to /login.
 */
export function logout() {
  if (typeof window === 'undefined') return;
  clearSessionStorage();
  window.location.replace('/login');
}
