export interface ProvinceSummary {
  id: string;
  name: string;
  shortName: string;
  islandGroup:
    | 'Sumatera'
    | 'Jawa'
    | 'Bali & Nusa Tenggara'
    | 'Kalimantan'
    | 'Sulawesi'
    | 'Maluku & Papua';
  aliases: string[];
  capital: string;
  latitude: number;
  longitude: number;
  regencyCount: number;
}

export const INDONESIA_PROVINCES: readonly ProvinceSummary[] = [
  { id: '11', name: 'Aceh', shortName: 'Aceh', islandGroup: 'Sumatera', aliases: ['aceh', 'nad', 'nanggroe aceh darussalam', 'banda aceh'], capital: 'Banda Aceh', latitude: 5.5705, longitude: 95.3408, regencyCount: 23 },
  { id: '12', name: 'Sumatera Utara', shortName: 'Sumut', islandGroup: 'Sumatera', aliases: ['sumut', 'sumatera utara', 'north sumatra', 'medan'], capital: 'Medan', latitude: 3.5806, longitude: 98.672, regencyCount: 33 },
  { id: '13', name: 'Sumatera Barat', shortName: 'Sumbar', islandGroup: 'Sumatera', aliases: ['sumbar', 'sumatera barat', 'west sumatra', 'padang'], capital: 'Padang', latitude: -0.9478, longitude: 100.3712, regencyCount: 19 },
  { id: '14', name: 'Riau', shortName: 'Riau', islandGroup: 'Sumatera', aliases: ['riau', 'pekanbaru'], capital: 'Pekanbaru', latitude: 0.5177, longitude: 101.454, regencyCount: 12 },
  { id: '15', name: 'Jambi', shortName: 'Jambi', islandGroup: 'Sumatera', aliases: ['jambi'], capital: 'Jambi', latitude: -1.6105, longitude: 103.6119, regencyCount: 11 },
  { id: '16', name: 'Sumatera Selatan', shortName: 'Sumsel', islandGroup: 'Sumatera', aliases: ['sumsel', 'sumatera selatan', 'south sumatra', 'palembang'], capital: 'Palembang', latitude: -2.9906, longitude: 104.7495, regencyCount: 17 },
  { id: '17', name: 'Bengkulu', shortName: 'Bengkulu', islandGroup: 'Sumatera', aliases: ['bengkulu'], capital: 'Bengkulu', latitude: -3.7924, longitude: 102.2654, regencyCount: 10 },
  { id: '18', name: 'Lampung', shortName: 'Lampung', islandGroup: 'Sumatera', aliases: ['lampung', 'bandar lampung'], capital: 'Bandar Lampung', latitude: -5.4294, longitude: 105.261, regencyCount: 15 },
  { id: '19', name: 'Kepulauan Bangka Belitung', shortName: 'Babel', islandGroup: 'Sumatera', aliases: ['babel', 'bangka belitung', 'kepulauan bangka belitung', 'pangkalpinang', 'pangkal pinang'], capital: 'Pangkalpinang', latitude: -2.1312, longitude: 106.1135, regencyCount: 7 },
  { id: '21', name: 'Kepulauan Riau', shortName: 'Kepri', islandGroup: 'Sumatera', aliases: ['kepri', 'kepulauan riau', 'tanjung pinang', 'tanjungpinang', 'batam'], capital: 'Tanjungpinang', latitude: 0.9168, longitude: 104.4567, regencyCount: 7 },
  { id: '31', name: 'DKI Jakarta', shortName: 'Jakarta', islandGroup: 'Jawa', aliases: ['dki', 'dki jakarta', 'jakarta', 'daerah khusus ibukota jakarta'], capital: 'Jakarta Pusat', latitude: -6.1754, longitude: 106.8272, regencyCount: 6 },
  { id: '32', name: 'Jawa Barat', shortName: 'Jabar', islandGroup: 'Jawa', aliases: ['jabar', 'jawa barat', 'west java', 'bandung'], capital: 'Bandung', latitude: -6.9175, longitude: 107.6191, regencyCount: 27 },
  { id: '33', name: 'Jawa Tengah', shortName: 'Jateng', islandGroup: 'Jawa', aliases: ['jateng', 'jawa tengah', 'central java', 'semarang'], capital: 'Semarang', latitude: -6.9932, longitude: 110.4203, regencyCount: 35 },
  { id: '34', name: 'Daerah Istimewa Yogyakarta', shortName: 'DIY', islandGroup: 'Jawa', aliases: ['diy', 'yogyakarta', 'jogja', 'jogjakarta', 'daerah istimewa yogyakarta'], capital: 'Yogyakarta', latitude: -7.7956, longitude: 110.3695, regencyCount: 5 },
  { id: '35', name: 'Jawa Timur', shortName: 'Jatim', islandGroup: 'Jawa', aliases: ['jatim', 'jawa timur', 'east java', 'surabaya'], capital: 'Surabaya', latitude: -7.2575, longitude: 112.7521, regencyCount: 38 },
  { id: '36', name: 'Banten', shortName: 'Banten', islandGroup: 'Jawa', aliases: ['banten', 'serang', 'tangerang'], capital: 'Serang', latitude: -6.12, longitude: 106.1503, regencyCount: 8 },
  { id: '51', name: 'Bali', shortName: 'Bali', islandGroup: 'Bali & Nusa Tenggara', aliases: ['bali', 'denpasar'], capital: 'Denpasar', latitude: -8.6705, longitude: 115.2126, regencyCount: 9 },
  { id: '52', name: 'Nusa Tenggara Barat', shortName: 'NTB', islandGroup: 'Bali & Nusa Tenggara', aliases: ['ntb', 'nusa tenggara barat', 'mataram', 'lombok'], capital: 'Mataram', latitude: -8.5833, longitude: 116.1167, regencyCount: 10 },
  { id: '53', name: 'Nusa Tenggara Timur', shortName: 'NTT', islandGroup: 'Bali & Nusa Tenggara', aliases: ['ntt', 'nusa tenggara timur', 'kupang'], capital: 'Kupang', latitude: -10.1772, longitude: 123.607, regencyCount: 22 },
  { id: '61', name: 'Kalimantan Barat', shortName: 'Kalbar', islandGroup: 'Kalimantan', aliases: ['kalbar', 'kalimantan barat', 'west kalimantan', 'pontianak'], capital: 'Pontianak', latitude: -0.0221, longitude: 109.3381, regencyCount: 14 },
  { id: '62', name: 'Kalimantan Tengah', shortName: 'Kalteng', islandGroup: 'Kalimantan', aliases: ['kalteng', 'kalimantan tengah', 'central kalimantan', 'palangka raya', 'palangkaraya'], capital: 'Palangka Raya', latitude: -2.174, longitude: 113.8803, regencyCount: 14 },
  { id: '63', name: 'Kalimantan Selatan', shortName: 'Kalsel', islandGroup: 'Kalimantan', aliases: ['kalsel', 'kalimantan selatan', 'south kalimantan', 'banjarmasin', 'banjarbaru'], capital: 'Banjarbaru', latitude: -3.4418, longitude: 114.8309, regencyCount: 13 },
  { id: '64', name: 'Kalimantan Timur', shortName: 'Kaltim', islandGroup: 'Kalimantan', aliases: ['kaltim', 'kalimantan timur', 'east kalimantan', 'samarinda', 'balikpapan', 'bontang'], capital: 'Samarinda', latitude: -0.4914, longitude: 117.146, regencyCount: 10 },
  { id: '65', name: 'Kalimantan Utara', shortName: 'Kaltara', islandGroup: 'Kalimantan', aliases: ['kaltara', 'kalimantan utara', 'north kalimantan', 'tarakan', 'tanjung selor', 'bulungan'], capital: 'Tanjung Selor', latitude: 2.8375, longitude: 117.3653, regencyCount: 5 },
  { id: '71', name: 'Sulawesi Utara', shortName: 'Sulut', islandGroup: 'Sulawesi', aliases: ['sulut', 'sulawesi utara', 'manado'], capital: 'Manado', latitude: 1.4748, longitude: 124.8421, regencyCount: 15 },
  { id: '72', name: 'Sulawesi Tengah', shortName: 'Sulteng', islandGroup: 'Sulawesi', aliases: ['sulteng', 'sulawesi tengah', 'palu'], capital: 'Palu', latitude: -0.8917, longitude: 119.8707, regencyCount: 13 },
  { id: '73', name: 'Sulawesi Selatan', shortName: 'Sulsel', islandGroup: 'Sulawesi', aliases: ['sulsel', 'sulawesi selatan', 'makassar'], capital: 'Makassar', latitude: -5.1477, longitude: 119.4327, regencyCount: 24 },
  { id: '74', name: 'Sulawesi Tenggara', shortName: 'Sultra', islandGroup: 'Sulawesi', aliases: ['sultra', 'sulawesi tenggara', 'kendari'], capital: 'Kendari', latitude: -3.9985, longitude: 122.513, regencyCount: 17 },
  { id: '75', name: 'Gorontalo', shortName: 'Gorontalo', islandGroup: 'Sulawesi', aliases: ['gorontalo'], capital: 'Gorontalo', latitude: 0.5435, longitude: 123.0568, regencyCount: 6 },
  { id: '76', name: 'Sulawesi Barat', shortName: 'Sulbar', islandGroup: 'Sulawesi', aliases: ['sulbar', 'sulawesi barat', 'mamuju'], capital: 'Mamuju', latitude: -2.677, longitude: 118.886, regencyCount: 6 },
  { id: '81', name: 'Maluku', shortName: 'Maluku', islandGroup: 'Maluku & Papua', aliases: ['maluku', 'ambon'], capital: 'Ambon', latitude: -3.6954, longitude: 128.1814, regencyCount: 11 },
  { id: '82', name: 'Maluku Utara', shortName: 'Malut', islandGroup: 'Maluku & Papua', aliases: ['malut', 'maluku utara', 'sofifi', 'ternate'], capital: 'Sofifi', latitude: 0.7333, longitude: 127.55, regencyCount: 10 },
  { id: '91', name: 'Papua', shortName: 'Papua', islandGroup: 'Maluku & Papua', aliases: ['papua', 'jayapura'], capital: 'Jayapura', latitude: -2.5916, longitude: 140.669, regencyCount: 9 },
  { id: '92', name: 'Papua Barat', shortName: 'Pabar', islandGroup: 'Maluku & Papua', aliases: ['papua barat', 'manokwari'], capital: 'Manokwari', latitude: -0.8615, longitude: 134.062, regencyCount: 7 },
  { id: '93', name: 'Papua Selatan', shortName: 'Pasel', islandGroup: 'Maluku & Papua', aliases: ['papua selatan', 'merauke'], capital: 'Merauke', latitude: -8.4932, longitude: 140.4018, regencyCount: 4 },
  { id: '94', name: 'Papua Tengah', shortName: 'Pateng', islandGroup: 'Maluku & Papua', aliases: ['papua tengah', 'nabire'], capital: 'Nabire', latitude: -3.3636, longitude: 135.4964, regencyCount: 8 },
  { id: '95', name: 'Papua Pegunungan', shortName: 'Papeg', islandGroup: 'Maluku & Papua', aliases: ['papua pegunungan', 'wamena', 'jayawijaya'], capital: 'Wamena', latitude: -4.0981, longitude: 138.9502, regencyCount: 8 },
  { id: '96', name: 'Papua Barat Daya', shortName: 'PBD', islandGroup: 'Maluku & Papua', aliases: ['papua barat daya', 'sorong'], capital: 'Sorong', latitude: -0.8762, longitude: 131.2558, regencyCount: 6 },
] as const;

// Backward-compatible subset for any module referencing Kalimantan specifically
export const KALIMANTAN_PROVINCES = INDONESIA_PROVINCES.filter(
  (p) => p.islandGroup === 'Kalimantan',
);

export const INDONESIA_CENTER = { lat: -2.2, lng: 117.5 };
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

export type LocationScope =
  | 'all_indonesia'
  | 'all_kalimantan'
  | 'province'
  | 'regency'
  | 'district'
  | 'nearby';

export const SERVICE_DIRECTORY_TYPES = [
  { key: 'penjahit', label: 'Penjahit', color: '#B8DED8' },
  { key: 'pengrajin_pengolah', label: 'Pengrajin Pengolah Kain', color: '#287A70' },
  { key: 'jasa_perbaikan', label: 'Jasa Perbaikan', color: '#E8DFC0' },
  { key: 'jasa_upcycling', label: 'Jasa Upcycling', color: '#D1FAE5' },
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
    .replace(/\bjogja(?:karta)?\b/g, 'yogyakarta')
    .replace(/\bdiy\b/g, 'daerah istimewa yogyakarta')
    .replace(/\bdki\b/g, 'dki jakarta')
    .replace(/\bjabar\b/g, 'jawa barat')
    .replace(/\bjateng\b/g, 'jawa tengah')
    .replace(/\bjatim\b/g, 'jawa timur')
    .replace(/\bsumut\b/g, 'sumatera utara')
    .replace(/\bsumbar\b/g, 'sumatera barat')
    .replace(/\bsumsel\b/g, 'sumatera selatan')
    .replace(/\bbabel\b/g, 'kepulauan bangka belitung')
    .replace(/\bkepri\b/g, 'kepulauan riau')
    .replace(/\bntb\b/g, 'nusa tenggara barat')
    .replace(/\bntt\b/g, 'nusa tenggara timur')
    .replace(/\bsulut\b/g, 'sulawesi utara')
    .replace(/\bsulteng\b/g, 'sulawesi tengah')
    .replace(/\bsulsel\b/g, 'sulawesi selatan')
    .replace(/\bsultra\b/g, 'sulawesi tenggara')
    .replace(/\bsulbar\b/g, 'sulawesi barat')
    .replace(/\bmalut\b/g, 'maluku utara')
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

export function computeStraightLineDistanceKm(
  a: { latitude?: number | null; longitude?: number | null } | null | undefined,
  b: { latitude?: number | null; longitude?: number | null } | null | undefined,
): number | null {
  if (
    !a ||
    !b ||
    typeof a.latitude !== 'number' ||
    typeof a.longitude !== 'number' ||
    typeof b.latitude !== 'number' ||
    typeof b.longitude !== 'number' ||
    !Number.isFinite(a.latitude) ||
    !Number.isFinite(a.longitude) ||
    !Number.isFinite(b.latitude) ||
    !Number.isFinite(b.longitude)
  ) {
    return null;
  }
  return haversineDistanceKm(a.latitude, a.longitude, b.latitude, b.longitude);
}

export function formatDistanceKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`;
}

export function formatStraightLineDistanceNote(km: number | null | undefined): string {
  const base = formatDistanceKm(km);
  if (!base) return 'Koordinat wilayah belum tersedia untuk hitung jarak.';
  return `~${base} (jarak garis lurus antar titik wilayah)`;
}

const PROVINCE_ID_SET = new Set(INDONESIA_PROVINCES.map((p) => p.id));

export function getProvinceById(id: string | null | undefined): ProvinceSummary | undefined {
  if (!id) return undefined;
  return INDONESIA_PROVINCES.find((p) => p.id === id);
}

export const REGENCY_TO_PROVINCE_PREFIX = (regencyId?: string | null): string | undefined => {
  if (!regencyId) return undefined;
  const prefix = regencyId.slice(0, 2);
  return PROVINCE_ID_SET.has(prefix) ? prefix : undefined;
};
