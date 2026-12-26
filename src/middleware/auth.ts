import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { normalizeLocation } from '../shared/constants.ts';

export interface NotificationPreferences {
  requests: boolean;
  approvals: boolean;
  messages: boolean;
  statusUpdates: boolean;
  reminders: boolean;
  systemInfo: boolean;
  materialRecommendations?: boolean;
  newSupplier?: boolean;
  stockUpdates?: boolean;
  aiRecommendations?: boolean;
}

export interface AccessibilityPreferences {
  reducedMotion?: boolean;
  highContrast?: boolean;
  largeText?: boolean;
  strongFocus?: boolean;
}

export interface AppPreferences {
  language: 'id' | 'en';
  theme: 'light' | 'dark' | 'system';
  dateFormat?: 'id_long' | 'numeric' | 'iso';
  interfaceDensity?: 'comfortable' | 'compact';
  preferredCategories: string[];
  preferredLocation: string;
  preferredProvinceId?: string;
  preferredRegencyId?: string;
  preferredDistrictId?: string;
  profilePrivacy: 'public' | 'community' | 'private';
  accessibility?: AccessibilityPreferences;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  requests: true,
  approvals: true,
  messages: true,
  statusUpdates: true,
  reminders: true,
  systemInfo: true,
  materialRecommendations: true,
  newSupplier: true,
  stockUpdates: true,
  aiRecommendations: true,
};

export const DEFAULT_APP_PREFS: AppPreferences = {
  language: 'id',
  theme: 'light',
  dateFormat: 'id_long',
  interfaceDensity: 'comfortable',
  preferredCategories: ['ITEMS', 'FOOD', 'SERVICE'],
  preferredLocation: 'samarinda',
  profilePrivacy: 'public',
  accessibility: {
    reducedMotion: false,
    highContrast: false,
    largeText: false,
    strongFocus: false,
  },
};

export interface AppUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  username: string | null;
  avatarUrl: string;
  bio: string;
  role: 'owner' | 'seeker' | 'both';
  organization: string;
  location: string;
  provinceId: string | null;
  regencyId: string | null;
  districtId: string | null;
  villageId: string | null;
  contactPhone: string;
  notificationPrefs: NotificationPreferences;
  appPrefs: AppPreferences;
  lastLoginAt: string | null;
  isActive: boolean;
  isAdmin: boolean;
  emailVerified: boolean;
  isDemo: boolean;
  demoPersona: string | null;
}

export interface AuthRequest extends Request {
  appUser?: AppUser;
  scope?: 'live';
  isPasswordUnverified?: boolean;
}

function getAdminEmailAllowlist(): Set<string> {
  const fromEnv = (process.env['ADMIN_EMAILS'] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(fromEnv);
}

export async function resolveUserContext(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Silakan masuk ke akun SECOND LIFE terlebih dahulu.',
      });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        error: 'Sesi masuk belum ditemukan. Silakan masuk kembali.',
      });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').trim().toLowerCase();
    const displayName =
      decoded.name?.trim() || (email ? email.split('@')[0] : 'Pengguna SECOND LIFE');
    const tokenVerified = Boolean(decoded.email_verified);
    const signInProvider =
      decoded.firebase && typeof decoded.firebase === 'object'
        ? String((decoded.firebase as { sign_in_provider?: unknown }).sign_in_provider || '')
        : '';
    const isPasswordUnverified = signInProvider === 'password' && !tokenVerified;
    const adminAllowlist = getAdminEmailAllowlist();
    const isAllowlistedAdmin = email !== '' && adminAllowlist.has(email);

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    let dbUser = existing;
    const now = new Date();
    const isLoginStale =
      !existing?.lastLoginAt || now.getTime() - new Date(existing.lastLoginAt).getTime() > 15 * 60_000;

    if (!dbUser) {
      const [created] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          name: displayName,
          email: decoded.email ?? email,
          role: 'both',
          organization: '',
          location: 'samarinda',
          contactPhone: '',
          isActive: true,
          isAdmin: isAllowlistedAdmin,
          emailVerified: tokenVerified,
          lastLoginAt: now,
          isDemo: false,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: decoded.email ?? email,
            emailVerified: tokenVerified,
            lastLoginAt: now,
            updatedAt: now,
          },
        })
        .returning();
      dbUser = created;
    } else if (
      dbUser.emailVerified !== tokenVerified ||
      (isAllowlistedAdmin && !dbUser.isAdmin) ||
      isLoginStale
    ) {
      const [updated] = await db
        .update(users)
        .set({
          emailVerified: tokenVerified,
          ...(isAllowlistedAdmin ? { isAdmin: true } : {}),
          ...(isLoginStale ? { lastLoginAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(users.id, dbUser.id))
        .returning();
      dbUser = updated;
    }

    if (!dbUser.isActive) {
      res.status(403).json({
        error: 'Akun ini sedang dinonaktifkan oleh admin. Hubungi pengelola SECOND LIFE untuk bantuan.',
      });
      return;
    }

    const normalizedLoc = normalizeLocation(dbUser.location) || dbUser.location || 'samarinda';
    const safeNotifPrefs: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(dbUser.notificationPrefs ?? {}),
    };
    const safeAppPrefs: AppPreferences = {
      ...DEFAULT_APP_PREFS,
      ...(dbUser.appPrefs ?? {}),
      preferredLocation: dbUser.appPrefs?.preferredLocation || dbUser.regencyId || normalizedLoc,
    };

    req.appUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      name: dbUser.name,
      email: dbUser.email,
      username: dbUser.username ?? null,
      avatarUrl: dbUser.avatarUrl ?? '',
      bio: dbUser.bio ?? '',
      role:
        dbUser.role === 'seeker'
          ? 'seeker'
          : dbUser.role === 'owner'
            ? 'owner'
            : 'both',
      organization: dbUser.organization,
      location: normalizedLoc,
      provinceId: dbUser.provinceId ?? null,
      regencyId: dbUser.regencyId ?? null,
      districtId: dbUser.districtId ?? null,
      villageId: dbUser.villageId ?? null,
      contactPhone: dbUser.contactPhone,
      notificationPrefs: safeNotifPrefs,
      appPrefs: safeAppPrefs,
      lastLoginAt: dbUser.lastLoginAt ? new Date(dbUser.lastLoginAt).toISOString() : null,
      isActive: dbUser.isActive,
      isAdmin: Boolean(dbUser.isAdmin || isAllowlistedAdmin),
      emailVerified: Boolean(dbUser.emailVerified),
      isDemo: false,
      demoPersona: null,
    };
    req.scope = 'live';
    req.isPasswordUnverified = isPasswordUnverified;
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  } catch (error) {
    console.error('Gagal memverifikasi sesi pengguna:', error);
    res.status(401).json({
      error: 'Sesi masukmu sudah berakhir atau tidak valid. Silakan masuk kembali.',
    });
  }
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.appUser) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  if (!req.appUser.isAdmin) {
    res.status(403).json({
      error: 'Akses ini khusus administrator SECOND LIFE.',
    });
    return;
  }
  next();
}

export function requireVerifiedEmail(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.appUser) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return;
  }
  if (req.isPasswordUnverified) {
    res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Verifikasi email terlebih dahulu untuk mengakses fitur Second Life.',
    });
    return;
  }
  next();
}
