import { getFirebaseIdToken } from '../firebase';

const AUTH_STORAGE_KEY = 'kitest_clean_user_v3';

// Ephemeral RAM-only tokens for Admin & Active User Sessions.
// Closing or reloading the tab automatically clears RAM state (Admin must re-authenticate).
let inMemoryAdminSessionToken = '';
let inMemoryUserSessionToken = '';

try {
  // Scrub any legacy stored admin passcodes from browser storage on startup
  sessionStorage.removeItem('kitest_admin_passcode_v1');
  localStorage.removeItem('kitest_admin_passcode_v1');
} catch {}

export function setInMemoryAdminSessionToken(token: string | null | undefined) {
  inMemoryAdminSessionToken = String(token || '').trim();
}

export function getInMemoryAdminSessionToken(): string {
  return inMemoryAdminSessionToken;
}

export function clearInMemoryAdminSessionToken() {
  inMemoryAdminSessionToken = '';
}

export function setInMemoryUserSessionToken(token: string | null | undefined) {
  inMemoryUserSessionToken = String(token || '').trim();
}

export function getInMemoryUserSessionToken(): string {
  if (inMemoryUserSessionToken) return inMemoryUserSessionToken;
  try {
    return sessionStorage.getItem('kitest_session_token') || '';
  } catch {
    return '';
  }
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

  try {
    const rawUser = localStorage.getItem(AUTH_STORAGE_KEY);
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed?.id) {
        headers['x-kitest-user-id'] = String(parsed.id);
      }
      if (parsed?.email) {
        headers['x-kitest-user-email'] = String(parsed.email);
      }
    }
  } catch {}

  return headers;
}
