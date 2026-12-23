import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

// Pertahankan sesi login secara aman antar refresh browser secara bawaan
setPersistence(auth, browserLocalPersistence).catch(() => undefined);

export async function setRememberMePersistence(remember: boolean) {
  await setPersistence(
    auth,
    remember ? browserLocalPersistence : browserSessionPersistence,
  ).catch(() => undefined);
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export async function registerWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
}) {
  const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
  if (input.displayName.trim()) {
    await updateProfile(cred.user, { displayName: input.displayName.trim() });
  }
  await sendEmailVerification(cred.user).catch(() => undefined);
  return cred.user;
}

export async function loginWithEmail(email: string, password: string, remember = true) {
  await setRememberMePersistence(remember);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function requestPasswordReset(email: string) {
  await sendPasswordResetEmail(auth, email);
}

export async function resendVerificationEmail() {
  const user = auth.currentUser;
  if (!user) throw new Error('Silakan masuk terlebih dahulu.');
  await sendEmailVerification(user);
}

export async function changeUserPassword(currentPassword: string, newPassword: string) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export const logOut = () => signOut(auth);
