import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth, consumeGoogleRedirectResult, resendVerificationEmail } from '../lib/firebase.ts';
import { ApiError, apiRequest, type ApiUser, type SessionConfig } from '../lib/api.ts';
import { toFriendlyErrorMessage } from '../shared/constants.ts';

export const USER_CACHE_PREFIX = 'secondlife_';
export const RECENT_STORAGE_KEY = 'secondlife_recent_v1';
export const SESSION_EXPIRED_EVENT = 'sl-session-expired';

function checkNeedsEmailVerification(fbUser: User | null): boolean {
  if (!fbUser) return false;
  if (fbUser.emailVerified) return false;
  const usesPassword = fbUser.providerData.some((p) => p.providerId === 'password');
  const usesGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
  // Google sign-in sudah terverifikasi oleh penyedia identitas
  if (usesGoogle) return false;
  return usesPassword;
}

export function clearSensitiveClientCaches() {
  try {
    localStorage.removeItem(RECENT_STORAGE_KEY);
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(USER_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Abaikan jika browser membatasi akses storage
  }
  try {
    sessionStorage.clear();
  } catch {
    // Abaikan
  }
  document.documentElement.classList.remove('sl-dark');
}

interface AuthContextValue {
  firebaseUser: User | null;
  session: SessionConfig | null;
  user: ApiUser | null;
  authReady: boolean;
  authVerifying: boolean;
  needsEmailVerification: boolean;
  isFullyAuthenticated: boolean;
  authError: string | null;
  setUser: React.Dispatch<React.SetStateAction<ApiUser | null>>;
  setAuthError: (msg: string | null) => void;
  setAuthFlowBusy: (busy: boolean) => void;
  syncBackendUser: (activeSession?: SessionConfig, options?: { silent?: boolean }) => Promise<ApiUser | null>;
  refreshEmailVerification: () => Promise<{ verified: boolean; message: string }>;
  resendVerification: () => Promise<void>;
  signOutAndClear: (options?: { reason?: string; replaceToLogin?: boolean }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [session, setSession] = useState<SessionConfig | null>(null);
  const [user, setUser] = useState<ApiUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authVerifying, setAuthVerifying] = useState(false);
  const [needsEmailVerification, setNeedsEmailVerification] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Mencegah onAuthStateChanged balapan saat registrasi/login sedang menyimpan profil ke backend
  const authFlowBusyRef = useRef(false);
  const signOutLockRef = useRef(false);

  const setAuthFlowBusy = useCallback((busy: boolean) => {
    authFlowBusyRef.current = busy;
  }, []);

  const signOutAndClear = useCallback(
    async (options?: { reason?: string; replaceToLogin?: boolean }) => {
      if (signOutLockRef.current) return;
      signOutLockRef.current = true;
      try {
        await signOut(auth).catch(() => undefined);
        clearSensitiveClientCaches();
        setFirebaseUser(null);
        setSession(null);
        setUser(null);
        setNeedsEmailVerification(false);
        setAuthError(options?.reason ?? null);
        if (options?.replaceToLogin !== false && window.location.pathname !== '/login') {
          window.history.replaceState(null, '', '/login');
        }
      } finally {
        signOutLockRef.current = false;
      }
    },
    [],
  );

  const syncBackendUser = useCallback(
    async (
      activeSession: SessionConfig = { mode: 'live' },
      options?: { silent?: boolean },
    ): Promise<ApiUser | null> => {
      if (!options?.silent) setAuthVerifying(true);
      try {
        const me = await apiRequest<{ user: ApiUser }>(activeSession, '/api/me', {
          timeoutMs: 20_000,
        });
        setUser(me.user);
        setSession(activeSession);
        setAuthError(null);
        const currentFb = auth.currentUser;
        if (currentFb) {
          setFirebaseUser(currentFb);
          setNeedsEmailVerification(checkNeedsEmailVerification(currentFb));
        }
        return me.user;
      } catch (err) {
        const friendly = toFriendlyErrorMessage(
          err,
          'Sesi akunmu belum bisa diverifikasi. Silakan coba lagi sebentar ya.',
        );
        const isDefinitiveAuthError =
          err instanceof ApiError && (err.status === 401 || err.status === 403);
        if (isDefinitiveAuthError) {
          await signOutAndClear({ reason: friendly, replaceToLogin: false });
        } else {
          setAuthError(friendly);
        }
        return null;
      } finally {
        if (!options?.silent) setAuthVerifying(false);
      }
    },
    [signOutAndClear],
  );

  // Tangani hasil callback bila sebelumnya ada alur redirect Google (tanpa memicu redirect otomatis)
  useEffect(() => {
    let active = true;
    void consumeGoogleRedirectResult().catch((err) => {
      if (!active) return;
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/no-auth-event' || code === 'auth/cancelled-popup-request') return;
      const friendly = toFriendlyErrorMessage(
        err,
        'Belum berhasil menyelesaikan login Google. Silakan coba lagi.',
      );
      setAuthError(friendly);
    });
    return () => {
      active = false;
    };
  }, []);

  // Sinkronisasi sesi autentikasi Firebase utama (dengan batas waktu aman agar loading tidak menggantung)
  useEffect(() => {
    let active = true;
    const readySafetyTimer = window.setTimeout(() => {
      if (active) {
        setAuthReady(true);
        setAuthVerifying(false);
      }
    }, 8000);

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      window.clearTimeout(readySafetyTimer);
      if (!active) return;

      if (!fbUser) {
        setFirebaseUser(null);
        setSession(null);
        setUser(null);
        setNeedsEmailVerification(false);
        setAuthVerifying(false);
        document.documentElement.classList.remove('sl-dark');
        setAuthReady(true);
        return;
      }

      setFirebaseUser(fbUser);
      const mustVerify = checkNeedsEmailVerification(fbUser);
      setNeedsEmailVerification(mustVerify);
      const liveSession: SessionConfig = { mode: 'live' };
      setSession(liveSession);
      // Segera tandai authReady agar AuthPage tidak tertimpa splash loading saat proses login/verifikasi berjalan
      setAuthReady(true);

      // Saat login/register sedang menyimpan profil awal, jangan ganggu flow tersebut
      if (authFlowBusyRef.current) {
        return;
      }

      // Sinkronkan profil & status aktif dari server
      setAuthVerifying(true);
      try {
        const me = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me', {
          timeoutMs: 20_000,
        });
        if (!active) return;
        setUser(me.user);
        setAuthError(null);
      } catch (err) {
        if (!active) return;
        const friendly = toFriendlyErrorMessage(
          err,
          'Belum bisa terhubung ke server akun. Silakan coba lagi sebentar.',
        );
        const isDefinitiveAuthError =
          err instanceof ApiError && (err.status === 401 || err.status === 403);
        if (isDefinitiveAuthError) {
          await signOut(auth).catch(() => undefined);
          clearSensitiveClientCaches();
          setFirebaseUser(null);
          setSession(null);
          setUser(null);
          setNeedsEmailVerification(false);
        }
        setAuthError(friendly);
      } finally {
        if (active) {
          setAuthVerifying(false);
        }
      }
    });

    return () => {
      active = false;
      window.clearTimeout(readySafetyTimer);
      unsub();
    };
  }, []);

  // Tangani event kedaluwarsa sesi dari request API (HTTP 401)
  useEffect(() => {
    const handleSessionExpired = (ev: Event) => {
      const custom = ev as CustomEvent<{ message?: string }>;
      const msg =
        custom.detail?.message ||
        'Sesi masukmu sudah berakhir. Silakan masuk kembali untuk melanjutkan.';
      void signOutAndClear({ reason: msg, replaceToLogin: true });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [signOutAndClear]);

  const refreshEmailVerification = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      return {
        verified: false,
        message: 'Sesi tidak ditemukan. Silakan masuk kembali ke akunmu.',
      };
    }
    setAuthVerifying(true);
    try {
      await current.reload();
      await current.getIdToken(true);
      const reloaded = auth.currentUser;
      if (reloaded) {
        setFirebaseUser(reloaded);
      }
      const verified = Boolean(reloaded?.emailVerified);
      setNeedsEmailVerification(!verified && checkNeedsEmailVerification(reloaded));
      if (verified) {
        await syncBackendUser({ mode: 'live' }, { silent: true });
        setAuthError(null);
        return {
          verified: true,
          message: 'Email berhasil diverifikasi! Mengarahkan ke beranda Second Life.',
        };
      }
      return {
        verified: false,
        message: 'Email belum terverifikasi. Cek kotak masuk atau folder spam, lalu klik tautan verifikasi terlebih dahulu.',
      };
    } catch (err) {
      return {
        verified: false,
        message: toFriendlyErrorMessage(
          err,
          'Belum dapat memeriksa status verifikasi email saat ini.',
        ),
      };
    } finally {
      setAuthVerifying(false);
    }
  }, [syncBackendUser]);

  const resendVerification = useCallback(async () => {
    await resendVerificationEmail();
  }, []);

  const isFullyAuthenticated = Boolean(firebaseUser && session && user && !needsEmailVerification);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        session,
        user,
        authReady,
        authVerifying,
        needsEmailVerification,
        isFullyAuthenticated,
        authError,
        setUser,
        setAuthError,
        setAuthFlowBusy,
        syncBackendUser,
        refreshEmailVerification,
        resendVerification,
        signOutAndClear,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
