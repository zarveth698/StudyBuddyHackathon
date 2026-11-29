import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { mapFirebaseAuthError } from './authValidation.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

let pendingProfileName: string | null = null;

export function setPendingProfileName(name: string | null) {
  pendingProfileName = name?.trim() ? name.trim().slice(0, 120) : null;
}

export function consumePendingProfileName(): string | null {
  const value = pendingProfileName;
  pendingProfileName = null;
  return value;
}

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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: client is offline.');
    }
  }
}

void testConnection();

export async function signUpWithEmail(params: {
  fullName: string;
  email: string;
  password: string;
}): Promise<User> {
  const cleanName = params.fullName.trim().slice(0, 120);
  const cleanEmail = params.email.trim().toLowerCase();
  try {
    await setPersistence(auth, browserLocalPersistence);
    setPendingProfileName(cleanName);
    const credential = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
    await updateProfile(credential.user, { displayName: cleanName });
    return credential.user;
  } catch (error) {
    setPendingProfileName(null);
    throw new Error(mapFirebaseAuthError(error));
  }
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<User> {
  const cleanEmail = params.email.trim().toLowerCase();
  const persistence = params.rememberMe === false ? browserSessionPersistence : browserLocalPersistence;
  try {
    await setPersistence(auth, persistence);
    const credential = await signInWithEmailAndPassword(auth, cleanEmail, params.password);
    return credential.user;
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error));
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function getAuthToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to continue.');
  }
  return user.getIdToken();
}
