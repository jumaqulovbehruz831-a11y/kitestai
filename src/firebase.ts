import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Standard Google Login provider
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Google Workspace provider with Drive & Gmail scopes
const workspaceProvider = new GoogleAuthProvider();
workspaceProvider.setCustomParameters({
  prompt: 'consent select_account',
});
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.modify',
];
WORKSPACE_SCOPES.forEach((scope) => workspaceProvider.addScope(scope));

// In-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedWorkspaceAccessToken: string | null = null;

export const initWorkspaceAuth = (
  onAuthSuccess?: (user: FirebaseUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: FirebaseUser | null) => {
    if (user) {
      if (cachedWorkspaceAccessToken) {
        onAuthSuccess?.(user, cachedWorkspaceAccessToken);
      } else if (!isSigningIn) {
        onAuthFailure?.();
      }
    } else {
      cachedWorkspaceAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const getWorkspaceAccessToken = (): string | null => {
  return cachedWorkspaceAccessToken;
};

export const getFirebaseIdToken = async (): Promise<string | null> => {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getGoogleAuthErrorMessage(err: unknown): {
  cancelled: boolean;
  code: string;
  message: string;
} {
  const code = String((err as any)?.code || '');
  const rawMessage = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/popup-closed-by-user' || code === 'auth/user-cancelled') {
    return {
      cancelled: true,
      code,
      message: "Google kirish oynasi yopildi. Davom etish uchun hisobingizni tanlang.",
    };
  }
  if (code === 'auth/cancelled-popup-request') {
    return {
      cancelled: true,
      code,
      message: "Avvalgi Google kirish oynasi bekor qilindi. Iltimos, qayta bosing.",
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      cancelled: false,
      code,
      message:
        "Brauzer Google kirish oynasini (popup) blokladi. Brauzer manzil satridan popup oynalarga ruxsat bering va qayta urinib ko‘ring.",
    };
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      cancelled: false,
      code,
      message: `Ushbu domen (${host}) Firebase Google Auth ro‘yxatida ruxsat etilmagan.`,
    };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      cancelled: false,
      code,
      message: "Firebase loyihasida Google orqali kirish (Google Provider) yoqilmagan.",
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      cancelled: false,
      code,
      message: "Internet yoki Google serveri bilan aloqa uzildi. Tarmoqni tekshirib qayta urining.",
    };
  }
  if (code === 'auth/web-storage-unsupported') {
    return {
      cancelled: false,
      code,
      message: "Brauzerda Cookie/Web Storage o‘chirilgan. Uchinchi tomon cookie ruxsatini yoqing.",
    };
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return {
      cancelled: false,
      code,
      message: "Ushbu email boshqa kirish usuli bilan bog‘langan. Email/parol orqali kirib ko‘ring.",
    };
  }
  return {
    cancelled: false,
    code,
    message:
      rawMessage && !rawMessage.startsWith('Firebase:')
        ? rawMessage
        : `Google orqali kirishda xatolik (${code || 'xato'}). Brauzerda popupga ruxsat bering yoki qayta urining.`,
  };
}

// Validate connection to Firestore cleanly on startup
async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      // Expected when test/connection has no public rule: confirms live Firestore connectivity
      return;
    }
    if (msg.includes('the client is offline')) {
      console.warn('Firestore connection check skipped while client appears offline.');
    }
  }
}
testConnection();

export interface VerifiedGoogleAccount {
  uid: string;
  email: string;
  name: string;
  photoURL: string;
  idToken: string;
  accessToken?: string;
}

/**
 * Opens the real Google Account chooser popup via Firebase Authentication
 * and verifies the selected Google Account.
 */
export async function signInWithRealGooglePopup(): Promise<VerifiedGoogleAccount> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const fbUser = result.user;
    const idToken = await fbUser.getIdToken(true);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedWorkspaceAccessToken = credential.accessToken;
    }

    const verified: VerifiedGoogleAccount = {
      uid: fbUser.uid,
      email: fbUser.email || `${fbUser.uid}@gmail.com`,
      name:
        fbUser.displayName ||
        (fbUser.email ? fbUser.email.split('@')[0] : 'Google Foydalanuvchi'),
      photoURL: fbUser.photoURL || '',
      idToken,
      accessToken: credential?.accessToken,
    };

    const profilePath = `users_public/${fbUser.uid}`;
    void setDoc(
      doc(db, 'users_public', fbUser.uid),
      {
        uid: fbUser.uid,
        displayName: verified.name.slice(0, 120),
        photoURL: verified.photoURL.slice(0, 1024),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    ).catch((err) => {
      try {
        handleFirestoreError(err, OperationType.WRITE, profilePath);
      } catch {
        // Logged via handleFirestoreError without blocking Google sign-in
      }
    });

    return verified;
  } finally {
    isSigningIn = false;
  }
}

/**
 * Authenticates with Google Workspace scopes (Google Drive & Gmail)
 * and caches the OAuth access token in memory.
 */
export async function connectGoogleWorkspacePopup(): Promise<{
  user: FirebaseUser;
  accessToken: string;
  idToken: string;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Workspace ruxsat tokeni olinmadi. Qayta urinib ko‘ring.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    const idToken = await result.user.getIdToken();
    return {
      user: result.user,
      accessToken: credential.accessToken,
      idToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleAccount(): Promise<void> {
  cachedWorkspaceAccessToken = null;
  try {
    await firebaseSignOut(auth);
  } catch {}
}
