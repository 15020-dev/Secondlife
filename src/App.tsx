import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ExploreEcosystemView } from './components/ExploreEcosystemView.tsx';
import { DashboardShell, type NavTab } from './components/DashboardShell.tsx';
import { HomeMarketplace } from './components/HomeMarketplace.tsx';
import { ItemDetailModal } from './components/ItemDetailModal.tsx';
import { SavedAndInquiriesView } from './components/SavedAndInquiriesView.tsx';
import { ActivitySettingsView } from './components/dashboard/ActivitySettingsView.tsx';
import { AdminDashboardView } from './components/dashboard/AdminDashboardView.tsx';
import { ApprovalsTrackingView } from './components/dashboard/ApprovalsTrackingView.tsx';
import { KalimantanMapDirectoryView } from './components/dashboard/KalimantanMapDirectoryView.tsx';
import { MaterialIntelligenceView } from './components/dashboard/MaterialIntelligenceView.tsx';
import { MaterialsView } from './components/dashboard/MaterialsView.tsx';
import {
  MessagesView,
  type ActiveChatTarget,
} from './components/dashboard/MessagesView.tsx';
import { OverviewView } from './components/dashboard/OverviewView.tsx';
import { ProfileView } from './components/dashboard/ProfileView.tsx';
import { RequestsMatchingView } from './components/dashboard/RequestsMatchingView.tsx';
import { RescueAgentView } from './components/dashboard/RescueAgentView.tsx';
import { SecondLifeAiDrawer } from './components/SecondLifeAiDrawer.tsx';
import { CompatibilityScoreView } from './components/CompatibilityScoreView.tsx';
import { SecondLifeLoadingScreen } from './components/SecondLifeLoader.tsx';
import { SupplierProfileView } from './components/SupplierProfileView.tsx';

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
        const parsedSup = parseSupplierIdFromPath(nextPath);
        if (parsedSup) setActiveSupplierId(parsedSup);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // MANDATORY GLOBAL ROUTE GUARD
  useEffect(() => {
    if (!authReady) return;

    // 1. Belum login: paksa ke /login (simpan path internal secara aman di ?redirect=)
    if (!firebaseUser) {
      if (!isAuthPath(pathname)) {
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

  // Sinkronisasi mode gelap saat terautentikasi
  useEffect(() => {
    if (!isFullyAuthenticated) {
      document.documentElement.classList.remove('sl-dark');
      return;
    }
    const isDark = user?.appPrefs?.theme === 'dark';
    document.documentElement.classList.toggle('sl-dark', isDark);
  }, [isFullyAuthenticated, user?.appPrefs?.theme]);

  // Muat katalog hanya ketika sesi benar-benar terverifikasi
  const loadCatalog = useCallback(
    async (pageToLoad = 1, append = false) => {
      if (!isFullyAuthenticated) return;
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
    [isFullyAuthenticated, sortMode, priceFilter, conditionFilter, availabilityFilter, notify],
  );

  // Muat data workspace pribadi setelah terautentikasi penuh
  const loadUserWorkspaceData = useCallback(
    async (activeSession: SessionConfig, activeUser: ApiUser) => {
      if (activeUser.provinceId) {
        setLocation((prev) => (prev === 'semua' ? activeUser.provinceId! : prev));
      } else if (activeUser.location === 'samarinda' || activeUser.location === 'balikpapan') {
        setLocation((prev) => (prev === 'semua' ? '64' : prev));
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
    if (!isFullyAuthenticated || !session || !currentUserId) return;
    void loadCatalog(1, false);
  }, [isFullyAuthenticated, session, currentUserId, loadCatalog, refreshTick]);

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

  const handleToggleSave = async (item: MaterialRecord) => {
    if (!session || !user) return;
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
    if (!session || !user) return;
    setChatTarget(target);
    setActiveTab('messages');
    navigateUrl(getPathForTab('messages'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenScan = (group: ListingGroup = 'ITEMS') => {
    setScanGroup(group);
    setAutoOpenScanForm(true);
    setActiveTab('materials');
    navigateUrl(getPathForTab('materials'));
  };

  const handleOpenAgent = (presetPrompt?: string, requestId?: number) => {
    if (requestId && session && user) {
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
    if (tab === 'admin' && !user?.isAdmin) {
      notify('Halaman ini khusus untuk administrator Second Life.', 'error');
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
                : 'border-[#17675F]/20 bg-[#17675F] text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : toast.tone === 'favorite' ? (
            <Heart className="h-4 w-4 shrink-0 fill-white" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#DDF1EA]" />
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

  // 1. Layar loading singkat selama pemeriksaan sesi awal (dengan pemulihan otomatis jika lambat)
  if (!authReady || (firebaseUser && !user && authVerifying && !isAuthPath(pathname))) {
    return (
      <SecondLifeLoadingScreen
        visible
        variant="app"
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
    );
  }

  // 2. Gerbang autentikasi wajib: belum login -> halaman Login / Register / Forgot Password
  //    Juga tetap tampilkan AuthPage bila sedang proses sinkronisasi akun di rute auth agar tidak berkedip ke layar loading.
  if (!firebaseUser || (!user && isAuthPath(pathname) && !needsEmailVerification)) {
    const modeFromUrl = getAuthModeFromPath(pathname);
    const activeAuthMode: AuthRouteMode =
      modeFromUrl && modeFromUrl !== 'verify' ? modeFromUrl : 'login';
    return (
      <>
        <AuthPage
          mode={activeAuthMode}
          onModeChange={handleAuthModeChange}
          onGoogleLogin={handleGoogleLogin}
          onEmailAuthSuccess={handleEmailAuthSuccess}
          googleBusy={googleBusy || Boolean(firebaseUser && !user)}
          externalError={authError}
          onClearExternalError={() => setAuthError(null)}
          onNotify={notify}
        />
        {renderToast()}
      </>
    );
  }

  // 3. Gerbang verifikasi email wajib untuk akun email/password yang belum terverifikasi
  if (needsEmailVerification) {
    return (
      <>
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
        {renderToast()}
      </>
    );
  }

  // 4. Tunggu profil backend terverifikasi sepenuhnya (dengan tombol Coba Lagi / Kembali ke Masuk jika lambat)
  if (!session || !user) {
    return (
      <SecondLifeLoadingScreen
        visible={!authError}
        variant="app"
        error={authError}
        onRetry={() => void syncBackendUser({ mode: 'live' })}
        onBackToLogin={() => void handleLogout()}
      />
    );
  }

  // 5. Aplikasi terlindungi (hanya dapat diakses oleh pengguna terautentikasi & terverifikasi)
  //    Katalog menggunakan skeleton inline di beranda sehingga tidak memblokir seluruh layar dengan overlay penuh.
  return (
    <>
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
        {activeTab === 'home' && (
          <div className="animate-fade-up">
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
          <div className="animate-fade-up">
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
          </div>
        )}

        {activeTab === 'compatibility' && (
          <div className="animate-fade-up">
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
          </div>
        )}

        {activeTab === 'saved' && (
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
        )}

        {activeTab === 'notifications' && (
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
        )}

        {activeTab === 'faq' && (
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
        )}

        {activeTab === 'messages' && (
          <MessagesView
            session={session}
            user={user}
            initialTarget={chatTarget}
            onClearedInitialTarget={() => setChatTarget(null)}
            onMessagesRead={bumpRefresh}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'overview' && (
          <OverviewView
            session={session}
            user={user}
            refreshTick={refreshTick}
            onNavigate={(t) => handleChangeTab(t as NavTab)}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'intelligence' && (
          <MaterialIntelligenceView
            session={session}
            user={user}
            onDataChanged={bumpRefresh}
            onOpenMaterials={() => handleChangeTab('materials')}
            onOpenAgent={(prompt) => handleOpenAgent(prompt)}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'materials' && (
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
        )}

        {activeTab === 'requests' && (
          <RequestsMatchingView
            session={session}
            user={user}
            refreshTick={refreshTick}
            onDataChanged={bumpRefresh}
            onSendToAgent={(reqId, g) => handleOpenAgent(g, reqId)}
            onGoToTracking={() => handleChangeTab('approvals')}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'agent' && (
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
        )}

        {activeTab === 'approvals' && (
          <ApprovalsTrackingView
            session={session}
            user={user}
            refreshTick={refreshTick}
            onDataChanged={bumpRefresh}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'activity' && (
          <ActivitySettingsView
            mode="activity"
            session={session}
            user={user}
            refreshTick={refreshTick}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'profile' && (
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
        )}

        {activeTab === 'settings' && (
          <ActivitySettingsView
            mode="settings"
            session={session}
            user={user}
            refreshTick={refreshTick}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {activeTab === 'map' && (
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
        )}

        {activeTab === 'supplier' && (
          <div className="animate-fade-up">
            <SupplierProfileView
              supplierId={activeSupplierId}
              currentUserId={user.id}
              savedIds={savedIds}
              onBack={() => handleChangeTab('category')}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onStartChat={handleStartChat}
            />
          </div>
        )}

        {activeTab === 'admin' && user.isAdmin && (
          <AdminDashboardView
            session={session}
            onNotify={(m, t) => notify(m, t)}
          />
        )}

        {/* Modal Detail Barang */}
        <ItemDetailModal
          item={detailItem}
          session={session}
          currentUserId={user.id}
          isSaved={detailItem ? savedIds.has(detailItem.id) : false}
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

        {/* Second Life AI Agent Interactive Chat Drawer */}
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

        {/* Toast Pemberitahuan */}
        {renderToast()}
      </DashboardShell>
    </>
  );
}
