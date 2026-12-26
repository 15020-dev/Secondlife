import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import bundledFirebaseConfig from '../../firebase-applet-config.json';

function readFirebaseEnv(key: string, validator?: (v: string) => boolean): string {
  const raw = import.meta.env[key];
  if (typeof raw !== 'string') return '';
  const val = raw.trim();
  if (!val) return '';
  if (/\s/.test(val) || (validator && !validator(val))) {
    console.warn(`[Auth] Nilai ${key} tidak sesuai format; menggunakan konfigurasi bawaan proyek.`);
    return '';
  }
  return val;
}

const resolvedFirebaseConfig: FirebaseOptions = {
  apiKey:
    readFirebaseEnv('VITE_FIREBASE_API_KEY', (v) => v.startsWith('AIza') && v.length >= 20) ||
    bundledFirebaseConfig.apiKey,
  authDomain:
    readFirebaseEnv('VITE_FIREBASE_AUTH_DOMAIN', (v) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(v)) ||
    bundledFirebaseConfig.authDomain,
  projectId:
    readFirebaseEnv('VITE_FIREBASE_PROJECT_ID', (v) => /^[a-z0-9-]+$/.test(v)) ||
    bundledFirebaseConfig.projectId,
  storageBucket:
    readFirebaseEnv('VITE_FIREBASE_STORAGE_BUCKET', (v) => /^[a-z0-9.-]+$/i.test(v)) ||
    bundledFirebaseConfig.storageBucket,
  messagingSenderId:
    readFirebaseEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', (v) => /^\d+$/.test(v)) ||
    bundledFirebaseConfig.messagingSenderId,
  appId:
    readFirebaseEnv('VITE_FIREBASE_APP_ID', (v) => /^\d+:\d+:web:[a-z0-9]+$/i.test(v)) ||
    bundledFirebaseConfig.appId,
  ...(readFirebaseEnv('VITE_FIREBASE_MEASUREMENT_ID', (v) => /^G-[A-Z0-9]+$/i.test(v)) ||
  bundledFirebaseConfig.measurementId
    ? {
        measurementId:
          readFirebaseEnv('VITE_FIREBASE_MEASUREMENT_ID', (v) => /^G-[A-Z0-9]+$/i.test(v)) ||
          bundledFirebaseConfig.measurementId,
      }
    : {}),
};

export const missingFirebaseConfigFields: string[] = (
  ['apiKey', 'authDomain', 'projectId', 'appId'] as const
).filter((key) => !resolvedFirebaseConfig[key]);

export const isFirebaseConfigComplete = missingFirebaseConfigFields.length === 0;

if (!isFirebaseConfigComplete) {
  console.error(
    `[Auth] Konfigurasi Firebase belum lengkap. Field kosong: ${missingFirebaseConfigFields.join(', ')}`,
  );
}

const app = getApps().length ? getApp() : initializeApp(resolvedFirebaseConfig);
export const auth = getAuth(app);
auth.useDeviceLanguage();

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

// Lacak status persistensi aktif agar tidak memanggil setPersistence() asinkron
// tepat sebelum signInWithPopup (memutus user-gesture pada browser mobile!)
let activePersistenceMode: 'local' | 'session' = 'local';

// Pertahankan sesi login secara aman antar refresh browser secara bawaan
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Jika IndexedDB / localStorage diblokir browser (mode privat ketat), biarkan Firebase memakai fallback default
});

export async function setRememberMePersistence(remember: boolean) {
  const target: 'local' | 'session' = remember ? 'local' : 'session';
  if (activePersistenceMode === target) return;
  try {
    await setPersistence(
      auth,
      remember ? browserLocalPersistence : browserSessionPersistence,
    );
    activePersistenceMode = target;
  } catch {
    // Tetap lanjutkan autentikasi walau browser membatasi pergantian storage
  }
}

export function assertFirebaseReady() {
  if (!isFirebaseConfigComplete) {
    const err = new Error(
      `Konfigurasi autentikasi belum lengkap (${missingFirebaseConfigFields.join(', ')}). Hubungi administrator.`,
    ) as Error & { code?: string };
    err.code = 'auth/invalid-firebase-config';
    throw err;
  }
}

/**
 * Jalankan Google Sign-In dengan popup terlebih dahulu (langsung di dalam user gesture
 * tanpa await sebelum signInWithPopup agar browser mobile tidak memblokir jendela OAuth).
 * Catatan: tidak melakukan fallback redirect otomatis di iframe atau tanpa aksi pengguna
 * untuk mencegah redirect loop.
 */
export async function signInWithGoogle(remember = true): Promise<User> {
  assertFirebaseReady();
  const cred = await signInWithPopup(auth, googleAuthProvider);
  // Terapkan preferensi sesi setelah popup selesai agar tidak memutus user gesture
  if (!remember) {
    void setRememberMePersistence(false);
  }
  return cred.user;
}

export async function signInWithGoogleRedirect(remember = true): Promise<void> {
  assertFirebaseReady();
  await setRememberMePersistence(remember);
  await signInWithRedirect(auth, googleAuthProvider);
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch (err) {
    throw err;
  }
}

export async function registerWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
}) {
  assertFirebaseReady();
  const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
  if (input.displayName.trim()) {
    await updateProfile(cred.user, { displayName: input.displayName.trim() });
  }
  await sendEmailVerification(cred.user).catch(() => undefined);
  return cred.user;
}

export async function loginWithEmail(email: string, password: string, remember = true) {
  assertFirebaseReady();
  await setRememberMePersistence(remember);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function requestPasswordReset(email: string) {
  assertFirebaseReady();
  await sendPasswordResetEmail(auth, email);
}

export async function verifyResetCode(oobCode: string): Promise<string> {
  assertFirebaseReady();
  return verifyPasswordResetCode(auth, oobCode);
}

export async function confirmResetPassword(oobCode: string, newPassword: string): Promise<void> {
  assertFirebaseReady();
  await confirmPasswordReset(auth, oobCode, newPassword);
}

export async function resendVerificationEmail() {
  assertFirebaseReady();
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk terlebih dahulu.');
  await sendEmailVerification(user);
}

export async function changeUserPassword(currentPassword: string, newPassword: string) {
  assertFirebaseReady();
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export const logOut = () => signOut(auth);
