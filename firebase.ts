import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const PRIMARY_ADMIN_EMAIL = 'javierapeoboste@gmail.com';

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

export function formatFriendlyError(err: unknown, fallback = 'Ocurrió un error inesperado.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return `No tienes permisos suficientes para acceder o guardar en (${parsed.path || 'base de datos'}).`;
      }
      return parsed.error;
    }
  } catch {
    // Plain string message
  }
  return raw;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifica la configuración de Firebase: el cliente está sin conexión.');
    }
  }
}
void testConnection();

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

const inFlightProfileSyncs = new Map<string, Promise<void>>();
const syncedProfileUids = new Set<string>();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  await syncUserProfile(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  syncedProfileUids.clear();
  await signOut(auth);
}

export async function syncUserProfile(user: User): Promise<void> {
  if (syncedProfileUids.has(user.uid)) {
    return;
  }
  const existingPromise = inFlightProfileSyncs.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async () => {
    const userPath = `users/${user.uid}`;
    const privatePath = `users/${user.uid}/private/info`;
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Cliente').slice(0, 120);
    const photoURL = (user.photoURL || '').slice(0, 500);

    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          displayName,
          photoURL,
          role: 'customer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = snap.data();
        if (current.displayName !== displayName || (current.photoURL || '') !== photoURL) {
          await updateDoc(userRef, {
            displayName,
            photoURL,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }

    if (user.email) {
      try {
        const privateRef = doc(db, 'users', user.uid, 'private', 'info');
        const privSnap = await getDoc(privateRef);
        if (!privSnap.exists()) {
          await setDoc(privateRef, {
            uid: user.uid,
            email: user.email.slice(0, 160),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (privSnap.data().email !== user.email.slice(0, 160)) {
          await updateDoc(privateRef, {
            email: user.email.slice(0, 160),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, privatePath);
      }
    }

    syncedProfileUids.add(user.uid);
  })();

  inFlightProfileSyncs.set(user.uid, task);
  try {
    await task;
  } finally {
    inFlightProfileSyncs.delete(user.uid);
  }
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admin_users/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admin_users', user.uid));
    return snap.exists() && snap.data()?.active === true;
  } catch {
    return false;
  }
}

export interface SongRecord {
  id: string;
  userId: string;
  brandName: string;
  slogan?: string;
  businessDescription: string;
  promoType: string;
  musicStyle: string;
  customStyle?: string;
  mood: string;
  keyPhrases?: string;
  voiceType: 'femenina' | 'masculina' | 'duo' | 'automatica';
  title: string;
  lyrics: string;
  status: 'generating' | 'ready' | 'failed';
  isUnlocked: boolean;
  previewDuration: number;
  fullDuration: number;
  hasVideo?: boolean;
  videoPreviewDuration?: number;
  unlockedOrderId?: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface OrderRecord {
  id: string;
  buyOrder: string;
  userId: string;
  songId: string;
  brandName: string;
  songTitle: string;
  amount: number;
  currency: 'CLP';
  discountApplied: number;
  promotionCode?: string;
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  webpayToken?: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface CommercialSettings {
  priceClp: number;
  salesEnabled: boolean;
  discountPercent: number;
  previewDurationSeconds: number;
  unlockHeadline: string;
  unlockDescription: string;
  musicProvider: string;
  webpayEnvironment: 'integration' | 'production';
}
