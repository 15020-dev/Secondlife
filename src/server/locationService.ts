import { and, asc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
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

let regionCache: {
  loadedAt: number;
  provinces: CachedProvince[];
  regencies: CachedRegency[];
} | null = null;

export async function getRegionDirectoryCache(): Promise<{
  provinces: CachedProvince[];
  regencies: CachedRegency[];
}> {
  if (regionCache && Date.now() - regionCache.loadedAt < 10 * 60 * 1000) {
    return regionCache;
  }
  const [provRows, regRows] = await Promise.all([
    db.select().from(provinces).orderBy(asc(provinces.id)),
    db.select().from(regencies).orderBy(asc(regencies.id)),
  ]);
  regionCache = {
    loadedAt: Date.now(),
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

export function legacyLocationKeyFromRegencyName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('samarinda')) return 'samarinda';
  if (lower.includes('balikpapan')) return 'balikpapan';
  return cleanRegionName(name)
    .toLowerCase()
    .replace(/^(kota|kabupaten)\s+/i, '')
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

  // Support legacy 'samarinda' / 'balikpapan' or region name passed via legacyLocation
  if (!regencyId && input.legacyLocation) {
    const clean = normalizeRegionSearchTerm(input.legacyLocation);
    if (/^6[1-5]\.\d{2}$/.test(clean)) {
      regencyId = clean;
    } else if (/^6[1-5]$/.test(clean)) {
      provinceId = clean;
    } else if (clean.includes('samarinda')) {
      regencyId = '64.72';
    } else if (clean.includes('balikpapan')) {
      regencyId = '64.71';
    } else if (clean) {
      const cache = await getRegionDirectoryCache();
      const hitReg = cache.regencies.find(
        (r) =>
          normalizeRegionSearchTerm(r.name) === clean ||
          normalizeRegionSearchTerm(r.name.replace(/^(kota|kabupaten)\s+/i, '')) === clean ||
          (r.capital && normalizeRegionSearchTerm(r.capital) === clean),
      );
      if (hitReg) {
        regencyId = hitReg.id;
        provinceId = hitReg.provinceId;
      }
    }
  }

  // If villageId given, deduce parents cleanly
  let villRow: typeof villages.$inferSelect | undefined;
  if (villageId) {
    [villRow] = await db.select().from(villages).where(eq(villages.id, villageId)).limit(1);
    if (!villRow) {
      throw new Error('Desa/kelurahan yang dipilih tidak ditemukan dalam data resmi Kalimantan.');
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
  let distRow: typeof districts.$inferSelect | undefined;
  if (effectiveDistrictId) {
    [distRow] = await db
      .select()
      .from(districts)
      .where(eq(districts.id, effectiveDistrictId))
      .limit(1);
    if (!distRow) {
      throw new Error('Kecamatan yang dipilih tidak ditemukan dalam data resmi Kalimantan.');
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

  const [regRow] = await db
    .select()
    .from(regencies)
    .where(eq(regencies.id, effectiveRegencyId))
    .limit(1);
  if (!regRow) {
    throw new Error('Kabupaten/kota yang dipilih tidak ditemukan dalam data resmi Kalimantan.');
  }
  if (provinceId && regRow.provinceId !== provinceId) {
    throw new Error('Kabupaten/kota tidak sesuai dengan provinsi yang dipilih.');
  }

  const [provRow] = await db
    .select()
    .from(provinces)
    .where(eq(provinces.id, regRow.provinceId))
    .limit(1);
  if (!provRow) {
    throw new Error('Provinsi tidak ditemukan dalam data resmi Kalimantan.');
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

export interface ParsedKalimantanIntent {
  scope: 'all_kalimantan' | 'province' | 'regency' | 'multi_regency' | 'unspecified';
  provinceIds: string[];
  regencyIds: string[];
  matchedLabels: string[];
  isNearbyQuery: boolean;
  isComparisonQuery: boolean;
}

/**
 * Dynamic DB-backed resolver for natural-language Indonesian prompts covering
 * all 5 provinces and all 56 official kabupaten/kota of Pulau Kalimantan.
 */
export async function parseKalimantanLocationsFromText(
  rawText: string,
): Promise<ParsedKalimantanIntent> {
  const lower = normalizeRegionSearchTerm(rawText || '');
  const cache = await getRegionDirectoryCache();

  const isNearbyQuery =
    /\b(terdekat|dekat saya|sekitar saya|lokasi saya|di dekat|radius|jarak)\b/.test(lower);
  const isComparisonQuery = /\b(bandingkan|perbandingan|vs|dibanding|antara)\b/.test(lower);

  if (
    /\b(seluruh kalimantan|semua kalimantan|semua provinsi|pulau kalimantan|semua lokasi|se-?kalimantan)\b/.test(
      lower,
    )
  ) {
    return {
      scope: 'all_kalimantan',
      provinceIds: cache.provinces.map((p) => p.id),
      regencyIds: [],
      matchedLabels: ['Seluruh Pulau Kalimantan'],
      isNearbyQuery,
      isComparisonQuery,
    };
  }

  const regencyHits: CachedRegency[] = [];
  const regencySeen = new Set<string>();
  // Match longer names first to avoid e.g. "banjar" swallowing "banjarmasin" or "banjarbaru"
  const sortedRegs = [...cache.regencies].sort((a, b) => b.name.length - a.name.length);
  for (const r of sortedRegs) {
    const shortName = normalizeRegionSearchTerm(r.name.replace(/^(kota|kabupaten)\s+/i, ''));
    const fullNorm = normalizeRegionSearchTerm(r.name);
    const capitalNorm = r.capital ? normalizeRegionSearchTerm(r.capital) : '';

    // Avoid overly generic short matches colliding with substring of longer city names
    const escapedShort = shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedFull = fullNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matchFull = new RegExp(`\\b${escapedFull}\\b`).test(lower);
    const matchShort = shortName.length >= 4 && new RegExp(`\\b${escapedShort}\\b`).test(lower);
    const matchCapital =
      capitalNorm.length >= 5 &&
      new RegExp(`\\b${capitalNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower);

    if ((matchFull || matchShort || matchCapital) && !regencySeen.has(r.id)) {
      // Special guard: "banjar" only counts if neither "banjarmasin" nor "banjarbaru" matched at the exact word
      if (shortName === 'banjar' && (lower.includes('banjarmasin') || lower.includes('banjarbaru'))) {
        if (!/\bkabupaten\s+banjar\b|\bkab\.?\s*banjar\b/.test(lower)) continue;
      }
      // Special guard: "kutai" requires full name
      if (shortName === 'paser' && lower.includes('penajam paser utara')) {
        if (!/\bkabupaten\s+paser\b|\bkab\.?\s*paser\b/.test(lower)) continue;
      }
      // Special guard: "barito" etc. already full names (e.g. "barito utara"), safe
      regencySeen.add(r.id);
      regencyHits.push(r);
    }
  }

  const provHits: CachedProvince[] = [];
  const provSeen = new Set<string>();
  for (const p of cache.provinces) {
    const pNorm = normalizeRegionSearchTerm(p.name);
    if (new RegExp(`\\b${pNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)) {
      provSeen.add(p.id);
      provHits.push(p);
    }
  }

  if (regencyHits.length >= 2) {
    return {
      scope: 'multi_regency',
      provinceIds: Array.from(new Set([...provHits.map((p) => p.id), ...regencyHits.map((r) => r.provinceId)])),
      regencyIds: regencyHits.map((r) => r.id),
      matchedLabels: regencyHits.map((r) => r.name),
      isNearbyQuery,
      isComparisonQuery,
    };
  }
  if (regencyHits.length === 1) {
    return {
      scope: 'regency',
      provinceIds: [regencyHits[0].provinceId],
      regencyIds: [regencyHits[0].id],
      matchedLabels: [regencyHits[0].name],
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

  // Districts (DB query when query >= 2 chars)
  if ((level === 'all' || level === 'district') && rawQ.length >= 2 && results.length < limit) {
    const conds = [or(ilike(districts.name, pattern1), ilike(districts.name, pattern2))];
    if (params.provinceId) conds.push(eq(districts.provinceId, params.provinceId));
    if (params.regencyId) conds.push(eq(districts.regencyId, params.regencyId));
    const distRows = await db
      .select()
      .from(districts)
      .where(and(...conds))
      .orderBy(asc(districts.name))
      .limit(limit - results.length);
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

  // Villages (DB query when query >= 3 chars)
  if ((level === 'all' || level === 'village') && rawQ.length >= 3 && results.length < limit) {
    const conds = [or(ilike(villages.name, pattern1), ilike(villages.name, pattern2))];
    if (params.provinceId) conds.push(eq(villages.provinceId, params.provinceId));
    if (params.regencyId) conds.push(eq(villages.regencyId, params.regencyId));
    const villRows = await db
      .select()
      .from(villages)
      .where(and(...conds))
      .orderBy(asc(villages.name))
      .limit(limit - results.length);
    for (const v of villRows) {
      const [dist] = await db
        .select({ name: districts.name })
        .from(districts)
        .where(eq(districts.id, v.districtId))
        .limit(1);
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
        districtName: dist ? cleanRegionName(dist.name) : '',
        fullLabel: `${cleanRegionName(v.name)}, Kec. ${dist ? cleanRegionName(dist.name) : ''}, ${reg?.name || ''}, ${prov?.name || ''}`,
        latitude: reg?.latitude ?? null,
        longitude: reg?.longitude ?? null,
      });
    }
  }

  return results.slice(0, limit);
}
