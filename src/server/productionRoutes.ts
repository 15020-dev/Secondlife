import { Router, type Request, type Response } from 'express';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  accountDeletionRequests,
  auditLogs,
  categories,
  chatMessages,
  itemRequests,
  listingImages,
  materialRequests,
  materials,
  notifications,
  reports,
  requestStatusHistory,
  savedItems,
  users,
} from '../db/schema.ts';
import {
  DEFAULT_APP_PREFS,
  DEFAULT_NOTIFICATION_PREFS,
  requireVerifiedEmail,
  resolveUserContext,
  type AuthRequest,
} from '../middleware/auth.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  buildConversationKey,
  createNotification,
  createRateLimiter,
  ITEM_REQUEST_STATUS_LABELS,
  writeAuditLog,
} from './productionHelpers.ts';

export const productionRouter = Router();

const writeLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 40,
  keyPrefix: 'prod-write',
});

const messageSpamLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: 'chat-send',
  message: 'Pesan dikirim terlalu cepat. Tunggu sebentar sebelum mengirim lagi ya.',
});

// ========================
// KATEGORI PUBLIK DARI DATABASE
// ========================

productionRouter.get('/api/public/categories', async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select({
        id: categories.id,
        listingGroup: categories.listingGroup,
        name: categories.name,
        description: categories.description,
        sortOrder: categories.sortOrder,
      })
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(categories.listingGroup, categories.sortOrder, categories.name);

    res.json({ categories: rows });
  } catch (error) {
    console.error('Gagal memuat kategori:', error);
    res.status(500).json({ error: 'Belum bisa memuat daftar kategori saat ini.' });
  }
});

// ========================
// GALERI FOTO LISTING
// ========================

productionRouter.get(
  '/api/materials/:id/images',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const materialId = Number(req.params['id']);
      if (!Number.isInteger(materialId) || materialId <= 0) {
        res.status(400).json({ error: 'ID barang tidak valid.' });
        return;
      }

      const [parentMat] = await db
        .select({
          id: materials.id,
          ownerId: materials.ownerId,
          isDraft: materials.isDraft,
          isDemo: materials.isDemo,
        })
        .from(materials)
        .where(eq(materials.id, materialId))
        .limit(1);

      if (!parentMat || parentMat.isDemo || (parentMat.isDraft && parentMat.ownerId !== u.id && !u.isAdmin)) {
        res.status(404).json({ error: 'Galeri barang tidak ditemukan.' });
        return;
      }

      const imgs = await db
        .select({
          id: listingImages.id,
          materialId: listingImages.materialId,
          imageUrl: listingImages.imageUrl,
          isPrimary: listingImages.isPrimary,
          sortOrder: listingImages.sortOrder,
        })
        .from(listingImages)
        .where(eq(listingImages.materialId, materialId))
        .orderBy(desc(listingImages.isPrimary), listingImages.sortOrder);

      res.json({ images: imgs });
    } catch (error) {
      console.error('Gagal memuat foto barang:', error);
      res.status(500).json({ error: 'Belum bisa memuat galeri foto barang.' });
    }
  },
);

// ========================
// SISTEM PERMINTAAN BARANG LANGSUNG (Transaksional & Validasi Stok)
// ========================

productionRouter.get('/api/item-requests', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const rows = await db
      .select({
        id: itemRequests.id,
        materialId: itemRequests.materialId,
        materialName: materials.name,
        listingGroup: materials.listingGroup,
        materialCategory: materials.category,
        materialLocation: materials.location,
        materialImageUrl: materials.imageUrl,
        availableQuantity: materials.quantity,
        materialUnit: materials.unit,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        requesterId: itemRequests.requesterId,
        ownerId: itemRequests.ownerId,
        requestedQuantity: itemRequests.requestedQuantity,
        unit: itemRequests.unit,
        message: itemRequests.message,
        ownerNote: itemRequests.ownerNote,
        pickupNote: itemRequests.pickupNote,
        status: itemRequests.status,
        stockDeducted: itemRequests.stockDeducted,
        receivedAt: itemRequests.receivedAt,
        utilizationConfirmedAt: itemRequests.utilizationConfirmedAt,
        utilizationNote: itemRequests.utilizationNote,
        completedAt: itemRequests.completedAt,
        createdAt: itemRequests.createdAt,
        updatedAt: itemRequests.updatedAt,
      })
      .from(itemRequests)
      .innerJoin(materials, eq(itemRequests.materialId, materials.id))
      .where(or(eq(itemRequests.requesterId, u.id), eq(itemRequests.ownerId, u.id)))
      .orderBy(desc(itemRequests.updatedAt));

    const userIds = Array.from(new Set(rows.flatMap((r) => [r.requesterId, r.ownerId])));
    const reqIds = rows.map((r) => r.id);
    const userRows = userIds.length
      ? await db
          .select({
            id: users.id,
            name: users.name,
            organization: users.organization,
            location: users.location,
            contactPhone: users.contactPhone,
          })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const historyRows = reqIds.length
      ? await db
          .select({
            id: requestStatusHistory.id,
            itemRequestId: requestStatusHistory.itemRequestId,
            fromStatus: requestStatusHistory.fromStatus,
            toStatus: requestStatusHistory.toStatus,
            note: requestStatusHistory.note,
            createdAt: requestStatusHistory.createdAt,
          })
          .from(requestStatusHistory)
          .where(inArray(requestStatusHistory.itemRequestId, reqIds))
          .orderBy(desc(requestStatusHistory.createdAt))
      : [];

    const uMap = new Map(userRows.map((x) => [x.id, x]));
    const histMap = new Map<number, typeof historyRows>();
    for (const h of historyRows) {
      const list = histMap.get(h.itemRequestId) || [];
      list.push(h);
      histMap.set(h.itemRequestId, list);
    }

    const hydrated = rows.map((r) => {
      const owner = uMap.get(r.ownerId);
      const requester = uMap.get(r.requesterId);
      const canSharePhone = ['accepted', 'processing', 'ready_for_pickup', 'completed'].includes(r.status);
      return {
        ...r,
        statusLabel: ITEM_REQUEST_STATUS_LABELS[r.status] || r.status,
        ownerName: owner?.name || 'Pemilik barang',
        ownerOrg: owner?.organization || '',
        ownerPhone: canSharePhone || u.id === r.ownerId ? owner?.contactPhone || '' : '',
        requesterName: requester?.name || 'Pengguna',
        requesterOrg: requester?.organization || '',
        requesterPhone: canSharePhone || u.id === r.requesterId ? requester?.contactPhone || '' : '',
        direction: r.ownerId === u.id ? ('incoming' as const) : ('outgoing' as const),
        statusHistory: (histMap.get(r.id) || []).map((h) => ({
          id: h.id,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          toStatusLabel:
            h.toStatus === 'utilization_confirmed'
              ? 'Pemanfaatan Dikonfirmasi'
              : ITEM_REQUEST_STATUS_LABELS[h.toStatus] || h.toStatus,
          note: h.note,
          createdAt: h.createdAt,
        })),
      };
    });

    res.json({
      incoming: hydrated.filter((x) => x.direction === 'incoming'),
      outgoing: hydrated.filter((x) => x.direction === 'outgoing'),
      requests: hydrated,
    });
  } catch (error) {
    console.error('Gagal memuat permintaan barang:', error);
    res.status(500).json({ error: 'Belum bisa memuat daftar permintaan barang.' });
  }
});

productionRouter.post(
  '/api/item-requests',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const schema = z.object({
        materialId: z.coerce.number().int().positive(),
        requestedQuantity: z.coerce.number().positive('Jumlah kebutuhan harus lebih dari 0.').max(10000),
        message: z.string().trim().min(5, 'Tulis pesan singkat minimal 5 karakter ya.').max(1000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data permintaan belum lengkap.' });
        return;
      }

      const [mat] = await db
        .select()
        .from(materials)
        .where(and(eq(materials.id, parsed.data.materialId), eq(materials.isDemo, false)))
        .limit(1);

      if (!mat) {
        res.status(404).json({ error: 'Barang yang diminta tidak ditemukan.' });
        return;
      }
      if (mat.ownerId === u.id) {
        res.status(400).json({ error: 'Kamu tidak bisa mengajukan permintaan untuk barang milik sendiri.' });
        return;
      }
      if (mat.availabilityStatus !== 'available') {
        res.status(409).json({ error: 'Maaf, barang ini sedang tidak tersedia untuk diminta.' });
        return;
      }
      if (parsed.data.requestedQuantity > mat.quantity) {
        res.status(409).json({
          error: `Jumlah yang diminta melebihi stok tersedia (${mat.quantity} ${mat.unit}).`,
        });
        return;
      }

      const [created] = await db
        .insert(itemRequests)
        .values({
          materialId: mat.id,
          requesterId: u.id,
          ownerId: mat.ownerId,
          requestedQuantity: parsed.data.requestedQuantity,
          unit: mat.unit,
          message: parsed.data.message,
          status: 'pending',
          stockDeducted: false,
        })
        .returning();

      await db.insert(requestStatusHistory).values({
        itemRequestId: created.id,
        actorId: u.id,
        fromStatus: '',
        toStatus: 'pending',
        note: parsed.data.message.slice(0, 300),
      });

      await createNotification({
        userId: mat.ownerId,
        type: 'request',
        title: `Permintaan baru untuk "${mat.name}"`,
        description: `${u.name} meminta ${parsed.data.requestedQuantity} ${mat.unit}. Buka menu Permintaan untuk meninjau.`,
        targetTab: 'approvals',
        relatedId: created.id,
      });

      await writeAuditLog({
        actorId: u.id,
        action: 'item_request_created',
        targetType: 'item_request',
        targetId: created.id,
        summary: `${u.name} mengajukan permintaan ${parsed.data.requestedQuantity} ${mat.unit} untuk "${mat.name}".`,
      });

      res.status(201).json({
        request: created,
        message: 'Permintaanmu sudah terkirim ke pemilik barang dan menunggu konfirmasi.',
      });
    } catch (error) {
      console.error('Gagal membuat permintaan barang:', error);
      res.status(500).json({ error: 'Permintaan belum berhasil dikirim. Coba lagi sebentar ya.' });
    }
  },
);

productionRouter.patch(
  '/api/item-requests/:id/status',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const requestId = Number(req.params['id']);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        res.status(400).json({ error: 'ID permintaan tidak valid.' });
        return;
      }

      const schema = z.object({
        status: z.enum(['accepted', 'rejected', 'processing', 'ready_for_pickup', 'completed', 'cancelled']),
        note: z.string().trim().max(800).optional(),
        ownerNote: z.string().trim().max(800).optional(),
        pickupNote: z.string().trim().max(400).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Status permintaan tidak valid.' });
        return;
      }

      const effectiveNote = (parsed.data.note ?? parsed.data.ownerNote ?? '').trim();
      const nextStatus = parsed.data.status;

      const txResult = await db.transaction(async (tx) => {
        const [reqRow] = await tx
          .select()
          .from(itemRequests)
          .where(eq(itemRequests.id, requestId))
          .limit(1);

        if (!reqRow) {
          return { ok: false as const, code: 404, error: 'Permintaan tidak ditemukan.' };
        }

        const isOwner = reqRow.ownerId === u.id;
        const isRequester = reqRow.requesterId === u.id;
        if (!isOwner && !isRequester) {
          return { ok: false as const, code: 403, error: 'Kamu tidak memiliki akses ke permintaan ini.' };
        }

        if (reqRow.status === 'completed' || reqRow.status === 'rejected' || reqRow.status === 'cancelled') {
          return { ok: false as const, code: 409, error: 'Permintaan ini sudah ditutup dan tidak bisa diubah lagi.' };
        }

        const [mat] = await tx
          .select()
          .from(materials)
          .where(eq(materials.id, reqRow.materialId))
          .limit(1);
        if (!mat) {
          return { ok: false as const, code: 404, error: 'Data barang sudah tidak tersedia.' };
        }

        let stockDeducted = reqRow.stockDeducted;

        // Validasi otorisasi & transisi status
        if (nextStatus === 'accepted') {
          if (!isOwner) return { ok: false as const, code: 403, error: 'Hanya pemilik barang yang bisa menerima permintaan.' };
          if (reqRow.status !== 'pending') return { ok: false as const, code: 400, error: 'Permintaan ini sudah tidak berstatus Menunggu.' };

          // Kurangi stok secara atomik dengan syarat stok DB masih mencukupi
          const [deducted] = await tx
            .update(materials)
            .set({
              quantity: sql`ROUND((${materials.quantity} - ${reqRow.requestedQuantity})::numeric, 3)::double precision`,
              availabilityStatus: sql`CASE WHEN ROUND((${materials.quantity} - ${reqRow.requestedQuantity})::numeric, 3) <= 0 THEN 'allocated' ELSE 'available' END`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(materials.id, mat.id),
                sql`${materials.quantity} >= ${reqRow.requestedQuantity}`,
              ),
            )
            .returning({ id: materials.id, quantity: materials.quantity });

          if (!deducted) {
            return {
              ok: false as const,
              code: 409,
              error: `Stok tersisa hanya ${mat.quantity} ${mat.unit}, tidak mencukupi untuk permintaan ${reqRow.requestedQuantity} ${reqRow.unit}.`,
            };
          }
          stockDeducted = true;
        } else if (nextStatus === 'rejected') {
          if (!isOwner) return { ok: false as const, code: 403, error: 'Hanya pemilik barang yang bisa menolak permintaan.' };
          if (reqRow.status !== 'pending') return { ok: false as const, code: 400, error: 'Hanya permintaan berstatus Menunggu yang bisa ditolak.' };
          if (!effectiveNote) return { ok: false as const, code: 400, error: 'Tulis alasan singkat penolakan dulu ya.' };
        } else if (nextStatus === 'processing') {
          if (!isOwner) return { ok: false as const, code: 403, error: 'Hanya pemilik barang yang bisa mengubah ke status Diproses.' };
          if (reqRow.status !== 'accepted') return { ok: false as const, code: 400, error: 'Terima permintaan terlebih dahulu sebelum memproses.' };
        } else if (nextStatus === 'ready_for_pickup') {
          if (!isOwner) return { ok: false as const, code: 403, error: 'Hanya pemilik barang yang bisa menandai Siap Diserahkan.' };
          if (!['accepted', 'processing'].includes(reqRow.status)) {
            return { ok: false as const, code: 400, error: 'Permintaan harus diterima atau diproses dulu.' };
          }
        } else if (nextStatus === 'completed') {
          if (!isRequester) return { ok: false as const, code: 403, error: 'Hanya penerima yang bisa mengonfirmasi barang sudah diterima.' };
          if (reqRow.status !== 'ready_for_pickup') {
            return { ok: false as const, code: 400, error: 'Konfirmasi selesai bisa dilakukan saat barang berstatus Siap Diserahkan.' };
          }
          if (mat.quantity <= 0) {
            await tx
              .update(materials)
              .set({ availabilityStatus: 'rescued', updatedAt: new Date() })
              .where(eq(materials.id, mat.id));
          }
        } else if (nextStatus === 'cancelled') {
          if (stockDeducted) {
            const restored = Number((mat.quantity + reqRow.requestedQuantity).toFixed(3));
            await tx
              .update(materials)
              .set({
                quantity: restored,
                availabilityStatus: 'available',
                updatedAt: new Date(),
              })
              .where(eq(materials.id, mat.id));
            stockDeducted = false;
          }
        }

        const [updated] = await tx
          .update(itemRequests)
          .set({
            status: nextStatus,
            stockDeducted,
            ...(isOwner && effectiveNote ? { ownerNote: effectiveNote } : {}),
            ...(parsed.data.pickupNote ? { pickupNote: parsed.data.pickupNote } : {}),
            ...(nextStatus === 'completed' ? { completedAt: new Date(), receivedAt: new Date() } : {}),
            updatedAt: new Date(),
          })
          .where(eq(itemRequests.id, reqRow.id))
          .returning();

        await tx.insert(requestStatusHistory).values({
          itemRequestId: reqRow.id,
          actorId: u.id,
          fromStatus: reqRow.status,
          toStatus: nextStatus,
          note: (parsed.data.pickupNote || effectiveNote || '').slice(0, 400),
        });

        return { ok: true as const, updated, mat, reqRow };
      });

      if (!txResult.ok) {
        res.status(txResult.code).json({ error: txResult.error });
        return;
      }

      const { updated, mat, reqRow } = txResult;
      const recipientNotifyId = u.id === reqRow.ownerId ? reqRow.requesterId : reqRow.ownerId;
      const statusLabel = ITEM_REQUEST_STATUS_LABELS[nextStatus] || nextStatus;

      const notifTitleMap: Record<string, string> = {
        accepted: `Permintaan "${mat.name}" diterima`,
        rejected: `Permintaan "${mat.name}" belum bisa dipenuhi`,
        processing: `"${mat.name}" sedang disiapkan`,
        ready_for_pickup: `"${mat.name}" siap diserahkan`,
        completed: `"${mat.name}" sudah dikonfirmasi diterima`,
        cancelled: `Permintaan "${mat.name}" dibatalkan`,
      };

      await createNotification({
        userId: recipientNotifyId,
        type: nextStatus === 'accepted' ? 'approval' : 'status',
        title: notifTitleMap[nextStatus] || `Status berubah: ${statusLabel}`,
        description:
          parsed.data.pickupNote ||
          effectiveNote ||
          `${u.name} memperbarui status permintaan menjadi ${statusLabel}.`,
        targetTab: 'approvals',
        relatedId: updated.id,
      });

      await writeAuditLog({
        actorId: u.id,
        action: `item_request_${nextStatus}`,
        targetType: 'item_request',
        targetId: updated.id,
        summary: `Status permintaan #${updated.id} untuk "${mat.name}" diubah ke ${statusLabel}.`,
      });

      res.json({
        request: { ...updated, statusLabel },
        message: `Status permintaan berhasil diubah menjadi ${statusLabel}.`,
      });
    } catch (error) {
      console.error('Gagal memperbarui status permintaan:', error);
      res.status(500).json({ error: 'Belum bisa memperbarui status permintaan saat ini.' });
    }
  },
);

// Konfirmasi pemanfaatan terpisah dari serah-terima barang
productionRouter.post(
  '/api/item-requests/:id/utilization',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const requestId = Number(req.params['id']);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        res.status(400).json({ error: 'ID permintaan tidak valid.' });
        return;
      }

      const schema = z.object({
        utilizationNote: z
          .string()
          .trim()
          .min(10, 'Ceritakan singkat bagaimana barang dimanfaatkan (minimal 10 karakter).')
          .max(1000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Catatan pemanfaatan belum lengkap.' });
        return;
      }

      const [reqRow] = await db
        .select()
        .from(itemRequests)
        .where(eq(itemRequests.id, requestId))
        .limit(1);

      if (!reqRow) {
        res.status(404).json({ error: 'Permintaan tidak ditemukan.' });
        return;
      }
      if (reqRow.requesterId !== u.id) {
        res.status(403).json({ error: 'Hanya penerima barang yang dapat mengonfirmasi pemanfaatan.' });
        return;
      }
      if (reqRow.status !== 'completed') {
        res.status(409).json({
          error: 'Konfirmasi barang sudah diterima terlebih dahulu sebelum melaporkan pemanfaatannya.',
        });
        return;
      }
      if (reqRow.utilizationConfirmedAt) {
        res.status(409).json({ error: 'Pemanfaatan untuk permintaan ini sudah dikonfirmasi sebelumnya.' });
        return;
      }

      const now = new Date();
      const [updated] = await db
        .update(itemRequests)
        .set({
          utilizationConfirmedAt: now,
          utilizationNote: parsed.data.utilizationNote,
          updatedAt: now,
        })
        .where(eq(itemRequests.id, reqRow.id))
        .returning();

      await db.insert(requestStatusHistory).values({
        itemRequestId: reqRow.id,
        actorId: u.id,
        fromStatus: 'completed',
        toStatus: 'utilization_confirmed',
        note: parsed.data.utilizationNote.slice(0, 400),
      });

      const [mat] = await db
        .select({ name: materials.name })
        .from(materials)
        .where(eq(materials.id, reqRow.materialId))
        .limit(1);

      await createNotification({
        userId: reqRow.ownerId,
        type: 'status',
        title: `Pemanfaatan "${mat?.name || 'barang'}" dikonfirmasi`,
        description: `${u.name} membagikan hasil pemanfaatan: ${parsed.data.utilizationNote.slice(0, 120)}`,
        targetTab: 'approvals',
        relatedId: reqRow.id,
      });

      await writeAuditLog({
        actorId: u.id,
        action: 'item_request_utilization_confirmed',
        targetType: 'item_request',
        targetId: reqRow.id,
        summary: `${u.name} mengonfirmasi pemanfaatan barang untuk permintaan #${reqRow.id}.`,
      });

      res.json({
        request: updated,
        message: 'Terima kasih! Konfirmasi pemanfaatan barang berhasil dicatat.',
      });
    } catch (error) {
      console.error('Gagal mengonfirmasi pemanfaatan:', error);
      res.status(500).json({ error: 'Belum bisa menyimpan konfirmasi pemanfaatan.' });
    }
  },
);

// ========================
// PENGATURAN AKUN, RINGKASAN PROFIL, PRIVASI, & HAPUS AKUN
// ========================

productionRouter.get('/api/me/preferences', resolveUserContext, requireVerifiedEmail, (req: AuthRequest, res: Response) => {
  const u = req.appUser!;
  res.json({
    notificationPrefs: u.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS,
    appPrefs: u.appPrefs ?? DEFAULT_APP_PREFS,
  });
});

productionRouter.patch(
  '/api/me/preferences',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const schema = z.object({
        notificationPrefs: z
          .object({
            requests: z.boolean().optional(),
            approvals: z.boolean().optional(),
            messages: z.boolean().optional(),
            statusUpdates: z.boolean().optional(),
            reminders: z.boolean().optional(),
            systemInfo: z.boolean().optional(),
            materialRecommendations: z.boolean().optional(),
            newSupplier: z.boolean().optional(),
            stockUpdates: z.boolean().optional(),
            aiRecommendations: z.boolean().optional(),
          })
          .optional(),
        appPrefs: z
          .object({
            language: z.enum(['id', 'en']).optional(),
            theme: z.enum(['light', 'dark', 'system']).optional(),
            dateFormat: z.enum(['id_long', 'numeric', 'iso']).optional(),
            interfaceDensity: z.enum(['comfortable', 'compact']).optional(),
            preferredCategories: z
              .array(z.enum(['ITEMS', 'FOOD', 'SERVICE']))
              .min(1, 'Pilih minimal satu kategori.')
              .optional(),
            preferredLocation: z.string().trim().min(1).max(80).optional(),
            preferredProvinceId: z.string().trim().max(4).optional(),
            preferredRegencyId: z.string().trim().max(12).optional(),
            preferredDistrictId: z.string().trim().max(16).optional(),
            autoLocationEnabled: z.boolean().optional(),
            profilePrivacy: z.enum(['public', 'community', 'private']).optional(),
            accessibility: z
              .object({
                reducedMotion: z.boolean().optional(),
                highContrast: z.boolean().optional(),
                largeText: z.boolean().optional(),
                strongFocus: z.boolean().optional(),
              })
              .optional(),
          })
          .optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pengaturan tidak valid.' });
        return;
      }

      const nextNotif = {
        ...DEFAULT_NOTIFICATION_PREFS,
        ...u.notificationPrefs,
        ...(parsed.data.notificationPrefs ?? {}),
      };
      const nextApp = {
        ...DEFAULT_APP_PREFS,
        ...u.appPrefs,
        ...(parsed.data.appPrefs ?? {}),
        accessibility: {
          ...(DEFAULT_APP_PREFS.accessibility ?? {}),
          ...(u.appPrefs?.accessibility ?? {}),
          ...(parsed.data.appPrefs?.accessibility ?? {}),
        },
      };

      await db
        .update(users)
        .set({
          notificationPrefs: nextNotif,
          appPrefs: nextApp,
          updatedAt: new Date(),
        })
        .where(eq(users.id, u.id));

      res.json({
        notificationPrefs: nextNotif,
        appPrefs: nextApp,
        message: 'Pengaturan berhasil disimpan.',
      });
    } catch (error) {
      console.error('Gagal menyimpan preferensi:', error);
      res.status(500).json({ error: 'Belum bisa menyimpan pengaturan saat ini.' });
    }
  },
);

productionRouter.get('/api/me/profile-summary', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const myMats = await db
      .select({
        id: materials.id,
        name: materials.name,
        listingGroup: materials.listingGroup,
        category: materials.category,
        availabilityStatus: materials.availabilityStatus,
        isDraft: materials.isDraft,
        quantity: materials.quantity,
        unit: materials.unit,
        location: materials.location,
        imageUrl: materials.imageUrl,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        createdAt: materials.createdAt,
      })
      .from(materials)
      .where(and(eq(materials.ownerId, u.id), eq(materials.isDemo, false)))
      .orderBy(desc(materials.createdAt));

    const myRequests = await db
      .select({
        id: itemRequests.id,
        requesterId: itemRequests.requesterId,
        ownerId: itemRequests.ownerId,
        status: itemRequests.status,
        utilizationConfirmedAt: itemRequests.utilizationConfirmedAt,
        createdAt: itemRequests.createdAt,
      })
      .from(itemRequests)
      .where(or(eq(itemRequests.requesterId, u.id), eq(itemRequests.ownerId, u.id)));

    const [savedAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(savedItems)
      .where(eq(savedItems.userId, u.id));

    const recentAudit = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        summary: auditLogs.summary,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(eq(auditLogs.actorId, u.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(15);

    const publishedListings = myMats.filter((m) => !m.isDraft).length;
    const draftListings = myMats.filter((m) => m.isDraft).length;
    const incomingRequests = myRequests.filter((r) => r.ownerId === u.id).length;
    const outgoingRequests = myRequests.filter((r) => r.requesterId === u.id).length;
    const completedRequests = myRequests.filter((r) => r.status === 'completed').length;
    const utilizationConfirmedCount = myRequests.filter((r) => Boolean(r.utilizationConfirmedAt)).length;
    const favoritesCount = savedAgg?.count ?? 0;

    // Badge nyata dihitung murni dari aktivitas aktual di database
    const badges: Array<{ id: string; title: string; description: string; earned: boolean }> = [];
    if (publishedListings >= 1) {
      badges.push({
        id: 'first_listing',
        title: 'Kontributor Pertama',
        description: `Sudah membagikan ${publishedListings} listing ke komunitas.`,
        earned: true,
      });
    }
    if (publishedListings >= 5) {
      badges.push({
        id: 'active_sharer',
        title: 'Penyelamat Aktif',
        description: 'Aktif membagikan 5 atau lebih barang/bahan.',
        earned: true,
      });
    }
    if (completedRequests >= 1) {
      badges.push({
        id: 'completed_handover',
        title: 'Serah Terima Sukses',
        description: `${completedRequests} transaksi serah-terima sudah selesai.`,
        earned: true,
      });
    }
    if (utilizationConfirmedCount >= 1) {
      badges.push({
        id: 'verified_reuse',
        title: 'Terbukti Dimanfaatkan',
        description: `${utilizationConfirmedCount} barang sudah dikonfirmasi pemanfaatannya.`,
        earned: true,
      });
    }
    if (favoritesCount >= 3) {
      badges.push({
        id: 'curator',
        title: 'Kolektor Ide',
        description: `Menyimpan ${favoritesCount} listing menarik.`,
        earned: true,
      });
    }

    res.json({
      stats: {
        publishedListings,
        draftListings,
        incomingRequests,
        outgoingRequests,
        completedRequests,
        utilizationConfirmedCount,
        favoritesCount,
      },
      badges,
      recentActivity: recentAudit,
    });
  } catch (error) {
    console.error('Gagal memuat ringkasan profil:', error);
    res.status(500).json({ error: 'Belum bisa memuat ringkasan profil saat ini.' });
  }
});

productionRouter.get('/api/me/deletion-request', resolveUserContext, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const [latest] = await db
      .select()
      .from(accountDeletionRequests)
      .where(eq(accountDeletionRequests.userId, u.id))
      .orderBy(desc(accountDeletionRequests.createdAt))
      .limit(1);
    res.json({ request: latest ?? null });
  } catch (error) {
    console.error('Gagal memuat permintaan hapus akun:', error);
    res.status(500).json({ error: 'Belum bisa memeriksa status penghapusan akun.' });
  }
});

productionRouter.post(
  '/api/me/deletion-request',
  resolveUserContext,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const schema = z.object({
        reason: z.string().trim().min(5, 'Tulis alasan singkat minimal 5 karakter.').max(600),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Alasan belum diisi.' });
        return;
      }

      const [existingPending] = await db
        .select()
        .from(accountDeletionRequests)
        .where(
          and(
            eq(accountDeletionRequests.userId, u.id),
            eq(accountDeletionRequests.status, 'pending'),
          ),
        )
        .limit(1);

      if (existingPending) {
        res.status(409).json({
          error: 'Kamu sudah memiliki permintaan penghapusan akun yang sedang ditinjau.',
        });
        return;
      }

      const [created] = await db
        .insert(accountDeletionRequests)
        .values({
          userId: u.id,
          reason: parsed.data.reason,
          status: 'pending',
        })
        .returning();

      await writeAuditLog({
        actorId: u.id,
        action: 'account_deletion_requested',
        targetType: 'user',
        targetId: u.id,
        summary: `${u.name} mengajukan permintaan penghapusan akun.`,
      });

      res.status(201).json({
        request: created,
        message: 'Permintaan penghapusan akun sudah dicatat dan menunggu peninjauan tim pengelola SECOND LIFE.',
      });
    } catch (error) {
      console.error('Gagal mengajukan penghapusan akun:', error);
      res.status(500).json({ error: 'Belum bisa mengajukan permintaan penghapusan akun.' });
    }
  },
);

productionRouter.delete('/api/me/deletion-request', resolveUserContext, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const [pending] = await db
      .select()
      .from(accountDeletionRequests)
      .where(
        and(
          eq(accountDeletionRequests.userId, u.id),
          eq(accountDeletionRequests.status, 'pending'),
        ),
      )
      .limit(1);

    if (!pending) {
      res.status(404).json({ error: 'Tidak ada permintaan penghapusan akun yang aktif.' });
      return;
    }

    const [updated] = await db
      .update(accountDeletionRequests)
      .set({ status: 'cancelled', resolvedAt: new Date() })
      .where(eq(accountDeletionRequests.id, pending.id))
      .returning();

    res.json({ request: updated, message: 'Permintaan penghapusan akun berhasil dibatalkan.' });
  } catch (error) {
    console.error('Gagal membatalkan penghapusan akun:', error);
    res.status(500).json({ error: 'Belum bisa membatalkan permintaan.' });
  }
});

productionRouter.post('/api/me/revoke-sessions', resolveUserContext, async (req: AuthRequest, res: Response) => {
  const u = req.appUser!;
  try {
    await adminAuth.revokeRefreshTokens(u.uid);
    res.json({
      ok: true,
      revokedAllDevices: true,
      message: 'Sesi masuk di semua perangkat lain telah diminta untuk keluar. Silakan masuk kembali di perangkat ini jika diperlukan.',
    });
  } catch (err) {
    console.warn('Revoke refresh tokens belum tersedia:', err instanceof Error ? err.message : err);
    res.json({
      ok: true,
      revokedAllDevices: false,
      message:
        'Pencabutan sesi otomatis di perangkat lain belum dikonfigurasi pada server ini. Gunakan tombol Keluar untuk mengakhiri sesi di perangkat ini dan ganti kata sandi bila diperlukan.',
    });
  }
});

productionRouter.get('/api/users/:id/public', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const userId = Number(req.params['id']);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const [u] = await db
      .select({
        id: users.id,
        name: users.name,
        username: users.username,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        organization: users.organization,
        location: users.location,
        appPrefs: users.appPrefs,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.id, userId), eq(users.isDemo, false)))
      .limit(1);

    if (!u || !u.isActive) {
      res.status(404).json({ error: 'Profil pengguna tidak ditemukan.' });
      return;
    }

    const privacy = u.appPrefs?.profilePrivacy || 'public';
    if (privacy === 'private') {
      res.json({
        profile: {
          id: u.id,
          name: 'Pengguna SECOND LIFE',
          username: null,
          avatarUrl: '',
          bio: '',
          organization: '',
          location: u.location,
          privacy: 'private',
        },
      });
      return;
    }

    res.json({
      profile: {
        id: u.id,
        name: u.name,
        username: privacy === 'public' ? u.username : null,
        avatarUrl: u.avatarUrl,
        bio: privacy === 'public' ? u.bio : '',
        organization: u.organization,
        location: u.location,
        privacy,
        memberSince: u.createdAt,
      },
    });
  } catch (error) {
    console.error('Gagal memuat profil publik:', error);
    res.status(500).json({ error: 'Belum bisa memuat profil pengguna.' });
  }
});

// ========================
// CHAT INTERNAL ANTAR PENGGUNA
// ========================

const DELETED_MESSAGE_TEXT = 'Pesan ini telah dihapus';
const CONVERSATION_KEY_REGEX = /^u:(\d+)-(\d+)(?::m:(\d+))?$/;

function parseParticipantIdsFromKey(key: string): { low: number; high: number; materialId: number | null } | null {
  const m = key.match(CONVERSATION_KEY_REGEX);
  if (!m) return null;
  const low = Number(m[1]);
  const high = Number(m[2]);
  const materialId = m[3] ? Number(m[3]) : null;
  if (!Number.isInteger(low) || low <= 0 || !Number.isInteger(high) || high <= 0 || low >= high) {
    return null;
  }
  if (materialId !== null && (!Number.isInteger(materialId) || materialId <= 0)) {
    return null;
  }
  return { low, high, materialId };
}

productionRouter.get('/api/messages/conversations', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const rows = await db
      .select()
      .from(chatMessages)
      .where(
        or(
          and(eq(chatMessages.senderId, u.id), eq(chatMessages.deletedForSender, false)),
          and(eq(chatMessages.recipientId, u.id), eq(chatMessages.deletedForRecipient, false)),
        ),
      )
      .orderBy(desc(chatMessages.createdAt));

    const map = new Map<
      string,
      {
        conversationKey: string;
        otherUserId: number;
        materialId: number | null;
        lastMessage: string;
        lastMessageAt: string;
        lastSenderId: number;
        lastMessageDeleted: boolean;
        unreadCount: number;
      }
    >();

    for (const row of rows) {
      const otherUserId = row.senderId === u.id ? row.recipientId : row.senderId;
      const existing = map.get(row.conversationKey);
      const isDeleted = Boolean(row.deletedForEveryoneAt);
      const isUnread = row.recipientId === u.id && !row.isRead && !isDeleted;
      if (!existing) {
        map.set(row.conversationKey, {
          conversationKey: row.conversationKey,
          otherUserId,
          materialId: row.materialId,
          lastMessage: isDeleted ? DELETED_MESSAGE_TEXT : row.body,
          lastMessageAt: row.createdAt.toISOString(),
          lastSenderId: row.senderId,
          lastMessageDeleted: isDeleted,
          unreadCount: isUnread ? 1 : 0,
        });
      } else if (isUnread) {
        existing.unreadCount += 1;
      }
    }

    const convos = Array.from(map.values());
    const otherIds = Array.from(new Set(convos.map((c) => c.otherUserId)));
    const matIds = Array.from(new Set(convos.map((c) => c.materialId).filter((x): x is number => Boolean(x))));

    const otherUsers = otherIds.length
      ? await db
          .select({ id: users.id, name: users.name, organization: users.organization, location: users.location })
          .from(users)
          .where(inArray(users.id, otherIds))
      : [];
    const mats = matIds.length
      ? await db
          .select({ id: materials.id, name: materials.name, listingGroup: materials.listingGroup })
          .from(materials)
          .where(inArray(materials.id, matIds))
      : [];

    const uMap = new Map(otherUsers.map((x) => [x.id, x]));
    const mMap = new Map(mats.map((x) => [x.id, x]));

    res.json({
      conversations: convos.map((c) => ({
        ...c,
        otherUserName: uMap.get(c.otherUserId)?.name || 'Pengguna SECOND LIFE',
        otherUserOrg: uMap.get(c.otherUserId)?.organization || '',
        otherUserLocation: uMap.get(c.otherUserId)?.location || '',
        materialName: c.materialId ? mMap.get(c.materialId)?.name || '' : '',
        listingGroup: c.materialId ? mMap.get(c.materialId)?.listingGroup || 'ITEMS' : 'ITEMS',
      })),
    });
  } catch (error) {
    console.error('Gagal memuat percakapan:', error);
    res.status(500).json({ error: 'Belum bisa memuat daftar pesan.' });
  }
});

productionRouter.get('/api/messages/thread/:otherUserId', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const otherUserId = Number(req.params['otherUserId']);
    const materialIdRaw = req.query['materialId'];
    const hasMaterialId = materialIdRaw !== undefined && String(materialIdRaw).trim() !== '';
    const materialId = hasMaterialId ? Number(materialIdRaw) : null;

    if (!Number.isInteger(otherUserId) || otherUserId <= 0) {
      res.status(400).json({ error: 'Pengguna tujuan tidak valid.' });
      return;
    }
    if (otherUserId === u.id) {
      res.status(400).json({ error: 'Kamu tidak bisa membuka obrolan dengan diri sendiri.' });
      return;
    }
    if (hasMaterialId && (materialId === null || !Number.isInteger(materialId) || materialId <= 0)) {
      res.status(400).json({ error: 'ID barang tidak valid.' });
      return;
    }

    const key = buildConversationKey(u.id, otherUserId, materialId);

    // Tandai pesan masuk yang belum dihapus dari sisi penerima sebagai sudah dibaca
    const markedRead = await db
      .update(chatMessages)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(chatMessages.conversationKey, key),
          eq(chatMessages.senderId, otherUserId),
          eq(chatMessages.recipientId, u.id),
          eq(chatMessages.deletedForRecipient, false),
          eq(chatMessages.isRead, false),
        ),
      )
      .returning({ id: chatMessages.id });

    // Pastikan hanya pengirim dan penerima sah yang dapat membaca riwayat pesan,
    // dan sembunyikan pesan yang sudah dihapus dari sisi pengguna ini.
    const msgs = await db
      .select({
        id: chatMessages.id,
        conversationKey: chatMessages.conversationKey,
        materialId: chatMessages.materialId,
        senderId: chatMessages.senderId,
        recipientId: chatMessages.recipientId,
        body: chatMessages.body,
        isRead: chatMessages.isRead,
        readAt: chatMessages.readAt,
        deletedForEveryoneAt: chatMessages.deletedForEveryoneAt,
        createdAt: chatMessages.createdAt,
        canDeleteForEveryone: sql<boolean>`(${chatMessages.senderId} = ${u.id} AND ${chatMessages.deletedForEveryoneAt} IS NULL AND ${chatMessages.createdAt} >= NOW() - INTERVAL '24 hours')`,
      })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.conversationKey, key),
          or(
            and(
              eq(chatMessages.senderId, u.id),
              eq(chatMessages.recipientId, otherUserId),
              eq(chatMessages.deletedForSender, false),
            ),
            and(
              eq(chatMessages.senderId, otherUserId),
              eq(chatMessages.recipientId, u.id),
              eq(chatMessages.deletedForRecipient, false),
            ),
          ),
        ),
      )
      .orderBy(chatMessages.createdAt);

    const [otherUser] = await db
      .select({ id: users.id, name: users.name, organization: users.organization, location: users.location })
      .from(users)
      .where(eq(users.id, otherUserId))
      .limit(1);

    let materialInfo: { id: number; name: string; listingGroup: string } | null = null;
    if (materialId && Number.isInteger(materialId)) {
      const [m] = await db
        .select({ id: materials.id, name: materials.name, listingGroup: materials.listingGroup })
        .from(materials)
        .where(eq(materials.id, materialId))
        .limit(1);
      materialInfo = m ?? null;
    }

    res.json({
      conversationKey: key,
      otherUser: otherUser ?? null,
      material: materialInfo,
      messages: msgs,
      markedReadCount: markedRead.length,
    });
  } catch (error) {
    console.error('Gagal memuat riwayat pesan:', error);
    res.status(500).json({ error: 'Belum bisa memuat riwayat percakapan.' });
  }
});

productionRouter.post(
  '/api/messages',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  messageSpamLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const schema = z.object({
        recipientId: z.coerce.number().int().positive(),
        materialId: z.coerce.number().int().positive().nullable().optional(),
        body: z
          .string()
          .trim()
          .min(1, 'Tulis pesanmu dulu ya.')
          .max(1500, 'Pesan maksimal 1.500 karakter.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pesan tidak valid.' });
        return;
      }

      if (parsed.data.recipientId === u.id) {
        res.status(400).json({ error: 'Kamu tidak bisa mengirim pesan ke diri sendiri.' });
        return;
      }

      // Batasi spam per akun (maks 15 pesan dalam 60 detik terakhir)
      const oneMinuteAgo = new Date(Date.now() - 60_000);
      const [recentCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.senderId, u.id),
            sql`${chatMessages.createdAt} >= ${oneMinuteAgo}`,
          ),
        );
      if ((recentCount?.count ?? 0) >= 15) {
        res.status(429).json({
          error: 'Terlalu banyak pesan dalam 1 menit. Tunggu sebentar sebelum mengirim lagi ya.',
        });
        return;
      }

      const [recipient] = await db
        .select({ id: users.id, name: users.name, isActive: users.isActive })
        .from(users)
        .where(and(eq(users.id, parsed.data.recipientId), eq(users.isDemo, false)))
        .limit(1);
      if (!recipient || !recipient.isActive) {
        res.status(404).json({ error: 'Penerima pesan tidak ditemukan.' });
        return;
      }

      const matId = parsed.data.materialId ?? null;
      let matName = '';
      if (matId) {
        const [m] = await db
          .select({ name: materials.name })
          .from(materials)
          .where(eq(materials.id, matId))
          .limit(1);
        matName = m?.name || '';
      }

      const key = buildConversationKey(u.id, recipient.id, matId);

      const [saved] = await db
        .insert(chatMessages)
        .values({
          conversationKey: key,
          materialId: matId,
          senderId: u.id,
          recipientId: recipient.id,
          body: parsed.data.body,
          isRead: false,
        })
        .returning();

      await createNotification({
        userId: recipient.id,
        type: 'message',
        title: matName ? `Pesan baru tentang "${matName}"` : `Pesan baru dari ${u.name}`,
        description: parsed.data.body.slice(0, 120),
        targetTab: 'messages',
        relatedId: saved.id,
      });

      res.status(201).json({
        message: {
          ...saved,
          deletedForEveryoneAt: null,
          canDeleteForEveryone: true,
        },
        conversationKey: key,
      });
    } catch (error) {
      console.error('Gagal mengirim pesan:', error);
      res.status(500).json({ error: 'Pesan belum berhasil dikirim. Coba lagi sebentar ya.' });
    }
  },
);

productionRouter.delete(
  '/api/messages/conversations/:conversationKey',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const rawKey = String(req.params['conversationKey'] || '').trim();
      const parsedKey = parseParticipantIdsFromKey(rawKey);
      if (!parsedKey) {
        res.status(400).json({ error: 'Kunci percakapan tidak valid.' });
        return;
      }
      if (parsedKey.low !== u.id && parsedKey.high !== u.id) {
        res.status(403).json({ error: 'Kamu bukan peserta percakapan ini.' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const hiddenSent = await tx
          .update(chatMessages)
          .set({ deletedForSender: true })
          .where(
            and(
              eq(chatMessages.conversationKey, rawKey),
              eq(chatMessages.senderId, u.id),
              eq(chatMessages.deletedForSender, false),
            ),
          )
          .returning({ id: chatMessages.id });

        const hiddenReceived = await tx
          .update(chatMessages)
          .set({
            deletedForRecipient: true,
            isRead: true,
            readAt: sql`COALESCE(${chatMessages.readAt}, NOW())`,
          })
          .where(
            and(
              eq(chatMessages.conversationKey, rawKey),
              eq(chatMessages.recipientId, u.id),
              eq(chatMessages.deletedForRecipient, false),
            ),
          )
          .returning({ id: chatMessages.id });

        return hiddenSent.length + hiddenReceived.length;
      });

      res.json({
        ok: true,
        conversationKey: rawKey,
        hiddenCount: result,
        message: 'Percakapan dihapus dari daftar pesanmu.',
      });
    } catch (error) {
      console.error('Gagal menghapus percakapan:', error);
      res.status(500).json({ error: 'Belum bisa menghapus percakapan saat ini.' });
    }
  },
);

productionRouter.delete(
  '/api/messages/:id',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const messageId = Number(req.params['id']);
      if (!Number.isInteger(messageId) || messageId <= 0) {
        res.status(400).json({ error: 'ID pesan tidak valid.' });
        return;
      }

      const scopeSchema = z.enum(['for_me', 'for_everyone']);
      const rawScope = req.body?.scope ?? req.query['scope'];
      const parsedScope = scopeSchema.safeParse(rawScope);
      if (!parsedScope.success) {
        res.status(400).json({ error: 'Pilih mode hapus pesan yang valid (for_me atau for_everyone).' });
        return;
      }

      const [existing] = await db
        .select({
          id: chatMessages.id,
          conversationKey: chatMessages.conversationKey,
          senderId: chatMessages.senderId,
          recipientId: chatMessages.recipientId,
          deletedForEveryoneAt: chatMessages.deletedForEveryoneAt,
          deletedForSender: chatMessages.deletedForSender,
          deletedForRecipient: chatMessages.deletedForRecipient,
          createdAt: chatMessages.createdAt,
        })
        .from(chatMessages)
        .where(eq(chatMessages.id, messageId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Pesan tidak ditemukan.' });
        return;
      }

      const isSender = existing.senderId === u.id;
      const isRecipient = existing.recipientId === u.id;
      if (!isSender && !isRecipient) {
        res.status(403).json({ error: 'Kamu bukan peserta percakapan ini.' });
        return;
      }

      if (parsedScope.data === 'for_me') {
        if (isSender) {
          await db
            .update(chatMessages)
            .set({ deletedForSender: true })
            .where(and(eq(chatMessages.id, messageId), eq(chatMessages.senderId, u.id)));
        } else {
          await db
            .update(chatMessages)
            .set({
              deletedForRecipient: true,
              isRead: true,
              readAt: sql`COALESCE(${chatMessages.readAt}, NOW())`,
            })
            .where(and(eq(chatMessages.id, messageId), eq(chatMessages.recipientId, u.id)));
        }

        res.json({
          ok: true,
          scope: 'for_me',
          messageId,
          conversationKey: existing.conversationKey,
          message: 'Pesan dihapus dari tampilanmu.',
        });
        return;
      }

      // scope === 'for_everyone'
      if (!isSender) {
        res.status(403).json({ error: 'Hanya pengirim yang bisa menghapus pesan untuk semua.' });
        return;
      }
      if (existing.deletedForEveryoneAt) {
        res.status(409).json({ error: 'Pesan ini sudah dihapus untuk semua.' });
        return;
      }

      const [updated] = await db
        .update(chatMessages)
        .set({
          body: DELETED_MESSAGE_TEXT,
          deletedForEveryoneAt: sql`NOW()`,
          isRead: true,
          readAt: sql`COALESCE(${chatMessages.readAt}, NOW())`,
        })
        .where(
          and(
            eq(chatMessages.id, messageId),
            eq(chatMessages.senderId, u.id),
            isNull(chatMessages.deletedForEveryoneAt),
            sql`${chatMessages.createdAt} >= NOW() - INTERVAL '24 hours'`,
          ),
        )
        .returning({
          id: chatMessages.id,
          conversationKey: chatMessages.conversationKey,
          materialId: chatMessages.materialId,
          senderId: chatMessages.senderId,
          recipientId: chatMessages.recipientId,
          body: chatMessages.body,
          isRead: chatMessages.isRead,
          readAt: chatMessages.readAt,
          deletedForEveryoneAt: chatMessages.deletedForEveryoneAt,
          createdAt: chatMessages.createdAt,
        });

      if (!updated) {
        res.status(403).json({
          error: 'Batas waktu 24 jam sudah lewat. Pesan tidak bisa dihapus untuk semua.',
        });
        return;
      }

      // Bersihkan isi pesan pada pratinjau notifikasi penerima juga
      await db
        .update(notifications)
        .set({ description: DELETED_MESSAGE_TEXT })
        .where(
          and(
            eq(notifications.type, 'message'),
            eq(notifications.relatedId, messageId),
            eq(notifications.userId, existing.recipientId),
          ),
        );

      res.json({
        ok: true,
        scope: 'for_everyone',
        messageId,
        conversationKey: updated.conversationKey,
        message: {
          ...updated,
          canDeleteForEveryone: false,
        },
      });
    } catch (error) {
      console.error('Gagal menghapus pesan:', error);
      res.status(500).json({ error: 'Belum bisa menghapus pesan saat ini.' });
    }
  },
);

// ========================
// NOTIFIKASI NYATA DARI DATABASE
// ========================

productionRouter.get('/api/notifications/v2', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, u.id))
      .orderBy(desc(notifications.createdAt))
      .limit(40);

    const unreadCount = rows.filter((r) => !r.isRead).length;
    res.json({ notifications: rows, unreadCount });
  } catch (error) {
    console.error('Gagal memuat notifikasi:', error);
    res.status(500).json({ error: 'Belum bisa memuat notifikasi.' });
  }
});

productionRouter.patch('/api/notifications/:id/read', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID notifikasi tidak valid.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, u.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Gagal menandai notifikasi:', error);
    res.status(500).json({ error: 'Gagal memperbarui status notifikasi.' });
  }
});

productionRouter.post('/api/notifications/read-all', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, u.id), eq(notifications.isRead, false)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Gagal menandai semua notifikasi:', error);
    res.status(500).json({ error: 'Gagal menandai notifikasi sudah dibaca.' });
  }
});

// ========================
// LAPORAN PENGGUNA
// ========================

productionRouter.post(
  '/api/reports',
  resolveUserContext,
  requireVerifiedEmail,
  writeLimiter,
  async (req: AuthRequest, res: Response) => {
    try {
      const u = req.appUser!;
      const schema = z.object({
        targetType: z.enum(['listing', 'user']),
        targetId: z.coerce.number().int().positive(),
        reason: z.string().trim().min(3).max(160),
        details: z.string().trim().max(1000).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Pilih alasan laporan dulu ya.' });
        return;
      }

      const [saved] = await db
        .insert(reports)
        .values({
          reporterId: u.id,
          targetType: parsed.data.targetType,
          targetId: parsed.data.targetId,
          reason: parsed.data.reason,
          details: parsed.data.details,
          status: 'open',
        })
        .returning();

      await writeAuditLog({
        actorId: u.id,
        action: 'report_submitted',
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        summary: `Laporan baru (${parsed.data.targetType} #${parsed.data.targetId}): ${parsed.data.reason}`,
      });

      res.status(201).json({
        report: saved,
        message: 'Terima kasih, laporanmu sudah diterima dan akan ditinjau oleh tim pengelola SECOND LIFE.',
      });
    } catch (error) {
      console.error('Gagal mengirim laporan:', error);
      res.status(500).json({ error: 'Laporan belum berhasil dikirim. Coba lagi ya.' });
    }
  },
);
