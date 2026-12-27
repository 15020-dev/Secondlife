import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  districts,
  locationCoordinates,
  materialLocations,
  materialRequests,
  materials,
  provinces,
  regencies,
  smartMaterialAnalyses,
  userLocations,
  users,
  villages,
} from './schema.ts';

interface RegionFile {
  source: string;
  extractedAt: string;
  provinces: Array<{
    id: string;
    name: string;
    capital: string | null;
    latitude: number | null;
    longitude: number | null;
    timezoneOffset: number | null;
  }>;
  regencies: Array<{
    id: string;
    provinceId: string;
    name: string;
    type: string;
    capital: string | null;
    latitude: number | null;
    longitude: number | null;
    timezoneOffset: number | null;
  }>;
  districts: Array<{
    id: string;
    regencyId: string;
    provinceId: string;
    name: string;
  }>;
  villages: Array<{
    id: string;
    districtId: string;
    regencyId: string;
    provinceId: string;
    name: string;
  }>;
}

function toSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function seedIndonesiaRegions(opts?: {
  skipLegacyBackfill?: boolean;
}): Promise<{
  provinces: number;
  regencies: number;
  districts: number;
  villages: number;
  coordinates: number;
  backfilledUsers: number;
  backfilledMaterials: number;
}> {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const dataPath = path.join(dir, 'data', 'indonesia-regions.json');
  const raw = fs.readFileSync(dataPath, 'utf8');
  const data = JSON.parse(raw) as RegionFile;

  // 1. All 38 Provinces
  for (const batch of chunk(data.provinces, 50)) {
    await db
      .insert(provinces)
      .values(
        batch.map((p) => ({
          id: p.id,
          name: p.name,
          slug: toSlug(p.name),
          capital: p.capital,
          latitude: p.latitude,
          longitude: p.longitude,
          timezoneOffset: p.timezoneOffset,
          source: data.source,
        })),
      )
      .onConflictDoUpdate({
        target: provinces.id,
        set: {
          name: sql`excluded.name`,
          slug: sql`excluded.slug`,
          capital: sql`excluded.capital`,
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
          timezoneOffset: sql`excluded.timezone_offset`,
          source: sql`excluded.source`,
          updatedAt: new Date(),
        },
      });
  }

  // 2. All 514 Regencies / Cities
  for (const batch of chunk(data.regencies, 200)) {
    await db
      .insert(regencies)
      .values(
        batch.map((r) => ({
          id: r.id,
          provinceId: r.provinceId,
          name: r.name,
          slug: toSlug(r.name),
          type: r.type,
          capital: r.capital,
          latitude: r.latitude,
          longitude: r.longitude,
          timezoneOffset: r.timezoneOffset,
        })),
      )
      .onConflictDoUpdate({
        target: regencies.id,
        set: {
          provinceId: sql`excluded.province_id`,
          name: sql`excluded.name`,
          slug: sql`excluded.slug`,
          type: sql`excluded.type`,
          capital: sql`excluded.capital`,
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
          timezoneOffset: sql`excluded.timezone_offset`,
          updatedAt: new Date(),
        },
      });
  }

  // 3. All 7,285 Districts (Kecamatan)
  for (const batch of chunk(data.districts, 500)) {
    await db
      .insert(districts)
      .values(
        batch.map((d) => ({
          id: d.id,
          regencyId: d.regencyId,
          provinceId: d.provinceId,
          name: d.name,
          slug: toSlug(d.name),
        })),
      )
      .onConflictDoUpdate({
        target: districts.id,
        set: {
          regencyId: sql`excluded.regency_id`,
          provinceId: sql`excluded.province_id`,
          name: sql`excluded.name`,
          slug: sql`excluded.slug`,
          updatedAt: new Date(),
        },
      });
  }

  // 4. All 83,762 Villages (Kelurahan / Desa)
  for (const batch of chunk(data.villages, 1000)) {
    await db
      .insert(villages)
      .values(
        batch.map((v) => ({
          id: v.id,
          districtId: v.districtId,
          regencyId: v.regencyId,
          provinceId: v.provinceId,
          name: v.name,
          slug: toSlug(v.name),
        })),
      )
      .onConflictDoUpdate({
        target: villages.id,
        set: {
          districtId: sql`excluded.district_id`,
          regencyId: sql`excluded.regency_id`,
          provinceId: sql`excluded.province_id`,
          name: sql`excluded.name`,
          slug: sql`excluded.slug`,
          updatedAt: new Date(),
        },
      });
  }

  // 5. Public centroids for all 38 provinces and 514 regencies in location_coordinates
  const coordRows = [
    ...data.provinces
      .filter((p) => p.latitude !== null && p.longitude !== null)
      .map((p) => ({
        entityType: 'province',
        entityId: p.id,
        latitude: p.latitude!,
        longitude: p.longitude!,
        precisionLevel: 'province',
        isPublic: true,
        consentGranted: true,
        source: 'kepmendagri_capital',
      })),
    ...data.regencies
      .filter((r) => r.latitude !== null && r.longitude !== null)
      .map((r) => ({
        entityType: 'regency',
        entityId: r.id,
        latitude: r.latitude!,
        longitude: r.longitude!,
        precisionLevel: 'regency',
        isPublic: true,
        consentGranted: true,
        source: 'kepmendagri_capital',
      })),
  ];
  for (const batch of chunk(coordRows, 250)) {
    await db
      .insert(locationCoordinates)
      .values(batch)
      .onConflictDoUpdate({
        target: [locationCoordinates.entityType, locationCoordinates.entityId],
        set: {
          latitude: sql`excluded.latitude`,
          longitude: sql`excluded.longitude`,
          updatedAt: new Date(),
        },
      });
  }

  if (opts?.skipLegacyBackfill) {
    return {
      provinces: data.provinces.length,
      regencies: data.regencies.length,
      districts: data.districts.length,
      villages: data.villages.length,
      coordinates: coordRows.length,
      backfilledUsers: 0,
      backfilledMaterials: 0,
    };
  }

  // 6. Backfill any legacy rows that have regencyId == null using their location string safely
  const provMap = new Map(data.provinces.map((p) => [p.id, p]));
  const resolveRegionByText = (rawText: string) => {
    const clean = (rawText || '').trim().toLowerCase();
    if (!clean) return null;
    if (clean === 'balikpapan' || clean.includes('balikpapan')) {
      return { provinceId: '64', regencyId: '64.71', label: 'Kota Balikpapan, Kalimantan Timur' };
    }
    if (clean === 'samarinda' || clean.includes('samarinda')) {
      return { provinceId: '64', regencyId: '64.72', label: 'Kota Samarinda, Kalimantan Timur' };
    }
    const foundReg = data.regencies.find(
      (r) =>
        r.id.toLowerCase() === clean ||
        r.name.toLowerCase() === clean ||
        r.name.replace(/^(kota|kabupaten)\s+/i, '').toLowerCase() === clean,
    );
    if (!foundReg) return null;
    const prov = provMap.get(foundReg.provinceId);
    return {
      provinceId: foundReg.provinceId,
      regencyId: foundReg.id,
      label: prov ? `${foundReg.name}, ${prov.name}` : foundReg.name,
    };
  };

  const legacyUsers = await db.select().from(users).where(isNull(users.regencyId));
  let backfilledUsers = 0;
  for (const u of legacyUsers) {
    const mapped = resolveRegionByText(u.location);
    if (!mapped) continue;
    await db
      .update(users)
      .set({ provinceId: mapped.provinceId, regencyId: mapped.regencyId })
      .where(eq(users.id, u.id));
    await db
      .insert(userLocations)
      .values({
        userId: u.id,
        provinceId: mapped.provinceId,
        regencyId: mapped.regencyId,
        publicAreaLabel: mapped.label,
        shareDistrictPublicly: true,
      })
      .onConflictDoNothing();
    backfilledUsers++;
  }

  const legacyMaterials = await db.select().from(materials).where(isNull(materials.regencyId));
  let backfilledMaterials = 0;
  for (const m of legacyMaterials) {
    const mapped = resolveRegionByText(m.location);
    if (!mapped) continue;
    const regInfo = data.regencies.find((r) => r.id === mapped.regencyId);
    await db
      .update(materials)
      .set({ provinceId: mapped.provinceId, regencyId: mapped.regencyId })
      .where(eq(materials.id, m.id));
    await db
      .insert(materialLocations)
      .values({
        materialId: m.id,
        provinceId: mapped.provinceId,
        regencyId: mapped.regencyId,
        publicAreaLabel: mapped.label,
        latitude: regInfo?.latitude ?? null,
        longitude: regInfo?.longitude ?? null,
        isExactPrivate: false,
      })
      .onConflictDoNothing();
    backfilledMaterials++;
  }

  const legacyReqs = await db
    .select()
    .from(materialRequests)
    .where(isNull(materialRequests.regencyId));
  for (const r of legacyReqs) {
    const mapped = resolveRegionByText(r.locationPreference);
    if (!mapped) continue;
    await db
      .update(materialRequests)
      .set({
        provinceId: mapped.provinceId,
        regencyId: mapped.regencyId,
        locationScope: 'regency',
      })
      .where(eq(materialRequests.id, r.id));
  }

  const legacyAnalyses = await db
    .select()
    .from(smartMaterialAnalyses)
    .where(isNull(smartMaterialAnalyses.regencyId));
  for (const a of legacyAnalyses) {
    const mapped = resolveRegionByText(a.location);
    if (!mapped) continue;
    await db
      .update(smartMaterialAnalyses)
      .set({ provinceId: mapped.provinceId, regencyId: mapped.regencyId })
      .where(eq(smartMaterialAnalyses.id, a.id));
  }

  return {
    provinces: data.provinces.length,
    regencies: data.regencies.length,
    districts: data.districts.length,
    villages: data.villages.length,
    coordinates: coordRows.length,
    backfilledUsers,
    backfilledMaterials,
  };
}

// Direct CLI execution support
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedIndonesiaRegions()
    .then((summary) => {
      console.log('Seed Indonesia regions completed:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed Indonesia regions failed:', err);
      process.exit(1);
    });
}
