import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import rawConfig from '../../firebase-applet-config.json';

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

export const OWNER_EMAIL_ALLOWLIST = ['garnali8@gmail.com', 'owner@talabati.dz'];

interface FirebaseConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

function readSafeConfig(): FirebaseConfigShape {
  const fileCfg = (rawConfig && typeof rawConfig === 'object' ? rawConfig : {}) as FirebaseConfigShape;
  const env = (import.meta.env ?? {}) as Record<string, string | undefined>;
  return {
    projectId: env.VITE_FIREBASE_PROJECT_ID || fileCfg.projectId,
    appId: env.VITE_FIREBASE_APP_ID || fileCfg.appId,
    apiKey: env.VITE_FIREBASE_API_KEY || fileCfg.apiKey,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || fileCfg.authDomain,
    firestoreDatabaseId: env.VITE_FIREBASE_DATABASE_ID || fileCfg.firestoreDatabaseId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || fileCfg.storageBucket,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || fileCfg.messagingSenderId,
  };
}

const resolvedConfig = readSafeConfig();

function isValidKey(val?: string): boolean {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return (
    trimmed.length > 0 &&
    !trimmed.startsWith('MY_') &&
    trimmed !== 'remixed-project-id'
  );
}

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;
let initError: string | null = null;

const hasRequiredKeys =
  isValidKey(resolvedConfig.projectId) &&
  isValidKey(resolvedConfig.apiKey) &&
  isValidKey(resolvedConfig.appId);

if (hasRequiredKeys) {
  try {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(resolvedConfig);
    dbInstance = isValidKey(resolvedConfig.firestoreDatabaseId)
      ? getFirestore(app, resolvedConfig.firestoreDatabaseId!)
      : getFirestore(app);
    authInstance = getAuth(app);
    providerInstance = new GoogleAuthProvider();
    providerInstance.setCustomParameters({ prompt: 'select_account' });
  } catch (err) {
    initError = err instanceof Error ? err.message : String(err);
    console.warn('Firebase init failed — falling back to local sandbox store:', initError);
    app = null;
    dbInstance = null;
    authInstance = null;
    providerInstance = null;
  }
}

export const isFirebaseConfigured = Boolean(app && dbInstance && authInstance);
export const firebaseInitError = initError;
export const db: Firestore | null = dbInstance;
export const auth: Auth | null = authInstance;
export const googleProvider: GoogleAuthProvider | null = providerInstance;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: authInstance?.currentUser?.uid,
      email: authInstance?.currentUser?.email,
      emailVerified: authInstance?.currentUser?.emailVerified,
      isAnonymous: authInstance?.currentUser?.isAnonymous,
      tenantId: authInstance?.currentUser?.tenantId,
      providerInfo:
        authInstance?.currentUser?.providerData?.map((provider) => ({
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

export async function testConnection(): Promise<boolean> {
  if (!isFirebaseConfigured || !dbInstance) return false;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is offline — using local sandbox cache.');
      return false;
    }
    return true;
  }
}
