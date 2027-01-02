import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, notifications, users } from '../db/schema.ts';

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      rateBuckets.delete(key);
    }
  }
}, 60_000).unref?.();

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message?: string;
  keyPrefix?: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix || 'api'}:${clientIp}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);

    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.max) {
      res.status(429).json({
        error: options.message || 'Terlalu banyak permintaan dalam waktu singkat. Coba tunggu sebentar ya.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export function sanitizeImageUrlInput(raw: string | null | undefined): string | null {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 3_600_000) return null;

  if (trimmed.startsWith('data:image/')) {
    const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,[A-Za-z0-9+/=\s]+$/i);
    return match ? trimmed : null;
  }

  if (/^\/assets\/simulasi\/[a-zA-Z0-9_-]+\.(?:webp|png|jpe?g)$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function buildConversationKey(userA: number, userB: number, materialId?: number | null): string {
  const [low, high] = userA < userB ? [userA, userB] : [userB, userA];
  return materialId ? `u:${low}-${high}:m:${materialId}` : `u:${low}-${high}`;
}

const NOTIFICATION_PREF_MAP: Record<
  'request' | 'approval' | 'status' | 'message' | 'saved' | 'report' | 'system' | 'reminder',
  'requests' | 'approvals' | 'messages' | 'statusUpdates' | 'reminders' | 'systemInfo'
> = {
  request: 'requests',
  approval: 'approvals',
  message: 'messages',
  status: 'statusUpdates',
  reminder: 'reminders',
  saved: 'statusUpdates',
  report: 'systemInfo',
  system: 'systemInfo',
};

export async function createNotification(input: {
  userId: number;
  type: 'request' | 'approval' | 'status' | 'message' | 'saved' | 'report' | 'system' | 'reminder';
  title: string;
  description: string;
  targetTab: string;
  relatedId?: number | null;
}): Promise<void> {
  try {
    const [target] = await db
      .select({ notificationPrefs: users.notificationPrefs })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);

    const prefKey = NOTIFICATION_PREF_MAP[input.type];
    if (target?.notificationPrefs && target.notificationPrefs[prefKey] === false) {
      return;
    }

    await db.insert(notifications).values({
      userId: input.userId,
      type: input.type,
      title: input.title.slice(0, 160),
      description: input.description.slice(0, 400),
      targetTab: input.targetTab,
      relatedId: input.relatedId ?? null,
      isRead: false,
    });
  } catch (err) {
    console.error('Gagal menyimpan notifikasi:', err);
  }
}

export async function writeAuditLog(input: {
  actorId: number | null;
  action: string;
  targetType: string;
  targetId?: number | null;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      summary: input.summary.slice(0, 500),
      metadata: input.metadata ?? {},
    });
  } catch (err) {
    console.error('Gagal menyimpan log audit:', err);
  }
}

export const ITEM_REQUEST_STATUS_LABELS: Record<string, string> = {
  pending: 'Menunggu',
  accepted: 'Diterima',
  rejected: 'Ditolak',
  processing: 'Diproses',
  ready_for_pickup: 'Siap Diserahkan',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};
