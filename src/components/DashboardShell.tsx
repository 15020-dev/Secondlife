import React, { useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bot,
  CheckSquare,
  ChevronDown,
  Compass,
  Handshake,
  Heart,
  HelpCircle,
  History,
  Home,
  Info,
  LayoutDashboard,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  PlusCircle,
  Recycle,
  Repeat,
  Settings,
  Shield,
  Shirt,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { ApiUser } from '../lib/api.ts';
import {
  formatLocationLabel,
  sanitizeImageSrc,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { motion } from 'framer-motion';
import { BrandLogo } from './BrandLogo.tsx';
import { SL_EASE, ScrollProgressBar } from './MotionPrimitives.tsx';
import { NavbarMountReveal } from './PageTransition.tsx';

export type NavTab =
  | 'home'
  | 'category'
  | 'overview'
  | 'materials'
  | 'compatibility'
  | 'intelligence'
  | 'requests'
  | 'agent'
  | 'approvals'
  | 'messages'
  | 'saved'
  | 'notifications'
  | 'activity'
  | 'profile'
  | 'settings'
  | 'map'
  | 'supplier'
  | 'admin'
  | 'about'
  | 'faq';

interface DashboardShellProps {
  activeTab: NavTab;
  selectedGroup: ListingGroup;
  onChangeTab: (tab: NavTab) => void;
  onOpenGroup: (group: ListingGroup) => void;
  onOpenAiAssistant?: () => void;
  user: ApiUser | null;
  activeLocation?: SupportedLocation | 'semua';
  onOpenAuth: () => void;
  onLogout: () => Promise<void>;
  savedCount: number;
  notificationCount: number;
  unreadMessagesCount?: number;
  pendingCount: number;
  children: React.ReactNode;
}

const PRIMARY_NAV: Array<{
  id: 'home' | 'explore' | 'ai' | 'favorites' | 'profile';
  label: string;
  mobileLabel: string;
  icon: React.FC<{ className?: string }>;
  matchTabs: NavTab[];
}> = [
  { id: 'home', label: 'Beranda', mobileLabel: 'Beranda', icon: Home, matchTabs: ['home'] },
  {
    id: 'explore',
    label: 'Jelajahi',
    mobileLabel: 'Jelajahi',
    icon: Compass,
    matchTabs: ['category', 'map', 'supplier'],
  },
  {
    id: 'ai',
    label: 'AI Agent',
    mobileLabel: 'AI Agent',
    icon: Sparkles,
    matchTabs: ['agent'],
  },
  {
    id: 'favorites',
    label: 'Tersimpan',
    mobileLabel: 'Tersimpan',
    icon: Heart,
    matchTabs: ['saved'],
  },
  {
    id: 'profile',
    label: 'Profil',
    mobileLabel: 'Profil',
    icon: User,
    matchTabs: ['profile', 'settings', 'activity'],
  },
];

const CATEGORY_QUICK_ITEMS: Array<{
  group: ListingGroup;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
  bg: string;
  text: string;
}> = [
  {
    group: 'ITEMS',
    title: 'Textile',
    subtitle: 'Sisa kain, pakaian & inspirasi fashion berkelanjutan',
    icon: Shirt,
    bg: 'bg-gradient-to-br from-[#047857] to-[#064E3B]',
    text: 'text-white',
  },
  {
    group: 'FOOD',
    title: 'Organic',
    subtitle: 'Pangan layak & bahan organik terpisah untuk kehidupan sehat',
    icon: Leaf,
    bg: 'bg-gradient-to-br from-[#D9AEBB] to-[#A46578]',
    text: 'text-white',
  },
  {
    group: 'SERVICE',
    title: 'Service',
    subtitle: 'Penjahit, perbaikan, upcycling & keahlian lokal',
    icon: Handshake,
    bg: 'bg-gradient-to-br from-[#E8DFC0] to-[#A69262]',
    text: 'text-white',
  },
];

const DRAWER_EXTRA_MENU: Array<{
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'materials', label: 'Tambah & Kelola Material', icon: PlusCircle },
  { id: 'compatibility', label: 'AI Compatibility Score', icon: Sparkles },
  { id: 'intelligence', label: 'Analisis Material AI', icon: Recycle },
  { id: 'agent', label: 'Ruang Kerja Second Life AI', icon: Bot },
  { id: 'map', label: 'Peta & Direktori', icon: MapPin },
  { id: 'requests', label: 'Permintaan & Kecocokan', icon: Repeat },
  { id: 'approvals', label: 'Pelacakan & Persetujuan', icon: CheckSquare },
  { id: 'messages', label: 'Pesan', icon: MessageSquare },
  { id: 'notifications', label: 'Notifikasi', icon: Bell },
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'activity', label: 'Aktivitas', icon: History },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
  { id: 'about', label: 'Tentang Kami', icon: Info },
  { id: 'faq', label: 'FAQ & Panduan', icon: HelpCircle },
];

export function DashboardShell({
  activeTab,
  selectedGroup,
  onChangeTab,
  onOpenGroup,
  onOpenAiAssistant,
  user,
  activeLocation = 'semua',
  onOpenAuth,
  onLogout,
  savedCount,
  notificationCount,
  unreadMessagesCount = 0,
  pendingCount,
  children,
}: DashboardShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  React.useEffect(() => {
    setExploreOpen(false);
    setProfileOpen(false);
    setDrawerOpen(false);
  }, [activeTab, selectedGroup]);

  React.useEffect(() => {
    if (!drawerOpen && !exploreOpen && !profileOpen && !logoutConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (logoutConfirmOpen) {
        if (!loggingOut) setLogoutConfirmOpen(false);
        return;
      }
      if (exploreOpen) {
        setExploreOpen(false);
        return;
      }
      if (profileOpen) {
        setProfileOpen(false);
        return;
      }
      if (drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, exploreOpen, profileOpen, logoutConfirmOpen, loggingOut]);

  const handleConfirmLogout = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
      setLogoutConfirmOpen(false);
      setProfileOpen(false);
      setDrawerOpen(false);
    } finally {
      setLoggingOut(false);
    }
  };

  const handleNav = (tab: NavTab) => {
    if (tab === 'category') {
      onOpenGroup(selectedGroup || 'ITEMS');
    } else {
      onChangeTab(tab);
    }
    setDrawerOpen(false);
  };

  const handlePrimaryNavClick = (
    id: 'home' | 'explore' | 'ai' | 'favorites' | 'profile',
  ) => {
    if (id === 'home') handleNav('home');
    else if (id === 'explore') handleNav('category');
    else if (id === 'ai') {
      if (onOpenAiAssistant) onOpenAiAssistant();
      else handleNav('agent');
    } else if (id === 'favorites') handleNav('saved');
    else if (id === 'profile') {
      if (!user) onOpenAuth();
      else handleNav('profile');
    }
  };

  const handleGroupNav = (group: ListingGroup) => {
    onOpenGroup(group);
    setDrawerOpen(false);
  };

  const locationLabel =
    activeLocation === 'semua'
      ? 'Seluruh Indonesia'
      : formatLocationLabel(activeLocation);

  const userInitial = user?.name
    ? user.name.trim().charAt(0).toUpperCase()
    : 'S';

  return (
    <div className="sl-eco-canvas min-h-screen text-[#172B25] dark:text-[#EAF4F1]">
      <ScrollProgressBar />
      {/* Translucent Glass Sticky Header — 3 Clean Zones */}
      <NavbarMountReveal className="sticky top-0 z-30">
        <header
          className={`sl-glass-header transition-all duration-300 ${
            scrolled
              ? 'border-b border-[#064E3B]/12 bg-[#F8FAF8]/92 shadow-[0_8px_30px_rgba(2,44,34,0.06)] backdrop-blur-xl dark:border-[#A7F3D0]/14 dark:bg-[#0B201A]/92'
              : 'border-b border-[#064E3B]/6 bg-[#F8FAF8]/80 backdrop-blur-md dark:border-[#A7F3D0]/10 dark:bg-[#0B201A]/85'
          }`}
        >
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:gap-8 lg:px-8">
          {/* Zone 1: Menu (mobile/drawer) + Official Brand Logo */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka semua menu"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#0B3227] transition-colors hover:bg-[#E1F1E9] sm:h-9.5 sm:w-9.5 dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
            >
              <Menu className="h-[19px] w-[19px]" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="flex shrink-0 items-center py-1 pr-1 whitespace-nowrap transition-opacity hover:opacity-90"
              aria-label="Beranda Second Life"
            >
              <BrandLogo
                variant="horizontal"
                sizeClass="h-7 w-7 sm:h-8 sm:w-8"
                wordmarkHeightClass="h-[16px] sm:h-[19px]"
                tone="eco"
              />
            </button>
          </div>

          {/* Zone 2: Minimal Single-Line Editorial Navigation (Home, About, Explore, AI Agent) */}
          <nav
            className="hidden items-center gap-7 md:flex lg:gap-9"
            aria-label="Navigasi utama"
          >
            <button
              type="button"
              onClick={() => {
                setExploreOpen(false);
                handleNav('home');
              }}
              className={`relative inline-flex shrink-0 items-center whitespace-nowrap py-1.5 text-[13.5px] font-medium transition-colors ${
                activeTab === 'home'
                  ? 'text-[#0A3126] dark:text-[#F0F9F5]'
                  : 'text-[#48635A] hover:text-[#0A3126] dark:text-[#A7C4B9] dark:hover:text-[#F0F9F5]'
              }`}
            >
              Home
              {activeTab === 'home' && (
                <motion.span
                  layoutId="sl-desktop-nav-indicator"
                  transition={{ duration: 0.28, ease: SL_EASE }}
                  aria-hidden="true"
                  className="absolute right-0 -bottom-0.5 left-0 h-[1.5px] rounded-full bg-[#0C6A50] dark:bg-[#6EE7B7]"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setExploreOpen(false);
                handleNav('about');
              }}
              className={`relative inline-flex shrink-0 items-center whitespace-nowrap py-1.5 text-[13.5px] font-medium transition-colors ${
                activeTab === 'about'
                  ? 'text-[#0A3126] dark:text-[#F0F9F5]'
                  : 'text-[#48635A] hover:text-[#0A3126] dark:text-[#A7C4B9] dark:hover:text-[#F0F9F5]'
              }`}
            >
              About
              {activeTab === 'about' && (
                <motion.span
                  layoutId="sl-desktop-nav-indicator"
                  transition={{ duration: 0.28, ease: SL_EASE }}
                  aria-hidden="true"
                  className="absolute right-0 -bottom-0.5 left-0 h-[1.5px] rounded-full bg-[#0C6A50] dark:bg-[#6EE7B7]"
                />
              )}
            </button>

            {/* Explore Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={exploreOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setProfileOpen(false);
                  setExploreOpen((v) => !v);
                }}
                className={`relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-1.5 text-[13.5px] font-medium transition-colors ${
                  activeTab === 'category' || activeTab === 'map' || activeTab === 'compatibility'
                    ? 'text-[#0A3126] dark:text-[#F0F9F5]'
                    : 'text-[#48635A] hover:text-[#0A3126] dark:text-[#A7C4B9] dark:hover:text-[#F0F9F5]'
                }`}
              >
                <span>Explore</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    exploreOpen ? 'rotate-180' : ''
                  }`}
                />
                {(activeTab === 'category' || activeTab === 'map' || activeTab === 'compatibility') && (
                  <motion.span
                    layoutId="sl-desktop-nav-indicator"
                    transition={{ duration: 0.28, ease: SL_EASE }}
                    aria-hidden="true"
                    className="absolute right-0 -bottom-0.5 left-0 h-[1.5px] rounded-full bg-[#0C6A50] dark:bg-[#6EE7B7]"
                  />
                )}
              </button>

              {exploreOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setExploreOpen(false)}
                  />
                  <div
                    role="menu"
                    aria-label="Menu Explore"
                    className="sl-dropdown-in absolute top-full left-1/2 z-40 mt-3 w-72 -translate-x-1/2 overflow-hidden rounded-2xl border border-[#064E3B]/10 bg-white/95 p-2 shadow-[0_20px_48px_rgba(4,30,22,0.12)] backdrop-blur-2xl dark:border-[#A7F3D0]/16 dark:bg-[#0D231C]/96"
                  >
                    {[
                      {
                        label: 'Textile',
                        desc: 'Material tekstil siap olah & kreasi',
                        icon: Shirt,
                        onClick: () => handleGroupNav('ITEMS'),
                      },
                      {
                        label: 'Organic',
                        desc: 'Sumber daya alami & produk organik',
                        icon: Leaf,
                        onClick: () => handleGroupNav('FOOD'),
                      },
                      {
                        label: 'Service',
                        desc: 'Perbaikan, upcycling & layanan lokal',
                        icon: Handshake,
                        onClick: () => handleGroupNav('SERVICE'),
                      },
                      {
                        label: 'Peta Indonesia',
                        desc: 'Jaringan sumber daya 38 provinsi',
                        icon: MapPin,
                        onClick: () => handleNav('map'),
                      },
                      {
                        label: 'Compatibility Check',
                        desc: 'Evaluasi kecocokan material',
                        icon: Compass,
                        onClick: () => handleNav('compatibility'),
                      },
                    ].map((entry) => {
                      const EntryIcon = entry.icon;
                      return (
                        <button
                          key={entry.label}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExploreOpen(false);
                            entry.onClick();
                          }}
                          className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#EFF6F2] dark:hover:bg-[#143328]"
                        >
                          <EntryIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6A50] dark:text-[#6EE7B7]" strokeWidth={1.8} />
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[#0E2921] dark:text-[#EDF7F3]">
                              {entry.label}
                            </span>
                            <span className="block text-[11.5px] text-[#557067] dark:text-[#96B5AA]">
                              {entry.desc}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setExploreOpen(false);
                if (onOpenAiAssistant) onOpenAiAssistant();
                else handleNav('agent');
              }}
              className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap py-1.5 text-[13.5px] font-semibold transition-colors ${
                activeTab === 'agent'
                  ? 'text-[#0A3126] dark:text-[#6EE7B7]'
                  : 'text-[#0C6A50] hover:text-[#08382B] dark:text-[#6EE7B7] dark:hover:text-[#A7F3D0]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI Agent</span>
              {activeTab === 'agent' && (
                <motion.span
                  layoutId="sl-desktop-nav-indicator"
                  transition={{ duration: 0.28, ease: SL_EASE }}
                  aria-hidden="true"
                  className="absolute right-0 -bottom-0.5 left-0 h-[1.5px] rounded-full bg-[#0C6A50] dark:bg-[#6EE7B7]"
                />
              )}
            </button>
          </nav>

          {/* Zone 3: Notifications (when signed in) + Profile / Account */}
          <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {user && unreadMessagesCount > 0 && (
              <button
                type="button"
                onClick={() => handleNav('messages')}
                aria-label={`Pesan (${unreadMessagesCount} belum dibaca)`}
                className="relative flex h-9 w-9 items-center justify-center rounded-full text-[#064E3B] transition-colors hover:bg-[#D1FAE5]/70 sm:h-9.5 sm:w-9.5 dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
              >
                <MessageSquare className="h-[17px] w-[17px]" strokeWidth={1.9} />
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#047857] ring-2 ring-white dark:ring-[#0B201A]" />
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={() => handleNav('notifications')}
                aria-label="Notifikasi"
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-[#064E3B] ring-1 ring-[#064E3B]/10 transition-all hover:bg-[#E1F1E9] sm:h-9.5 sm:w-9.5 dark:bg-[#123128] dark:text-[#A7F3D0] dark:ring-[#A7F3D0]/16 dark:hover:bg-[#194035]"
              >
                <Bell
                  className={`h-[17px] w-[17px] ${notificationCount > 0 ? 'sl-bell-wiggle' : ''}`}
                  strokeWidth={1.9}
                />
                {notificationCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#D12C4A] px-1 text-[10.5px] font-bold text-white ring-2 ring-white tabular-nums dark:ring-[#0B201A]">
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onOpenAuth();
                } else {
                  setExploreOpen(false);
                  setProfileOpen((v) => !v);
                }
              }}
              aria-label={user ? 'Menu profil' : 'Masuk atau daftar'}
              className="flex h-10 items-center gap-2 rounded-full bg-white/85 p-1 pr-1.5 text-[#064E3B] ring-1 ring-[#064E3B]/12 transition-all hover:bg-white hover:shadow-sm lg:pr-3.5 dark:bg-[#123128] dark:text-[#EAF4F1] dark:ring-[#A7F3D0]/16 dark:hover:bg-[#194035]"
            >
              {user?.avatarUrl ? (
                <img
                  src={sanitizeImageSrc(user.avatarUrl)}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-full object-cover"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#D1FAE5] to-[#A7F3D0] text-xs font-bold text-[#064E3B] dark:from-[#047857] dark:to-[#064E3B] dark:text-[#ECFDF5]">
                  {user ? userInitial : <User className="h-4 w-4" strokeWidth={2.2} />}
                </span>
              )}
              <span className="hidden max-w-[100px] truncate whitespace-nowrap text-xs font-bold text-[#064E3B] lg:inline dark:text-[#EAF4F1]">
                {user ? user.name.split('—')[0].trim().split(' ')[0] : 'Masuk'}
              </span>
            </button>

            {/* Profile Dropdown */}
            {profileOpen && user && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="sl-glass-card sl-dropdown-in absolute top-13 right-0 z-40 w-64 overflow-hidden rounded-2xl bg-white/95 ring-1 ring-[#064E3B]/10 dark:bg-[#0E2720]/96 dark:ring-[#A7F3D0]/18">
                  <div className="border-b border-[#064E3B]/10 bg-gradient-to-br from-[#D1FAE5]/65 to-[#FAF8F2]/90 p-4 dark:border-[#A7F3D0]/14 dark:from-[#123128] dark:to-[#0B201A]">
                    <p className="truncate text-sm font-bold text-[#064E3B] dark:text-[#EAF4F1]">
                      {user.name}
                    </p>
                    <p className="truncate text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                      {user.email}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                      {user.emailVerified ? 'Akun terverifikasi' : 'Anggota terdaftar'}
                      {user.isAdmin ? ' · Admin' : ''}
                    </p>
                  </div>

                  <div className="space-y-0.5 p-2">
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('profile');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                    >
                      <User className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Profil
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('materials');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                    >
                      <PlusCircle className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Material Saya
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('saved');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Heart className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Tersimpan
                      </span>
                      {savedCount > 0 && (
                        <span className="font-mono text-[11px] font-bold text-[#064E3B] tabular-nums dark:text-[#A7F3D0]">
                          {savedCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('messages');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                    >
                      <span className="flex items-center gap-2.5">
                        <MessageSquare className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Pesan
                      </span>
                      {unreadMessagesCount > 0 && (
                        <span className="font-mono text-[11px] font-bold text-[#D12C4A] tabular-nums dark:text-[#FDA4AF]">
                          {unreadMessagesCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('settings');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                    >
                      <Settings className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Pengaturan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('activity');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                    >
                      <History className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Aktivitas
                    </button>
                    {user.isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          handleNav('admin');
                          setProfileOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[#064E3B] hover:bg-[#FAF8F2] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
                      >
                        <Shield className="h-4 w-4" /> Dasbor Admin
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setLogoutConfirmOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#D12C4A] hover:bg-[#FDE8EC] dark:text-[#FDA4AF] dark:hover:bg-[#3A161F]"
                    >
                      <LogOut className="h-4 w-4" /> Keluar
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
        </header>
      </NavbarMountReveal>

      {/* Full Navigation Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#022C22]/45 backdrop-blur-[4px]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi Second Life"
            className="flex h-full w-80 max-w-[85vw] flex-col bg-white/96 shadow-2xl backdrop-blur-xl dark:bg-[#0E2720]/96"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#064E3B]/10 bg-gradient-to-r from-[#ECFDF5] via-white to-[#D1FAE5]/70 px-5 py-4 dark:border-[#A7F3D0]/14 dark:from-[#0C2920] dark:via-[#0E2720] dark:to-[#123128]">
              <BrandLogo
                variant="horizontal"
                sizeClass="h-8 w-8"
                wordmarkHeightClass="h-[19px]"
                tone="eco"
              />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup menu"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#064E3B] shadow-sm hover:bg-[#D1FAE5] dark:bg-[#123128] dark:text-[#EAF4F1] dark:hover:bg-[#194035]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav
              className="flex-1 space-y-5 overflow-y-auto p-4"
              aria-label="Semua menu SECOND LIFE"
            >
              <div className="space-y-1">
                <p className="px-2.5 pb-1 text-[11px] font-bold tracking-wider text-[#3F5951] uppercase dark:text-[#B4CDC6]">
                  Menu Utama
                </p>
                {PRIMARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = item.matchTabs.includes(activeTab);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        handlePrimaryNavClick(item.id);
                      }}
                      className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#EAF4F1]'
                          : 'text-[#172B25] hover:bg-[#F8FAF8] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#064E3B] dark:text-[#6EE7B7]' : 'text-[#047857] dark:text-[#6EE7B7]'}`} />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 border-t border-[#064E3B]/10 pt-4 dark:border-[#A7F3D0]/14">
                <p className="px-2.5 pb-1 text-[11px] font-bold tracking-wider text-[#3F5951] uppercase dark:text-[#B4CDC6]">
                  Kategori Utama
                </p>
                {CATEGORY_QUICK_ITEMS.map((cat) => {
                  const Icon = cat.icon;
                  const active = activeTab === 'category' && selectedGroup === cat.group;
                  return (
                    <button
                      key={cat.group}
                      type="button"
                      onClick={() => handleGroupNav(cat.group)}
                      className={`flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#D1FAE5]/80 text-[#064E3B] dark:bg-[#123128] dark:text-[#EAF4F1]'
                          : 'text-[#172B25] hover:bg-[#F8FAF8] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                      {cat.title}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 border-t border-[#064E3B]/10 pt-4 dark:border-[#A7F3D0]/14">
                <p className="px-2.5 pb-1 text-[11px] font-bold tracking-wider text-[#3F5951] uppercase dark:text-[#B4CDC6]">
                  Alat Platform
                </p>
                {DRAWER_EXTRA_MENU.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const badge =
                    item.id === 'approvals' && pendingCount > 0
                      ? pendingCount
                      : item.id === 'messages' && unreadMessagesCount > 0
                        ? unreadMessagesCount
                        : item.id === 'notifications' && notificationCount > 0
                          ? notificationCount
                          : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#FAF8F2] text-[#064E3B] ring-1 ring-[#064E3B]/15 dark:bg-[#123128] dark:text-[#EAF4F1] dark:ring-[#A7F3D0]/20'
                          : 'text-[#172B25] hover:bg-[#F8FAF8] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                        {item.label}
                      </span>
                      {badge > 0 && (
                        <span className="font-mono text-[11px] font-bold text-[#D12C4A] tabular-nums dark:text-[#FDA4AF]">
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}

                {user?.isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleNav('admin')}
                    className={`mt-1 flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-bold ${
                      activeTab === 'admin'
                        ? 'bg-[#064E3B] text-white'
                        : 'bg-[#FAF8F2] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]'
                    }`}
                  >
                    <Shield className="h-4 w-4 shrink-0" />
                    Dasbor Admin
                  </button>
                )}
              </div>
            </nav>

            <div className="border-t border-[#064E3B]/10 bg-[#FAF8F2] p-4 text-xs dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
              <p className="inline-flex items-center gap-1.5 font-bold text-[#064E3B] dark:text-[#EAF4F1]">
                <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                {locationLabel}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Live. Explore. Be Yourself.
              </p>
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setLogoutConfirmOpen(true);
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[#D12C4A]/25 bg-white px-4 py-2 text-xs font-semibold text-[#A11D38] shadow-sm transition-colors hover:bg-[#FDE8EC] dark:border-[#FDA4AF]/25 dark:bg-[#0E2720] dark:text-[#FECDD3] dark:hover:bg-[#3A161F]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar dari Akun
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenAuth();
                  }}
                  className="mt-3 w-full rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-105"
                >
                  Masuk / Daftar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          activeTab === 'home'
            ? 'pb-safe-nav w-full overflow-x-clip'
            : 'pb-safe-nav mx-auto w-full max-w-7xl px-3.5 pt-4 sm:px-6 sm:pt-6'
        }
      >
        {children}
      </main>

      {/* Single Mobile Glass Bottom Navigation (Home, Explore, AI Agent, Saved, Profile) */}
      <nav
        aria-label="Navigasi bawah ponsel"
        className="sl-glass-bottom-nav fixed right-0 bottom-0 left-0 z-30 pb-[env(safe-area-inset-bottom,0px)] md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center px-1">
          {PRIMARY_NAV.map((tab) => {
            const Icon = tab.icon;
            const active = tab.matchTabs.includes(activeTab);
            const isAi = tab.id === 'ai';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handlePrimaryNavClick(tab.id)}
                className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl transition-all duration-200 ${
                  isAi
                    ? 'text-[#064E3B] dark:text-[#6EE7B7]'
                    : active
                      ? 'text-[#064E3B] dark:text-[#A7F3D0]'
                      : 'text-[#3F5951] dark:text-[#B4CDC6]'
                }`}
              >
                <span
                  className={`flex items-center justify-center rounded-full transition-all duration-200 ${
                    isAi
                      ? 'h-8 w-10 bg-gradient-to-br from-[#064E3B] to-[#047857] text-white shadow-[0_6px_14px_rgba(2,44,34,0.28)]'
                      : active
                        ? 'h-6 w-9 bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]'
                        : 'h-6 w-9 bg-transparent'
                  }`}
                >
                  <Icon
                    className={`h-[17px] w-[17px] ${
                      tab.id === 'favorites' && active ? 'fill-current' : ''
                    }`}
                  />
                </span>
                <span
                  className={`text-[11px] leading-none whitespace-nowrap ${
                    isAi || active ? 'font-bold text-[#064E3B] dark:text-[#A7F3D0]' : 'font-medium'
                  }`}
                >
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Logout Confirmation Dialog */}
      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="sl-logout-title"
          aria-describedby="sl-logout-desc"
          onClick={() => {
            if (!loggingOut) setLogoutConfirmOpen(false);
          }}
        >
          <div
            className="animate-fade-up w-full max-w-sm overflow-hidden rounded-[26px] border border-[#064E3B]/14 bg-white shadow-[0_28px_72px_rgba(2,44,34,0.3)] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-br from-[#ECFDF5] to-[#FAF8F2] px-6 pt-6 pb-5 text-center dark:from-[#123128] dark:to-[#0E2720]">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]">
                <LogOut className="h-5 w-5" />
              </div>
              <h2
                id="sl-logout-title"
                className="font-heading text-lg font-bold text-[#172B25] dark:text-[#EAF4F1]"
              >
                Keluar dari Second Life?
              </h2>
              <p
                id="sl-logout-desc"
                className="mt-1.5 text-xs leading-relaxed font-medium text-[#3F5951] dark:text-[#B4CDC6]"
              >
                Sesi aktifmu akan diakhiri dan data sementara pada perangkat ini akan dibersihkan.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 bg-white p-4 dark:bg-[#0E2720]">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setLogoutConfirmOpen(false)}
                className="min-h-[44px] rounded-full border border-[#064E3B]/18 bg-[#F8FAF8] px-4 py-2 text-sm font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60 dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:hover:bg-[#194035]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleConfirmLogout()}
                className="min-h-[44px] rounded-full bg-[#A11D38] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#8A1830] disabled:opacity-65"
              >
                {loggingOut ? 'Keluar...' : 'Ya, Keluar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
