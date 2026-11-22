import { getFirebaseIdToken } from '../firebase';

const AUTH_STORAGE_KEY = 'kitest_clean_user_v3';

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
    const sessionToken = sessionStorage.getItem('kitest_session_token');
    if (sessionToken) {
      headers['x-kitest-session'] = sessionToken;
    }
    const adminCode = sessionStorage.getItem('kitest_admin_passcode_v1');
    if (adminCode) {
      headers['x-admin-passcode'] = adminCode;
    }
  } catch {}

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
