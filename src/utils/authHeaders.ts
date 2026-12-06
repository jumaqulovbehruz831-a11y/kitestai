import { getFirebaseIdToken } from '../firebase';

const AUTH_STORAGE_KEY = 'kitest_clean_user_v3';
const USER_SESSION_STORAGE_KEY = 'kitest_session_token_v1';

// Ephemeral RAM-only tokens & user context for Admin/active sessions (never persisted to storage for Admins).
let inMemoryAdminSessionToken = '';
let inMemoryUserSessionToken = '';
let inMemoryUserId = '';
let inMemoryUserEmail = '';

try {
  // Scrub any legacy stored admin passcodes from browser storage on startup
  sessionStorage.removeItem('kitest_admin_passcode_v1');
  localStorage.removeItem('kitest_admin_passcode_v1');
} catch {}

export function setInMemoryUserContext(
  user?: { id?: string | null; email?: string | null } | null
) {
  inMemoryUserId = String(user?.id || '').trim();
  inMemoryUserEmail = String(user?.email || '').trim();
}

export function clearInMemoryUserContext() {
  inMemoryUserId = '';
  inMemoryUserEmail = '';
}

export function setInMemoryAdminSessionToken(token: string | null | undefined) {
  inMemoryAdminSessionToken = String(token || '').trim();
}

export function getInMemoryAdminSessionToken(): string {
  return inMemoryAdminSessionToken;
}

export function clearInMemoryAdminSessionToken() {
  inMemoryAdminSessionToken = '';
}

export function setInMemoryUserSessionToken(
  token: string | null | undefined,
  options?: { ephemeralOnly?: boolean }
) {
  const clean = String(token || '').trim();
  inMemoryUserSessionToken = clean;
  try {
    if (!clean) {
      sessionStorage.removeItem('kitest_session_token');
      localStorage.removeItem(USER_SESSION_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem('kitest_session_token', clean);
    if (options?.ephemeralOnly) {
      localStorage.removeItem(USER_SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(USER_SESSION_STORAGE_KEY, clean);
    }
  } catch {}
}

export function clearInMemoryUserSessionToken() {
  inMemoryUserSessionToken = '';
  inMemoryUserId = '';
  inMemoryUserEmail = '';
  try {
    sessionStorage.removeItem('kitest_session_token');
    localStorage.removeItem(USER_SESSION_STORAGE_KEY);
  } catch {}
}

export function getInMemoryUserSessionToken(): string {
  if (inMemoryUserSessionToken) return inMemoryUserSessionToken;
  try {
    const sess = sessionStorage.getItem('kitest_session_token') || '';
    if (sess) {
      inMemoryUserSessionToken = sess;
      return sess;
    }
    const local = localStorage.getItem(USER_SESSION_STORAGE_KEY) || '';
    if (local) {
      inMemoryUserSessionToken = local;
      return local;
    }
  } catch {}
  return '';
}

export async function getKitestAuthHeaders(
  extraHeaders: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extraHeaders };

  try {
    const idToken = await getFirebaseIdToken();
    if (idToken) {
      headers['Authorization'] = `Bearer ${idToken}`;
    }
  } catch {}

  try {
    const sessionToken = getInMemoryUserSessionToken();
    if (sessionToken) {
      headers['x-kitest-session'] = sessionToken;
    }
  } catch {}

  if (inMemoryAdminSessionToken) {
    headers['x-admin-session'] = inMemoryAdminSessionToken;
  }

  if (inMemoryUserId) {
    headers['x-kitest-user-id'] = inMemoryUserId;
  }
  if (inMemoryUserEmail) {
    headers['x-kitest-user-email'] = inMemoryUserEmail;
  }

  try {
    if (!headers['x-kitest-user-id'] || !headers['x-kitest-user-email']) {
      const rawUser = localStorage.getItem(AUTH_STORAGE_KEY);
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (!headers['x-kitest-user-id'] && parsed?.id) {
          headers['x-kitest-user-id'] = String(parsed.id);
        }
        if (!headers['x-kitest-user-email'] && parsed?.email) {
          headers['x-kitest-user-email'] = String(parsed.email);
        }
      }
    }
  } catch {}

  return headers;
}
