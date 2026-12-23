import React, { useState } from 'react';
import {
  Bell,
  Bot,
  CheckSquare,
  Compass,
  Heart,
  HelpCircle,
  History,
  Home,
  LayoutDashboard,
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
  User,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import type { ApiUser } from '../lib/api.ts';
import {
  formatLocationLabel,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';

export type NavTab =
  | 'home'
  | 'category'
  | 'overview'
  | 'materials'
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
  | 'admin'
  | 'faq';

interface DashboardShellProps {
  activeTab: NavTab;
  selectedGroup: ListingGroup;
  onChangeTab: (tab: NavTab) => void;
  onOpenGroup: (group: ListingGroup) => void;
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
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  tab: NavTab;
  matchTabs: NavTab[];
}> = [
  { id: 'home', label: 'Home', icon: Home, tab: 'home', matchTabs: ['home'] },
  {
    id: 'explore',
    label: 'Explore',
    icon: Compass,
    tab: 'category',
    matchTabs: ['category'],
  },
  {
    id: 'add',
    label: 'Add',
    icon: PlusCircle,
    tab: 'materials',
    matchTabs: ['materials'],
  },
  {
    id: 'activity',
    label: 'Activity',
    icon: History,
    tab: 'activity',
    matchTabs: ['activity'],
  },
  {
    id: 'profile',
    label: 'Profile',
    icon: User,
    tab: 'profile',
    matchTabs: ['profile', 'settings'],
  },
];

const DRAWER_CATEGORY_LINKS: Array<{
  group: ListingGroup;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { group: 'ITEMS', label: 'Items', icon: Shirt },
  { group: 'FOOD', label: 'Food', icon: Utensils },
  { group: 'SERVICE', label: 'Service', icon: Wrench },
];

const DRAWER_EXTRA_MENU: Array<{
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'intelligence', label: 'Material Analysis', icon: Recycle },
  { id: 'map', label: 'Peta & Direktori Kalimantan', icon: MapPin },
  { id: 'agent', label: 'SECOND LIFE Agent', icon: Bot },
  { id: 'saved', label: 'Favorites', icon: Heart },
  { id: 'requests', label: 'Requests & Match', icon: Repeat },
  { id: 'approvals', label: 'Tracking & Approvals', icon: CheckSquare },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'overview', label: 'Summary', icon: LayoutDashboard },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'faq', label: 'FAQ & Guide', icon: HelpCircle },
];

export function DashboardShell({
  activeTab,
  selectedGroup,
  onChangeTab,
  onOpenGroup,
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
  const [profileOpen, setProfileOpen] = useState(false);

  const handleNav = (tab: NavTab) => {
    if (tab === 'category') {
      onOpenGroup(selectedGroup || 'ITEMS');
    } else {
      onChangeTab(tab);
    }
    setDrawerOpen(false);
  };

  const handleGroupNav = (group: ListingGroup) => {
    onOpenGroup(group);
    setDrawerOpen(false);
  };

  const locationLabel =
    activeLocation === 'semua'
      ? 'Samarinda, Kalimantan Timur'
      : formatLocationLabel(activeLocation);

  return (
    <div className="min-h-screen bg-[#F2EBD2] text-[#111111]">
      {/* Header Atas Bersih — 3 Zona (Logo — 5 Nav Links — Aksi Pengguna) */}
      <header className="sticky top-0 z-30 border-b-2 border-[#111111] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-4 sm:px-6 lg:gap-8">
          {/* Zona 1: Brand Logo + Tombol Menu Drawer */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka semua menu"
              className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F5F5F2] text-[#111111] transition-colors hover:bg-[#B8DED8]"
            >
              <Menu className="h-5 w-5" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="shrink-0 whitespace-nowrap transition-opacity hover:opacity-85"
              aria-label="SECOND LIFE Home"
            >
              <BrandLogo sizeClass="h-8 w-8 sm:h-9 sm:w-9" />
            </button>
          </div>

          {/* Zona 2: 5 Menu Utama Bersih (Desktop & Tablet Besar) */}
          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label="Navigasi utama"
          >
            {PRIMARY_NAV.map((item) => {
              const isActive = item.matchTabs.includes(activeTab);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.tab)}
                  className={`relative whitespace-nowrap shrink-0 py-1.5 text-sm font-bold transition-colors ${
                    isActive
                      ? 'text-[#111111]'
                      : 'text-[#4D4D46] hover:text-[#111111]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 -bottom-0.5 left-0 h-[3px] rounded-full bg-[#00DCC4]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zona 3: Lokasi Ringkas, Pesan, Notifikasi, Profil */}
          <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              title={`Wilayah operasional MVP: ${locationLabel}`}
              className="hidden items-center gap-1 whitespace-nowrap rounded-lg border-2 border-[#111111]/15 bg-[#F2EBD2]/70 px-2.5 py-1 text-xs font-bold text-[#111111] xl:inline-flex"
            >
              <MapPin className="h-3.5 w-3.5 text-[#F20B63]" />
              {activeLocation === 'semua' ? 'Samarinda, Kaltim' : locationLabel}
            </span>

            <button
              type="button"
              onClick={() => handleNav('messages')}
              aria-label="Pesan"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#111111] bg-white text-[#111111] transition-colors hover:bg-[#B8DED8]"
            >
              <MessageSquare className="h-4 w-4" strokeWidth={2.2} />
              {unreadMessagesCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#111111] bg-[#00DCC4] px-1 text-[10px] font-extrabold text-[#111111] tabular-nums">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNav('notifications')}
              aria-label="Notifikasi"
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[#111111] bg-white text-[#111111] transition-colors hover:bg-[#F2EBD2]"
            >
              <Bell
                className={`h-4 w-4 ${notificationCount > 0 ? 'sl-bell-wiggle' : ''}`}
                strokeWidth={2.2}
              />
              {notificationCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#111111] bg-[#F20B63] px-1 text-[10px] font-extrabold text-white tabular-nums">
                  {notificationCount > 9 ? '9+' : notificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onOpenAuth();
                } else {
                  setProfileOpen((v) => !v);
                }
              }}
              aria-label={user ? 'Menu profil' : 'Masuk atau daftar'}
              className="flex h-10 items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#F5F5F2] px-2.5 text-[#111111] transition-colors hover:bg-[#00DCC4]"
            >
              <User className="h-4 w-4" strokeWidth={2.3} />
              <span className="hidden max-w-[96px] truncate whitespace-nowrap text-xs font-bold lg:inline">
                {user ? user.name.split('—')[0].trim().split(' ')[0] : 'Masuk'}
              </span>
            </button>

            {/* Dropdown Profil */}
            {profileOpen && user && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="sketch-card sl-dropdown-in absolute right-0 top-12 z-40 w-64 overflow-hidden rounded-2xl bg-white">
                  <div className="border-b-2 border-[#111111] bg-[#F2EBD2] p-3.5">
                    <p className="truncate text-sm font-extrabold text-[#111111]">
                      {user.name}
                    </p>
                    <p className="truncate text-xs font-medium text-[#4D4D46]">
                      {user.email}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold text-[#111111]/80">
                      {user.emailVerified ? 'Email terverifikasi' : 'Akun terdaftar'}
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
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold hover:bg-[#F5F5F2]"
                    >
                      <User className="h-4 w-4" /> Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('saved');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-bold hover:bg-[#F5F5F2]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Heart className="h-4 w-4" /> Favorites
                      </span>
                      {savedCount > 0 && (
                        <span className="font-mono text-[11px] font-bold text-[#F20B63] tabular-nums">
                          {savedCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('settings');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold hover:bg-[#F5F5F2]"
                    >
                      <Settings className="h-4 w-4" /> Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNav('activity');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold hover:bg-[#F5F5F2]"
                    >
                      <History className="h-4 w-4" /> Activity
                    </button>
                    {user.isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          handleNav('admin');
                          setProfileOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[#111111] hover:bg-[#F2EBD2]"
                      >
                        <Shield className="h-4 w-4" /> Admin Dashboard
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await onLogout();
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-[#D12C4A] hover:bg-[#FDE8EC]"
                    >
                      <LogOut className="h-4 w-4" /> Sign Out
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Drawer Menu Tambahan Lengkap */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#111111]/55 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-76 max-w-[85vw] flex-col border-r-2 border-[#111111] bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-2 border-[#111111] bg-[#F2EBD2] px-4 py-3.5">
              <BrandLogo sizeClass="h-9 w-9" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup menu"
                className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#111111] bg-white hover:bg-[#F5F5F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav
              className="flex-1 space-y-5 overflow-y-auto p-4"
              aria-label="Semua menu SECOND LIFE"
            >
              <div className="space-y-1">
                <p className="px-2 pb-1 text-[11px] font-bold tracking-wide text-[#4D4D46]">
                  Main Menu
                </p>
                {PRIMARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = item.matchTabs.includes(activeTab);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.tab)}
                      className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-bold transition-colors ${
                        active
                          ? 'border-2 border-[#111111] bg-[#00DCC4] text-[#111111]'
                          : 'border-2 border-transparent text-[#111111] hover:bg-[#F5F5F2]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 border-t border-[#111111]/10 pt-4">
                <p className="px-2 pb-1 text-[11px] font-bold tracking-wide text-[#4D4D46]">
                  Categories
                </p>
                {DRAWER_CATEGORY_LINKS.map((cat) => {
                  const Icon = cat.icon;
                  const active = activeTab === 'category' && selectedGroup === cat.group;
                  return (
                    <button
                      key={cat.group}
                      type="button"
                      onClick={() => handleGroupNav(cat.group)}
                      className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold transition-colors ${
                        active
                          ? 'border-2 border-[#111111] bg-[#B8DED8] text-[#111111]'
                          : 'border-2 border-transparent text-[#111111] hover:bg-[#F5F5F2]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 border-t border-[#111111]/10 pt-4">
                <p className="px-2 pb-1 text-[11px] font-bold tracking-wide text-[#4D4D46]">
                  Tools &amp; Support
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
                          : item.id === 'saved' && savedCount > 0
                            ? savedCount
                            : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-bold transition-colors ${
                        active
                          ? 'border-2 border-[#111111] bg-[#F2EBD2] text-[#111111]'
                          : 'border-2 border-transparent text-[#111111] hover:bg-[#F5F5F2]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </span>
                      {badge > 0 && (
                        <span className="font-mono text-[11px] font-extrabold text-[#F20B63] tabular-nums">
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
                    className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold ${
                      activeTab === 'admin'
                        ? 'border-2 border-[#111111] bg-[#111111] text-white'
                        : 'border-2 border-[#111111] bg-[#F2EBD2] text-[#111111]'
                    }`}
                  >
                    <Shield className="h-4 w-4 shrink-0" />
                    Admin Dashboard
                  </button>
                )}
              </div>
            </nav>

            <div className="border-t-2 border-[#111111] bg-[#F5F5F2] p-4 text-xs">
              <p className="font-bold text-[#111111]">{locationLabel}</p>
              <p className="mt-0.5 text-[11px] font-medium text-[#4D4D46]">
                SECOND LIFE Agent membantu mencari opsi, keputusan tetap di tanganmu.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Konten Utama */}
      <main className="pb-safe-nav mx-auto w-full max-w-7xl px-3 pt-5 sm:px-6 sm:pt-7">
        {children}
      </main>

      {/* Bar Navigasi Bawah Khusus Smartphone (5 tab: Home, Explore, Add, Activity, Profile) */}
      <nav
        aria-label="Navigasi bawah ponsel"
        className="fixed right-0 bottom-0 left-0 z-30 border-t-2 border-[#111111] bg-white/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md md:hidden"
      >
        <div className="grid h-15 grid-cols-5 items-center px-1">
          {PRIMARY_NAV.map((tab) => {
            const Icon = tab.icon;
            const active = tab.matchTabs.includes(activeTab);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'profile' && !user) {
                    onOpenAuth();
                  } else {
                    handleNav(tab.tab);
                  }
                }}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
                  active ? 'text-[#111111]' : 'text-[#4D4D46]'
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-lg transition-colors ${
                    active ? 'border-2 border-[#111111] bg-[#00DCC4]' : 'bg-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[10px] font-bold leading-none whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
