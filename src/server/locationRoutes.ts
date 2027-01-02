import express, { type Request, type Response } from 'express';
import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  districts,
  itemRequests,
  locationCoordinates,
  materialRequests,
  materials,
  provinces,
  regencies,
  rescueProposals,
  serviceLocations,
  users,
  villages,
} from '../db/schema.ts';
import { cleanRegionName, haversineDistanceKm } from '../shared/locationUtils.ts';
import { formatLocationLabel } from '../shared/constants.ts';
import {
  deleteUserLocationRecord,
  getDistrictsByRegencyCached,
  getLocationSystemStatus,
  getOfficialRegionSummary,
  getRegenciesByProvinceCached,
  getRegionDirectoryCache,
  getUserPrivateCoordinates,
  getVillagesByDistrictCached,
  resolveAndValidateHierarchy,
  reverseGeocodeCoordinates,
  searchAdministrativeRegions,
} from './locationService.ts';

type ResolveAuthFn = (req: Request) => Promise<{
  id: number;
  isAdmin: boolean;
  name: string;
} | null>;

const serviceSubmitSchema = z.object({
  name: z.string().trim().min(3).max(120),
  serviceType: z.enum([
    'bank_sampah',
    'pusat_daur_ulang',
    'pengelola_sampah',
    'penjahit',
    'pengrajin_pengolah',
    'jasa_perbaikan',
    'jasa_upcycling',
    'pengangkutan_material',
    'fasilitas_pengolahan',
  ]),
  description: z.string().trim().max(600).optional().default(''),
  acceptedMaterials: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
  provinceId: z.string().trim().min(2).max(2),
  regencyId: z.string().trim().min(4).max(10),
  districtId: z.string().trim().optional().nullable(),
  villageId: z.string().trim().optional().nullable(),
  publicAddress: z.string().trim().min(5).max(260),
  contactInfo: z.string().trim().max(120).optional().default(''),
  operatingHours: z.string().trim().max(120).optional().default(''),
  photoUrl: z
    .string()
    .trim()
    .max(3_200_000)
    .optional()
    .default('')
    .refine(
      (val) =>
        !val ||
        /^https?:\/\//i.test(val) ||
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(val),
      { message: 'Foto harus berupa tautan http/https atau gambar JPG/PNG/WebP.' },
    ),
  sourceNote: z.string().trim().max(260).optional().default(''),
  latitude: z.number().finite().min(-11).max(7).optional().nullable(),
  longitude: z.number().finite().min(95).max(142).optional().nullable(),
});

const coordsSchema = z.object({
  latitude: z.number().finite().min(-11).max(7),
  longitude: z.number().finite().min(95).max(142),
  accuracyMeters: z.number().finite().min(0).max(100000).optional().nullable(),
  consentGranted: z.literal(true),
});

const reverseGeocodeSchema = z.object({
  latitude: z.number().finite().min(-11).max(7),
  longitude: z.number().finite().min(95).max(142),
});

const reverseGeocodeHits = new Map<string, { count: number; resetAt: number }>();

function checkReverseGeocodeRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = reverseGeocodeHits.get(ip);
  if (!entry || entry.resetAt <= now) {
    reverseGeocodeHits.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

export function createLocationRouter(resolveAuthUser: ResolveAuthFn) {
  const router = express.Router();

  // 0. Read-only health/count diagnostics for Indonesian region database vs official dataset
  router.get('/locations/status', async (_req: Request, res: Response) => {
    try {
      const status = await getLocationSystemStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.json(status);
    } catch (err) {
      console.error('[locations/status] error:', err);
      res.status(500).json({ error: 'Gagal memeriksa status dataset wilayah Indonesia.' });
    }
  });

  // 1. All 38 provinces with live administrative & real marketplace distribution stats (DB first, official dataset fallback)
  router.get('/locations/provinces', async (_req: Request, res: Response) => {
    try {
      const dbBundle = await Promise.all([
        db.select().from(provinces).orderBy(asc(provinces.id)),
        db
          .select({ provinceId: regencies.provinceId, count: sql<number>`count(*)::int` })
          .from(regencies)
          .groupBy(regencies.provinceId),
        db
          .select({ provinceId: districts.provinceId, count: sql<number>`count(*)::int` })
          .from(districts)
          .groupBy(districts.provinceId),
        db
          .select({ provinceId: villages.provinceId, count: sql<number>`count(*)::int` })
          .from(villages)
          .groupBy(villages.provinceId),
        db
          .select({ provinceId: materials.provinceId, count: sql<number>`count(*)::int` })
          .from(materials)
          .where(
            and(
              eq(materials.isDemo, false),
              eq(materials.isDraft, false),
              eq(materials.availabilityStatus, 'available'),
            ),
          )
          .groupBy(materials.provinceId),
        db
          .select({ provinceId: materialRequests.provinceId, count: sql<number>`count(*)::int` })
          .from(materialRequests)
          .where(
            and(
              eq(materialRequests.isDemo, false),
              inArray(materialRequests.status, ['open', 'matched', 'pending_approval']),
            ),
          )
          .groupBy(materialRequests.provinceId),
        db
          .select({ provinceId: serviceLocations.provinceId, count: sql<number>`count(*)::int` })
          .from(serviceLocations)
          .where(
            and(
              eq(serviceLocations.verificationStatus, 'verified'),
              eq(serviceLocations.isActive, true),
            ),
          )
          .groupBy(serviceLocations.provinceId),
        db
          .select({ provinceId: materials.provinceId, regencyId: materials.regencyId })
          .from(materials)
          .where(
            and(
              eq(materials.isDemo, false),
              eq(materials.isDraft, false),
              eq(materials.availabilityStatus, 'available'),
            ),
          ),
        db
          .select({ provinceId: materialRequests.provinceId, regencyId: materialRequests.regencyId })
          .from(materialRequests)
          .where(
            and(
              eq(materialRequests.isDemo, false),
              inArray(materialRequests.status, ['open', 'matched', 'pending_approval']),
            ),
          ),
        db
          .select({ provinceId: serviceLocations.provinceId, regencyId: serviceLocations.regencyId })
          .from(serviceLocations)
          .where(
            and(
              eq(serviceLocations.verificationStatus, 'verified'),
              eq(serviceLocations.isActive, true),
            ),
          ),
        db
          .select({
            provinceId: materialRequests.provinceId,
            successfulMatches: sql<number>`count(*) filter (where ${rescueProposals.status} != 'rejected')::int`,
            confirmedReuse: sql<number>`count(*) filter (where ${rescueProposals.status} in ('utilization_confirmed', 'completed'))::int`,
          })
          .from(rescueProposals)
          .innerJoin(materialRequests, eq(rescueProposals.requestId, materialRequests.id))
          .where(and(eq(rescueProposals.isDemo, false), eq(materialRequests.isDemo, false)))
          .groupBy(materialRequests.provinceId),
      ]).catch((dbErr) => {
        console.warn('[locations/provinces] DB query gagal; mencoba fallback resmi Kepmendagri.', dbErr);
        return null;
      });

      const fallbackSummary = getOfficialRegionSummary();
      if (!dbBundle || dbBundle[0].length === 0) {
        if (fallbackSummary && fallbackSummary.provinces.length > 0) {
          const fallbackProvinces = fallbackSummary.provinces.map((p) => ({
            id: p.id,
            name: cleanRegionName(p.name),
            slug: p.slug,
            capital: p.capital,
            latitude: p.latitude,
            longitude: p.longitude,
            timezoneOffset: null,
            regencyCount: fallbackSummary.regencyCountByProvince.get(p.id) ?? 0,
            districtCount: fallbackSummary.districtCountByProvince.get(p.id) ?? 0,
            villageCount: fallbackSummary.villageCountByProvince.get(p.id) ?? 0,
            availableMaterialCount: 0,
            openNeedCount: 0,
            verifiedServiceCount: 0,
            activeRegionCount: 0,
            successfulMatchesCount: 0,
            confirmedReuseCount: 0,
            activityStatus: 'Belum ada aktivitas',
          }));
          res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
          return res.json({
            source: fallbackSummary.source,
            extractedAt: fallbackSummary.extractedAt,
            meta: { total: fallbackProvinces.length, source: 'kepmendagri_file' },
            summary: {
              availableMaterials: 0,
              openMaterialRequests: 0,
              verifiedFacilities: 0,
              activeRegions: 0,
              successfulMatches: 0,
              confirmedReuse: 0,
            },
            provinces: fallbackProvinces,
          });
        }
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({
          error: 'Dataset provinsi Indonesia belum tersedia di server.',
          provinces: [],
        });
      }

      const [
        provRows,
        regCounts,
        distCounts,
        villCounts,
        matCounts,
        reqCounts,
        svcCounts,
        activeMatRegs,
        activeReqRegs,
        activeSvcRegs,
        proposalProvStats,
      ] = dbBundle;

      const toMap = (rows: Array<{ provinceId: string | null; count: number }>) =>
        new Map(rows.filter((r) => r.provinceId).map((r) => [r.provinceId!, r.count]));
      const rMap = toMap(regCounts);
      const dMap = toMap(distCounts);
      const vMap = toMap(villCounts);
      const mMap = toMap(matCounts);
      const qMap = toMap(reqCounts);
      const sMap = toMap(svcCounts);

      const activeRegionsByProv = new Map<string, Set<string>>();
      const addActiveReg = (provinceId: string | null, regencyId: string | null) => {
        if (!provinceId || !regencyId) return;
        if (!activeRegionsByProv.has(provinceId)) {
          activeRegionsByProv.set(provinceId, new Set());
        }
        activeRegionsByProv.get(provinceId)!.add(regencyId);
      };
      for (const r of activeMatRegs) addActiveReg(r.provinceId, r.regencyId);
      for (const r of activeReqRegs) addActiveReg(r.provinceId, r.regencyId);
      for (const r of activeSvcRegs) addActiveReg(r.provinceId, r.regencyId);

      const matchMap = new Map<string, number>();
      const reuseMap = new Map<string, number>();
      for (const p of proposalProvStats) {
        if (!p.provinceId) continue;
        matchMap.set(p.provinceId, p.successfulMatches ?? 0);
        reuseMap.set(p.provinceId, p.confirmedReuse ?? 0);
      }

      const enrichedProvinces = provRows.map((p) => {
        const availableMaterialCount = mMap.get(p.id) ?? 0;
        const openNeedCount = qMap.get(p.id) ?? 0;
        const verifiedServiceCount = sMap.get(p.id) ?? 0;
        const successfulMatchesCount = matchMap.get(p.id) ?? 0;
        const confirmedReuseCount = reuseMap.get(p.id) ?? 0;
        const activeRegionCount = activeRegionsByProv.get(p.id)?.size ?? 0;
        const totalActivity =
          availableMaterialCount +
          openNeedCount +
          verifiedServiceCount +
          successfulMatchesCount +
          confirmedReuseCount;

        return {
          id: p.id,
          name: cleanRegionName(p.name),
          slug: p.slug,
          capital: p.capital,
          latitude: p.latitude,
          longitude: p.longitude,
          timezoneOffset: p.timezoneOffset,
          regencyCount: rMap.get(p.id) ?? fallbackSummary?.regencyCountByProvince.get(p.id) ?? 0,
          districtCount: dMap.get(p.id) ?? fallbackSummary?.districtCountByProvince.get(p.id) ?? 0,
          villageCount: vMap.get(p.id) ?? fallbackSummary?.villageCountByProvince.get(p.id) ?? 0,
          availableMaterialCount,
          openNeedCount,
          verifiedServiceCount,
          activeRegionCount,
          successfulMatchesCount,
          confirmedReuseCount,
          activityStatus: totalActivity > 0 ? 'Aktif' : 'Belum ada aktivitas',
        };
      });

      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.json({
        source: provRows[0]?.source || fallbackSummary?.source || 'Kepmendagri No 300.2.2-2138 Tahun 2025',
        extractedAt: fallbackSummary?.extractedAt ?? null,
        meta: { total: enrichedProvinces.length, source: 'database' },
        summary: {
          availableMaterials: enrichedProvinces.reduce((s, p) => s + p.availableMaterialCount, 0),
          openMaterialRequests: enrichedProvinces.reduce((s, p) => s + p.openNeedCount, 0),
          verifiedFacilities: enrichedProvinces.reduce((s, p) => s + p.verifiedServiceCount, 0),
          activeRegions: enrichedProvinces.reduce((s, p) => s + p.activeRegionCount, 0),
          successfulMatches: enrichedProvinces.reduce((s, p) => s + p.successfulMatchesCount, 0),
          confirmedReuse: enrichedProvinces.reduce((s, p) => s + p.confirmedReuseCount, 0),
        },
        provinces: enrichedProvinces,
      });
    } catch (err) {
      console.error('[locations/provinces] error:', err);
      res.status(500).json({ error: 'Gagal memuat daftar provinsi Indonesia.' });
    }
  });

  // 2. Regencies / Cities by provinceId
  router.get('/locations/regencies', async (req: Request, res: Response) => {
    try {
      const provinceId = typeof req.query.provinceId === 'string' ? req.query.provinceId.trim() : '';
      const { regencies: rows, source } = await getRegenciesByProvinceCached(provinceId);
      if (rows.length === 0) {
        res.setHeader('Cache-Control', 'no-store');
      } else if (source === 'kepmendagri_file') {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      }
      res.json({
        meta: { total: rows.length, source },
        regencies: rows.map((r) => ({
          id: r.id,
          provinceId: r.provinceId,
          name: cleanRegionName(r.name),
          type: r.type,
          capital: r.capital,
          latitude: r.latitude,
          longitude: r.longitude,
        })),
      });
    } catch (err) {
      console.error('[locations/regencies] error:', err);
      res.status(500).json({ error: 'Gagal memuat daftar kabupaten/kota.' });
    }
  });

  // 3. Districts by regencyId
  router.get('/locations/districts', async (req: Request, res: Response) => {
    try {
      const regencyId = typeof req.query.regencyId === 'string' ? req.query.regencyId.trim() : '';
      if (!regencyId) {
        return res.status(400).json({ error: 'Parameter regencyId wajib diisi.' });
      }
      const { districts: rows, source } = await getDistrictsByRegencyCached(regencyId);
      if (rows.length === 0) {
        res.setHeader('Cache-Control', 'no-store');
      } else if (source === 'kepmendagri_file') {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      }
      res.json({
        meta: { total: rows.length, source },
        districts: rows.map((d) => ({
          id: d.id,
          regencyId: d.regencyId,
          provinceId: d.provinceId,
          name: cleanRegionName(d.name),
        })),
      });
    } catch (err) {
      console.error('[locations/districts] error:', err);
      res.status(500).json({ error: 'Gagal memuat daftar kecamatan.' });
    }
  });

  // 4. Villages by districtId
  router.get('/locations/villages', async (req: Request, res: Response) => {
    try {
      const districtId = typeof req.query.districtId === 'string' ? req.query.districtId.trim() : '';
      if (!districtId) {
        return res.status(400).json({ error: 'Parameter districtId wajib diisi.' });
      }
      const { villages: rows, source } = await getVillagesByDistrictCached(districtId);
      if (rows.length === 0) {
        res.setHeader('Cache-Control', 'no-store');
      } else if (source === 'kepmendagri_file') {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      }
      res.json({
        meta: { total: rows.length, source },
        villages: rows.map((v) => ({
          id: v.id,
          districtId: v.districtId,
          regencyId: v.regencyId,
          provinceId: v.provinceId,
          name: cleanRegionName(v.name),
        })),
      });
    } catch (err) {
      console.error('[locations/villages] error:', err);
      res.status(500).json({ error: 'Gagal memuat daftar desa/kelurahan.' });
    }
  });

  // 5. Autocomplete search across all 4 levels of Pulau Kalimantan
  router.get('/locations/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const level = typeof req.query.level === 'string' ? req.query.level.trim() : 'all';
      const provinceId = typeof req.query.provinceId === 'string' ? req.query.provinceId.trim() : undefined;
      const regencyId = typeof req.query.regencyId === 'string' ? req.query.regencyId.trim() : undefined;
      const limit = Number(req.query.limit) || 20;

      const results = await searchAdministrativeRegions({
        q,
        level,
        provinceId: provinceId || undefined,
        regencyId: regencyId || undefined,
        limit,
      });
      res.json({ results });
    } catch (err) {
      console.error('[locations/search] error:', err);
      res.status(500).json({ error: 'Gagal mencari lokasi Indonesia.' });
    }
  });

  // 6. Privacy-safe map markers across Pulau Kalimantan
  // NEVER exposes personal home addresses, user emails, phones, or exact private coordinates!
  router.get('/locations/map-markers', async (req: Request, res: Response) => {
    try {
      const provinceId = typeof req.query.provinceId === 'string' ? req.query.provinceId.trim() : '';
      const regencyId = typeof req.query.regencyId === 'string' ? req.query.regencyId.trim() : '';
      const districtId = typeof req.query.districtId === 'string' ? req.query.districtId.trim() : '';
      const listingGroup = typeof req.query.listingGroup === 'string' ? req.query.listingGroup.trim().toUpperCase() : '';
      const materialType = typeof req.query.materialType === 'string' ? req.query.materialType.trim().toLowerCase() : '';
      const userLat = req.query.lat !== undefined ? Number(req.query.lat) : NaN;
      const userLng = req.query.lng !== undefined ? Number(req.query.lng) : NaN;
      const hasOrigin = Number.isFinite(userLat) && Number.isFinite(userLng);

      const cache = await getRegionDirectoryCache();
      const provMap = new Map(cache.provinces.map((p) => [p.id, p]));
      const regMap = new Map(cache.regencies.map((r) => [r.id, r]));

      // Available materials (public, non-draft, non-demo), grouped coarsely by regency capital centroid
      const matConds = [
        eq(materials.isDemo, false),
        eq(materials.isDraft, false),
        eq(materials.availabilityStatus, 'available'),
      ];
      if (provinceId) matConds.push(eq(materials.provinceId, provinceId));
      if (regencyId) matConds.push(eq(materials.regencyId, regencyId));
      if (districtId) matConds.push(eq(materials.districtId, districtId));
      if (['ITEMS', 'FOOD', 'SERVICE'].includes(listingGroup)) {
        matConds.push(eq(materials.listingGroup, listingGroup));
      }
      if (materialType && materialType !== 'all' && materialType !== 'semua') {
        matConds.push(
          or(
            ilike(materials.materialType, `%${materialType}%`),
            ilike(materials.category, `%${materialType}%`),
            ilike(materials.name, `%${materialType}%`),
          )!,
        );
      }

      const matRows = await db
        .select({
          id: materials.id,
          name: materials.name,
          listingGroup: materials.listingGroup,
          category: materials.category,
          materialType: materials.materialType,
          quantity: materials.quantity,
          unit: materials.unit,
          condition: materials.condition,
          isFree: materials.isFree,
          provinceId: materials.provinceId,
          regencyId: materials.regencyId,
          districtId: materials.districtId,
          location: materials.location,
        })
        .from(materials)
        .where(and(...matConds));

      // Open material requests (public aggregated needs — non-demo, no personal contact info)
      const reqConds = [
        eq(materialRequests.isDemo, false),
        inArray(materialRequests.status, ['open', 'matched', 'pending_approval']),
      ];
      if (provinceId) reqConds.push(eq(materialRequests.provinceId, provinceId));
      if (regencyId) reqConds.push(eq(materialRequests.regencyId, regencyId));
      if (districtId) reqConds.push(eq(materialRequests.districtId, districtId));
      if (materialType && materialType !== 'all' && materialType !== 'semua') {
        reqConds.push(
          or(
            ilike(materialRequests.materialType, `%${materialType}%`),
            ilike(materialRequests.category, `%${materialType}%`),
            ilike(materialRequests.requiredMaterial, `%${materialType}%`),
          )!,
        );
      }
      const reqRows = await db
        .select({
          id: materialRequests.id,
          requiredMaterial: materialRequests.requiredMaterial,
          category: materialRequests.category,
          requiredQuantity: materialRequests.requiredQuantity,
          unit: materialRequests.unit,
          provinceId: materialRequests.provinceId,
          regencyId: materialRequests.regencyId,
          locationPreference: materialRequests.locationPreference,
        })
        .from(materialRequests)
        .where(and(...reqConds));

      // Verified public processing/recycling facilities
      const svcConds = [
        eq(serviceLocations.verificationStatus, 'verified'),
        eq(serviceLocations.isActive, true),
      ];
      if (provinceId) svcConds.push(eq(serviceLocations.provinceId, provinceId));
      if (regencyId) svcConds.push(eq(serviceLocations.regencyId, regencyId));
      if (districtId) svcConds.push(eq(serviceLocations.districtId, districtId));
      const svcRowsRaw = await db.select().from(serviceLocations).where(and(...svcConds));
      const svcRows =
        materialType && materialType !== 'all' && materialType !== 'semua'
          ? svcRowsRaw.filter((s) =>
              s.acceptedMaterials.some((m) => m.toLowerCase().includes(materialType)),
            )
          : svcRowsRaw;

      // Group materials & needs by regency centroid (privacy-safe)
      const clusterMap = new Map<
        string,
        {
          id: string;
          kind: 'area_cluster';
          provinceId: string;
          provinceName: string;
          regencyId: string;
          regencyName: string;
          latitude: number;
          longitude: number;
          materialCount: number;
          needCount: number;
          ownerCount: number;
          sampleMaterials: Array<{ id: number; name: string; listingGroup: string; category: string; quantity: number; unit: string; isFree: boolean; materialType?: string }>;
          sampleNeeds: Array<{ id: number; requiredMaterial: string; requiredQuantity: number; unit: string }>;
          distanceKm: number | null;
          privacyNote: string;
        }
      >();

      const ensureCluster = (rId: string | null, fallbackLoc?: string) => {
        let reg = rId ? regMap.get(rId) : undefined;
        if (!reg && fallbackLoc) {
          const clean = fallbackLoc.toLowerCase().replace(/^(kota|kabupaten|kab\.)\s+/i, '').trim();
          reg = cache.regencies.find(
            (r) =>
              r.name.toLowerCase() === fallbackLoc.toLowerCase() ||
              r.name.toLowerCase().replace(/^(kota|kabupaten)\s+/i, '').trim() === clean ||
              (r.capital && r.capital.toLowerCase() === clean),
          );
        }
        if (!reg || reg.latitude === null || reg.longitude === null) return null;
        if (!clusterMap.has(reg.id)) {
          const prov = provMap.get(reg.provinceId);
          clusterMap.set(reg.id, {
            id: `regency:${reg.id}`,
            kind: 'area_cluster',
            provinceId: reg.provinceId,
            provinceName: prov?.name || '',
            regencyId: reg.id,
            regencyName: reg.name,
            latitude: reg.latitude,
            longitude: reg.longitude,
            materialCount: 0,
            needCount: 0,
            ownerCount: 0,
            sampleMaterials: [],
            sampleNeeds: [],
            distanceKm: hasOrigin
              ? haversineDistanceKm(userLat, userLng, reg.latitude, reg.longitude)
              : null,
            privacyNote: 'Titik menampilkan pusat kota/kabupaten umum, bukan alamat pribadi.',
          });
        }
        return clusterMap.get(reg.id)!;
      };

      const ownerSetsByRegency = new Map<string, Set<string>>();
      for (const m of matRows) {
        const c = ensureCluster(m.regencyId, m.location);
        if (!c) continue;
        c.materialCount++;
        const ownerKey = `${m.id}`;
        if (!ownerSetsByRegency.has(c.regencyId)) ownerSetsByRegency.set(c.regencyId, new Set());
        ownerSetsByRegency.get(c.regencyId)!.add(ownerKey);
        c.ownerCount = ownerSetsByRegency.get(c.regencyId)!.size;
        if (c.sampleMaterials.length < 5) {
          c.sampleMaterials.push({
            id: m.id,
            name: m.name,
            listingGroup: m.listingGroup,
            category: m.category,
            materialType: m.materialType,
            quantity: m.quantity,
            unit: m.unit,
            isFree: m.isFree,
          });
        }
      }

      for (const r of reqRows) {
        const c = ensureCluster(r.regencyId, r.locationPreference);
        if (!c) continue;
        c.needCount++;
        if (c.sampleNeeds.length < 4) {
          c.sampleNeeds.push({
            id: r.id,
            requiredMaterial: r.requiredMaterial,
            requiredQuantity: r.requiredQuantity,
            unit: r.unit,
          });
        }
      }

      const serviceMarkers = svcRows
        .map((s) => {
          const reg = regMap.get(s.regencyId);
          const prov = provMap.get(s.provinceId);
          const lat = s.latitude ?? reg?.latitude ?? null;
          const lng = s.longitude ?? reg?.longitude ?? null;
          if (lat === null || lng === null) return null;
          return {
            id: `service:${s.id}`,
            serviceId: s.id,
            kind: 'service' as const,
            name: s.name,
            serviceType: s.serviceType,
            publicAddress: s.publicAddress,
            operatingHours: s.operatingHours,
            photoUrl: s.photoUrl || '',
            acceptedMaterials: s.acceptedMaterials,
            sourceNote: s.sourceNote || '',
            contactInfo: s.contactInfo || '',
            provinceId: s.provinceId,
            provinceName: prov?.name || '',
            regencyId: s.regencyId,
            regencyName: reg?.name || '',
            latitude: lat,
            longitude: lng,
            distanceKm: hasOrigin ? haversineDistanceKm(userLat, userLng, lat, lng) : null,
            coordinatePrecision: s.latitude !== null ? 'public_facility' : 'regency_center',
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      res.json({
        clusters: Array.from(clusterMap.values()),
        services: serviceMarkers,
        privacyPolicy:
          'Peta publik hanya menampilkan sebaran tingkat kota/kabupaten dan lokasi fasilitas publik yang terverifikasi. Alamat rumah atau koordinat pribadi pengguna tidak pernah ditampilkan.',
      });
    } catch (err) {
      console.error('[locations/map-markers] error:', err);
      res.status(500).json({ error: 'Gagal memuat titik peta Indonesia.' });
    }
  });

  // 7. Optional user device geolocation (explicit consent required, stored privately)
  router.get('/locations/my-coordinates', async (req: Request, res: Response) => {
    try {
      const authUser = await resolveAuthUser(req);
      if (!authUser) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      const coords = await getUserPrivateCoordinates(authUser.id);
      res.json({ hasCoordinates: Boolean(coords), coordinates: coords });
    } catch (err) {
      console.error('[locations/my-coordinates GET] error:', err);
      res.status(500).json({ error: 'Gagal memuat koordinat tersimpan.' });
    }
  });

  router.post('/locations/my-coordinates', async (req: Request, res: Response) => {
    try {
      const authUser = await resolveAuthUser(req);
      if (!authUser) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      const parsed = coordsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Koordinat tidak valid atau persetujuan lokasi belum diberikan.',
        });
      }
      await db
        .insert(locationCoordinates)
        .values({
          entityType: 'user',
          entityId: String(authUser.id),
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
          accuracyMeters: parsed.data.accuracyMeters ?? null,
          precisionLevel: 'exact_private',
          isPublic: false, // STRICTLY private
          consentGranted: true,
          source: 'user_geolocation',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [locationCoordinates.entityType, locationCoordinates.entityId],
          set: {
            latitude: parsed.data.latitude,
            longitude: parsed.data.longitude,
            accuracyMeters: parsed.data.accuracyMeters ?? null,
            precisionLevel: 'exact_private',
            isPublic: false,
            consentGranted: true,
            source: 'user_geolocation',
            updatedAt: new Date(),
          },
        });
      res.json({ saved: true, isPublic: false });
    } catch (err) {
      console.error('[locations/my-coordinates POST] error:', err);
      res.status(500).json({ error: 'Gagal menyimpan koordinat lokasi.' });
    }
  });

  router.delete('/locations/my-coordinates', async (req: Request, res: Response) => {
    try {
      const authUser = await resolveAuthUser(req);
      if (!authUser) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      await db
        .delete(locationCoordinates)
        .where(
          and(
            eq(locationCoordinates.entityType, 'user'),
            eq(locationCoordinates.entityId, String(authUser.id)),
          ),
        );
      res.json({ deleted: true });
    } catch (err) {
      console.error('[locations/my-coordinates DELETE] error:', err);
      res.status(500).json({ error: 'Gagal menghapus koordinat lokasi.' });
    }
  });

  // 7b. Stateless reverse geocoding: coordinates -> province/regency/district only (no DB write, no history, no raw coords returned)
  router.post('/locations/reverse-geocode', async (req: Request, res: Response) => {
    try {
      const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
      if (!checkReverseGeocodeRateLimit(ip)) {
        return res.status(429).json({
          error: 'Terlalu banyak permintaan deteksi lokasi. Tunggu sebentar atau pilih manual.',
        });
      }
      const parsed = reverseGeocodeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Koordinat berada di luar wilayah Indonesia atau tidak valid. Silakan pilih manual.',
        });
      }
      const resolved = await reverseGeocodeCoordinates(
        parsed.data.latitude,
        parsed.data.longitude,
      );
      if (!resolved) {
        return res.status(404).json({
          error: 'Belum dapat mengenali wilayah Indonesia dari lokasi ini. Silakan pilih manual.',
        });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(resolved);
    } catch {
      res.status(500).json({
        error: 'Gagal mendeteksi wilayah otomatis. Silakan pilih manual.',
      });
    }
  });

  // 7c. Clear user's saved location hierarchy & private coordinates without deleting account or materials
  router.delete('/locations/my-location', async (req: Request, res: Response) => {
    try {
      const authUser = await resolveAuthUser(req);
      if (!authUser) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      await deleteUserLocationRecord(authUser.id);
      const [updated] = await db
        .update(users)
        .set({
          location: 'indonesia',
          provinceId: null,
          regencyId: null,
          districtId: null,
          villageId: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, authUser.id))
        .returning();
      res.json({
        cleared: true,
        user: updated
          ? {
              id: updated.id,
              uid: updated.uid,
              name: updated.name,
              email: updated.email,
              username: updated.username ?? null,
              avatarUrl: updated.avatarUrl ?? '',
              bio: updated.bio ?? '',
              role: updated.role,
              organization: updated.organization,
              location: updated.location,
              provinceId: null,
              regencyId: null,
              districtId: null,
              villageId: null,
              contactPhone: updated.contactPhone,
              notificationPrefs: updated.notificationPrefs,
              appPrefs: updated.appPrefs,
              lastLoginAt: updated.lastLoginAt ? new Date(updated.lastLoginAt).toISOString() : null,
              isActive: updated.isActive,
              isAdmin: false,
              emailVerified: Boolean(updated.emailVerified),
              isDemo: false,
              demoPersona: null,
            }
          : undefined,
      });
    } catch (err) {
      console.error('[locations/my-location DELETE] error:', err);
      res.status(500).json({ error: 'Gagal menghapus lokasi tersimpan.' });
    }
  });

  // 8. Processing & Recycling Services Directory (REAL verified entries only for public!)
  router.get('/services/directory', async (req: Request, res: Response) => {
    try {
      const provinceId = typeof req.query.provinceId === 'string' ? req.query.provinceId.trim() : '';
      const regencyId = typeof req.query.regencyId === 'string' ? req.query.regencyId.trim() : '';
      const districtId = typeof req.query.districtId === 'string' ? req.query.districtId.trim() : '';
      const serviceType = typeof req.query.serviceType === 'string' ? req.query.serviceType.trim() : '';
      const materialType = typeof req.query.materialType === 'string' ? req.query.materialType.trim().toLowerCase() : '';
      const verificationStatus =
        typeof req.query.verificationStatus === 'string'
          ? req.query.verificationStatus.trim()
          : 'verified';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

      const conds = [eq(serviceLocations.isActive, true)];
      if (verificationStatus === 'pending_verification' || verificationStatus === 'all' || verificationStatus === 'rejected') {
        const authUser = await resolveAuthUser(req);
        if (authUser && verificationStatus === 'pending_verification') {
          // Authenticated user sees only their OWN submitted proposals awaiting review
          conds.push(eq(serviceLocations.verificationStatus, 'pending_verification'));
          conds.push(eq(serviceLocations.submittedByUserId, authUser.id));
        } else if (authUser && verificationStatus === 'all') {
          conds.push(
            or(
              eq(serviceLocations.verificationStatus, 'verified'),
              and(
                eq(serviceLocations.verificationStatus, 'pending_verification'),
                eq(serviceLocations.submittedByUserId, authUser.id),
              ),
            )!,
          );
        } else {
          conds.push(eq(serviceLocations.verificationStatus, 'verified'));
        }
      } else {
        conds.push(eq(serviceLocations.verificationStatus, 'verified'));
      }

      if (provinceId) conds.push(eq(serviceLocations.provinceId, provinceId));
      if (regencyId) conds.push(eq(serviceLocations.regencyId, regencyId));
      if (districtId) conds.push(eq(serviceLocations.districtId, districtId));
      if (serviceType && serviceType !== 'all') conds.push(eq(serviceLocations.serviceType, serviceType));
      if (q) {
        conds.push(
          or(
            ilike(serviceLocations.name, `%${q}%`),
            ilike(serviceLocations.description, `%${q}%`),
            ilike(serviceLocations.publicAddress, `%${q}%`),
            ilike(serviceLocations.sourceNote, `%${q}%`),
            sql`${serviceLocations.acceptedMaterials}::text ilike ${`%${q}%`}`,
          )!,
        );
      }

      const rawRows = await db
        .select()
        .from(serviceLocations)
        .where(and(...conds))
        .orderBy(desc(serviceLocations.createdAt));

      const rows =
        materialType && materialType !== 'all' && materialType !== 'semua'
          ? rawRows.filter(
              (s) =>
                s.acceptedMaterials.some((m) => m.toLowerCase().includes(materialType)) ||
                s.description.toLowerCase().includes(materialType) ||
                s.name.toLowerCase().includes(materialType),
            )
          : rawRows;

      const cache = await getRegionDirectoryCache();
      const provMap = new Map(cache.provinces.map((p) => [p.id, p]));
      const regMap = new Map(cache.regencies.map((r) => [r.id, r]));

      const distIds = Array.from(new Set(rows.map((r) => r.districtId).filter((x): x is string => Boolean(x))));
      const villIds = Array.from(new Set(rows.map((r) => r.villageId).filter((x): x is string => Boolean(x))));
      const [distRows, villRows] = await Promise.all([
        distIds.length > 0 ? db.select().from(districts).where(inArray(districts.id, distIds)) : Promise.resolve([]),
        villIds.length > 0 ? db.select().from(villages).where(inArray(villages.id, villIds)) : Promise.resolve([]),
      ]);
      const distMap = new Map(distRows.map((d) => [d.id, d.name]));
      const villMap = new Map(villRows.map((v) => [v.id, v.name]));

      res.json({
        services: rows.map((s) => ({
          ...s,
          photoUrl: s.photoUrl || '',
          provinceName: cleanRegionName(provMap.get(s.provinceId)?.name || ''),
          regencyName: cleanRegionName(regMap.get(s.regencyId)?.name || ''),
          districtName: s.districtId ? cleanRegionName(distMap.get(s.districtId) || '') : '',
          villageName: s.villageId ? cleanRegionName(villMap.get(s.villageId) || '') : '',
        })),
        total: rows.length,
        dataNotice:
          'Direktori ini hanya memuat fasilitas/jasa nyata yang telah diverifikasi tim pengelola SECOND LIFE. Belum ada data mitra fiktif yang dimasukkan.',
      });
    } catch (err) {
      console.error('[services/directory GET] error:', err);
      res.status(500).json({ error: 'Gagal memuat direktori layanan pengolahan material.' });
    }
  });

  // 8b. Autocomplete for facility directory + Kalimantan regions
  router.get('/services/autocomplete', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (q.length < 2) return res.json({ suggestions: [] });

      const [facilityHits, regionHits] = await Promise.all([
        db
          .select({
            id: serviceLocations.id,
            name: serviceLocations.name,
            serviceType: serviceLocations.serviceType,
            provinceId: serviceLocations.provinceId,
            regencyId: serviceLocations.regencyId,
          })
          .from(serviceLocations)
          .where(
            and(
              eq(serviceLocations.verificationStatus, 'verified'),
              eq(serviceLocations.isActive, true),
              or(
                ilike(serviceLocations.name, `%${q}%`),
                ilike(serviceLocations.publicAddress, `%${q}%`),
                sql`${serviceLocations.acceptedMaterials}::text ilike ${`%${q}%`}`,
              )!,
            ),
          )
          .limit(6),
        searchAdministrativeRegions({ q, level: 'all', limit: 6 }),
      ]);

      const materialSuggestions = [
        'Plastik',
        'Kertas',
        'Kardus',
        'Logam',
        'Kaca',
        'Tekstil',
        'Kayu',
        'Elektronik',
        'Organik',
      ]
        .filter((m) => m.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 3)
        .map((label) => ({
          kind: 'material' as const,
          id: `mat:${label.toLowerCase()}`,
          label,
          subtitle: 'Filter jenis material',
        }));

      const suggestions = [
        ...facilityHits.map((f) => ({
          kind: 'facility' as const,
          id: `svc:${f.id}`,
          label: f.name,
          subtitle: 'Fasilitas terverifikasi',
          provinceId: f.provinceId,
          regencyId: f.regencyId,
        })),
        ...regionHits.map((r) => ({
          kind: 'region' as const,
          id: `reg:${r.id}`,
          label: r.fullLabel,
          subtitle:
            r.level === 'province'
              ? 'Provinsi'
              : r.level === 'regency'
                ? 'Kabupaten/Kota'
                : r.level === 'district'
                  ? 'Kecamatan'
                  : 'Desa/Kelurahan',
          provinceId: r.provinceId,
          regencyId: r.regencyId || (r.level === 'regency' ? r.id : undefined),
          districtId: r.districtId || (r.level === 'district' ? r.id : undefined),
        })),
        ...materialSuggestions,
      ].slice(0, 10);

      res.json({ suggestions });
    } catch (err) {
      console.error('[services/autocomplete] error:', err);
      res.status(500).json({ suggestions: [] });
    }
  });

  router.post('/services/directory', async (req: Request, res: Response) => {
    const authUser = await resolveAuthUser(req);
    if (!authUser) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk mengusulkan lokasi.' });
    const parsed = serviceSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Mohon lengkapi nama fasilitas, jenis layanan, wilayah resmi Indonesia, dan alamat publik.',
      });
    }

    try {
      const chain = await resolveAndValidateHierarchy({
        provinceId: parsed.data.provinceId,
        regencyId: parsed.data.regencyId,
        districtId: parsed.data.districtId || undefined,
        villageId: parsed.data.villageId || undefined,
      });
      if (!chain) {
        return res.status(400).json({ error: 'Wilayah administratif yang dipilih tidak valid.' });
      }

      const [created] = await db
        .insert(serviceLocations)
        .values({
          name: parsed.data.name,
          serviceType: parsed.data.serviceType,
          description: parsed.data.description,
          acceptedMaterials: parsed.data.acceptedMaterials,
          provinceId: chain.provinceId,
          regencyId: chain.regencyId,
          districtId: chain.districtId,
          villageId: chain.villageId,
          publicAddress: parsed.data.publicAddress,
          contactInfo: parsed.data.contactInfo,
          operatingHours: parsed.data.operatingHours,
          photoUrl: parsed.data.photoUrl,
          sourceNote: parsed.data.sourceNote,
          latitude: parsed.data.latitude ?? null,
          longitude: parsed.data.longitude ?? null,
          verificationStatus: 'pending_verification',
          submittedByUserId: authUser.id,
          verifiedByUserId: null,
          isActive: true,
        })
        .returning();

      res.status(201).json({
        service: created,
        message: 'Usulan lokasi fasilitas berhasil dikirim dan menunggu peninjauan tim pengelola sebelum tampil publik.',
      });
    } catch (err) {
      console.error('[services/directory POST] error:', err);
      const raw = err instanceof Error ? err.message : '';
      const isValidation =
        /wilayah|provinsi|kabupaten|kota|kecamatan|desa|kelurahan|pilih|tidak valid/i.test(raw);
      res.status(isValidation ? 400 : 500).json({
        error: isValidation ? raw : 'Gagal menyimpan usulan lokasi fasilitas.',
      });
    }
  });

  // 10. Public Explore Ecosystem Stats (strictly real DB, separated lifecycle statuses, zero PII)
  router.get('/public/explore-stats', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const scope = String(req.query.scope || 'indonesia').trim().toLowerCase();
      const provinceId = typeof req.query.provinceId === 'string' ? req.query.provinceId.trim() : '';
      const regencyId = typeof req.query.regencyId === 'string' ? req.query.regencyId.trim() : '';

      const effectiveRegencyId = regencyId || (scope === 'samarinda' && !provinceId ? '64.72' : '');
      const effectiveProvinceId = provinceId || (scope === 'samarinda' && !regencyId ? '64' : '');
      const kalimantanProvIds = ['61', '62', '63', '64', '65'];
      const isKalimantanOnly = scope === 'kalimantan' && !effectiveProvinceId && !effectiveRegencyId;

      const matConds = [
        eq(materials.isDemo, false),
        eq(materials.isDraft, false),
        ne(materials.availabilityStatus, 'archived'),
      ];
      const reqConds = [eq(materialRequests.isDemo, false)];
      const svcConds = [
        eq(serviceLocations.verificationStatus, 'verified'),
        eq(serviceLocations.isActive, true),
      ];
      if (effectiveRegencyId) {
        matConds.push(eq(materials.regencyId, effectiveRegencyId));
        reqConds.push(eq(materialRequests.regencyId, effectiveRegencyId));
        svcConds.push(eq(serviceLocations.regencyId, effectiveRegencyId));
      } else if (effectiveProvinceId) {
        matConds.push(eq(materials.provinceId, effectiveProvinceId));
        reqConds.push(eq(materialRequests.provinceId, effectiveProvinceId));
        svcConds.push(eq(serviceLocations.provinceId, effectiveProvinceId));
      } else if (isKalimantanOnly) {
        matConds.push(inArray(materials.provinceId, kalimantanProvIds));
        reqConds.push(inArray(materialRequests.provinceId, kalimantanProvIds));
        svcConds.push(inArray(serviceLocations.provinceId, kalimantanProvIds));
      }

      const [matRows, reqRows, propRows, itemReqRows, svcRows] = await Promise.all([
        db
          .select({
            id: materials.id,
            listingGroup: materials.listingGroup,
            category: materials.category,
            quantity: materials.quantity,
            unit: materials.unit,
            availabilityStatus: materials.availabilityStatus,
            provinceId: materials.provinceId,
            regencyId: materials.regencyId,
          })
          .from(materials)
          .innerJoin(users, eq(materials.ownerId, users.id))
          .where(and(...matConds, eq(users.isDemo, false), eq(users.isActive, true))),
        db
          .select({
            id: materialRequests.id,
            status: materialRequests.status,
          })
          .from(materialRequests)
          .innerJoin(users, eq(materialRequests.seekerId, users.id))
          .where(and(...reqConds, eq(users.isDemo, false), eq(users.isActive, true))),
        db
          .select({
            id: rescueProposals.id,
            status: rescueProposals.status,
            regencyId: materialRequests.regencyId,
            provinceId: materialRequests.provinceId,
          })
          .from(rescueProposals)
          .innerJoin(materialRequests, eq(rescueProposals.requestId, materialRequests.id))
          .where(
            and(
              eq(rescueProposals.isDemo, false),
              eq(materialRequests.isDemo, false),
              ...(effectiveRegencyId
                ? [eq(materialRequests.regencyId, effectiveRegencyId)]
                : effectiveProvinceId
                  ? [eq(materialRequests.provinceId, effectiveProvinceId)]
                  : isKalimantanOnly
                    ? [inArray(materialRequests.provinceId, kalimantanProvIds)]
                    : []),
            ),
          ),
        db
          .select({
            id: itemRequests.id,
            status: itemRequests.status,
            receivedAt: itemRequests.receivedAt,
            utilizationConfirmedAt: itemRequests.utilizationConfirmedAt,
            completedAt: itemRequests.completedAt,
          })
          .from(itemRequests)
          .innerJoin(materials, eq(itemRequests.materialId, materials.id))
          .where(
            and(
              eq(materials.isDemo, false),
              ...(effectiveRegencyId
                ? [eq(materials.regencyId, effectiveRegencyId)]
                : effectiveProvinceId
                  ? [eq(materials.provinceId, effectiveProvinceId)]
                  : isKalimantanOnly
                    ? [inArray(materials.provinceId, kalimantanProvIds)]
                    : []),
            ),
          ),
        db
          .select({ id: serviceLocations.id })
          .from(serviceLocations)
          .where(and(...svcConds)),
      ]);

      // Only sum real quantities per exact unit — never mix meters and kg blindly
      const unitTotalsMap = new Map<string, number>();
      let totalPanjangMeter = 0;
      let materialTersedia = 0;
      for (const m of matRows) {
        if (m.availabilityStatus === 'available') {
          materialTersedia++;
          const u = (m.unit || 'unit').trim().toLowerCase();
          if (u === 'm' || u === 'meter') {
            totalPanjangMeter += Number(m.quantity) || 0;
            unitTotalsMap.set('meter', (unitTotalsMap.get('meter') ?? 0) + (Number(m.quantity) || 0));
          } else {
            unitTotalsMap.set(u, (unitTotalsMap.get(u) ?? 0) + (Number(m.quantity) || 0));
          }
        }
      }

      const kebutuhanUmkmAktif = reqRows.filter((r) =>
        ['open', 'matched', 'pending_approval'].includes(r.status),
      ).length;

      // Distinct lifecycle counts (never equate shipped with received or reused!)
      const jumlahRencanaMatching = propRows.filter((p) => p.status !== 'rejected').length;
      const matchingBerhasil =
        propRows.filter((p) =>
          ['approved', 'preparing_distribution', 'in_transit', 'received', 'utilization_confirmed', 'completed'].includes(
            p.status,
          ),
        ).length +
        itemReqRows.filter((ir) =>
          ['accepted', 'processing', 'ready_for_pickup', 'completed'].includes(ir.status),
        ).length;
      const penyaluranSelesai =
        propRows.filter((p) =>
          ['in_transit', 'received', 'utilization_confirmed', 'completed'].includes(p.status),
        ).length + itemReqRows.filter((ir) => Boolean(ir.completedAt)).length;
      const penerimaanDikonfirmasi =
        propRows.filter((p) =>
          ['received', 'utilization_confirmed', 'completed'].includes(p.status),
        ).length + itemReqRows.filter((ir) => Boolean(ir.receivedAt)).length;
      const pemanfaatanDikonfirmasi =
        propRows.filter((p) => ['utilization_confirmed', 'completed'].includes(p.status)).length +
        itemReqRows.filter((ir) => Boolean(ir.utilizationConfirmedAt)).length;

      const cache = await getRegionDirectoryCache();
      const focusRegName = effectiveRegencyId
        ? cache.regencies.find((r) => r.id === effectiveRegencyId)?.name || effectiveRegencyId
        : '';
      const focusProvName = effectiveProvinceId
        ? cache.provinces.find((p) => p.id === effectiveProvinceId)?.name || effectiveProvinceId
        : '';
      const resolvedLabel = focusRegName
        ? focusProvName
          ? `${focusRegName}, ${focusProvName}`
          : focusRegName
        : focusProvName
          ? focusProvName
          : isKalimantanOnly
            ? 'Pulau Kalimantan'
            : 'Seluruh Indonesia';

      res.json({
        regionFocus: {
          scope: effectiveRegencyId
            ? 'regency'
            : effectiveProvinceId
              ? 'province'
              : isKalimantanOnly
                ? 'kalimantan'
                : 'indonesia',
          provinceId: effectiveProvinceId || null,
          regencyId: effectiveRegencyId || null,
          label: resolvedLabel,
        },
        stats: {
          materialTerdaftar: matRows.length,
          materialTersedia,
          totalPanjangMeter: Math.round(totalPanjangMeter * 100) / 100,
          totalQtyByUnit: Array.from(unitTotalsMap.entries()).map(([unit, total]) => ({
            unit,
            total: Math.round(total * 100) / 100,
          })),
          kebutuhanUmkmAktif,
          jumlahRencanaMatching,
          matchingBerhasil,
          penyaluranSelesai,
          penerimaanDikonfirmasi,
          pemanfaatanDikonfirmasi,
          mitraJasaTerverifikasi: svcRows.length,
        },
        note: 'Seluruh angka dihitung langsung dari basis data nyata dan memisahkan status rencana matching, penyaluran, penerimaan, serta pemanfaatan terkonfirmasi.',
      });
    } catch (err) {
      console.error('[public/explore-stats] error:', err);
      res.status(500).json({ error: 'Gagal memuat statistik ekosistem Explore.' });
    }
  });

  // 11. Public privacy-safe list of UMKM material needs (NO emails, phones, personal names, or private addresses)
  router.get('/public/needs', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const materialType = String(req.query.materialType || '').trim().toLowerCase();
      const color = String(req.query.color || '').trim().toLowerCase();
      const condition = String(req.query.condition || '').trim().toLowerCase();
      const status = String(req.query.status || '').trim().toLowerCase();
      const provinceId = String(req.query.provinceId || '').trim();
      const regencyId = String(req.query.regencyId || '').trim();
      const districtId = String(req.query.districtId || '').trim();
      const minQty = Number(req.query.minQty) || 0;

      const conds = [
        eq(materialRequests.isDemo, false),
        eq(users.isDemo, false),
        eq(users.isActive, true),
      ];
      if (provinceId) conds.push(eq(materialRequests.provinceId, provinceId));
      if (regencyId) conds.push(eq(materialRequests.regencyId, regencyId));
      if (districtId) conds.push(eq(materialRequests.districtId, districtId));

      const rows = await db
        .select({
          id: materialRequests.id,
          seekerOrg: users.organization,
          seekerName: users.name,
          requiredMaterial: materialRequests.requiredMaterial,
          category: materialRequests.category,
          materialType: materialRequests.materialType,
          requiredQuantity: materialRequests.requiredQuantity,
          unit: materialRequests.unit,
          preferredColor: materialRequests.preferredColor,
          requiredCondition: materialRequests.requiredCondition,
          minimumQuality: materialRequests.minimumQuality,
          locationPreference: materialRequests.locationPreference,
          provinceId: materialRequests.provinceId,
          regencyId: materialRequests.regencyId,
          districtId: materialRequests.districtId,
          deadline: materialRequests.deadline,
          additionalRequirements: materialRequests.additionalRequirements,
          status: materialRequests.status,
          createdAt: materialRequests.createdAt,
        })
        .from(materialRequests)
        .innerJoin(users, eq(materialRequests.seekerId, users.id))
        .where(and(...conds))
        .orderBy(desc(materialRequests.createdAt));

      const cache = await getRegionDirectoryCache();
      const provMap = new Map(cache.provinces.map((p) => [p.id, p.name]));
      const regMap = new Map(cache.regencies.map((r) => [r.id, r.name]));

      const filtered = rows
        .map((r) => {
          const provName = r.provinceId ? cleanRegionName(provMap.get(r.provinceId) || '') : '';
          const regName = r.regencyId ? cleanRegionName(regMap.get(r.regencyId) || '') : '';
          const publicAreaLabel = regName
            ? `${regName}${provName ? `, ${provName}` : ''}`
            : r.locationPreference && !['all_kalimantan', 'all_indonesia', 'semua'].includes(r.locationPreference.toLowerCase())
              ? formatLocationLabel(r.regencyId || r.locationPreference, true)
              : 'Seluruh Indonesia';
          return {
            id: r.id,
            // Only expose organization label when available to protect personal identity
            seekerLabel: r.seekerOrg?.trim() || 'UMKM Terdaftar',
            requiredMaterial: r.requiredMaterial,
            category: r.category,
            materialType: r.materialType,
            requiredQuantity: r.requiredQuantity,
            unit: r.unit,
            preferredColor: r.preferredColor,
            requiredCondition: r.requiredCondition,
            minimumQuality: r.minimumQuality,
            publicAreaLabel,
            provinceId: r.provinceId,
            regencyId: r.regencyId,
            districtId: r.districtId,
            deadline: r.deadline,
            additionalRequirements: r.additionalRequirements,
            status: r.status,
            createdAt: r.createdAt,
          };
        })
        .filter((item) => {
          if (status && status !== 'semua' && item.status.toLowerCase() !== status) return false;
          if (minQty > 0 && item.requiredQuantity < minQty) return false;
          if (materialType && materialType !== 'semua') {
            const hayMat = `${item.materialType} ${item.requiredMaterial} ${item.category}`.toLowerCase();
            if (!hayMat.includes(materialType)) return false;
          }
          if (color && color !== 'semua') {
            if (!`${item.preferredColor} ${item.additionalRequirements}`.toLowerCase().includes(color)) return false;
          }
          if (condition && condition !== 'semua') {
            if (!item.requiredCondition.toLowerCase().includes(condition)) return false;
          }
          if (q) {
            const hay = `${item.requiredMaterial} ${item.category} ${item.materialType} ${item.preferredColor} ${item.additionalRequirements} ${item.publicAreaLabel} ${item.seekerLabel}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

      res.json({
        needs: filtered,
        total: filtered.length,
        privacyPolicy: 'Daftar kebutuhan publik tidak menampilkan email, nomor telepon, atau alamat rumah pribadi.',
      });
    } catch (err) {
      console.error('[public/needs] error:', err);
      res.status(500).json({ error: 'Gagal memuat daftar kebutuhan UMKM.' });
    }
  });

  return router;
}
