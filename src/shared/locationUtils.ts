export interface ProvinceSummary {
  id: string;
  name: string;
  shortName: string;
  aliases: string[];
  capital: string;
  latitude: number;
  longitude: number;
  regencyCount: number;
}

export const KALIMANTAN_PROVINCES: readonly ProvinceSummary[] = [
  {
    id: '61',
    name: 'Kalimantan Barat',
    shortName: 'Kalbar',
    aliases: ['kalbar', 'kalimantan barat', 'west kalimantan', 'pontianak'],
    capital: 'Pontianak',
    latitude: -0.0221,
    longitude: 109.3381,
    regencyCount: 14,
  },
  {
    id: '62',
    name: 'Kalimantan Tengah',
    shortName: 'Kalteng',
    aliases: ['kalteng', 'kalimantan tengah', 'central kalimantan', 'palangka raya', 'palangkaraya'],
    capital: 'Palangka Raya',
    latitude: -2.174,
    longitude: 113.8803,
    regencyCount: 14,
  },
  {
    id: '63',
    name: 'Kalimantan Selatan',
    shortName: 'Kalsel',
    aliases: ['kalsel', 'kalimantan selatan', 'south kalimantan', 'banjarmasin', 'banjarbaru'],
    capital: 'Banjarbaru',
    latitude: -3.4418,
    longitude: 114.8309,
    regencyCount: 13,
  },
  {
    id: '64',
    name: 'Kalimantan Timur',
    shortName: 'Kaltim',
    aliases: ['kaltim', 'kalimantan timur', 'east kalimantan', 'samarinda', 'balikpapan', 'bontang'],
    capital: 'Samarinda',
    latitude: -0.4914,
    longitude: 117.146,
    regencyCount: 10,
  },
  {
    id: '65',
    name: 'Kalimantan Utara',
    shortName: 'Kaltara',
    aliases: ['kaltara', 'kalimantan utara', 'north kalimantan', 'tarakan', 'tanjung selor', 'bulungan'],
    capital: 'Tanjung Selor',
    latitude: 2.8375,
    longitude: 117.3653,
    regencyCount: 5,
  },
] as const;

export const KALIMANTAN_CENTER = { lat: 0.2, lng: 114.2 };
export const SAMARINDA_CENTER = { lat: -0.4914, lng: 117.146 };

export interface AdminRegionOption {
  id: string;
  name: string;
  type?: string;
  provinceId?: string;
  regencyId?: string;
  districtId?: string;
  capital?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  level?: 'province' | 'regency' | 'district' | 'village';
  fullLabel?: string;
}

export interface LocationHierarchyValue {
  provinceId: string;
  provinceName?: string;
  regencyId: string;
  regencyName?: string;
  districtId?: string;
  districtName?: string;
  villageId?: string;
  villageName?: string;
}

export type LocationScope = 'all_kalimantan' | 'province' | 'regency' | 'district' | 'nearby';

export const SERVICE_DIRECTORY_TYPES = [
  { key: 'penjahit', label: 'Penjahit', color: '#B8DED8' },
  { key: 'pengrajin_pengolah', label: 'Pengrajin Pengolah Kain', color: '#287A70' },
  { key: 'jasa_perbaikan', label: 'Jasa Perbaikan', color: '#E8DFC0' },
  { key: 'jasa_upcycling', label: 'Jasa Upcycling', color: '#FDE5EE' },
  { key: 'pengangkutan_material', label: 'Jasa Pengangkutan', color: '#E5E7EB' },
  { key: 'bank_sampah', label: 'Bank Sampah', color: '#8DBAB3' },
  { key: 'pusat_daur_ulang', label: 'Pusat Daur Ulang', color: '#B8DED8' },
  { key: 'pengelola_sampah', label: 'Pengelola Sampah', color: '#8DBAB3' },
  { key: 'fasilitas_pengolahan', label: 'Fasilitas Pengolahan', color: '#D1FAE5' },
] as const;

export type ServiceDirectoryType = (typeof SERVICE_DIRECTORY_TYPES)[number]['key'];

export function getServiceTypeLabel(key: string): string {
  return SERVICE_DIRECTORY_TYPES.find((t) => t.key === key)?.label || key;
}

export function cleanRegionName(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^Kota\s+Palangkaraya$/i, 'Kota Palangka Raya')
    .replace(/^Kota\s+Banjar\s+Baru$/i, 'Kota Banjarbaru')
    .replace(/^Kabupaten\s+Kota\s+Baru$/i, 'Kabupaten Kotabaru');
}

export function formatShortRegencyName(raw: string | null | undefined): string {
  if (!raw) return '';
  return cleanRegionName(raw).replace(/^(Kota|Kabupaten|Kab\.)\s+/i, '');
}

export function formatPublicAreaLabel(input: {
  villageName?: string | null;
  districtName?: string | null;
  regencyName?: string | null;
  provinceName?: string | null;
  includeVillage?: boolean;
}): string {
  const parts: string[] = [];
  if (input.includeVillage && input.villageName) parts.push(cleanRegionName(input.villageName));
  if (input.districtName) parts.push(`Kec. ${cleanRegionName(input.districtName).replace(/^Kec\.\s*/i, '')}`);
  if (input.regencyName) parts.push(cleanRegionName(input.regencyName));
  if (input.provinceName) parts.push(cleanRegionName(input.provinceName));
  return parts.join(', ');
}

export function normalizeRegionSearchTerm(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\bpalangka\s+raya\b/g, 'palangkaraya')
    .replace(/\bbanjar\s+baru\b/g, 'banjarbaru')
    .replace(/\bkota\s+baru\b/g, 'kotabaru')
    .replace(/\bkalbar\b/g, 'kalimantan barat')
    .replace(/\bkalteng\b/g, 'kalimantan tengah')
    .replace(/\bkalsel\b/g, 'kalimantan selatan')
    .replace(/\bkaltim\b/g, 'kalimantan timur')
    .replace(/\bkaltara\b/g, 'kalimantan utara')
    .replace(/\bkab\.?\s+/g, 'kabupaten ');
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistanceKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`;
}

export function getProvinceById(id: string | null | undefined): ProvinceSummary | undefined {
  if (!id) return undefined;
  return KALIMANTAN_PROVINCES.find((p) => p.id === id);
}

export const REGENCY_TO_PROVINCE_PREFIX = (regencyId?: string | null): string | undefined => {
  if (!regencyId) return undefined;
  const prefix = regencyId.slice(0, 2);
  return ['61', '62', '63', '64', '65'].includes(prefix) ? prefix : undefined;
};
