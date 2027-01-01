import type { ListingGroup } from '../shared/constants.ts';
import type { NavTab } from '../components/DashboardShell.tsx';

export type AuthRouteMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

export const PUBLIC_AUTH_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
] as const;

export const AUTH_PATH_SET = new Set<string>(PUBLIC_AUTH_PATHS);

export interface AppRouteTarget {
  tab: NavTab;
  group?: ListingGroup;
}

const ROUTE_TO_TARGET: Record<string, AppRouteTarget> = {
  '/': { tab: 'home' },
  '/textile': { tab: 'category', group: 'ITEMS' },
  '/organic': { tab: 'category', group: 'FOOD' },
  '/service': { tab: 'category', group: 'SERVICE' },
  '/explore': { tab: 'category', group: 'ITEMS' },
  '/ai-agent': { tab: 'agent' },
  '/compatibility': { tab: 'compatibility' },
  '/dashboard': { tab: 'overview' },
  '/overview': { tab: 'overview' },
  '/profile': { tab: 'profile' },
  '/settings': { tab: 'settings' },
  '/notifications': { tab: 'notifications' },
  '/favorites': { tab: 'saved' },
  '/saved': { tab: 'saved' },
  '/materials': { tab: 'materials' },
  '/intelligence': { tab: 'intelligence' },
  '/requests': { tab: 'requests' },
  '/approvals': { tab: 'approvals' },
  '/messages': { tab: 'messages' },
  '/activity': { tab: 'activity' },
  '/map': { tab: 'map' },
  '/supplier': { tab: 'supplier' },
  '/admin': { tab: 'admin' },
  '/about': { tab: 'about' },
  '/faq': { tab: 'faq' },
};

export function normalizePathname(rawPathname: string): string {
  const cleaned = (rawPathname || '/').split('?')[0].split('#')[0].trim();
  if (!cleaned || cleaned === '/') return '/';
  const withLeading = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return withLeading.length > 1 && withLeading.endsWith('/')
    ? withLeading.slice(0, -1)
    : withLeading;
}

export function isAuthPath(rawPathname: string): boolean {
  return AUTH_PATH_SET.has(normalizePathname(rawPathname));
}

export const PUBLIC_GUEST_TABS = new Set<NavTab>(['home', 'category', 'faq']);
export const PUBLIC_GUEST_PATHS = new Set<string>([
  '/',
  '/explore',
  '/textile',
  '/organic',
  '/service',
  '/faq',
]);

export function isPublicGuestTab(tab: NavTab): boolean {
  return PUBLIC_GUEST_TABS.has(tab);
}

export function isPublicGuestPath(rawPathname: string): boolean {
  return PUBLIC_GUEST_PATHS.has(normalizePathname(rawPathname));
}

export function getAuthModeFromPath(rawPathname: string): AuthRouteMode | null {
  const path = normalizePathname(rawPathname);
  if (path === '/login') return 'login';
  if (path === '/register') return 'register';
  if (path === '/forgot-password') return 'forgot';
  if (path === '/reset-password') return 'reset';
  if (path === '/verify-email') return 'verify';
  return null;
}

export function getPathFromAuthMode(mode: AuthRouteMode): string {
  switch (mode) {
    case 'register':
      return '/register';
    case 'forgot':
      return '/forgot-password';
    case 'reset':
      return '/reset-password';
    case 'verify':
      return '/verify-email';
    case 'login':
    default:
      return '/login';
  }
}

export function getRouteTargetFromPath(rawPathname: string): AppRouteTarget {
  const path = normalizePathname(rawPathname);
  if (/^\/suppliers\/\d+$/.test(path)) {
    return { tab: 'supplier' };
  }
  return ROUTE_TO_TARGET[path] ?? { tab: 'home' };
}

export function getPathForTab(tab: NavTab, group?: ListingGroup): string {
  switch (tab) {
    case 'home':
      return '/';
    case 'category':
      if (group === 'FOOD') return '/organic';
      if (group === 'SERVICE') return '/service';
      return '/textile';
    case 'agent':
      return '/ai-agent';
    case 'compatibility':
      return '/compatibility';
    case 'overview':
      return '/dashboard';
    case 'profile':
      return '/profile';
    case 'settings':
      return '/settings';
    case 'notifications':
      return '/notifications';
    case 'saved':
      return '/favorites';
    case 'materials':
      return '/materials';
    case 'intelligence':
      return '/intelligence';
    case 'requests':
      return '/requests';
    case 'approvals':
      return '/approvals';
    case 'messages':
      return '/messages';
    case 'activity':
      return '/activity';
    case 'map':
      return '/map';
    case 'supplier':
      return '/supplier';
    case 'admin':
      return '/admin';
    case 'about':
      return '/about';
    case 'faq':
      return '/faq';
    default:
      return '/';
  }
}

/**
 * Validasi ketat tujuan redirect setelah login agar tahan terhadap open-redirect
 * maupun redirect loop kembali ke halaman autentikasi.
 */
export function sanitizeRedirectPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  if (!trimmed.startsWith('/')) return '/';
  if (trimmed.startsWith('//')) return '/';
  if (trimmed.includes('\\')) return '/';
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return '/';
  const lower = trimmed.toLowerCase();
  if (lower.includes('javascript:') || lower.includes('data:')) return '/';

  try {
    const base = 'https://secondlife.local';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return '/';
    const normalizedPath = normalizePathname(parsed.pathname);
    if (isAuthPath(normalizedPath)) return '/';
    // Pastikan tujuan redirect hanya mengarah ke path aplikasi yang valid
    const known = normalizedPath in ROUTE_TO_TARGET || /^\/suppliers\/\d+$/.test(normalizedPath);
    if (!known) return '/';
    return `${normalizedPath}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export function buildLoginRedirectUrl(currentPathWithSearch: string): string {
  const safe = sanitizeRedirectPath(currentPathWithSearch);
  if (safe === '/') return '/login';
  return `/login?redirect=${encodeURIComponent(safe)}`;
}

export function getRedirectFromSearch(search: string): string {
  try {
    const params = new URLSearchParams(search || '');
    return sanitizeRedirectPath(params.get('redirect'));
  } catch {
    return '/';
  }
}
