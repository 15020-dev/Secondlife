import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Heart, X } from 'lucide-react';
import {
  apiRequest,
  fetchPublicCatalog,
  type ApiUser,
  type ChatConversation,
  type MaterialRecord,
  type SessionConfig,
} from './lib/api.ts';
import { auth, googleAuthProvider, setRememberMePersistence } from './lib/firebase.ts';
import {
  toFriendlyErrorMessage,
  type HomeGroupFilter,
  type ListingGroup,
  type SupportedLocation,
  type UserRole,
} from './shared/constants.ts';
import { AuthModal } from './components/AuthModal.tsx';
import { type EmailAuthProfilePayload } from './components/AuthPage.tsx';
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
import { LeafMascot } from './components/SketchDoodles.tsx';
import { SecondLifeLoadingScreen } from './components/SecondLifeLoader.tsx';

const RECENT_STORAGE_KEY = 'secondlife_recent_v1';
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
  const [session, setSession] = useState<SessionConfig | null>(null);
  const [user, setUser] = useState<ApiUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authVerifying, setAuthVerifying] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigasi utama
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedGroup, setSelectedGroup] = useState<ListingGroup>('ITEMS');

  // Filter Beranda & Katalog
  const [location, setLocation] = useState<SupportedLocation | 'semua'>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [homeGroupFilter, setHomeGroupFilter] = useState<HomeGroupFilter>('SEMUA');
  const [sortMode, setSortMode] = useState('newest');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [conditionFilter, setConditionFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'available' | 'all'>('available');

  // Data katalog publik (server-side filtered & paginated)
  const [catalogItems, setCatalogItems] = useState<MaterialRecord[]>([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogTotalPages, setCatalogTotalPages] = useState(1);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogLoading, setCatalogLoading] = useState(true);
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
  const [agentRequestId, setAgentRequestId] = useState<number | undefined>(
    undefined,
  );
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiPresetPrompt, setAiPresetPrompt] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Google Maps Platform quota banner state (Case A Demo Key)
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

  const notify = useCallback(
    (msg: string, tone: 'success' | 'error' | 'favorite' = 'success') => {
      const safeMsg = tone === 'error' ? toFriendlyErrorMessage(msg) : msg;
      setToast({ msg: safeMsg, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.msg === safeMsg ? null : prev));
      }, 3600);
    },
    [],
  );

  const loadCatalog = useCallback(
    async (pageToLoad = 1, append = false) => {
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
    [sortMode, priceFilter, conditionFilter, availabilityFilter, notify],
  );

  const loadUserWorkspace = useCallback(async (activeSession: SessionConfig) => {
    setAuthVerifying(true);
    try {
      const me = await apiRequest<{ user: ApiUser }>(activeSession, '/api/me');
      setUser(me.user);
      setAuthError(null);
      if (me.user.provinceId) {
        setLocation((prev) => (prev === 'semua' ? me.user.provinceId! : prev));
      } else if (me.user.location === 'samarinda' || me.user.location === 'balikpapan') {
        setLocation((prev) => (prev === 'semua' ? '64' : prev));
      }
      const [savedRes, ovRes, notifRes, msgRes] = await Promise.all([
        apiRequest<{ items: MaterialRecord[] }>(activeSession, '/api/saved'),
        apiRequest<{ metrics: { pendingProposals: number } }>(
          activeSession,
          '/api/overview',
        ),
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
        (msgRes.conversations || []).reduce(
          (sum, c) => sum + (c.unreadCount || 0),
          0,
        ),
      );
      return true;
    } catch (err) {
      const friendly = toFriendlyErrorMessage(
        err,
        'Belum bisa memverifikasi sesi akunmu di server. Silakan masuk kembali ya.',
      );
      setAuthError(friendly);
      setUser(null);
      setSession(null);
      setSavedItems([]);
      setPendingCount(0);
      setUnreadNotifCount(0);
      setUnreadMessagesCount(0);
      await signOut(auth).catch(() => undefined);
      return false;
    } finally {
      setAuthVerifying(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    loadCatalog(1, false);
  }, [authReady, loadCatalog, refreshTick, session?.mode, user?.id]);

  // Sinkronisasi sesi autentikasi Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setSession({ mode: 'live' });
      } else {
        setSession(null);
        setUser(null);
        setSavedItems([]);
        setPendingCount(0);
        setUnreadNotifCount(0);
        setUnreadMessagesCount(0);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!session) return;
    loadUserWorkspace(session);
  }, [session, refreshTick, loadUserWorkspace]);

  // Sinkronisasi mode terang/gelap ramah scrapbook
  useEffect(() => {
    const isDark = user?.appPrefs?.theme === 'dark';
    document.documentElement.classList.toggle('sl-dark', isDark);
  }, [user?.appPrefs?.theme]);

  const savedIds = useMemo(
    () => new Set(savedItems.map((i) => i.id)),
    [savedItems],
  );

  const recentlyViewedItems = useMemo(() => {
    const map = new Map(catalogItems.map((item) => [item.id, item]));
    return recentIds
      .map((id) => map.get(id))
      .filter((x): x is MaterialRecord => Boolean(x));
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

  const requireSession = (afterAuth?: () => void) => {
    if (session && user) {
      afterAuth?.();
      return true;
    }
    setAuthError(null);
    setAuthModalOpen(true);
    return false;
  };

  const handleGoogleLogin = async (
    selectedLocation: SupportedLocation,
    role: UserRole,
    rememberMe = true,
  ) => {
    setGoogleBusy(true);
    setAuthError(null);
    try {
      await setRememberMePersistence(rememberMe);
      await signInWithPopup(auth, googleAuthProvider);
      const liveSession: SessionConfig = { mode: 'live' };

      // Pastikan backend benar-benar menerima dan memverifikasi sesi sebelum masuk
      const meCheck = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me');
      let finalUser = meCheck.user;
      try {
        const patched = await apiRequest<{ user: ApiUser }>(liveSession, '/api/me/profile', {
          method: 'PATCH',
          body: { location: selectedLocation, role },
        });
        finalUser = patched.user;
      } catch {
        // Jika pembaruan lokasi opsional gagal, tetap gunakan profil terverifikasi dari backend
      }
      setUser(finalUser);
      setLocation(selectedLocation);
      setSession(liveSession);
      setAuthModalOpen(false);
      setRefreshTick((t) => t + 1);
      notify('Berhasil masuk dengan Google. Selamat datang!', 'success');
    } catch (err) {
      await signOut(auth).catch(() => undefined);
      setSession(null);
      setUser(null);
      const msg = toFriendlyErrorMessage(
        err,
        'Belum berhasil masuk dengan Google. Coba lagi sebentar ya.',
      );
      setAuthError(msg);
      notify(msg, 'error');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleEmailAuthSuccess = async (profile: EmailAuthProfilePayload) => {
    const liveSession: SessionConfig = { mode: 'live' };
    try {
      // Verifikasi backend terlebih dahulu — jangan anggap login berhasil jika backend menolak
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
      setSession(liveSession);
      setAuthModalOpen(false);
      setRefreshTick((t) => t + 1);
      notify(
        profile.isRegister
          ? 'Akun berhasil dibuat! Selamat datang di SECOND LIFE.'
          : `Selamat datang kembali, ${finalUser.name}!`,
        'success',
      );
    } catch (err) {
      await signOut(auth).catch(() => undefined);
      setSession(null);
      setUser(null);
      const msg = toFriendlyErrorMessage(
        err,
        'Autentikasi ke server gagal. Coba masuk kembali beberapa saat lagi ya.',
      );
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const handleLogout = async () => {
    await signOut(auth).catch(() => undefined);
    setSession(null);
    setUser(null);
    setSavedItems([]);
    setPendingCount(0);
    setUnreadNotifCount(0);
    setUnreadMessagesCount(0);
    setChatTarget(null);
    setActiveTab('home');
    notify('Kamu sudah keluar dari akun.', 'success');
  };

  const handleToggleSave = async (item: MaterialRecord) => {
    if (!session || !user) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await apiRequest<{ saved: boolean }>(
        session,
        `/api/saved/${item.id}`,
        { method: 'POST' },
      );
      if (res.saved) {
        setSavedItems((prev) =>
          prev.some((x) => x.id === item.id) ? prev : [item, ...prev],
        );
        notify('Barang berhasil disimpan ke Favorit.', 'favorite');
      } else {
        setSavedItems((prev) => prev.filter((x) => x.id !== item.id));
        notify(`"${item.name}" dihapus dari favorit.`, 'success');
      }
    } catch (err) {
      notify(
        toFriendlyErrorMessage(
          err,
          'Terjadi kesalahan saat menyimpan barang. Coba lagi sebentar.',
        ),
        'error',
      );
    }
  };

  const handleStartChat = (target: ActiveChatTarget) => {
    if (!session || !user) {
      setAuthModalOpen(true);
      return;
    }
    setChatTarget(target);
    setActiveTab('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenScan = (group: ListingGroup = 'ITEMS') => {
    setScanGroup(group);
    setAutoOpenScanForm(true);
    if (session && user) {
      setActiveTab('materials');
    } else {
      setAuthModalOpen(true);
    }
  };

  const handleOpenAgent = (presetPrompt?: string, requestId?: number) => {
    // Jika dipanggil untuk matching kebutuhan spesifik & pengguna sudah login, buka workspace penuh
    if (requestId && session && user) {
      if (presetPrompt) setAgentGoal(presetPrompt);
      setAgentRequestId(requestId);
      setActiveTab('agent');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // Selain itu buka antarmuka Second Life AI Agent interaktif (publik & login)
    setAiPresetPrompt(presetPrompt?.trim() ? presetPrompt.trim() : null);
    setAiDrawerOpen(true);
  };

  const handleChangeTab = (tab: NavTab) => {
    const publicTabs: NavTab[] = ['home', 'category', 'faq'];
    if (!publicTabs.includes(tab) && !(session && user)) {
      setAuthModalOpen(true);
      return;
    }
    if (tab === 'admin' && !user?.isAdmin) {
      notify('Halaman ini khusus untuk admin.', 'error');
      return;
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenGroup = (group: ListingGroup) => {
    setSelectedGroup(group);
    setActiveTab('category');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const bumpRefresh = () => setRefreshTick((t) => t + 1);

  const renderLoginPrompt = (title: string) => (
    <div className="sketch-card mx-auto flex max-w-lg flex-col items-center gap-4 rounded-2xl bg-white p-8 text-center">
      <LeafMascot className="h-16 w-16" />
      <h2 className="font-hand text-3xl text-[#111111]">{title}</h2>
      <p className="text-sm font-semibold text-[#3D4A47]">
        Masuk atau daftar dengan email maupun Google untuk mengakses fitur lengkap SECOND LIFE.
      </p>
      <button
        type="button"
        onClick={() => setAuthModalOpen(true)}
        className="sketch-btn rounded-xl bg-[#4A9684] px-5 py-2.5 text-sm font-extrabold text-white"
      >
        Masuk / Daftar
      </button>
    </div>
  );

  const renderToast = () =>
    toast ? (
      <div className="fixed right-4 bottom-20 z-[60] max-w-sm sm:bottom-5 sl-toast-in">
        <div
          className={`sketch-card flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-bold ${
            toast.tone === 'error'
              ? 'bg-[#FDE8EC] text-[#B81D3B]'
              : toast.tone === 'favorite'
                ? 'bg-[#F20B63] text-white'
                : 'bg-[#00DCC4] text-[#111111]'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : toast.tone === 'favorite' ? (
            <Heart className="h-4 w-4 shrink-0 fill-[#111111]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    ) : null;

  // Tunggu pemeriksaan sesi Firebase awal agar pengguna lama tidak melihat kilasan halaman login
  if (!authReady || (session && !user && authVerifying)) {
    return (
      <SecondLifeLoadingScreen
        visible
        variant="app"
        error={null}
      />
    );
  }

  // Akses publik: Home, Explore, dan FAQ dapat dijelajahi tanpa login;
  // aksi tulis, dashboard pribadi, AI Agent, dan admin tetap terlindungi autentikasi.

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
      <SecondLifeLoadingScreen
        visible={!hasLoadedCatalog && catalogLoading}
        variant="app"
        error={!hasLoadedCatalog ? catalogError : null}
        onRetry={() => loadCatalog(1, false)}
      />
      <DashboardShell
        activeTab={activeTab}
        selectedGroup={selectedGroup}
        onChangeTab={handleChangeTab}
        onOpenGroup={handleOpenGroup}
        onOpenAiAssistant={() => handleOpenAgent()}
        user={user}
        activeLocation={location}
        onOpenAuth={() => setAuthModalOpen(true)}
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
              onSwitchGroup={(g) => setSelectedGroup(g)}
              onOpenDetail={handleOpenDetail}
              onToggleSave={handleToggleSave}
              onOpenAdd={(g) => handleOpenScan(g)}
              onOpenTab={(t) => handleChangeTab(t as NavTab)}
              onOpenAgent={(preset, reqId) => handleOpenAgent(preset, reqId)}
              onRequireAuth={() => setAuthModalOpen(true)}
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
            onRequireAuth={() => setAuthModalOpen(true)}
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
            onRequireAuth={() => setAuthModalOpen(true)}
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
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'messages' &&
          (session && user ? (
            <MessagesView
              session={session}
              user={user}
              initialTarget={chatTarget}
              onClearedInitialTarget={() => setChatTarget(null)}
              onMessagesRead={bumpRefresh}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk membaca dan mengirim pesan')
          ))}

        {activeTab === 'overview' &&
          (session && user ? (
            <OverviewView
              session={session}
              user={user}
              refreshTick={refreshTick}
              onNavigate={(t) => handleChangeTab(t as NavTab)}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk melihat ringkasan akunmu')
          ))}

        {activeTab === 'intelligence' &&
          (session && user ? (
            <MaterialIntelligenceView
              session={session}
              user={user}
              onDataChanged={bumpRefresh}
              onOpenMaterials={() => handleChangeTab('materials')}
              onOpenAgent={(prompt) => handleOpenAgent(prompt)}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk menggunakan Smart Material Sorting')
          ))}

        {activeTab === 'materials' &&
          (session && user ? (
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
          ) : (
            renderLoginPrompt('Masuk untuk menambah atau mengelola barang')
          ))}

        {activeTab === 'requests' &&
          (session && user ? (
            <RequestsMatchingView
              session={session}
              user={user}
              refreshTick={refreshTick}
              onDataChanged={bumpRefresh}
              onSendToAgent={(reqId, g) => handleOpenAgent(g, reqId)}
              onGoToTracking={() => handleChangeTab('approvals')}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk melihat kebutuhan & pencocokan')
          ))}

        {activeTab === 'agent' &&
          (session && user ? (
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
          ) : (
            renderLoginPrompt('Masuk untuk ngobrol dengan SECOND LIFE Agent')
          ))}

        {activeTab === 'approvals' &&
          (session && user ? (
            <ApprovalsTrackingView
              session={session}
              user={user}
              refreshTick={refreshTick}
              onDataChanged={bumpRefresh}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk melihat permintaan & tracking')
          ))}

        {activeTab === 'activity' &&
          (session && user ? (
            <ActivitySettingsView
              mode="activity"
              session={session}
              user={user}
              refreshTick={refreshTick}
              onUserUpdated={setUser}
              onLogout={handleLogout}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk melihat aktivitas akunmu')
          ))}

        {activeTab === 'profile' &&
          (session && user ? (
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
          ) : (
            renderLoginPrompt('Masuk untuk melihat profilmu')
          ))}

        {activeTab === 'settings' &&
          (session && user ? (
            <ActivitySettingsView
              mode="settings"
              session={session}
              user={user}
              refreshTick={refreshTick}
              onUserUpdated={setUser}
              onLogout={handleLogout}
              onNotify={(m, t) => notify(m, t)}
            />
          ) : (
            renderLoginPrompt('Masuk untuk mengatur akunmu')
          ))}

        {activeTab === 'map' &&
          (session && user ? (
            <KalimantanMapDirectoryView
              session={session}
              user={user}
              onNotify={(m, t) => notify(m, t)}
              onFilterCatalogByRegion={({ provinceId, regencyId }) => {
                setLocation(regencyId || provinceId || 'semua');
                setActiveTab('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : (
            renderLoginPrompt('Masuk untuk melihat peta & direktori Kalimantan')
          ))}

        {activeTab === 'admin' &&
          session &&
          user?.isAdmin && (
            <AdminDashboardView
              session={session}
              onNotify={(m, t) => notify(m, t)}
            />
          )}

        {/* Modal Detail Barang */}
        <ItemDetailModal
          item={detailItem}
          session={session}
          currentUserId={user?.id}
          isSaved={detailItem ? savedIds.has(detailItem.id) : false}
          onClose={() => setDetailItem(null)}
          onToggleSave={handleToggleSave}
          onRequireAuth={() => {
            setDetailItem(null);
            requireSession();
          }}
          onStartChat={handleStartChat}
          onRequestCreated={bumpRefresh}
        />

        {/* Modal Login / Daftar / Lupa Sandi */}
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onGoogleLogin={handleGoogleLogin}
          onEmailAuthSuccess={handleEmailAuthSuccess}
          googleBusy={googleBusy}
          errorMessage={authError}
        />

        {/* Second Life AI Agent Interactive Chat Drawer (Public & Authenticated) */}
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
              notify('Membuka halaman Explore untuk menampilkan detail listing.', 'success');
              handleChangeTab('category');
            }
          }}
          onNavigateGroup={(group) => handleOpenGroup(group)}
          onNavigateTab={(tab) => handleChangeTab(tab as NavTab)}
          onOpenScan={() => handleOpenScan('ITEMS')}
          onOpenFullWorkspace={() => {
            if (session && user) {
              setActiveTab('agent');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              setAuthModalOpen(true);
            }
          }}
          catalogItems={catalogItems}
        />

        {/* Toast Pemberitahuan Bertema Second Life */}
        {renderToast()}
      </DashboardShell>
    </>
  );
}
