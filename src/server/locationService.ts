import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { seedIndonesiaRegions } from '../db/seedIndonesia.ts';
import {
  districts,
  locationCoordinates,
  materialLocations,
  provinces,
  regencies,
  userLocations,
  villages,
} from '../db/schema.ts';
import {
  cleanRegionName,
  formatPublicAreaLabel,
  haversineDistanceKm,
  INDONESIA_PROVINCES,
  normalizeRegionSearchTerm,
} from '../shared/locationUtils.ts';

export interface ResolvedLocationChain {
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtId: string | null;
  districtName: string | null;
  villageId: string | null;
  villageName: string | null;
  publicAreaLabel: string;
  legacyLocationKey: string;
  centroidLat: number | null;
  centroidLng: number | null;
}

interface CachedRegency {
  id: string;
  provinceId: string;
  name: string;
  slug: string;
  type: string;
  capital: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface CachedProvince {
  id: string;
  name: string;
  slug: string;
  capital: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface CachedDistrict {
  id: string;
  regencyId: string;
  provinceId: string;
  name: string;
}

interface CachedVillage {
  id: string;
  districtId: string;
  regencyId: string;
  provinceId: string;
  name: string;
}

interface OfficialRegionDataset {
  source: string;
  extractedAt: string | null;
  provinces: CachedProvince[];
  allRegencies: CachedRegency[];
  allDistricts: CachedDistrict[];
  allVillages: CachedVillage[];
  provincesById: Map<string, CachedProvince>;
  regenciesById: Map<string, CachedRegency>;
  districtsById: Map<string, CachedDistrict>;
  villagesById: Map<string, CachedVillage>;
  regenciesByProvince: Map<string, CachedRegency[]>;
  districtsByRegency: Map<string, CachedDistrict[]>;
  villagesByDistrict: Map<string, CachedVillage[]>;
  regencyCountByProvince: Map<string, number>;
  districtCountByProvince: Map<string, number>;
  villageCountByProvince: Map<string, number>;
}

const REGION_CACHE_TTL_MS = 10 * 60 * 1000;
const CHILD_CACHE_MAX_ENTRIES = 600;
const EXPECTED_REGION_COUNTS = {
  provinces: 38,
  regencies: 514,
  districts: 7285,
  villages: 83762,
} as const;

let regionCache: {
  loadedAt: number;
  provinces: CachedProvince[];
  regencies: CachedRegency[];
  source: 'database' | 'kepmendagri_file';
} | null = null;

const districtsCache = new Map<string, { loadedAt: number; rows: CachedDistrict[] }>();
const villagesCache = new Map<string, { loadedAt: number; rows: CachedVillage[] }>();
let officialDatasetPromise: OfficialRegionDataset | null = null;

let autoSeedState: 'idle' | 'running' | 'completed' | 'skipped' | 'error' = 'idle';
let autoSeedStartedAt: string | null = null;
let autoSeedCompletedAt: string | null = null;
let autoSeedPromise: Promise<void> | null = null;

export function clearLocationCaches(): void {
  regionCache = null;
  districtsCache.clear();
  villagesCache.clear();
}

function setBoundedCache<T>(
  map: Map<string, { loadedAt: number; rows: T[] }>,
  key: string,
  rows: T[],
): void {
  if (rows.length === 0) return;
  if (map.size >= CHILD_CACHE_MAX_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { loadedAt: Date.now(), rows });
}

function getOfficialRegionFallback(): OfficialRegionDataset | null {
  if (officialDatasetPromise) return officialDatasetPromise;
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(dir, '..', 'db', 'data', 'indonesia-regions.json'),
      path.resolve(process.cwd(), 'src', 'db', 'data', 'indonesia-regions.json'),
    ];
    const dataPath = candidates.find((p) => fs.existsSync(p));
    if (!dataPath) return null;

    const raw = JSON.parse(fs.readFileSync(dataPath, 'utf8')) as {
      source?: string;
      extractedAt?: string;
      provinces?: Array<{
        id: string;
        name: string;
        capital: string | null;
        latitude: number | null;
        longitude: number | null;
      }>;
      regencies?: Array<{
        id: string;
        provinceId: string;
        name: string;
        type: string;
        capital: string | null;
        latitude: number | null;
        longitude: number | null;
      }>;
      districts?: CachedDistrict[];
      villages?: CachedVillage[];
    };

    const provList: CachedProvince[] = (raw.provinces || []).map((p) => ({
      id: p.id,
      name: cleanRegionName(p.name),
      slug: p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
      capital: p.capital ?? null,
      latitude: p.latitude ?? null,
      longitude: p.longitude ?? null,
    }));

    const regList: CachedRegency[] = (raw.regencies || []).map((r) => ({
      id: r.id,
      provinceId: r.provinceId,
      name: cleanRegionName(r.name),
      slug: r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
      type: r.type,
      capital: r.capital ?? null,
      latitude: r.latitude ?? null,
      longitude: r.longitude ?? null,
    }));

    const provincesById = new Map<string, CachedProvince>();
    for (const p of provList) provincesById.set(p.id, p);

    const regenciesById = new Map<string, CachedRegency>();
    const regenciesByProvince = new Map<string, CachedRegency[]>();
    const regencyCountByProvince = new Map<string, number>();
    for (const r of regList) {
      regenciesById.set(r.id, r);
      regencyCountByProvince.set(r.provinceId, (regencyCountByProvince.get(r.provinceId) ?? 0) + 1);
      const list = regenciesByProvince.get(r.provinceId);
      if (list) list.push(r);
      else regenciesByProvince.set(r.provinceId, [r]);
    }
    for (const list of regenciesByProvince.values()) {
      list.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'id'));
    }

    const allDistricts: CachedDistrict[] = [];
    const districtsById = new Map<string, CachedDistrict>();
    const districtsByRegency = new Map<string, CachedDistrict[]>();
    const districtCountByProvince = new Map<string, number>();
    for (const d of raw.districts || []) {
      const item: CachedDistrict = {
        id: d.id,
        regencyId: d.regencyId,
        provinceId: d.provinceId,
        name: cleanRegionName(d.name),
      };
      allDistricts.push(item);
      districtsById.set(item.id, item);
      districtCountByProvince.set(
        item.provinceId,
        (districtCountByProvince.get(item.provinceId) ?? 0) + 1,
      );
      const list = districtsByRegency.get(item.regencyId);
      if (list) list.push(item);
      else districtsByRegency.set(item.regencyId, [item]);
    }
    for (const list of districtsByRegency.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }

    const allVillages: CachedVillage[] = [];
    const villagesById = new Map<string, CachedVillage>();
    const villagesByDistrict = new Map<string, CachedVillage[]>();
    const villageCountByProvince = new Map<string, number>();
    for (const v of raw.villages || []) {
      const item: CachedVillage = {
        id: v.id,
        districtId: v.districtId,
        regencyId: v.regencyId,
        provinceId: v.provinceId,
        name: cleanRegionName(v.name),
      };
      allVillages.push(item);
      villagesById.set(item.id, item);
      villageCountByProvince.set(
        item.provinceId,
        (villageCountByProvince.get(item.provinceId) ?? 0) + 1,
      );
      const list = villagesByDistrict.get(item.districtId);
      if (list) list.push(item);
      else villagesByDistrict.set(item.districtId, [item]);
    }
    for (const list of villagesByDistrict.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }

    officialDatasetPromise = {
      source: raw.source || 'Kepmendagri No 300.2.2-2138 Tahun 2025',
      extractedAt: raw.extractedAt ?? null,
      provinces: provList,
      allRegencies: regList,
      allDistricts,
      allVillages,
      provincesById,
      regenciesById,
      districtsById,
      villagesById,
      regenciesByProvince,
      districtsByRegency,
      villagesByDistrict,
      regencyCountByProvince,
      districtCountByProvince,
      villageCountByProvince,
    };
    return officialDatasetPromise;
  } catch (err) {
    console.error('[locationService] Gagal membaca fallback dataset wilayah resmi:', err);
    return null;
  }
}

export function getOfficialRegionSummary() {
  const fb = getOfficialRegionFallback();
  if (!fb) return null;
  return {
    source: fb.source,
    extractedAt: fb.extractedAt,
    provinces: fb.provinces,
    regencyCountByProvince: fb.regencyCountByProvince,
    districtCountByProvince: fb.districtCountByProvince,
    villageCountByProvince: fb.villageCountByProvince,
    counts: {
      provinces: fb.provinces.length,
      regencies: fb.allRegencies.length,
      districts: fb.allDistricts.length,
      villages: fb.allVillages.length,
    },
  };
}

export async function getLocationSystemStatus() {
  const fb = getOfficialRegionFallback();
  const expectedCounts = fb
    ? {
        provinces: fb.provinces.length,
        regencies: fb.allRegencies.length,
        districts: fb.allDistricts.length,
        villages: fb.allVillages.length,
      }
    : { ...EXPECTED_REGION_COUNTS };

  let dbConnected = true;
  let dbCounts = { provinces: 0, regencies: 0, districts: 0, villages: 0 };

  try {
    const [pRow, rRow, dRow, vRow] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(provinces),
      db.select({ count: sql<number>`count(*)::int` }).from(regencies),
      db.select({ count: sql<number>`count(*)::int` }).from(districts),
      db.select({ count: sql<number>`count(*)::int` }).from(villages),
    ]);
    dbCounts = {
      provinces: pRow[0]?.count ?? 0,
      regencies: rRow[0]?.count ?? 0,
      districts: dRow[0]?.count ?? 0,
      villages: vRow[0]?.count ?? 0,
    };
  } catch (err) {
    dbConnected = false;
    console.warn('[locationService] Gagal membaca jumlah tabel wilayah:', err);
  }

  const dbComplete =
    dbConnected &&
    dbCounts.provinces >= expectedCounts.provinces &&
    dbCounts.regencies >= expectedCounts.regencies &&
    dbCounts.districts >= expectedCounts.districts &&
    dbCounts.villages >= expectedCounts.villages;

  const fallbackAvailable = Boolean(fb && fb.provinces.length > 0 && fb.allRegencies.length > 0);
  const status = dbComplete ? 'ready' : fallbackAvailable ? 'fallback_active' : 'incomplete';

  return {
    status,
    activeSource: dbComplete ? 'database' : fallbackAvailable ? 'kepmendagri_file' : 'unavailable',
    datasetSource: fb?.source || 'Kepmendagri No 300.2.2-2138 Tahun 2025',
    datasetUpdatedAt: fb?.extractedAt || null,
    dbConnected,
    dbComplete,
    fallbackAvailable,
    dbCounts,
    expectedCounts,
    autoSeed: {
      state: autoSeedState,
      startedAt: autoSeedStartedAt,
      completedAt: autoSeedCompletedAt,
    },
  };
}

export function ensureOfficialRegionsSeededInBackground(): void {
  if (autoSeedPromise) return;
  autoSeedPromise = (async () => {
    try {
      const fb = getOfficialRegionFallback();
      const target = fb
        ? {
            provinces: fb.provinces.length,
            regencies: fb.allRegencies.length,
            districts: fb.allDistricts.length,
            villages: fb.allVillages.length,
          }
        : EXPECTED_REGION_COUNTS;

      const [pRow, rRow, dRow, vRow] = await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(provinces),
        db.select({ count: sql<number>`count(*)::int` }).from(regencies),
        db.select({ count: sql<number>`count(*)::int` }).from(districts),
        db.select({ count: sql<number>`count(*)::int` }).from(villages),
      ]);

      const counts = {
        provinces: pRow[0]?.count ?? 0,
        regencies: rRow[0]?.count ?? 0,
        districts: dRow[0]?.count ?? 0,
        villages: vRow[0]?.count ?? 0,
      };

      if (
        counts.provinces >= target.provinces &&
        counts.regencies >= target.regencies &&
        counts.districts >= target.districts &&
        counts.villages >= target.villages
      ) {
        autoSeedState = 'skipped';
        autoSeedCompletedAt = new Date().toISOString();
        return;
      }

      console.log(
        `[locationService] Tabel wilayah belum lengkap (db=${JSON.stringify(counts)}, target=${JSON.stringify(target)}). Memulai auto-seed resmi non-destruktif...`,
      );
      autoSeedState = 'running';
      autoSeedStartedAt = new Date().toISOString();
      const summary = await seedIndonesiaRegions({ skipLegacyBackfill: true });
      clearLocationCaches();
      autoSeedState = 'completed';
      autoSeedCompletedAt = new Date().toISOString();
      console.log('[locationService] Auto-seed wilayah resmi selesai:', summary);
    } catch (err) {
      autoSeedState = 'error';
      autoSeedCompletedAt = new Date().toISOString();
      console.error('[locationService] Auto-seed wilayah resmi gagal:', err);
    } finally {
      autoSeedPromise = null;
    }
  })();
}

export async function getRegionDirectoryCache(): Promise<{
  provinces: CachedProvince[];
  regencies: CachedRegency[];
  source: 'database' | 'kepmendagri_file';
}> {
  if (
    regionCache &&
    regionCache.provinces.length > 0 &&
    regionCache.regencies.length > 0 &&
    Date.now() - regionCache.loadedAt < REGION_CACHE_TTL_MS
  ) {
    return regionCache;
  }
  try {
    const [provRows, regRows] = await Promise.all([
      db.select().from(provinces).orderBy(asc(provinces.id)),
      db.select().from(regencies).orderBy(asc(regencies.id)),
    ]);
    if (provRows.length > 0 && regRows.length > 0) {
      regionCache = {
        loadedAt: Date.now(),
        source: 'database',
        provinces: provRows.map((p) => ({
          id: p.id,
          name: cleanRegionName(p.name),
          slug: p.slug,
          capital: p.capital,
          latitude: p.latitude,
          longitude: p.longitude,
        })),
        regencies: regRows.map((r) => ({
          id: r.id,
          provinceId: r.provinceId,
          name: cleanRegionName(r.name),
          slug: r.slug,
          type: r.type,
          capital: r.capital,
          latitude: r.latitude,
          longitude: r.longitude,
        })),
      };
      return regionCache;
    }
    console.warn(
      `[locationService] Tabel wilayah PostgreSQL belum lengkap (provinces=${provRows.length}, regencies=${regRows.length}); memakai data resmi Kepmendagri.`,
    );
  } catch (err) {
    console.warn('[locationService] Gagal membaca tabel wilayah PostgreSQL; memakai data resmi Kepmendagri.', err);
  }

  const fallback = getOfficialRegionFallback();
  if (fallback) {
    return {
      provinces: fallback.provinces,
      regencies: fallback.allRegencies,
      source: 'kepmendagri_file',
    };
  }
  return { provinces: [], regencies: [], source: 'database' };
}

export async function getRegenciesByProvinceCached(
  provinceId: string,
): Promise<{ regencies: CachedRegency[]; source: 'database' | 'kepmendagri_file' }> {
  const cleanProvId = provinceId.trim();
  const dir = await getRegionDirectoryCache();
  const filtered = cleanProvId
    ? dir.regencies.filter((r) => r.provinceId === cleanProvId)
    : dir.regencies;
  const sorted = [...filtered].sort(
    (a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'id'),
  );
  if (sorted.length > 0 || !cleanProvId) {
    return { regencies: sorted, source: dir.source };
  }
  const fallback = getOfficialRegionFallback();
  const fbRows = fallback?.regenciesByProvince.get(cleanProvId) || [];
  return { regencies: fbRows, source: fbRows.length > 0 ? 'kepmendagri_file' : dir.source };
}

export async function getDistrictsByRegencyCached(
  regencyId: string,
): Promise<{ districts: CachedDistrict[]; source: 'database' | 'kepmendagri_file' }> {
  const cleanRegId = regencyId.trim();
  if (!cleanRegId) return { districts: [], source: 'database' };

  const cached = districtsCache.get(cleanRegId);
  if (cached && Date.now() - cached.loadedAt < REGION_CACHE_TTL_MS) {
    return { districts: cached.rows, source: 'database' };
  }

  try {
    const rows = await db
      .select({
        id: districts.id,
        regencyId: districts.regencyId,
        provinceId: districts.provinceId,
        name: districts.name,
      })
      .from(districts)
      .where(eq(districts.regencyId, cleanRegId))
      .orderBy(asc(districts.name));
    if (rows.length > 0) {
      const cleaned = rows.map((d) => ({ ...d, name: cleanRegionName(d.name) }));
      setBoundedCache(districtsCache, cleanRegId, cleaned);
      return { districts: cleaned, source: 'database' };
    }
  } catch (err) {
    console.warn(`[locationService] Gagal membaca districts (${cleanRegId}); memakai fallback resmi.`, err);
  }

  const fallback = getOfficialRegionFallback();
  const fbRows = fallback?.districtsByRegency.get(cleanRegId) || [];
  return { districts: fbRows, source: fbRows.length > 0 ? 'kepmendagri_file' : 'database' };
}

export async function getVillagesByDistrictCached(
  districtId: string,
): Promise<{ villages: CachedVillage[]; source: 'database' | 'kepmendagri_file' }> {
  const cleanDistId = districtId.trim();
  if (!cleanDistId) return { villages: [], source: 'database' };

  const cached = villagesCache.get(cleanDistId);
  if (cached && Date.now() - cached.loadedAt < REGION_CACHE_TTL_MS) {
    return { villages: cached.rows, source: 'database' };
  }

  try {
    const rows = await db
      .select({
        id: villages.id,
        districtId: villages.districtId,
        regencyId: villages.regencyId,
        provinceId: villages.provinceId,
        name: villages.name,
      })
      .from(villages)
      .where(eq(villages.districtId, cleanDistId))
      .orderBy(asc(villages.name));
    if (rows.length > 0) {
      const cleaned = rows.map((v) => ({ ...v, name: cleanRegionName(v.name) }));
      setBoundedCache(villagesCache, cleanDistId, cleaned);
      return { villages: cleaned, source: 'database' };
    }
  } catch (err) {
    console.warn(`[locationService] Gagal membaca villages (${cleanDistId}); memakai fallback resmi.`, err);
  }

  const fallback = getOfficialRegionFallback();
  const fbRows = fallback?.villagesByDistrict.get(cleanDistId) || [];
  return { villages: fbRows, source: fbRows.length > 0 ? 'kepmendagri_file' : 'database' };
}

export function legacyLocationKeyFromRegencyName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('samarinda')) return 'samarinda';
  if (lower.includes('balikpapan')) return 'balikpapan';
  return cleanRegionName(name)
    .toLowerCase()
    .replace(/^(kota|kabupaten|kab\.)\s+/i, '')
    .trim();
}

export async function resolveAndValidateHierarchy(input: {
  provinceId?: string | null;
  regencyId?: string | null;
  districtId?: string | null;
  villageId?: string | null;
  legacyLocation?: string | null;
}): Promise<ResolvedLocationChain | null> {
  let provinceId = input.provinceId?.trim() || '';
  let regencyId = input.regencyId?.trim() || '';
  const districtId = input.districtId?.trim() || '';
  const villageId = input.villageId?.trim() || '';

  // Support any official Indonesian code or city/province name passed via legacyLocation
  if (!regencyId && input.legacyLocation) {
    const rawTrim = input.legacyLocation.trim();
    const clean = normalizeRegionSearchTerm(rawTrim);
    if (/^\d{2}\.\d{2}$/.test(clean)) {
      regencyId = clean;
    } else if (/^\d{2}$/.test(clean)) {
      provinceId = clean;
    } else if (
      clean &&
      !['semua', 'indonesia', 'all_indonesia', 'seluruh indonesia', 'all_kalimantan'].includes(clean)
    ) {
      const cache = await getRegionDirectoryCache();
      const wantsKab = /^kabupaten\b|^kab\.?\b/i.test(rawTrim);
      const wantsKota = /^kota\b/i.test(rawTrim);

      const candidates = cache.regencies.filter((r) => {
        const rFull = normalizeRegionSearchTerm(r.name);
        const rShort = normalizeRegionSearchTerm(r.name.replace(/^(kota|kabupaten)\s+/i, ''));
        const rCap = r.capital ? normalizeRegionSearchTerm(r.capital) : '';
        return rFull === clean || rShort === clean || (rCap && rCap === clean);
      });

      const hitReg =
        candidates.find((r) => (wantsKab ? r.type === 'kabupaten' : wantsKota ? r.type === 'kota' : r.type === 'kota')) ||
        candidates[0];

      if (hitReg) {
        regencyId = hitReg.id;
        provinceId = hitReg.provinceId;
      } else {
        const hitProv =
          cache.provinces.find((p) => normalizeRegionSearchTerm(p.name) === clean) ||
          INDONESIA_PROVINCES.find(
            (p) =>
              normalizeRegionSearchTerm(p.name) === clean ||
              p.aliases.some((a) => normalizeRegionSearchTerm(a) === clean),
          );
        if (hitProv) {
          provinceId = hitProv.id;
        }
      }
    }
  }

  // If only provinceId was given without regencyId/districtId/villageId, pick its capital regency cleanly
  if (provinceId && !regencyId && !districtId && !villageId) {
    const cache = await getRegionDirectoryCache();
    const provInfo = INDONESIA_PROVINCES.find((p) => p.id === provinceId);
    const capNorm = provInfo?.capital ? normalizeRegionSearchTerm(provInfo.capital) : '';
    const provRegs = cache.regencies.filter((r) => r.provinceId === provinceId);
    const defaultReg =
      provRegs.find((r) => capNorm && normalizeRegionSearchTerm(r.name).includes(capNorm)) ||
      provRegs.find((r) => r.type === 'kota') ||
      provRegs[0];
    if (defaultReg) {
      regencyId = defaultReg.id;
    }
  }

  const fallback = getOfficialRegionFallback();

  // If villageId given, deduce parents cleanly (DB first, then official Kepmendagri dataset)
  let villRow: CachedVillage | undefined;
  if (villageId) {
    try {
      const [row] = await db
        .select({
          id: villages.id,
          districtId: villages.districtId,
          regencyId: villages.regencyId,
          provinceId: villages.provinceId,
          name: villages.name,
        })
        .from(villages)
        .where(eq(villages.id, villageId))
        .limit(1);
      villRow = row;
    } catch (err) {
      console.warn('[locationService] Fallback lookup village dari dataset resmi:', err);
    }
    if (!villRow && fallback) {
      villRow = fallback.villagesById.get(villageId);
    }
    if (!villRow) {
      throw new Error('Desa/kelurahan yang dipilih tidak ditemukan dalam data resmi Indonesia.');
    }
    if (districtId && villRow.districtId !== districtId) {
      throw new Error('Desa/kelurahan tidak sesuai dengan kecamatan yang dipilih.');
    }
    if (regencyId && villRow.regencyId !== regencyId) {
      throw new Error('Desa/kelurahan tidak sesuai dengan kabupaten/kota yang dipilih.');
    }
    if (provinceId && villRow.provinceId !== provinceId) {
      throw new Error('Desa/kelurahan tidak sesuai dengan provinsi yang dipilih.');
    }
  }

  const effectiveDistrictId = villRow?.districtId || districtId || '';
  let distRow: CachedDistrict | undefined;
  if (effectiveDistrictId) {
    try {
      const [row] = await db
        .select({
          id: districts.id,
          regencyId: districts.regencyId,
          provinceId: districts.provinceId,
          name: districts.name,
        })
        .from(districts)
        .where(eq(districts.id, effectiveDistrictId))
        .limit(1);
      distRow = row;
    } catch (err) {
      console.warn('[locationService] Fallback lookup district dari dataset resmi:', err);
    }
    if (!distRow && fallback) {
      distRow = fallback.districtsById.get(effectiveDistrictId);
    }
    if (!distRow) {
      throw new Error('Kecamatan yang dipilih tidak ditemukan dalam data resmi Indonesia.');
    }
    if (regencyId && distRow.regencyId !== regencyId) {
      throw new Error('Kecamatan tidak sesuai dengan kabupaten/kota yang dipilih.');
    }
    if (provinceId && distRow.provinceId !== provinceId) {
      throw new Error('Kecamatan tidak sesuai dengan provinsi yang dipilih.');
    }
  }

  const effectiveRegencyId = distRow?.regencyId || regencyId || '';
  if (!effectiveRegencyId) return null;

  let regRow: CachedRegency | undefined;
  try {
    const [row] = await db
      .select({
        id: regencies.id,
        provinceId: regencies.provinceId,
        name: regencies.name,
        slug: regencies.slug,
        type: regencies.type,
        capital: regencies.capital,
        latitude: regencies.latitude,
        longitude: regencies.longitude,
      })
      .from(regencies)
      .where(eq(regencies.id, effectiveRegencyId))
      .limit(1);
    regRow = row;
  } catch (err) {
    console.warn('[locationService] Fallback lookup regency dari dataset resmi:', err);
  }
  if (!regRow && fallback) {
    regRow = fallback.regenciesById.get(effectiveRegencyId);
  }
  if (!regRow) {
    throw new Error('Kabupaten/kota yang dipilih tidak ditemukan dalam data resmi Indonesia.');
  }
  if (provinceId && regRow.provinceId !== provinceId) {
    throw new Error('Kabupaten/kota tidak sesuai dengan provinsi yang dipilih.');
  }

  let provRow: CachedProvince | undefined;
  try {
    const [row] = await db
      .select({
        id: provinces.id,
        name: provinces.name,
        slug: provinces.slug,
        capital: provinces.capital,
        latitude: provinces.latitude,
        longitude: provinces.longitude,
      })
      .from(provinces)
      .where(eq(provinces.id, regRow.provinceId))
      .limit(1);
    provRow = row;
  } catch (err) {
    console.warn('[locationService] Fallback lookup province dari dataset resmi:', err);
  }
  if (!provRow && fallback) {
    provRow = fallback.provincesById.get(regRow.provinceId);
  }
  if (!provRow) {
    throw new Error('Provinsi tidak ditemukan dalam data resmi Indonesia.');
  }

  const provName = cleanRegionName(provRow.name);
  const regName = cleanRegionName(regRow.name);
  const distName = distRow ? cleanRegionName(distRow.name) : null;
  const villName = villRow ? cleanRegionName(villRow.name) : null;

  return {
    provinceId: provRow.id,
    provinceName: provName,
    regencyId: regRow.id,
    regencyName: regName,
    districtId: distRow?.id || null,
    districtName: distName,
    villageId: villRow?.id || null,
    villageName: villName,
    publicAreaLabel: formatPublicAreaLabel({
      districtName: distName,
      regencyName: regName,
      provinceName: provName,
      includeVillage: false, // Never expose village/street by default publicly
    }),
    legacyLocationKey: legacyLocationKeyFromRegencyName(regName),
    centroidLat: regRow.latitude,
    centroidLng: regRow.longitude,
  };
}

export async function upsertUserLocationRecord(
  userId: number,
  chain: ResolvedLocationChain,
  opts?: { privateAddressNote?: string; shareDistrictPublicly?: boolean },
): Promise<void> {
  const shareDist = opts?.shareDistrictPublicly ?? true;
  const publicLabel = formatPublicAreaLabel({
    districtName: shareDist ? chain.districtName : null,
    regencyName: chain.regencyName,
    provinceName: chain.provinceName,
    includeVillage: false,
  });

  await db
    .insert(userLocations)
    .values({
      userId,
      provinceId: chain.provinceId,
      regencyId: chain.regencyId,
      districtId: chain.districtId,
      villageId: chain.villageId,
      privateAddressNote: opts?.privateAddressNote ?? '',
      publicAreaLabel: publicLabel,
      shareDistrictPublicly: shareDist,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userLocations.userId,
      set: {
        provinceId: chain.provinceId,
        regencyId: chain.regencyId,
        districtId: chain.districtId,
        villageId: chain.villageId,
        publicAreaLabel: publicLabel,
        ...(opts?.privateAddressNote !== undefined
          ? { privateAddressNote: opts.privateAddressNote }
          : {}),
        ...(opts?.shareDistrictPublicly !== undefined
          ? { shareDistrictPublicly: opts.shareDistrictPublicly }
          : {}),
        updatedAt: new Date(),
      },
    });
}

export async function upsertMaterialLocationRecord(
  materialId: number,
  chain: ResolvedLocationChain,
  opts?: { pickupAddressPrivate?: string },
): Promise<void> {
  await db
    .insert(materialLocations)
    .values({
      materialId,
      provinceId: chain.provinceId,
      regencyId: chain.regencyId,
      districtId: chain.districtId,
      villageId: chain.villageId,
      publicAreaLabel: chain.publicAreaLabel,
      pickupAddressPrivate: opts?.pickupAddressPrivate ?? '',
      // Public marker uses official regency centroid only — never private home coords
      latitude: chain.centroidLat,
      longitude: chain.centroidLng,
      isExactPrivate: false,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: materialLocations.materialId,
      set: {
        provinceId: chain.provinceId,
        regencyId: chain.regencyId,
        districtId: chain.districtId,
        villageId: chain.villageId,
        publicAreaLabel: chain.publicAreaLabel,
        ...(opts?.pickupAddressPrivate !== undefined
          ? { pickupAddressPrivate: opts.pickupAddressPrivate }
          : {}),
        latitude: chain.centroidLat,
        longitude: chain.centroidLng,
        isExactPrivate: false,
        updatedAt: new Date(),
      },
    });
}

export interface ParsedIndonesianIntent {
  scope:
    | 'all_indonesia'
    | 'all_kalimantan'
    | 'province'
    | 'regency'
    | 'multi_regency'
    | 'unspecified';
  provinceIds: string[];
  regencyIds: string[];
  matchedLabels: string[];
  isNearbyQuery: boolean;
  isComparisonQuery: boolean;
}

export type ParsedKalimantanIntent = ParsedIndonesianIntent;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Dynamic DB-backed resolver for natural-language Indonesian prompts covering
 * all 38 provinces and all 514 official kabupaten/kota across Indonesia.
 */
export async function parseIndonesianLocationsFromText(
  rawText: string,
): Promise<ParsedIndonesianIntent> {
  const rawLower = (rawText || '').trim().toLowerCase();
  const lower = normalizeRegionSearchTerm(rawText || '');
  const cache = await getRegionDirectoryCache();

  const isNearbyQuery =
    /\b(terdekat|dekat saya|sekitar saya|lokasi saya|di dekat|radius|jarak)\b/.test(lower);
  const isComparisonQuery = /\b(bandingkan|perbandingan|vs|dibanding|antara)\b/.test(lower);

  if (
    /\b(seluruh indonesia|semua indonesia|se-?indonesia|nusantara|semua provinsi|semua wilayah|semua lokasi|semua kota)\b/.test(
      lower,
    )
  ) {
    return {
      scope: 'all_indonesia',
      provinceIds: cache.provinces.map((p) => p.id),
      regencyIds: [],
      matchedLabels: ['Seluruh Indonesia'],
      isNearbyQuery,
      isComparisonQuery,
    };
  }

  if (/\b(seluruh kalimantan|semua kalimantan|pulau kalimantan|se-?kalimantan)\b/.test(lower)) {
    return {
      scope: 'all_kalimantan',
      provinceIds: ['61', '62', '63', '64', '65'],
      regencyIds: [],
      matchedLabels: ['Seluruh Pulau Kalimantan'],
      isNearbyQuery,
      isComparisonQuery,
    };
  }

  const regencyHits: CachedRegency[] = [];
  const regencySeen = new Set<string>();
  const matchedBaseNames = new Set<string>();

  // Match longer full names first to avoid e.g. "bandung" swallowing "bandung barat",
  // "tangerang" swallowing "tangerang selatan", or "banjar" swallowing "banjarmasin".
  const sortedRegs = [...cache.regencies].sort((a, b) => b.name.length - a.name.length);
  for (const r of sortedRegs) {
    const shortName = normalizeRegionSearchTerm(r.name.replace(/^(kota|kabupaten)\s+/i, ''));
    const fullNorm = normalizeRegionSearchTerm(r.name);
    const capitalNorm = r.capital ? normalizeRegionSearchTerm(r.capital) : '';

    // Special guards for ambiguous common Indonesian nouns
    if (shortName === 'batu') {
      if (!/\b(?:kota\s+batu|di\s+batu|batu\s+jawa\s+timur|batu\s+malang)\b/.test(lower)) continue;
    }
    if (shortName === 'buru') {
      if (!/\b(?:kabupaten\s+buru|pulau\s+buru|di\s+buru)\b/.test(lower)) continue;
    }
    if (shortName === 'banjar' && (lower.includes('banjarmasin') || lower.includes('banjarbaru') || lower.includes('banjarnegara'))) {
      if (!/\bkabupaten\s+banjar\b|\bkab\.?\s*banjar\b|\bkota\s+banjar\b/.test(lower)) continue;
    }
    if (shortName === 'paser' && lower.includes('penajam paser utara')) {
      if (!/\bkabupaten\s+paser\b|\bkab\.?\s*paser\b/.test(lower)) continue;
    }

    const matchFull = new RegExp(`\\b${escapeRegex(fullNorm)}\\b`).test(lower);
    const matchShort = shortName.length >= 4 && new RegExp(`\\b${escapeRegex(shortName)}\\b`).test(lower);
    const matchCapital =
      capitalNorm.length >= 5 &&
      new RegExp(`\\b${escapeRegex(capitalNorm)}\\b`).test(lower);

    // If a longer prefix/suffix variant already matched (e.g. "bandung barat", "tangerang selatan", "jakarta selatan"),
    // skip bare "bandung"/"tangerang" UNLESS text explicitly says "kota bandung" or another occurrence.
    if (
      !matchFull &&
      ((shortName === 'bandung' && matchedBaseNames.has('bandung barat') && !/\b(?:kota|kabupaten)\s+bandung\b/.test(lower)) ||
        (shortName === 'tangerang' && matchedBaseNames.has('tangerang selatan') && !/\b(?:kota|kabupaten)\s+tangerang\b/.test(lower)) ||
        (shortName === 'bekasi' && matchedBaseNames.has('kota bekasi') && /\bkota\s+bekasi\b/.test(lower)) ||
        (shortName === 'malang' && /\bkota\s+malang\b/.test(lower) && r.type !== 'kota') ||
        (shortName === 'malang' && /\bkabupaten\s+malang\b/.test(lower) && r.type !== 'kabupaten'))
    ) {
      continue;
    }

    // If text explicitly qualified "Kota X" or "Kabupaten X", respect exact type when another type shares the short name
    const explicitKota = new RegExp(`\\bkota\\s+${escapeRegex(shortName)}\\b`).test(lower);
    const explicitKab = new RegExp(`\\bkabupaten\\s+${escapeRegex(shortName)}\\b`).test(lower);
    if (explicitKota && !explicitKab && r.type !== 'kota') continue;
    if (explicitKab && !explicitKota && r.type !== 'kabupaten') continue;

    // Avoid matching Kota Yogyakarta alone if user wrote general "jogja" / "yogyakarta" without "kota yogyakarta"
    if (r.id === '34.71' && !explicitKota && /\b(?:jogja|yogyakarta|diy)\b/.test(rawLower)) {
      continue;
    }

    if ((matchFull || matchShort || matchCapital) && !regencySeen.has(r.id)) {
      regencySeen.add(r.id);
      regencyHits.push(r);
      matchedBaseNames.add(shortName);
    }
  }

  const provHits: CachedProvince[] = [];
  const provSeen = new Set<string>();
  for (const p of cache.provinces) {
    const pNorm = normalizeRegionSearchTerm(p.name);
    const meta = INDONESIA_PROVINCES.find((ip) => ip.id === p.id);
    const nameHit = new RegExp(`\\b${escapeRegex(pNorm)}\\b`).test(lower);
    const rawJakartaHit = p.id === '31' && /\bjakarta\b/.test(rawLower) && !regencyHits.some((r) => r.provinceId === '31');
    const rawBaliHit = p.id === '51' && /\bbali\b/.test(rawLower);
    const rawJogjaHit = p.id === '34' && /\b(?:jogja|jogjakarta|yogyakarta|diy)\b/.test(rawLower) && !regencyHits.some((r) => r.id === '34.71');
    const aliasHit = Boolean(
      meta &&
        meta.aliases.some((alias) => {
          const a = alias.toLowerCase();
          // Don't let capital city alias (e.g. 'surabaya', 'bandung', 'medan') promote a city query into whole-province unless province word is matched
          const cap = meta.capital.toLowerCase();
          if (a === cap && regencyHits.some((r) => r.provinceId === p.id)) return false;
          return new RegExp(`\\b${escapeRegex(a)}\\b`).test(rawLower);
        }),
    );

    if ((nameHit || rawJakartaHit || rawBaliHit || rawJogjaHit || aliasHit) && !provSeen.has(p.id)) {
      provSeen.add(p.id);
      provHits.push(p);
    }
  }

  const distinctRegencyGroups = Array.from(
    new Set(regencyHits.map((r) => normalizeRegionSearchTerm(r.name.replace(/^(kota|kabupaten)\s+/i, '')))),
  );

  // Multiple distinct cities (e.g. Surabaya & Denpasar / Bandung) or explicit province + city cross-region search
  if (distinctRegencyGroups.length >= 2 || (distinctRegencyGroups.length >= 1 && provHits.some((p) => !regencyHits.some((r) => r.provinceId === p.id)))) {
    const regLabels = distinctRegencyGroups.map((base) => {
      const groupRegs = regencyHits.filter(
        (r) => normalizeRegionSearchTerm(r.name.replace(/^(kota|kabupaten)\s+/i, '')) === base,
      );
      return groupRegs.length === 1 ? groupRegs[0].name : `${cleanRegionName(base)} (Kota/Kabupaten)`;
    });
    const extraProvLabels = provHits
      .filter((p) => !regencyHits.some((r) => r.provinceId === p.id))
      .map((p) => p.name);

    return {
      scope: 'multi_regency',
      provinceIds: Array.from(new Set([...provHits.map((p) => p.id), ...regencyHits.map((r) => r.provinceId)])),
      regencyIds: regencyHits.map((r) => r.id),
      matchedLabels: [...regLabels, ...extraProvLabels],
      isNearbyQuery,
      isComparisonQuery,
    };
  }

  if (regencyHits.length >= 1) {
    return {
      scope: 'regency',
      provinceIds: Array.from(new Set(regencyHits.map((r) => r.provinceId))),
      regencyIds: regencyHits.map((r) => r.id),
      matchedLabels:
        regencyHits.length === 1
          ? [regencyHits[0].name]
          : [formatPublicAreaLabel({ regencyName: regencyHits[0].name.replace(/^(Kota|Kabupaten)\s+/i, '') })],
      isNearbyQuery,
      isComparisonQuery,
    };
  }

  if (provHits.length >= 1) {
    return {
      scope: 'province',
      provinceIds: provHits.map((p) => p.id),
      regencyIds: [],
      matchedLabels: provHits.map((p) => p.name),
      isNearbyQuery,
      isComparisonQuery,
    };
  }

  return {
    scope: 'unspecified',
    provinceIds: [],
    regencyIds: [],
    matchedLabels: [],
    isNearbyQuery,
    isComparisonQuery,
  };
}

export const parseKalimantanLocationsFromText = parseIndonesianLocationsFromText;

export async function getUserPrivateCoordinates(userId: number): Promise<{
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  updatedAt: Date;
} | null> {
  const [row] = await db
    .select()
    .from(locationCoordinates)
    .where(
      and(
        eq(locationCoordinates.entityType, 'user'),
        eq(locationCoordinates.entityId, String(userId)),
        eq(locationCoordinates.consentGranted, true),
      ),
    )
    .limit(1);
  if (!row) return null;
  return {
    latitude: row.latitude,
    longitude: row.longitude,
    accuracyMeters: row.accuracyMeters,
    updatedAt: row.updatedAt,
  };
}

export async function searchAdministrativeRegions(params: {
  q: string;
  level?: string;
  provinceId?: string;
  regencyId?: string;
  limit?: number;
}) {
  const rawQ = (params.q || '').trim();
  const limit = Math.min(Math.max(params.limit ?? 20, 1), 40);
  const altQ = rawQ
    .replace(/palangka\s+raya/gi, 'palangkaraya')
    .replace(/banjar\s+baru/gi, 'banjarbaru')
    .replace(/kota\s+baru/gi, 'kotabaru');
  const pattern1 = `%${rawQ}%`;
  const pattern2 = `%${altQ}%`;
  const level = params.level || 'all';

  const cache = await getRegionDirectoryCache();
  const provMap = new Map(cache.provinces.map((p) => [p.id, p]));
  const regMap = new Map(cache.regencies.map((r) => [r.id, r]));

  const results: Array<{
    id: string;
    name: string;
    level: 'province' | 'regency' | 'district' | 'village';
    provinceId: string;
    provinceName: string;
    regencyId?: string;
    regencyName?: string;
    districtId?: string;
    districtName?: string;
    fullLabel: string;
    latitude?: number | null;
    longitude?: number | null;
  }> = [];

  // Provinces
  if (level === 'all' || level === 'province') {
    const qNorm = normalizeRegionSearchTerm(rawQ);
    for (const p of cache.provinces) {
      if (!qNorm || normalizeRegionSearchTerm(p.name).includes(qNorm)) {
        results.push({
          id: p.id,
          name: p.name,
          level: 'province',
          provinceId: p.id,
          provinceName: p.name,
          fullLabel: p.name,
          latitude: p.latitude,
          longitude: p.longitude,
        });
      }
    }
  }

  // Regencies
  if (level === 'all' || level === 'regency') {
    const qNorm = normalizeRegionSearchTerm(rawQ);
    for (const r of cache.regencies) {
      if (params.provinceId && r.provinceId !== params.provinceId) continue;
      if (!qNorm || normalizeRegionSearchTerm(r.name).includes(qNorm) || (r.capital && normalizeRegionSearchTerm(r.capital).includes(qNorm))) {
        const prov = provMap.get(r.provinceId);
        results.push({
          id: r.id,
          name: r.name,
          level: 'regency',
          provinceId: r.provinceId,
          provinceName: prov?.name || '',
          regencyId: r.id,
          regencyName: r.name,
          fullLabel: `${r.name}, ${prov?.name || ''}`,
          latitude: r.latitude,
          longitude: r.longitude,
        });
      }
    }
  }

  // Districts (DB query when query >= 2 chars, with official dataset fallback)
  if ((level === 'all' || level === 'district') && rawQ.length >= 2 && results.length < limit) {
    const remaining = limit - results.length;
    let distRows: CachedDistrict[] = [];
    try {
      const conds = [or(ilike(districts.name, pattern1), ilike(districts.name, pattern2))];
      if (params.provinceId) conds.push(eq(districts.provinceId, params.provinceId));
      if (params.regencyId) conds.push(eq(districts.regencyId, params.regencyId));
      distRows = await db
        .select({
          id: districts.id,
          regencyId: districts.regencyId,
          provinceId: districts.provinceId,
          name: districts.name,
        })
        .from(districts)
        .where(and(...conds))
        .orderBy(asc(districts.name))
        .limit(remaining);
    } catch (err) {
      console.warn('[locationService] Gagal mencari kecamatan di DB; memakai fallback resmi.', err);
    }
    if (distRows.length === 0) {
      const fb = getOfficialRegionFallback();
      if (fb) {
        const qNorm = normalizeRegionSearchTerm(rawQ);
        const altNorm = normalizeRegionSearchTerm(altQ);
        for (const d of fb.allDistricts) {
          if (params.provinceId && d.provinceId !== params.provinceId) continue;
          if (params.regencyId && d.regencyId !== params.regencyId) continue;
          const nameNorm = normalizeRegionSearchTerm(d.name);
          if (nameNorm.includes(qNorm) || (altNorm && nameNorm.includes(altNorm))) {
            distRows.push(d);
            if (distRows.length >= remaining) break;
          }
        }
      }
    }
    for (const d of distRows) {
      const reg = regMap.get(d.regencyId);
      const prov = provMap.get(d.provinceId);
      results.push({
        id: d.id,
        name: cleanRegionName(d.name),
        level: 'district',
        provinceId: d.provinceId,
        provinceName: prov?.name || '',
        regencyId: d.regencyId,
        regencyName: reg?.name || '',
        districtId: d.id,
        districtName: cleanRegionName(d.name),
        fullLabel: `Kec. ${cleanRegionName(d.name)}, ${reg?.name || ''}, ${prov?.name || ''}`,
        latitude: reg?.latitude ?? null,
        longitude: reg?.longitude ?? null,
      });
    }
  }

  // Villages (DB query when query >= 3 chars, with official dataset fallback)
  if ((level === 'all' || level === 'village') && rawQ.length >= 3 && results.length < limit) {
    const remaining = limit - results.length;
    let villRows: CachedVillage[] = [];
    const fb = getOfficialRegionFallback();
    try {
      const conds = [or(ilike(villages.name, pattern1), ilike(villages.name, pattern2))];
      if (params.provinceId) conds.push(eq(villages.provinceId, params.provinceId));
      if (params.regencyId) conds.push(eq(villages.regencyId, params.regencyId));
      villRows = await db
        .select({
          id: villages.id,
          districtId: villages.districtId,
          regencyId: villages.regencyId,
          provinceId: villages.provinceId,
          name: villages.name,
        })
        .from(villages)
        .where(and(...conds))
        .orderBy(asc(villages.name))
        .limit(remaining);
    } catch (err) {
      console.warn('[locationService] Gagal mencari desa/kelurahan di DB; memakai fallback resmi.', err);
    }
    if (villRows.length === 0 && fb) {
      const qNorm = normalizeRegionSearchTerm(rawQ);
      const altNorm = normalizeRegionSearchTerm(altQ);
      for (const v of fb.allVillages) {
        if (params.provinceId && v.provinceId !== params.provinceId) continue;
        if (params.regencyId && v.regencyId !== params.regencyId) continue;
        const nameNorm = normalizeRegionSearchTerm(v.name);
        if (nameNorm.includes(qNorm) || (altNorm && nameNorm.includes(altNorm))) {
          villRows.push(v);
          if (villRows.length >= remaining) break;
        }
      }
    }
    for (const v of villRows) {
      let distName = fb?.districtsById.get(v.districtId)?.name || '';
      if (!distName) {
        try {
          const [dist] = await db
            .select({ name: districts.name })
            .from(districts)
            .where(eq(districts.id, v.districtId))
            .limit(1);
          distName = dist ? cleanRegionName(dist.name) : '';
        } catch {
          distName = '';
        }
      }
      const reg = regMap.get(v.regencyId);
      const prov = provMap.get(v.provinceId);
      results.push({
        id: v.id,
        name: cleanRegionName(v.name),
        level: 'village',
        provinceId: v.provinceId,
        provinceName: prov?.name || '',
        regencyId: v.regencyId,
        regencyName: reg?.name || '',
        districtId: v.districtId,
        districtName: distName,
        fullLabel: `${cleanRegionName(v.name)}, Kec. ${distName}, ${reg?.name || ''}, ${prov?.name || ''}`,
        latitude: reg?.latitude ?? null,
        longitude: reg?.longitude ?? null,
      });
    }
  }

  return results.slice(0, limit);
}

export async function deleteUserLocationRecord(userId: number): Promise<void> {
  await Promise.all([
    db.delete(userLocations).where(eq(userLocations.userId, userId)),
    db
      .delete(locationCoordinates)
      .where(
        and(
          eq(locationCoordinates.entityType, 'user'),
          eq(locationCoordinates.entityId, String(userId)),
        ),
      ),
  ]);
}

export interface ReverseGeocodedRegion {
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtId: string;
  districtName: string;
  publicLabel: string;
  matchSource: 'nominatim' | 'nearest_centroid';
}

const PROVINCE_ENGLISH_ALIASES: Record<string, string> = {
  'special capital region of jakarta': '31',
  'jakarta': '31',
  'west java': '32',
  'central java': '33',
  'special region of yogyakarta': '34',
  'yogyakarta': '34',
  'east java': '35',
  'banten': '36',
  'bali': '51',
  'west nusa tenggara': '52',
  'east nusa tenggara': '53',
  'west kalimantan': '61',
  'central kalimantan': '62',
  'south kalimantan': '63',
  'east kalimantan': '64',
  'north kalimantan': '65',
  'north sulawesi': '71',
  'central sulawesi': '72',
  'south sulawesi': '73',
  'southeast sulawesi': '74',
  'gorontalo': '75',
  'west sulawesi': '76',
  'north sumatra': '12',
  'west sumatra': '13',
  'south sumatra': '16',
  'aceh': '11',
  'riau': '14',
  'jambi': '15',
  'bengkulu': '17',
  'lampung': '18',
  'bangka belitung islands': '19',
  'riau islands': '21',
  'maluku': '81',
  'north maluku': '82',
  'west papua': '92',
  'papua': '91',
  'south papua': '93',
  'central papua': '94',
  'highland papua': '95',
  'southwest papua': '96',
};

function stripAdminPrefixes(input: string): string {
  return normalizeRegionSearchTerm(input)
    .replace(/^(provinsi|province|daerah istimewa|daerah khusus ibukota|kota administrasi|kota|city of|kabupaten|kab\.?|kecamatan|kec\.?|subdistrict|district)\s+/i, '')
    .replace(/\s+(city|regency|province|district)$/i, '')
    .trim();
}

export async function reverseGeocodeCoordinates(
  latitude: number,
  longitude: number,
): Promise<ReverseGeocodedRegion | null> {
  const cache = await getRegionDirectoryCache();
  if (cache.provinces.length === 0 || cache.regencies.length === 0) {
    return null;
  }

  let matchedProv: CachedProvince | undefined;
  let matchedReg: CachedRegency | undefined;
  let matchedDist: CachedDistrict | undefined;
  let matchSource: 'nominatim' | 'nearest_centroid' = 'nearest_centroid';

  // Step 1: Try OpenStreetMap Nominatim (stateless, discard exact address immediately)
  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', latitude.toFixed(5));
    url.searchParams.set('lon', longitude.toFixed(5));
    url.searchParams.set('zoom', '14');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('accept-language', 'id');

    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'SecondLifeIndonesia/1.0 (https://www.secondlife.web.id)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        address?: Record<string, string | undefined>;
      } | null;
      const addr = json?.address;
      if (addr) {
        const stateCandidates = [addr.state, addr.region, addr.archipelago]
          .filter((v): v is string => Boolean(v && v.trim()));
        for (const raw of stateCandidates) {
          const aliasId = PROVINCE_ENGLISH_ALIASES[raw.trim().toLowerCase()];
          if (aliasId) {
            matchedProv = cache.provinces.find((p) => p.id === aliasId);
            if (matchedProv) break;
          }
          const norm = stripAdminPrefixes(raw);
          matchedProv = cache.provinces.find(
            (p) => stripAdminPrefixes(p.name) === norm || stripAdminPrefixes(p.name).includes(norm),
          );
          if (matchedProv) break;
        }

        const regCandidates = [
          addr.city,
          addr.municipality,
          addr.county,
          addr.regency,
          addr.state_district,
          addr.town,
        ].filter((v): v is string => Boolean(v && v.trim()));
        const regPool = matchedProv
          ? cache.regencies.filter((r) => r.provinceId === matchedProv!.id)
          : cache.regencies;
        for (const raw of regCandidates) {
          const rawLower = raw.trim().toLowerCase();
          const norm = stripAdminPrefixes(raw);
          if (!norm) continue;
          const prefersCity = /\b(kota|city)\b/i.test(rawLower);
          const prefersKab = /\b(kab|kabupaten|regency)\b/i.test(rawLower);
          const exactMatches = regPool.filter((r) => stripAdminPrefixes(r.name) === norm);
          if (exactMatches.length > 0) {
            matchedReg =
              (prefersCity && exactMatches.find((r) => r.type === 'kota' || /^kota\b/i.test(r.name))) ||
              (prefersKab && exactMatches.find((r) => r.type === 'kabupaten' || /^kabupaten\b/i.test(r.name))) ||
              exactMatches[0];
          } else {
            matchedReg = regPool.find((r) => {
              const rNorm = stripAdminPrefixes(r.name);
              return rNorm.length >= 3 && (rNorm.includes(norm) || norm.includes(rNorm));
            });
          }
          if (matchedReg) {
            if (!matchedProv) {
              matchedProv = cache.provinces.find((p) => p.id === matchedReg!.provinceId);
            }
            break;
          }
        }

        if (matchedReg) {
          const distCandidates = [
            addr.city_district,
            addr.suburb,
            addr.district,
            addr.municipality,
            addr.town,
            addr.village,
            addr.neighbourhood,
          ].filter((v): v is string => Boolean(v && v.trim()));
          const { districts: distRows } = await getDistrictsByRegencyCached(matchedReg.id);
          for (const raw of distCandidates) {
            const norm = stripAdminPrefixes(raw);
            if (!norm || norm.length < 3) continue;
            matchedDist =
              distRows.find((d) => stripAdminPrefixes(d.name) === norm) ||
              distRows.find((d) => {
                const dNorm = stripAdminPrefixes(d.name);
                return dNorm.includes(norm) || norm.includes(dNorm);
              });
            if (matchedDist) break;
          }
          matchSource = 'nominatim';
        }
      }
    }
  } catch {
    // Silent fallback to nearest official regency centroid (do NOT log user coordinates)
  }

  // Step 2: Nearest official Indonesian regency centroid fallback
  if (!matchedReg) {
    let bestReg: CachedRegency | undefined;
    let bestKm = Infinity;
    for (const r of cache.regencies) {
      if (r.latitude === null || r.longitude === null) continue;
      const km = haversineDistanceKm(latitude, longitude, r.latitude, r.longitude);
      if (km < bestKm) {
        bestKm = km;
        bestReg = r;
      }
    }
    if (!bestReg || bestKm > 500) {
      return null;
    }
    matchedReg = bestReg;
    matchedProv = cache.provinces.find((p) => p.id === bestReg!.provinceId);
    matchSource = 'nearest_centroid';
  }

  if (!matchedProv) {
    matchedProv = cache.provinces.find((p) => p.id === matchedReg!.provinceId);
  }
  if (!matchedProv) return null;

  const provName = cleanRegionName(matchedProv.name);
  const regName = cleanRegionName(matchedReg.name);
  const distName = matchedDist ? cleanRegionName(matchedDist.name) : '';

  return {
    provinceId: matchedProv.id,
    provinceName: provName,
    regencyId: matchedReg.id,
    regencyName: regName,
    districtId: matchedDist?.id || '',
    districtName: distName,
    publicLabel: formatPublicAreaLabel({
      districtName: distName || null,
      regencyName: regName,
      provinceName: provName,
      includeVillage: false,
    }),
    matchSource,
  };
}

