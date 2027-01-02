import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { signOut } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Heart, X } from 'lucide-react';
import {
  apiRequest,
  fetchPublicCatalog,
  type ApiUser,
  type ChatConversation,
  type MaterialRecord,
  type SessionConfig,
} from './lib/api.ts';
import { auth, signInWithGoogle } from './lib/firebase.ts';
import {
  buildLoginRedirectUrl,
  getAuthModeFromPath,
  getPathForTab,
  getPathFromAuthMode,
  getRedirectFromSearch,
  getRouteTargetFromPath,
  isAuthPath,
  isPublicGuestPath,
  isPublicGuestTab,
  type AuthRouteMode,
} from './lib/routing.ts';
import { RECENT_STORAGE_KEY, useAuth } from './contexts/AuthContext.tsx';
import {
  toFriendlyErrorMessage,
  type HomeGroupFilter,
  type ListingGroup,
  type SupportedLocation,
  type UserRole,
} from './shared/constants.ts';
import { AuthPage, type EmailAuthProfilePayload } from './components/AuthPage.tsx';
import { DashboardShell, type NavTab } from './components/DashboardShell.tsx';
import { HomeMarketplace } from './components/HomeMarketplace.tsx';
import type { ActiveChatTarget } from './components/dashboard/MessagesView.tsx';
import {
  ContextualSkeleton,
  SecondLifeLoadingScreen,
} from './components/SecondLifeLoader.tsx';
import { FirstEntryIntro, hasSeenFirstIntro } from './components/FirstEntryIntro.tsx';
import { MotionRoot } from './components/MotionPrimitives.tsx';
import { PageTransition } from './components/PageTransition.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

// Lazy-load secondary routes & heavy modals with one automatic retry on transient dynamic import errors
function isDynamicImportError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk')
  );
}

function lazyWithRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await loader();
    } catch (err) {
      if (!isDynamicImportError(err)) throw err;
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      return await loader();
    }
  });
}

const ExploreEcosystemView = lazyWithRetry(() =>
  import('./components/ExploreEcosystemView.tsx').then((m) => ({
    default: m.ExploreEcosystemView,
  })),
);
const AboutView = lazyWithRetry(() =>
  import('./components/AboutView.tsx').then((m) => ({
    default: m.AboutView,
  })),
);
const ItemDetailModal = lazyWithRetry(() =>
  import('./components/ItemDetailModal.tsx').then((m) => ({
    default: m.ItemDetailModal,
  })),
);
const SavedAndInquiriesView = lazyWithRetry(() =>
  import('./components/SavedAndInquiriesView.tsx').then((m) => ({
    default: m.SavedAndInquiriesView,
  })),
);
const ActivitySettingsView = lazyWithRetry(() =>
  import('./components/dashboard/ActivitySettingsView.tsx').then((m) => ({
    default: m.ActivitySettingsView,
  })),
);
const ApprovalsTrackingView = lazyWithRetry(() =>
  import('./components/dashboard/ApprovalsTrackingView.tsx').then((m) => ({
    default: m.ApprovalsTrackingView,
  })),
);
const KalimantanMapDirectoryView = lazyWithRetry(() =>
  import('./components/dashboard/KalimantanMapDirectoryView.tsx').then((m) => ({
    default: m.KalimantanMapDirectoryView,
  })),
);
const MaterialIntelligenceView = lazyWithRetry(() =>
  import('./components/dashboard/MaterialIntelligenceView.tsx').then((m) => ({
    default: m.MaterialIntelligenceView,
  })),
);
const MaterialsView = lazyWithRetry(() =>
  import('./components/dashboard/MaterialsView.tsx').then((m) => ({
    default: m.MaterialsView,
  })),
);
const MessagesView = lazyWithRetry(() =>
  import('./components/dashboard/MessagesView.tsx').then((m) => ({
    default: m.MessagesView,
  })),
);
const OverviewView = lazyWithRetry(() =>
  import('./components/dashboard/OverviewView.tsx').then((m) => ({
    default: m.OverviewView,
  })),
);
const ProfileView = lazyWithRetry(() =>
  import('./components/dashboard/ProfileView.tsx').then((m) => ({
    default: m.ProfileView,
  })),
);
const RequestsMatchingView = lazyWithRetry(() =>
  import('./components/dashboard/RequestsMatchingView.tsx').then((m) => ({
    default: m.RequestsMatchingView,
  })),
);
const RescueAgentView = lazyWithRetry(() =>
  import('./components/dashboard/RescueAgentView.tsx').then((m) => ({
    default: m.RescueAgentView,
  })),
);
const SecondLifeAiDrawer = lazyWithRetry(() =>
  import('./components/SecondLifeAiDrawer.tsx').then((m) => ({
    default: m.SecondLifeAiDrawer,
  })),
);
const CompatibilityScoreView = lazyWithRetry(() =>
  import('./components/CompatibilityScoreView.tsx').then((m) => ({
    default: m.CompatibilityScoreView,
  })),
);
const SupplierProfileView = lazyWithRetry(() =>
  import('./components/SupplierProfileView.tsx').then((m) => ({
    default: m.SupplierProfileView,
  })),
);

function parseSupplierIdFromPath(path: string): number | null {
  const m = /^\/suppliers\/(\d+)\/?$/.exec((path || '').split('?')[0]);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const CATALOG_PAGE_SIZE = 18;

function loadRecentIds(): number[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((n): n is number => typeof n === 'number').slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export default function App() {
  const {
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
  } = useAuth();

  const [googleBusy, setGoogleBusy] = useState(false);
  const [introActive, setIntroActive] = useState<boolean>(() => !hasSeenFirstIntro());

  // Sinkronisasi URL browser nyata untuk route guards & back-navigation
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  const [search, setSearch] = useState<string>(() => window.location.search || '');
  const pendingRedirectRef = useRef<string | null>(
    isAuthPath(window.location.pathname)
      ? getRedirectFromSearch(window.location.search)
      : null,
  );

  // Navigasi utama diinisialisasi dari URL
  const initialRoute = getRouteTargetFromPath(window.location.pathname);
  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab);
  const [selectedGroup, setSelectedGroup] = useState<ListingGroup>(
    initialRoute.group ?? 'ITEMS',
  );
  const [activeSupplierId, setActiveSupplierId] = useState<number | null>(() =>
    parseSupplierIdFromPath(window.location.pathname),
  );

  // Filter Beranda & Katalog
  const [location, setLocation] = useState<SupportedLocation | 'semua'>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [homeGroupFilter, setHomeGroupFilter] = useState<HomeGroupFilter>('SEMUA');
  const [sortMode, setSortMode] = useState('newest');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [conditionFilter, setConditionFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'available' | 'all'>('available');

  // Data katalog (hanya dimuat setelah pengguna terautentikasi & terverifikasi)
  const [catalogItems, setCatalogItems] = useState<MaterialRecord[]>([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogTotalPages, setCatalogTotalPages] = useState(1);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogLoadingMore, setCatalogLoadingMore] = useState(false);
  const [hasLoadedCatalog, setHasLoadedCatalog] = useState(false);
  const hasLoadedCatalogRef = useRef(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // State pengguna nyata dari PostgreSQL
  const [savedItems, setSavedItems] = useState<MaterialRecord[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [recentIds, setRecentIds] = useState<number[]>(() => loadRecentIds());

  // Modal Detail Barang & Chat
  const [detailItem, setDetailItem] = useState<MaterialRecord | null>(null);
  const [chatTarget, setChatTarget] = useState<ActiveChatTarget | null>(null);

  // Kontrol pintasan ke Tambah/Scan & SECOND LIFE Agent
  const [scanGroup, setScanGroup] = useState<ListingGroup>('ITEMS');
  const [autoOpenScanForm, setAutoOpenScanForm] = useState(false);
  const [agentGoal, setAgentGoal] = useState<string | undefined>(undefined);
  const [agentRequestId, setAgentRequestId] = useState<number | undefined>(undefined);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPresetPrompt, setAiPresetPrompt] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Google Maps Platform quota banner state
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Toast Pemberitahuan
  const [toast, setToast] = useState<{
    msg: string;
    tone: 'success' | 'error' | 'favorite';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const notify = useCallback(
    (msg: string, tone: 'success' | 'error' | 'favorite' = 'success') => {
      const safeMsg = tone === 'error' ? toFriendlyErrorMessage(msg) : msg;
      setToast({ msg: safeMsg, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setToast((prev) => (prev?.msg === safeMsg ? null : prev));
      }, 3600);
    },
    [],
  );

  const navigateUrl = useCallback(
    (nextUrl: string, replace = false) => {
      const target = new URL(nextUrl, window.location.origin);
      if (replace) {
        window.history.replaceState(null, '', `${target.pathname}${target.search}${target.hash}`);
      } else if (
        window.location.pathname !== target.pathname ||
        window.location.search !== target.search
      ) {
        window.history.pushState(null, '', `${target.pathname}${target.search}${target.hash}`);
      }
      setPathname(target.pathname);
      setSearch(target.search);
    },
    [],
  );

  // Listener tombol Back/Forward browser
  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname || '/';
      const nextSearch = window.location.search || '';
      setPathname(nextPath);
      setSearch(nextSearch);
      if (!isAuthPath(nextPath)) {
        const mapped = getRouteTargetFromPath(nextPath);
        setActiveTab(mapped.tab);
        if (mapped.group) setSelectedGroup(mapped.group);
        setActiveSupplierId(parseSupplierIdFromPath(nextPath));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // MANDATORY GLOBAL ROUTE GUARD
  useEffect(() => {
    if (!authReady) return;

    // 1. Belum login: izinkan Home, Explore, dan FAQ tanpa login;
    //    rute lain (dashboard, agen, aksi tulis, admin, dll.) diarahkan ke /login.
    if (!firebaseUser) {
      if (!isAuthPath(pathname) && !isPublicGuestPath(pathname)) {
        const loginUrl = buildLoginRedirectUrl(`${pathname}${search}`);
        pendingRedirectRef.current = getRedirectFromSearch(
          loginUrl.includes('?') ? loginUrl.slice(loginUrl.indexOf('?')) : '',
        );
        navigateUrl(loginUrl, true);
      } else if (pathname === '/verify-email') {
        navigateUrl('/login', true);
      }
      return;
    }

    // 2. Sudah daftar email/password tapi belum verifikasi email: arahkan ke /verify-email
    if (needsEmailVerification) {
      if (pathname !== '/verify-email') {
        navigateUrl('/verify-email', true);
      }
      return;
    }

    // 3. Sudah login penuh & terverifikasi: tidak boleh kembali ke /login, /register, /forgot-password, /verify-email
    if (isFullyAuthenticated && isAuthPath(pathname)) {
      const destination =
        pendingRedirectRef.current || getRedirectFromSearch(search) || '/';
      pendingRedirectRef.current = null;
      const mapped = getRouteTargetFromPath(destination);
      setActiveTab(mapped.tab);
      if (mapped.group) setSelectedGroup(mapped.group);
      const parsedSup = parseSupplierIdFromPath(destination);
      if (parsedSup) setActiveSupplierId(parsedSup);
      navigateUrl(destination, true);
    }
  }, [
    authReady,
    firebaseUser,
    needsEmailVerification,
    isFullyAuthenticated,
    pathname,
    search,
    navigateUrl,
  ]);

  // Sinkronisasi mode tema (light / dark / system) & preferensi aksesibilitas secara global
  useEffect(() => {
    const root = document.documentElement;
    const clearFlags = () => {
      root.classList.remove(
        'sl-dark',
        'sl-reduced-motion',
        'sl-high-contrast',
        'sl-large-text',
        'sl-strong-focus',
        'sl-compact',
      );
    };
    if (!isFullyAuthenticated) {
      clearFlags();
      root.style.backgroundColor = '';
      try {
        window.localStorage.removeItem('sl_theme_hint');
      } catch {
        // Abaikan
      }
      return;
    }

    const themeMode = user?.appPrefs?.theme ?? 'light';
    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const isDark =
        themeMode === 'dark' || (themeMode === 'system' && Boolean(mediaQuery?.matches));
      root.classList.toggle('sl-dark', isDark);
      root.style.backgroundColor = isDark ? '#071914' : '#F8FAF8';
      try {
        window.localStorage.setItem('sl_theme_hint', isDark ? 'dark' : 'light');
      } catch {
        // Abaikan
      }
    };

    applyTheme();
    if (themeMode === 'system' && mediaQuery) {
      mediaQuery.addEventListener('change', applyTheme);
    }

    const a11y = user?.appPrefs?.accessibility;
    root.classList.toggle('sl-reduced-motion', Boolean(a11y?.reducedMotion));
    root.classList.toggle('sl-high-contrast', Boolean(a11y?.highContrast));
    root.classList.toggle('sl-large-text', Boolean(a11y?.largeText));
    root.classList.toggle('sl-strong-focus', Boolean(a11y?.strongFocus));
    root.classList.toggle('sl-compact', user?.appPrefs?.interfaceDensity === 'compact');

    return () => {
      if (themeMode === 'system' && mediaQuery) {
        mediaQuery.removeEventListener('change', applyTheme);
      }
    };
  }, [
    isFullyAuthenticated,
    user?.appPrefs?.theme,
    user?.appPrefs?.interfaceDensity,
    user?.appPrefs?.accessibility?.reducedMotion,
    user?.appPrefs?.accessibility?.highContrast,
    user?.appPrefs?.accessibility?.largeText,
    user?.appPrefs?.accessibility?.strongFocus,
  ]);

  // Muat katalog publik untuk tamu maupun pengguna terverifikasi
  const isGuestPublicRoute = !firebaseUser && !isAuthPath(pathname) && isPublicGuestPath(pathname);

  const loadCatalog = useCallback(
    async (pageToLoad = 1, append = false) => {
      if (!isFullyAuthenticated && !isGuestPublicRoute) return;
      if (append) {
        setCatalogLoadingMore(true);
      } else {
        setCatalogLoading(true);
      }
      setCatalogError(null);
      try {
        const res = await fetchPublicCatalog({
          sort: sortMode,
          price: priceFilter,
          condition: conditionFilter || undefined,
          availability: availabilityFilter,
          page: pageToLoad,
          limit: CATALOG_PAGE_SIZE,
        });
        setCatalogItems((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
        });
        setCatalogPage(res.page);
        setCatalogTotalPages(res.totalPages);
        setCatalogTotal(res.total);
        hasLoadedCatalogRef.current = true;
        setHasLoadedCatalog(true);
      } catch (err) {
        const msg = toFriendlyErrorMessage(
          err,
          'Belum bisa memuat daftar barang. Coba ulangi sebentar ya.',
        );
        setCatalogError(msg);
        if (hasLoadedCatalogRef.current) {
          notify(msg, 'error');
        }
      } finally {
        setCatalogLoading(false);
        setCatalogLoadingMore(false);
      }
    },
    [isFullyAuthenticated, isGuestPublicRoute, sortMode, priceFilter, conditionFilter, availabilityFilter, notify],
  );

  // Muat data workspace pribadi setelah terautentikasi penuh
  const loadUserWorkspaceData = useCallback(
    async (activeSession: SessionConfig, activeUser: ApiUser) => {
      if (activeUser.provinceId) {
        setLocation((prev) => (prev === 'semua' ? activeUser.provinceId! : prev));
      } else if (activeUser.regencyId) {
        setLocation((prev) => (prev === 'semua' ? activeUser.regencyId! : prev));
      }
      try {
        const [savedRes, ovRes, notifRes, msgRes] = await Promise.all([
          apiRequest<{ items: MaterialRecord[] }>(activeSession, '/api/saved'),
          apiRequest<{ metrics: { pendingProposals: number } }>(activeSession, '/api/overview'),
          apiRequest<{ unreadCount: number }>(
            activeSession,
            '/api/notifications/v2',
          ).catch(() => ({ unreadCount: 0 })),
          apiRequest<{ conversations: ChatConversation[] }>(
            activeSession,
            '/api/messages/conversations',
          ).catch(() => ({ conversations: [] })),
        ]);
        setSavedItems(savedRes.items);
        setPendingCount(ovRes.metrics?.pendingProposals ?? 0);
        setUnreadNotifCount(notifRes.unreadCount ?? 0);
        setUnreadMessagesCount(
          (msgRes.conversations || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0),
        );
      } catch {
        // Biarkan handler 401 di apiRequest menangani kedaluwarsa sesi
      }
    },
    [],
  );

  const currentUserId = user?.id ?? null;

  useEffect(() => {
    if (!authReady) return;
    if (isFullyAuthenticated && session && currentUserId) {
      void loadCatalog(1, false);
      return;
    }
    if (isGuestPublicRoute) {
      void loadCatalog(1, false);
    }
  }, [authReady, isFullyAuthenticated, isGuestPublicRoute, session, currentUserId, loadCatalog, refreshTick]);

  useEffect(() => {
    if (!isFullyAuthenticated || !session || !user || !currentUserId) return;
    void loadUserWorkspaceData(session, user);
  }, [isFullyAuthenticated, session, currentUserId, refreshTick, loadUserWorkspaceData]);

  // Bersihkan seluruh state privat saat sesi berakhir / logout
  const clearWorkspaceState = useCallback(() => {
    setCatalogItems([]);
    setCatalogTotal(0);
    setCatalogPage(1);
    setCatalogTotalPages(1);
    setHasLoadedCatalog(false);
    hasLoadedCatalogRef.current = false;
    setCatalogError(null);
    setSavedItems([]);
    setPendingCount(0);
    setUnreadNotifCount(0);
    setUnreadMessagesCount(0);
    setRecentIds([]);
    setDetailItem(null);
    setChatTarget(null);
    setAiDrawerOpen(false);
    setActiveTab('home');
    setSelectedGroup('ITEMS');
  }, []);

  const savedIds = useMemo(() => new Set(savedItems.map((i) => i.id)), [savedItems]);

  const recentlyViewedItems = useMemo(() => {
    const map = new Map(catalogItems.map((item) => [item.id, item]));
    return recentIds.map((id) => map.get(id)).filter((x): x is MaterialRecord => Boolean(x));
  }, [catalogItems, recentIds]);

  const handleOpenDetail = (item: MaterialRecord) => {
    setDetailItem(item);
    setRecentIds((prev) => {
      const next = [item.id, ...prev.filter((id) => id !== item.id)].slice(0, 6);
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Abaikan jika penyimpanan penuh
      }
      return next;
    });
  };

  const handleClearRecentlyViewed = () => {
    setRecentIds([]);
    try {
      localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // Abaikan
    }
    notify('Riwayat barang dilihat sudah dihapus.', 'success');
  };

  const handleGoogleLogin = async (
    selectedLocation: SupportedLocation,
    role: UserRole,
    rememberMe = true,
  ) => {
    setGoogleBusy(true);
    setAuthError(null);
    setAuthFlowBusy(true);
    try {
      // Panggil popup langsung di dalam user gesture (tanpa await setPersistence sebelumnya)
      // agar browser mobile tidak memblokir jendela Google OAuth.
      await signInWithGoogle(rememberMe);
      const liveSession: SessionConfig = { mode: 'live' };

      const meCheck = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me');
      let finalUser = meCheck.user;
      try {
        const patched = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me/profile', {
          method: 'PATCH',
          body: { location: selectedLocation, role },
        });
        finalUser = patched.user;
      } catch {
        // Tetap gunakan profil terverifikasi dari backend
      }
      setUser(finalUser);
      setLocation(selectedLocation);
      await syncBackendUser(liveSession, { silent: true });
      setRefreshTick((t) => t + 1);
      notify(`Selamat datang, ${finalUser.name}!`, 'success');
    } catch (err) {
      await signOut(auth).catch(() => undefined);
      setUser(null);
      const msg = toFriendlyErrorMessage(
        err,
        'Belum berhasil masuk dengan Google. Coba lagi sebentar ya.',
      );
      setAuthError(msg);
      notify(msg, 'error');
    } finally {
      setAuthFlowBusy(false);
      setGoogleBusy(false);
    }
  };

  const handleEmailAuthSuccess = async (profile: EmailAuthProfilePayload) => {
    const liveSession: SessionConfig = { mode: 'live' };
    setAuthFlowBusy(true);
    try {
      const meCheck = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me');
      let finalUser = meCheck.user;

      if (
        profile.isRegister &&
        (profile.name || profile.username || profile.location || profile.regencyId || profile.role)
      ) {
        const patched = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me/profile', {
          method: 'PATCH',
          body: {
            ...(profile.name ? { name: profile.name } : {}),
            ...(profile.username ? { username: profile.username } : {}),
            ...(profile.location ? { location: profile.location } : {}),
            ...(profile.provinceId ? { provinceId: profile.provinceId } : {}),
            ...(profile.regencyId ? { regencyId: profile.regencyId } : {}),
            ...(profile.districtId ? { districtId: profile.districtId } : {}),
            ...(profile.villageId ? { villageId: profile.villageId } : {}),
            ...(profile.role ? { role: profile.role } : {}),
          },
        });
        finalUser = patched.user;
      }

      setUser(finalUser);
      if (profile.provinceId) {
        setLocation(profile.provinceId);
      } else if (finalUser.provinceId) {
        setLocation(finalUser.provinceId);
      } else if (profile.location) {
        setLocation(profile.location);
      }
      setAuthError(null);
      await syncBackendUser(liveSession, { silent: true });

      const currentFb = auth.currentUser;
      const isPasswordUnverified =
        Boolean(currentFb) &&
        !currentFb!.emailVerified &&
        currentFb!.providerData.some((p) => p.providerId === 'password') &&
        !currentFb!.providerData.some((p) => p.providerId === 'google.com');

      if (isPasswordUnverified) {
        navigateUrl('/verify-email', true);
        notify('Akun dibuat! Cek emailmu untuk menyelesaikan verifikasi.', 'success');
      } else {
        setRefreshTick((t) => t + 1);
        notify(
          profile.isRegister
            ? 'Akun berhasil dibuat! Selamat datang di Second Life.'
            : `Selamat datang kembali, ${finalUser.name}!`,
          'success',
        );
      }
    } catch (err) {
      await signOut(auth).catch(() => undefined);
      setUser(null);
      const msg = toFriendlyErrorMessage(
        err,
        'Autentikasi ke server gagal. Coba masuk kembali beberapa saat lagi ya.',
      );
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthFlowBusy(false);
    }
  };

  const handleLogout = async () => {
    await signOutAndClear({ replaceToLogin: true });
    clearWorkspaceState();
    setPathname('/login');
    setSearch('');
    notify('Kamu sudah keluar dari Second Life.', 'success');
  };

  const requireLoginRedirect = useCallback(
    (targetPath: string, message?: string) => {
      if (message) {
        notify(message, 'error');
      }
      const loginUrl = buildLoginRedirectUrl(targetPath);
      pendingRedirectRef.current = getRedirectFromSearch(
        loginUrl.includes('?') ? loginUrl.slice(loginUrl.indexOf('?')) : '',
      );
      navigateUrl(loginUrl, false);
    },
    [navigateUrl, notify],
  );

  const handleToggleSave = async (item: MaterialRecord) => {
    if (!session || !user) {
      requireLoginRedirect(`${pathname}${search}`, 'Silakan masuk terlebih dahulu untuk menyimpan barang.');
      return;
    }
    try {
      const res = await apiRequest<{ saved: boolean }>(session, `/api/saved/${item.id}`, {
        method: 'POST',
      });
      if (res.saved) {
        setSavedItems((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev]));
        notify('Barang berhasil disimpan ke Favorit.', 'favorite');
      } else {
        setSavedItems((prev) => prev.filter((x) => x.id !== item.id));
        notify(`"${item.name}" dihapus dari favorit.`, 'success');
      }
    } catch (err) {
      notify(
        toFriendlyErrorMessage(err, 'Terjadi kesalahan saat menyimpan barang. Coba lagi sebentar.'),
        'error',
      );
    }
  };

  const handleStartChat = (target: ActiveChatTarget) => {
    if (!session || !user) {
      requireLoginRedirect('/messages', 'Silakan masuk terlebih dahulu untuk mengirim pesan.');
      return;
    }
    if (target.otherUserId === user.id) {
      notify('Tidak bisa mengirim pesan ke diri sendiri.', 'error');
      return;
    }
    setChatTarget(target);
    setActiveTab('messages');
    navigateUrl(getPathForTab('messages'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenScan = (group: ListingGroup = 'ITEMS') => {
    if (!session || !user) {
      requireLoginRedirect('/materials', 'Silakan masuk terlebih dahulu untuk menambahkan material.');
      return;
    }
    setScanGroup(group);
    setAutoOpenScanForm(true);
    setActiveTab('materials');
    navigateUrl(getPathForTab('materials'));
  };

  const handleOpenAgent = (presetPrompt?: string, requestId?: number) => {
    if (!session || !user) {
      requireLoginRedirect('/ai-agent', 'Silakan masuk terlebih dahulu untuk menggunakan SECOND LIFE AI Agent.');
      return;
    }
    if (requestId) {
      if (presetPrompt) setAgentGoal(presetPrompt);
      setAgentRequestId(requestId);
      setActiveTab('agent');
      navigateUrl(getPathForTab('agent'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setAiPresetPrompt(presetPrompt?.trim() ? presetPrompt.trim() : null);
    setAiDrawerOpen(true);
  };

  const handleChangeTab = (tab: NavTab) => {
    if (!isFullyAuthenticated && !isPublicGuestTab(tab)) {
      requireLoginRedirect(
        getPathForTab(tab, tab === 'category' ? selectedGroup : undefined),
        'Silakan masuk terlebih dahulu untuk mengakses halaman ini.',
      );
      return;
    }
    setActiveTab(tab);
    navigateUrl(getPathForTab(tab, tab === 'category' ? selectedGroup : undefined));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenGroup = (group: ListingGroup) => {
    setSelectedGroup(group);
    setActiveTab('category');
    navigateUrl(getPathForTab('category', group));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSupplier = (supplierId: number) => {
    if (!session || !user) {
      requireLoginRedirect(`/suppliers/${supplierId}`, 'Silakan masuk terlebih dahulu untuk melihat profil lengkap penyedia.');
      return;
    }
    setActiveSupplierId(supplierId);
    setActiveTab('supplier');
    navigateUrl(`/suppliers/${supplierId}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthModeChange = (next: AuthRouteMode) => {
    const base = getPathFromAuthMode(next);
    const keepRedirect =
      next !== 'verify' && search && getRedirectFromSearch(search) !== '/'
        ? `?redirect=${encodeURIComponent(getRedirectFromSearch(search))}`
        : '';
    navigateUrl(`${base}${keepRedirect}`, false);
  };

  const bumpRefresh = () => setRefreshTick((t) => t + 1);

  const renderToast = () =>
    toast ? (
      <div className="fixed right-4 bottom-20 z-[80] max-w-sm sm:bottom-5 sl-toast-in">
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-lg backdrop-blur-md ${
            toast.tone === 'error'
              ? 'border-[#D12C4A]/25 bg-[#FDE8EC]/96 text-[#A11D38]'
              : toast.tone === 'favorite'
                ? 'border-[#915466]/20 bg-[#915466] text-white'
                : 'border-[#064E3B]/20 bg-[#064E3B] text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : toast.tone === 'favorite' ? (
            <Heart className="h-4 w-4 shrink-0 fill-white" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#D1FAE5]" />
          )}
          <span className="flex-1">{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pesan"
            className="opacity-80 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    ) : null;

  const entryStatusLabel = !authReady
    ? 'Menghubungkan ekosistem...'
    : firebaseUser && authVerifying
      ? 'Menyinkronkan profil akun...'
      : firebaseUser && !user
        ? 'Menyiapkan pengalaman Anda...'
        : 'Menyiapkan SECOND LIFE...';

  const isAuthBootSettled =
    authReady &&
    (!firebaseUser || Boolean(user) || needsEmailVerification || isAuthPath(pathname) || Boolean(authError));

  // 0. First Entry Experience (hanya pada kunjungan pertama kali atau saat diputar ulang dari Pengaturan)
  if (introActive) {
    return (
      <MotionRoot forceReducedMotion={Boolean(user?.appPrefs?.accessibility?.reducedMotion)}>
        <FirstEntryIntro
          appReady={isAuthBootSettled}
          statusLabel={entryStatusLabel}
          onComplete={() => setIntroActive(false)}
        />
      </MotionRoot>
    );
  }

  // 1. Layar loading singkat selama pemeriksaan sesi awal untuk pengunjung yang kembali
  if (!authReady || (firebaseUser && !user && authVerifying && !isAuthPath(pathname))) {
    return (
      <MotionRoot forceReducedMotion={Boolean(user?.appPrefs?.accessibility?.reducedMotion)}>
        <SecondLifeLoadingScreen
          visible
          variant="app"
          statusOverride={entryStatusLabel}
          error={null}
          onRetry={() => {
            if (firebaseUser) {
              void syncBackendUser({ mode: 'live' });
            } else {
              window.location.reload();
            }
          }}
          onBackToLogin={() => void handleLogout()}
        />
      </MotionRoot>
    );
  }

  // 2. Halaman autentikasi (atau tamu mengakses rute terlindungi -> diarahkan ke /login)
  if (
    (!firebaseUser && !isGuestPublicRoute) ||
    (firebaseUser && !user && isAuthPath(pathname) && !needsEmailVerification)
  ) {
    const modeFromUrl = getAuthModeFromPath(pathname);
    const searchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const isResetLink =
      searchParams?.get('mode') === 'resetPassword' && Boolean(searchParams.get('oobCode'));
    const activeAuthMode: AuthRouteMode = isResetLink
      ? 'reset'
      : modeFromUrl && modeFromUrl !== 'verify'
        ? modeFromUrl
        : 'login';
    return (
      <MotionRoot>
        <PageTransition pageKey={`auth-${activeAuthMode}`}>
          <AuthPage
            mode={activeAuthMode}
            onModeChange={handleAuthModeChange}
            onGoogleLogin={handleGoogleLogin}
            onEmailAuthSuccess={handleEmailAuthSuccess}
            googleBusy={googleBusy || Boolean(firebaseUser && !user && authVerifying)}
            externalError={authError}
            onClearExternalError={() => setAuthError(null)}
            onNotify={notify}
          />
        </PageTransition>
        {renderToast()}
      </MotionRoot>
    );
  }

  // 3. Gerbang verifikasi email wajib untuk akun email/password yang belum terverifikasi
  if (needsEmailVerification && firebaseUser) {
    return (
      <MotionRoot>
        <PageTransition pageKey="auth-verify">
          <AuthPage
            mode="verify"
            onModeChange={handleAuthModeChange}
            onGoogleLogin={handleGoogleLogin}
            onEmailAuthSuccess={handleEmailAuthSuccess}
            onVerifyCheck={refreshEmailVerification}
            onResendVerification={resendVerification}
            onLogoutFromVerify={handleLogout}
            verifyEmailAddress={firebaseUser.email}
            googleBusy={googleBusy}
            externalError={authError}
            onClearExternalError={() => setAuthError(null)}
            onNotify={notify}
          />
        </PageTransition>
        {renderToast()}
      </MotionRoot>
    );
  }

  // 4. Tunggu profil backend terverifikasi sepenuhnya jika user sudah login Firebase
  if (firebaseUser && (!session || !user)) {
    return (
      <SecondLifeLoadingScreen
        visible={!authError}
        variant="app"
        statusOverride="Menyinkronkan data pengguna & preferensi..."
        error={authError}
        onRetry={() => void syncBackendUser({ mode: 'live' })}
        onBackToLogin={() => void handleLogout()}
      />
    );
  }

  // 5. Shell aplikasi utama:
  //    - Tamu hanya dapat membuka Home, Explore, dan FAQ (read-only publik tanpa PII).
  //    - Pengguna terautentikasi & terverifikasi dapat mengakses seluruh fitur.
  return (
    <MotionRoot forceReducedMotion={Boolean(user?.appPrefs?.accessibility?.reducedMotion)}>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {!hasLoadedCatalog && catalogError && (
        <div className="bg-[#FDE8EC] border-b border-[#D12C4A]/20 text-[#A11D38] px-4 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-center gap-3">
          <span>{catalogError}</span>
          <button
            type="button"
            onClick={() => void loadCatalog(1, false)}
            className="rounded-full bg-[#A11D38] px-3 py-1 text-[11px] font-semibold text-white hover:brightness-110"
          >
            Muat Ulang Katalog
          </button>
        </div>
      )}
      <DashboardShell
        activeTab={activeTab}
        selectedGroup={selectedGroup}
        onChangeTab={handleChangeTab}
        onOpenGroup={handleOpenGroup}
        onOpenAiAssistant={() => handleOpenAgent()}
        user={user}
        activeLocation={location}
        onOpenAuth={() => navigateUrl('/login', true)}
        onLogout={handleLogout}
        savedCount={savedItems.length}
        notificationCount={unreadNotifCount}
        unreadMessagesCount={unreadMessagesCount}
        pendingCount={pendingCount}
      >
        <ErrorBoundary
          resetKey={`${activeTab}-${selectedGroup}-${activeSupplierId ?? 'none'}`}
          onGoHome={() => handleChangeTab('home')}
        >
        <PageTransition
          pageKey={activeTab === 'category' ? `category-${selectedGroup}` : activeTab}
        >
        {activeTab === 'home' && (
          <div>
            <HomeMarketplace
              session={session}
              items={catalogItems}
              loading={catalogLoading}
              location={location}
              onChangeLocation={setLocation}
              searchQuery={searchQuery}
              onChangeSearch={setSearchQuery}
              groupFilter={homeGroupFilter}
              onChangeGroupFilter={setHomeGroupFilter}
              sortMode={sortMode}
              onChangeSort={setSortMode}
              priceFilter={priceFilter}
              onChangePriceFilter={setPriceFilter}
              conditionFilter={conditionFilter}
              onChangeConditionFilter={setConditionFilter}
              availabilityFilter={availabilityFilter}
              onChangeAvailabilityFilter={setAvailabilityFilter}
              hasMore={catalogPage < catalogTotalPages}
              loadingMore={catalogLoadingMore}
              onLoadMore={() => loadCatalog(catalogPage + 1, true)}
              totalCount={catalogTotal}
              savedIds={savedIds}
              onSelectGroup={handleOpenGroup}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onOpenScan={() => handleOpenScan('ITEMS')}
              onOpenAgent={(preset) => handleOpenAgent(preset)}
              onOpenTab={(t) => handleChangeTab(t as NavTab)}
              recentlyViewedItems={recentlyViewedItems}
              onClearRecentlyViewed={handleClearRecentlyViewed}
            />
          </div>
        )}

        {activeTab === 'category' && (
          <Suspense fallback={<ContextualSkeleton variant="cards" count={6} label="Menyiapkan kategori ekosistem..." />}>
            <ExploreEcosystemView
              session={session}
              user={user}
              initialGroup={selectedGroup}
              savedIds={savedIds}
              refreshTick={refreshTick}
              onBack={() => handleChangeTab('home')}
              onSwitchGroup={(g) => {
                setSelectedGroup(g);
                navigateUrl(getPathForTab('category', g), true);
              }}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onOpenAdd={(g) => handleOpenScan(g)}
              onOpenTab={(t) => handleChangeTab(t as NavTab)}
              onOpenAgent={(preset, reqId) => handleOpenAgent(preset, reqId)}
              onRequireAuth={() => navigateUrl('/login', true)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'compatibility' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="agent" label="Menyiapkan kalkulator kecocokan AI..." />}>
            <CompatibilityScoreView
              session={session}
              user={user}
              catalogItems={catalogItems}
              onOpenDetail={handleOpenDetail}
              onOpenAgent={(preset) => handleOpenAgent(preset)}
              onOpenMaterials={() => handleOpenScan('ITEMS')}
              onRequireAuth={() => navigateUrl('/login', true)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'saved' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="cards" count={3} label="Memuat daftar tersimpan..." />}>
            <SavedAndInquiriesView
              mode="saved"
              session={session}
              savedItems={savedItems}
              savedIds={savedIds}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onOpenTab={(t) => handleChangeTab(t as NavTab)}
              onRequireAuth={() => navigateUrl('/login', true)}
            />
          </Suspense>
        )}

        {activeTab === 'notifications' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="list" count={5} label="Memuat notifikasi..." />}>
            <SavedAndInquiriesView
              mode="notifications"
              session={session}
              savedItems={savedItems}
              savedIds={savedIds}
              onNotificationsChanged={bumpRefresh}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onOpenTab={(t) => handleChangeTab(t as NavTab)}
              onRequireAuth={() => navigateUrl('/login', true)}
            />
          </Suspense>
        )}

        {activeTab === 'about' && (
          <Suspense fallback={<ContextualSkeleton variant="dashboard" label="Menyiapkan kisah SECOND LIFE..." />}>
            <AboutView
              onOpenTab={(t) => handleChangeTab(t)}
              onSelectGroup={handleOpenGroup}
              onOpenAgent={(preset) => handleOpenAgent(preset)}
            />
          </Suspense>
        )}

        {activeTab === 'faq' && (
          <Suspense fallback={<ContextualSkeleton variant="list" count={4} />}>
            <SavedAndInquiriesView
              mode="faq"
              session={session}
              savedItems={savedItems}
              savedIds={savedIds}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onOpenTab={(t) => handleChangeTab(t as NavTab)}
              onRequireAuth={() => navigateUrl('/login', true)}
            />
          </Suspense>
        )}

        {activeTab === 'messages' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="list" count={5} label="Memuat percakapan..." />}>
            <MessagesView
              session={session}
              user={user}
              initialTarget={chatTarget}
              onClearedInitialTarget={() => setChatTarget(null)}
              onMessagesRead={bumpRefresh}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'overview' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="dashboard" label="Menyiapkan ringkasan ruang kerja..." />}>
            <OverviewView
              session={session}
              user={user}
              refreshTick={refreshTick}
              onNavigate={(t) => handleChangeTab(t as NavTab)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'intelligence' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="agent" label="Menyiapkan analisis material AI..." />}>
            <MaterialIntelligenceView
              session={session}
              user={user}
              onDataChanged={bumpRefresh}
              onOpenMaterials={() => handleChangeTab('materials')}
              onOpenAgent={(prompt) => handleOpenAgent(prompt)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'materials' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="cards" count={6} label="Memuat daftar material..." />}>
            <MaterialsView
              session={session}
              user={user}
              refreshTick={refreshTick}
              initialGroup={scanGroup}
              autoOpenForm={autoOpenScanForm}
              onConsumedAutoOpen={() => setAutoOpenScanForm(false)}
              onDataChanged={bumpRefresh}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'requests' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="list" count={4} label="Memuat permintaan material..." />}>
            <RequestsMatchingView
              session={session}
              user={user}
              refreshTick={refreshTick}
              onDataChanged={bumpRefresh}
              onSendToAgent={(reqId, g) => handleOpenAgent(g, reqId)}
              onGoToTracking={() => handleChangeTab('approvals')}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'agent' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="agent" label="Menyiapkan Second Life AI Agent..." />}>
            <RescueAgentView
              session={session}
              user={user}
              initialGoal={agentGoal}
              initialRequestId={agentRequestId}
              onProposalCreated={() => bumpRefresh()}
              onGoToApprovals={() => handleChangeTab('approvals')}
              onGoToManualMatching={() => handleChangeTab('requests')}
              onOpenItemById={(itemId) => {
                const found = catalogItems.find((item) => item.id === itemId);
                if (found) {
                  handleOpenDetail(found);
                } else {
                  notify(
                    'Detail barang sedang diperbarui. Coba muat ulang daftar barang ya.',
                    'error',
                  );
                }
              }}
              onNavigateTab={(tab) => handleChangeTab(tab as NavTab)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'approvals' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="list" count={4} label="Memuat pelacakan persetujuan..." />}>
            <ApprovalsTrackingView
              session={session}
              user={user}
              refreshTick={refreshTick}
              onDataChanged={bumpRefresh}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'activity' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="list" count={5} label="Memuat riwayat aktivitas..." />}>
            <ActivitySettingsView
              mode="activity"
              session={session}
              user={user}
              refreshTick={refreshTick}
              onUserUpdated={setUser}
              onLogout={handleLogout}
              onReplayIntro={() => setIntroActive(true)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'profile' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="profile" label="Memuat profil akun..." />}>
            <ProfileView
              session={session}
              user={user}
              savedItems={savedItems}
              refreshTick={refreshTick}
              onOpenSettings={() => handleChangeTab('settings')}
              onOpenAddListing={() => handleOpenScan('ITEMS')}
              onOpenDetail={handleOpenDetail}
              onOpenApprovals={() => handleChangeTab('approvals')}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'settings' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="settings" label="Menyiapkan ruang pengaturan..." />}>
            <ActivitySettingsView
              mode="settings"
              session={session}
              user={user}
              refreshTick={refreshTick}
              onUserUpdated={setUser}
              onLogout={handleLogout}
              onReplayIntro={() => setIntroActive(true)}
              onNotify={(m, t) => notify(m, t)}
            />
          </Suspense>
        )}

        {activeTab === 'map' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="map" label="Memuat peta wilayah Indonesia..." />}>
            <KalimantanMapDirectoryView
              session={session}
              user={user}
              onNotify={(m, t) => notify(m, t)}
              onFilterCatalogByRegion={({ provinceId, regencyId }) => {
                setLocation(regencyId || provinceId || 'semua');
                setActiveTab('home');
                navigateUrl('/');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </Suspense>
        )}

        {activeTab === 'supplier' && session && user && (
          <Suspense fallback={<ContextualSkeleton variant="supplier" label="Memuat profil supplier..." />}>
            <SupplierProfileView
              supplierId={activeSupplierId}
              currentUserId={user.id}
              savedIds={savedIds}
              onBack={() => handleChangeTab('category')}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onStartChat={handleStartChat}
            />
          </Suspense>
        )}
        </PageTransition>
        </ErrorBoundary>

        {/* Modal Detail Barang (Lazy) */}
        {detailItem && (
          <Suspense fallback={null}>
            <ItemDetailModal
              item={detailItem}
              session={session}
              currentUserId={user?.id}
              isSaved={savedIds.has(detailItem.id)}
              onClose={() => setDetailItem(null)}
              onToggleSave={handleToggleSave}
              onRequireAuth={() => {
                setDetailItem(null);
                navigateUrl('/login', true);
              }}
              onStartChat={handleStartChat}
              onOpenSupplier={handleOpenSupplier}
              onRequestCreated={bumpRefresh}
            />
          </Suspense>
        )}

        {/* Second Life AI Agent Interactive Chat Drawer (Lazy) */}
        {aiDrawerOpen && session && user && (
          <Suspense fallback={null}>
            <SecondLifeAiDrawer
              open={aiDrawerOpen}
              onClose={() => setAiDrawerOpen(false)}
              session={session}
              user={user}
              activeLocation={location}
              presetPrompt={aiPresetPrompt}
              onConsumePreset={() => setAiPresetPrompt(null)}
              onOpenDetailById={(itemId) => {
                const match = catalogItems.find((item) => item.id === itemId);
                if (match) {
                  handleOpenDetail(match);
                } else {
                  notify('Membuka halaman Jelajahi untuk menampilkan detail listing.', 'success');
                  handleChangeTab('category');
                }
              }}
              onNavigateGroup={(group) => handleOpenGroup(group)}
              onNavigateTab={(tab) => handleChangeTab(tab as NavTab)}
              onOpenScan={() => handleOpenScan('ITEMS')}
              onOpenFullWorkspace={() => {
                setActiveTab('agent');
                navigateUrl(getPathForTab('agent'));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              catalogItems={catalogItems}
            />
          </Suspense>
        )}

        {/* Toast Pemberitahuan */}
        {renderToast()}
      </DashboardShell>
    </MotionRoot>
  );
}
