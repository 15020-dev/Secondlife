import express, { type Request, type Response } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  materials,
  rescueProposals,
  serviceLocations,
  users,
} from '../db/schema.ts';
import { requireVerifiedEmail, resolveUserContext } from '../middleware/auth.ts';
import { getProvinceById } from '../shared/locationUtils.ts';
import {
  buildSmartDistanceInfo,
  estimateMaterialImpact,
  findSmartAlternatives,
  type AlternativeCandidate,
} from '../shared/intelligenceEngine.ts';
import { createRateLimiter } from './productionHelpers.ts';

export const intelligenceRouter = express.Router();
const intelLimiter = createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'intel' });

const alternativesSchema = z.object({
  excludeId: z.coerce.number().int().positive().optional(),
  listingGroup: z.enum(['ITEMS', 'FOOD', 'SERVICE']).optional(),
  category: z.string().trim().max(120).optional(),
  materialType: z.string().trim().max(120).optional(),
  color: z.string().trim().max(80).optional(),
  condition: z.string().trim().max(80).optional(),
  requiredQuantity: z.coerce.number().positive().max(100000).optional(),
  unit: z.string().trim().max(30).optional(),
  provinceId: z.string().trim().max(10).optional().nullable(),
  regencyId: z.string().trim().max(16).optional().nullable(),
});

const impactEstimateSchema = z.object({
  materialGroup: z.enum(['ITEMS', 'FOOD', 'SERVICE']).default('ITEMS'),
  materialType: z.string().trim().max(120).optional().default(''),
  quantity: z.coerce.number().positive('Jumlah harus lebih dari 0.').max(100000),
  unit: z.string().trim().min(1).max(30).default('kg'),
});

// 1. Smart Alternatives dari database nyata (tanpa data dummy, jujur bila kosong)
intelligenceRouter.post(
  '/api/public/intelligence/alternatives',
  resolveUserContext,
  requireVerifiedEmail,
  intelLimiter,
  async (req: Request, res: Response) => {
    try {
      const parsed = alternativesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Parameter pencarian alternatif belum valid.' });
        return;
      }
      const q = parsed.data;
      const rows = await db
        .select({
          id: materials.id,
          ownerId: materials.ownerId,
          ownerName: users.name,
          ownerOrg: users.organization,
          name: materials.name,
          category: materials.category,
          materialType: materials.materialType,
          listingGroup: materials.listingGroup,
          color: materials.color,
          condition: materials.condition,
          quantity: materials.quantity,
          unit: materials.unit,
          location: materials.location,
          provinceId: materials.provinceId,
          regencyId: materials.regencyId,
          imageUrl: materials.imageUrl,
          isFree: materials.isFree,
          priceAmount: materials.priceAmount,
          availabilityStatus: materials.availabilityStatus,
        })
        .from(materials)
        .innerJoin(users, eq(materials.ownerId, users.id))
        .where(
          and(
            eq(materials.isDemo, false),
            eq(materials.isDraft, false),
            eq(materials.availabilityStatus, 'available'),
            eq(users.isActive, true),
            eq(users.isDemo, false),
          ),
        )
        .orderBy(desc(materials.updatedAt))
        .limit(120);

      const candidates: AlternativeCandidate[] = rows.map((r) => ({
        ...r,
        ownerOrg: r.ownerOrg || '',
      }));

      const matches = findSmartAlternatives(
        {
          excludeId: q.excludeId,
          listingGroup: q.listingGroup,
          category: q.category,
          materialType: q.materialType,
          color: q.color,
          condition: q.condition,
          requiredQuantity: q.requiredQuantity,
          unit: q.unit,
          provinceId: q.provinceId,
          regencyId: q.regencyId,
        },
        candidates,
        6,
      );

      const originProv = getProvinceById(q.provinceId || undefined);
      const enriched = matches.map((m) => {
        const targetProv = getProvinceById(m.item.provinceId || undefined);
        const distance = buildSmartDistanceInfo({
          originLat: originProv?.latitude,
          originLng: originProv?.longitude,
          targetLat: targetProv?.latitude,
          targetLng: targetProv?.longitude,
          basis: originProv && targetProv ? 'admin_center' : 'unavailable',
        });
        return { ...m, distance };
      });

      res.json({
        alternatives: enriched,
        totalEvaluated: candidates.length,
        message:
          enriched.length > 0
            ? `Ditemukan ${enriched.length} alternatif relevan dari data ketersediaan nyata.`
            : 'Belum ditemukan alternatif yang layak dari stok tersedia saat ini. Coba perluas wilayah atau ubah spesifikasi material.',
      });
    } catch (error) {
      console.error('Gagal mencari smart alternatives:', error);
      res.status(500).json({ error: 'Belum bisa memuat alternatif material saat ini.' });
    }
  },
);

// 2. Material Impact Estimator (tegas memisahkan ESTIMASI POTENSI vs DAMPAK AKTUAL DB)
intelligenceRouter.post(
  '/api/public/intelligence/impact-estimate',
  resolveUserContext,
  requireVerifiedEmail,
  intelLimiter,
  async (req: Request, res: Response) => {
    try {
      const parsed = impactEstimateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Masukkan jumlah dan satuan yang valid.',
        });
        return;
      }

      const estimate = estimateMaterialImpact(parsed.data);

      const [actualRow] = await db
        .select({
          confirmedReuseCount: sql<number>`count(*) filter (where ${rescueProposals.status} in ('utilization_confirmed', 'completed'))::int`,
          receivedCount: sql<number>`count(*) filter (where ${rescueProposals.status} in ('received', 'utilization_confirmed', 'completed'))::int`,
        })
        .from(rescueProposals)
        .where(eq(rescueProposals.isDemo, false));

      res.json({
        estimate,
        actualPlatformContext: {
          confirmedReuseCount: actualRow?.confirmedReuseCount ?? 0,
          receivedCount: actualRow?.receivedCount ?? 0,
          note: 'Data dampak aktual berasal dari transaksi dengan konfirmasi pemanfaatan di database Second Life.',
        },
      });
    } catch (error) {
      console.error('Gagal menghitung impact estimator:', error);
      res.status(500).json({ error: 'Gagal menghitung estimasi dampak saat ini.' });
    }
  },
);

// 3. Daftar Supplier / Penyedia Sumber Daya Nyata (tanpa PII email/telepon privat)
intelligenceRouter.get(
  '/api/suppliers',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const provinceId = String(req.query.provinceId || '').trim();
      const regencyId = String(req.query.regencyId || '').trim();

      const rows = await db
        .select({
          id: users.id,
          name: users.name,
          organization: users.organization,
          avatarUrl: users.avatarUrl,
          bio: users.bio,
          role: users.role,
          location: users.location,
          provinceId: users.provinceId,
          regencyId: users.regencyId,
          emailVerified: users.emailVerified,
          listingCount: sql<number>`count(${materials.id}) filter (where ${materials.isDraft} = false and ${materials.isDemo} = false)::int`,
          availableCount: sql<number>`count(${materials.id}) filter (where ${materials.isDraft} = false and ${materials.isDemo} = false and ${materials.availabilityStatus} = 'available')::int`,
          lastUpdated: sql<string | null>`max(${materials.updatedAt})::text`,
        })
        .from(users)
        .leftJoin(materials, eq(materials.ownerId, users.id))
        .where(and(eq(users.isActive, true), eq(users.isDemo, false)))
        .groupBy(users.id)
        .orderBy(desc(sql`count(${materials.id})`));

      const filtered = rows
        .filter((r) => r.listingCount > 0 || r.role === 'owner' || r.role === 'both')
        .filter((r) => !provinceId || r.provinceId === provinceId)
        .filter((r) => !regencyId || r.regencyId === regencyId)
        .filter((r) => {
          if (!q) return true;
          return (
            r.name.toLowerCase().includes(q) ||
            (r.organization || '').toLowerCase().includes(q) ||
            (r.location || '').toLowerCase().includes(q)
          );
        })
        .slice(0, 60)
        .map((r) => ({
          id: r.id,
          name: r.name,
          organization: r.organization || '',
          avatarUrl: r.avatarUrl || '',
          bio: r.bio || '',
          role: r.role,
          location: r.location,
          provinceId: r.provinceId,
          regencyId: r.regencyId,
          isVerified: Boolean(r.emailVerified),
          listingCount: r.listingCount,
          availableCount: r.availableCount,
          lastUpdated: r.lastUpdated,
        }));

      res.json({ suppliers: filtered, total: filtered.length });
    } catch (error) {
      console.error('Gagal memuat daftar supplier:', error);
      res.status(500).json({ error: 'Belum bisa memuat daftar supplier saat ini.' });
    }
  },
);

// 4. Smart Supplier Profile Detail (data riil PostgreSQL, tanpa badge palsu / tanpa bocor PII)
intelligenceRouter.get(
  '/api/suppliers/:id',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID supplier tidak valid.' });
        return;
      }

      const [owner] = await db
        .select({
          id: users.id,
          name: users.name,
          organization: users.organization,
          avatarUrl: users.avatarUrl,
          bio: users.bio,
          role: users.role,
          location: users.location,
          provinceId: users.provinceId,
          regencyId: users.regencyId,
          districtId: users.districtId,
          emailVerified: users.emailVerified,
          isActive: users.isActive,
          isDemo: users.isDemo,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);

      if (!owner || !owner.isActive || owner.isDemo) {
        res.status(404).json({ error: 'Profil supplier tidak ditemukan.' });
        return;
      }

      const listings = await db
        .select({
          id: materials.id,
          ownerId: materials.ownerId,
          name: materials.name,
          category: materials.category,
          materialType: materials.materialType,
          listingGroup: materials.listingGroup,
          quantity: materials.quantity,
          unit: materials.unit,
          color: materials.color,
          condition: materials.condition,
          cleanliness: materials.cleanliness,
          qualityGrade: materials.qualityGrade,
          location: materials.location,
          provinceId: materials.provinceId,
          regencyId: materials.regencyId,
          districtId: materials.districtId,
          villageId: materials.villageId,
          imageUrl: materials.imageUrl,
          verificationStatus: materials.verificationStatus,
          availabilityStatus: materials.availabilityStatus,
          description: materials.description,
          itemStatus: materials.itemStatus,
          isFree: materials.isFree,
          priceAmount: materials.priceAmount,
          distanceLabel: materials.distanceLabel,
          pickupMethod: materials.pickupMethod,
          handlingRule: materials.handlingRule,
          isDraft: materials.isDraft,
          publishedAt: materials.publishedAt,
          isDemo: materials.isDemo,
          createdAt: materials.createdAt,
          updatedAt: materials.updatedAt,
        })
        .from(materials)
        .where(
          and(
            eq(materials.ownerId, id),
            eq(materials.isDemo, false),
            eq(materials.isDraft, false),
          ),
        )
        .orderBy(desc(materials.updatedAt))
        .limit(60);

      // Cek apakah supplier juga terdaftar sebagai mitra fasilitas terverifikasi
      const partnerRecords = await db
        .select({
          id: serviceLocations.id,
          name: serviceLocations.name,
          serviceType: serviceLocations.serviceType,
          verificationStatus: serviceLocations.verificationStatus,
        })
        .from(serviceLocations)
        .where(
          and(
            eq(serviceLocations.submittedByUserId, id),
            eq(serviceLocations.verificationStatus, 'verified'),
            eq(serviceLocations.isActive, true),
          ),
        )
        .limit(5);

      const categorySet = Array.from(new Set(listings.map((l) => l.listingGroup)));
      const availableListingsCount = listings.filter(
        (l) => l.availabilityStatus === 'available' && l.quantity > 0,
      ).length;
      const lastStockUpdate = listings[0]?.updatedAt
        ? new Date(listings[0].updatedAt).toISOString()
        : null;

      res.json({
        supplier: {
          id: owner.id,
          name: owner.name,
          organization: owner.organization || '',
          avatarUrl: owner.avatarUrl || '',
          bio: owner.bio || '',
          role: owner.role,
          location: owner.location,
          provinceId: owner.provinceId,
          regencyId: owner.regencyId,
          districtId: owner.districtId,
          // Status verifikasi jujur: verified hanya jika mitra terverifikasi admin atau email terverifikasi
          isPartnerVerified: partnerRecords.length > 0,
          isEmailVerified: Boolean(owner.emailVerified),
          joinedAt: owner.createdAt.toISOString(),
          lastStockUpdate,
          categories: categorySet,
          totalPublishedListings: listings.length,
          availableListingsCount,
          verifiedServices: partnerRecords,
        },
        listings: listings.map((l) => ({
          ...l,
          ownerName: owner.name,
          ownerOrg: owner.organization || '',
          createdAt: l.createdAt.toISOString(),
          updatedAt: l.updatedAt.toISOString(),
          publishedAt: l.publishedAt ? l.publishedAt.toISOString() : null,
        })),
      });
    } catch (error) {
      console.error('Gagal memuat profil supplier:', error);
      res.status(500).json({ error: 'Belum bisa memuat profil supplier saat ini.' });
    }
  },
);
