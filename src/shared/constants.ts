export const GENERATED_IMAGES = {
  authSanctuary: '/src/assets/images/auth_kalimantan_sanctuary_1798279595907.jpg',
  kalimantanHero: '/src/assets/images/kalimantan_hero_landscape_1798270838392.jpg',
  storyNature: '/src/assets/images/story_nature_editorial_1798270837823.jpg',
  categoryTextile: '/src/assets/images/category_textile_editorial_1798270840740.jpg',
  categoryOrganic: '/src/assets/images/category_organic_editorial_1798270841336.jpg',
  categoryService: '/src/assets/images/category_service_editorial_1798270838547.jpg',
  finalCtaKalimantan: '/src/assets/images/final_cta_kalimantan_sunset_1798270841797.jpg',
  heroBiomorphic: '/src/assets/images/hero_biomorphic_emerald_1798165698297.jpg',
  ecosystemBiosphere: '/src/assets/images/showcase_digital_ecosystem_1798165699310.jpg',
  textileBiotech: '/src/assets/images/showcase_textile_biotech_1798165697218.jpg',
  organicMoss: '/src/assets/images/showcase_organic_moss_1798165698310.jpg',
  heroEcoCity: '/src/assets/images/hero_second_life_city_1798044778178.jpg',
  catTextileDrape: '/src/assets/images/cat_textile_drape_1798044778105.jpg',
  cardTextile: '/src/assets/images/card_textile_fabrics_1798044777512.jpg',
  cardOrganic: '/src/assets/images/card_organic_produce_1798044777465.jpg',
  cardService: '/src/assets/images/card_service_handshake_1798044779240.jpg',
  ctaOceanIsland: '/src/assets/images/cta_ocean_island_1798044778494.jpg',
  aboutVision: '/src/assets/images/about_vision_seamless_1798102499691.jpg',
  heroCircular: '/src/assets/images/hero_circular_transformation_1797929925189.jpg',
  aiAgent: '/src/assets/images/ai_rescue_agent_illustration_1797929924179.jpg',
  catItems: '/src/assets/images/category_items_art_1797929926670.jpg',
  catFood: '/src/assets/images/category_food_art_1797929925568.jpg',
  catService: '/src/assets/images/category_service_art_1797929926051.jpg',
  heroTextile: '/src/assets/images/hero_circular_textile_1797872404105.jpg',
  cottonRemnants: '/src/assets/images/sample_cotton_remnants_1797872405448.jpg',
  denimScraps: '/src/assets/images/sample_denim_scraps_1797872406053.jpg',
  linenBatik: '/src/assets/images/sample_linen_batik_1797872405217.jpg',
  craftStudio: '/src/assets/images/studio_upcycle_craft_1797872406835.jpg',
} as const;

export type ListingGroup = 'ITEMS' | 'FOOD' | 'SERVICE';
export type ItemStatusKey = 'belum_tahu' | 'barang_bekas' | 'bahan_daur_ulang';

export const LISTING_GROUP_META: Record<
  ListingGroup,
  {
    title: string;
    subtitle: string;
    bg: string;
    text: string;
    description: string;
  }
> = {
  ITEMS: {
    title: 'ITEMS',
    subtitle: 'Barang & material siap pakai ulang',
    bg: '#B8DED8',
    text: '#111111',
    description: 'Material dan barang yang masih bisa dimanfaatkan kembali, diperbaiki, atau diolah menjadi produk baru.',
  },
  FOOD: {
    title: 'FOOD',
    subtitle: 'Makanan layak berbagi & organik kompos',
    bg: '#F6F3E9',
    text: '#111111',
    description: 'Makanan layak dibagikan dan bahan organik yang dipisahkan untuk pengolahan kompos yang sesuai.',
  },
  SERVICE: {
    title: 'SERVICE',
    subtitle: 'Perbaikan, pengolahan & upcycling',
    bg: '#F5F5F2',
    text: '#111111',
    description: 'Jasa perbaikan barang, pengolahan material, daur ulang, penjemputan, dan upcycling oleh warga.',
  },
};

export const CATEGORY_TAXONOMY: Record<ListingGroup, readonly string[]> = {
  ITEMS: [
    'Plastik',
    'Kertas dan kardus',
    'Logam',
    'Kaca',
    'Tekstil',
    'Kayu',
    'Elektronik',
    'Karet',
    'Barang rumah tangga',
    'Lainnya',
  ],
  FOOD: [
    'Makanan berlebih layak dibagikan',
    'Bahan makanan',
    'Sisa organik untuk kompos',
  ],
  SERVICE: [
    'Perbaikan barang',
    'Pengolahan material',
    'Daur ulang',
    'Penjemputan material',
    'Jasa kerajinan atau upcycling',
  ],
};

export type HomeGroupFilter = 'SEMUA' | ListingGroup;

export const HOME_GROUP_FILTERS: Array<{
  key: HomeGroupFilter;
  label: string;
  bg: string;
  text: string;
}> = [
  { key: 'SEMUA', label: 'Semua', bg: '#17675F', text: '#FFFFFF' },
  { key: 'ITEMS', label: 'Textile', bg: '#DDF1EA', text: '#17675F' },
  { key: 'FOOD', label: 'Organic', bg: '#F4E6EA', text: '#7C4555' },
  { key: 'SERVICE', label: 'Service', bg: '#EFE8D2', text: '#5D4E2E' },
];

export const ITEM_STATUS_FILTERS: Array<{ key: 'semua' | ItemStatusKey; label: string }> = [
  { key: 'semua', label: 'Semua' },
  { key: 'barang_bekas', label: 'Barang Bekas' },
  { key: 'bahan_daur_ulang', label: 'Bahan Daur Ulang' },
];

export const ITEM_STATUS_LABELS: Record<string, string> = {
  belum_tahu: 'Perlu Dicek',
  barang_bekas: 'Barang Bekas',
  bahan_daur_ulang: 'Bahan Daur Ulang',
};

import { INDONESIA_PROVINCES } from './locationUtils.ts';
import { FALLBACK_REGENCIES } from './locationFallback.ts';

const FALLBACK_REGENCY_MAP = new Map(FALLBACK_REGENCIES.map((r) => [r.id, r]));
const PROVINCE_NAME_MAP = new Map(INDONESIA_PROVINCES.map((p) => [p.id, p.name]));

export type SupportedLocation = string;

export const LOCATION_LABELS: Record<string, string> = {
  // Provinsi (38 Provinsi Indonesia)
  ...Object.fromEntries(INDONESIA_PROVINCES.map((p) => [p.id, p.name])),
  // Kota / Hub utama seluruh Indonesia
  samarinda: 'Kota Samarinda',
  balikpapan: 'Kota Balikpapan',
  bontang: 'Kota Bontang',
  pontianak: 'Kota Pontianak',
  singkawang: 'Kota Singkawang',
  palangkaraya: 'Kota Palangka Raya',
  'palangka-raya': 'Kota Palangka Raya',
  banjarmasin: 'Kota Banjarmasin',
  banjarbaru: 'Kota Banjarbaru',
  tarakan: 'Kota Tarakan',
  jakarta: 'DKI Jakarta',
  'jakarta selatan': 'Jakarta Selatan',
  'jakarta pusat': 'Jakarta Pusat',
  'jakarta barat': 'Jakarta Barat',
  'jakarta timur': 'Jakarta Timur',
  'jakarta utara': 'Jakarta Utara',
  bogor: 'Kota Bogor',
  depok: 'Kota Depok',
  tangerang: 'Kota Tangerang',
  bekasi: 'Kota Bekasi',
  bandung: 'Kota Bandung',
  cirebon: 'Kota Cirebon',
  semarang: 'Kota Semarang',
  solo: 'Kota Surakarta',
  surakarta: 'Kota Surakarta',
  yogyakarta: 'Kota Yogyakarta',
  jogja: 'Kota Yogyakarta',
  surabaya: 'Kota Surabaya',
  malang: 'Kota Malang',
  sidoarjo: 'Kabupaten Sidoarjo',
  denpasar: 'Kota Denpasar',
  badung: 'Kabupaten Badung',
  gianyar: 'Kabupaten Gianyar',
  mataram: 'Kota Mataram',
  kupang: 'Kota Kupang',
  medan: 'Kota Medan',
  padang: 'Kota Padang',
  pekanbaru: 'Kota Pekanbaru',
  batam: 'Kota Batam',
  palembang: 'Kota Palembang',
  'bandar lampung': 'Kota Bandar Lampung',
  makassar: 'Kota Makassar',
  manado: 'Kota Manado',
  palu: 'Kota Palu',
  kendari: 'Kota Kendari',
  ambon: 'Kota Ambon',
  ternate: 'Kota Ternate',
  jayapura: 'Kota Jayapura',
  sorong: 'Kota Sorong',
  semua: 'Seluruh Indonesia',
  indonesia: 'Seluruh Indonesia',
  all_indonesia: 'Seluruh Indonesia',
  all_kalimantan: 'Seluruh Pulau Kalimantan',
};

export const LOCATION_FULL_LABELS: Record<string, string> = {
  ...Object.fromEntries(INDONESIA_PROVINCES.map((p) => [p.id, p.name])),
  samarinda: 'Kota Samarinda, Kalimantan Timur',
  balikpapan: 'Kota Balikpapan, Kalimantan Timur',
  bontang: 'Kota Bontang, Kalimantan Timur',
  pontianak: 'Kota Pontianak, Kalimantan Barat',
  singkawang: 'Kota Singkawang, Kalimantan Barat',
  palangkaraya: 'Kota Palangka Raya, Kalimantan Tengah',
  'palangka-raya': 'Kota Palangka Raya, Kalimantan Tengah',
  banjarmasin: 'Kota Banjarmasin, Kalimantan Selatan',
  banjarbaru: 'Kota Banjarbaru, Kalimantan Selatan',
  tarakan: 'Kota Tarakan, Kalimantan Utara',
  jakarta: 'DKI Jakarta',
  bandung: 'Kota Bandung, Jawa Barat',
  bogor: 'Kota Bogor, Jawa Barat',
  depok: 'Kota Depok, Jawa Barat',
  bekasi: 'Kota Bekasi, Jawa Barat',
  tangerang: 'Kota Tangerang, Banten',
  semarang: 'Kota Semarang, Jawa Tengah',
  surakarta: 'Kota Surakarta, Jawa Tengah',
  yogyakarta: 'Kota Yogyakarta, Daerah Istimewa Yogyakarta',
  surabaya: 'Kota Surabaya, Jawa Timur',
  malang: 'Kota Malang, Jawa Timur',
  denpasar: 'Kota Denpasar, Bali',
  mataram: 'Kota Mataram, Nusa Tenggara Barat',
  kupang: 'Kota Kupang, Nusa Tenggara Timur',
  medan: 'Kota Medan, Sumatera Utara',
  padang: 'Kota Padang, Sumatera Barat',
  pekanbaru: 'Kota Pekanbaru, Riau',
  batam: 'Kota Batam, Kepulauan Riau',
  palembang: 'Kota Palembang, Sumatera Selatan',
  makassar: 'Kota Makassar, Sulawesi Selatan',
  manado: 'Kota Manado, Sulawesi Utara',
  ambon: 'Kota Ambon, Maluku',
  jayapura: 'Kota Jayapura, Papua',
  semua: 'Seluruh Indonesia',
  indonesia: 'Seluruh Indonesia',
  all_indonesia: 'Seluruh Indonesia',
};

export const LOCATION_OPTIONS: Array<{
  value: string;
  label: string;
  fullLabel: string;
  provinceId?: string;
  regencyId?: string;
}> = [
  { value: '31.71', label: 'Jakarta Pusat', fullLabel: 'Kota Jakarta Pusat, DKI Jakarta', provinceId: '31', regencyId: '31.71' },
  { value: '31.74', label: 'Jakarta Selatan', fullLabel: 'Kota Jakarta Selatan, DKI Jakarta', provinceId: '31', regencyId: '31.74' },
  { value: '32.73', label: 'Kota Bandung', fullLabel: 'Kota Bandung, Jawa Barat', provinceId: '32', regencyId: '32.73' },
  { value: '33.74', label: 'Kota Semarang', fullLabel: 'Kota Semarang, Jawa Tengah', provinceId: '33', regencyId: '33.74' },
  { value: '34.71', label: 'Kota Yogyakarta', fullLabel: 'Kota Yogyakarta, DI Yogyakarta', provinceId: '34', regencyId: '34.71' },
  { value: '35.78', label: 'Kota Surabaya', fullLabel: 'Kota Surabaya, Jawa Timur', provinceId: '35', regencyId: '35.78' },
  { value: '35.73', label: 'Kota Malang', fullLabel: 'Kota Malang, Jawa Timur', provinceId: '35', regencyId: '35.73' },
  { value: '51.71', label: 'Kota Denpasar', fullLabel: 'Kota Denpasar, Bali', provinceId: '51', regencyId: '51.71' },
  { value: '12.71', label: 'Kota Medan', fullLabel: 'Kota Medan, Sumatera Utara', provinceId: '12', regencyId: '12.71' },
  { value: '16.71', label: 'Kota Palembang', fullLabel: 'Kota Palembang, Sumatera Selatan', provinceId: '16', regencyId: '16.71' },
  { value: '61.71', label: 'Kota Pontianak', fullLabel: 'Kota Pontianak, Kalimantan Barat', provinceId: '61', regencyId: '61.71' },
  { value: '62.71', label: 'Kota Palangka Raya', fullLabel: 'Kota Palangka Raya, Kalimantan Tengah', provinceId: '62', regencyId: '62.71' },
  { value: '63.71', label: 'Kota Banjarmasin', fullLabel: 'Kota Banjarmasin, Kalimantan Selatan', provinceId: '63', regencyId: '63.71' },
  { value: '64.72', label: 'Kota Samarinda', fullLabel: 'Kota Samarinda, Kalimantan Timur', provinceId: '64', regencyId: '64.72' },
  { value: '64.71', label: 'Kota Balikpapan', fullLabel: 'Kota Balikpapan, Kalimantan Timur', provinceId: '64', regencyId: '64.71' },
  { value: '65.71', label: 'Kota Tarakan', fullLabel: 'Kota Tarakan, Kalimantan Utara', provinceId: '65', regencyId: '65.71' },
  { value: '73.71', label: 'Kota Makassar', fullLabel: 'Kota Makassar, Sulawesi Selatan', provinceId: '73', regencyId: '73.71' },
  { value: '71.71', label: 'Kota Manado', fullLabel: 'Kota Manado, Sulawesi Utara', provinceId: '71', regencyId: '71.71' },
  { value: '52.71', label: 'Kota Mataram', fullLabel: 'Kota Mataram, NTB', provinceId: '52', regencyId: '52.71' },
  { value: '81.71', label: 'Kota Ambon', fullLabel: 'Kota Ambon, Maluku', provinceId: '81', regencyId: '81.71' },
  { value: '91.71', label: 'Kota Jayapura', fullLabel: 'Kota Jayapura, Papua', provinceId: '91', regencyId: '91.71' },
];

export const LOCATION_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'semua', label: 'Seluruh Indonesia' },
  ...INDONESIA_PROVINCES.map((p) => ({ value: p.id, label: p.name })),
];

export function normalizeLocation(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (
    !clean ||
    clean === 'semua' ||
    clean === 'indonesia' ||
    clean === 'all_indonesia' ||
    clean === 'seluruh indonesia' ||
    clean === 'all_kalimantan'
  ) {
    return null;
  }
  if (/^\d{2}(\.\d{2}){0,3}$/.test(clean)) return clean;
  if (clean.includes('samarinda')) return 'samarinda';
  if (clean.includes('balikpapan')) return 'balikpapan';
  if (clean.includes('palangka raya') || clean.includes('palangkaraya')) return 'palangkaraya';
  if (clean.includes('banjar baru') || clean.includes('banjarbaru')) return 'banjarbaru';
  if (clean.includes('kota baru') || clean.includes('kotabaru')) return 'kotabaru';
  return clean.replace(/^kota\s+|^kabupaten\s+|^kab\.\s*/i, '').trim() || null;
}

export function formatLocationLabel(raw: string | null | undefined, full = false): string {
  if (!raw) return 'Seluruh Indonesia';
  const clean = raw.trim();
  const lower = clean.toLowerCase();
  if (
    lower === 'semua' ||
    lower === 'indonesia' ||
    lower === 'all_indonesia' ||
    lower === 'seluruh indonesia'
  ) {
    return 'Seluruh Indonesia';
  }
  if (lower === 'all_kalimantan') return 'Seluruh Pulau Kalimantan';
  const opt = LOCATION_OPTIONS.find((o) => o.value === clean || o.regencyId === clean);
  if (opt) return full ? opt.fullLabel : opt.label;
  const provFilter = LOCATION_FILTER_OPTIONS.find((o) => o.value === clean);
  if (provFilter) return provFilter.label;
  if (full && LOCATION_FULL_LABELS[lower]) return LOCATION_FULL_LABELS[lower];
  if (LOCATION_LABELS[lower]) return LOCATION_LABELS[lower];

  // Resolusi kode wilayah BPS (XX, XX.YY, XX.YY.ZZ, XX.YY.ZZ.NNNN) dari seluruh Indonesia
  const bpsCodeMatch = clean.match(/^(\d{2})(?:\.(\d{2}))?(?:\.\d{2})?(?:\.\d{4})?(?:,.*)?$/);
  if (bpsCodeMatch && bpsCodeMatch[1]) {
    const provId = bpsCodeMatch[1];
    const regId = bpsCodeMatch[2] ? `${provId}.${bpsCodeMatch[2]}` : null;
    if (regId) {
      const regOpt = LOCATION_OPTIONS.find((o) => o.regencyId === regId || o.value === regId);
      if (regOpt) return full ? regOpt.fullLabel : regOpt.label;
      const fallbackReg = FALLBACK_REGENCY_MAP.get(regId);
      if (fallbackReg) {
        const provName = fallbackReg.provinceId ? PROVINCE_NAME_MAP.get(fallbackReg.provinceId) || '' : '';
        return full && provName ? `${fallbackReg.name}, ${provName}` : fallbackReg.name;
      }
    }
    return LOCATION_LABELS[provId] || PROVINCE_NAME_MAP.get(provId) || 'Indonesia';
  }

  return clean
    .replace(/\bPalangkaraya\b/gi, 'Palangka Raya')
    .replace(/\bBanjar Baru\b/gi, 'Banjarbaru')
    .replace(/\bKota Baru\b/gi, 'Kotabaru')
    .replace(/(^\w|\s+\w)/g, (m) => m.toUpperCase());
}

export const MATERIAL_CATEGORIES = [
  'Tekstil',
  'Kertas dan kardus',
  'Plastik',
  'Logam',
  'Kaca',
  'Kayu',
  'Elektronik',
  'Karet',
  'Barang rumah tangga',
  'Kain Perca',
  'Kain Sisa Potong',
  'Kain Denim Sisa',
  'Linen & Tenun',
  'Kain Batik Sisa',
  'Lainnya',
] as const;

export const MATERIAL_TYPES = [
  'Katun',
  'Campuran Katun',
  'Linen',
  'Denim',
  'Kardus',
  'Plastik PET',
  'Kayu Jati/Palet',
  'Makanan Layak',
  'Bahan Pangan',
  'Organik Kompos',
  'Layanan / Jasa',
  'Belum Diketahui',
] as const;

export const CONDITION_OPTIONS = [
  'Sangat Baik',
  'Baik',
  'Cukup',
  'Perlu Pemilahan',
  'Masih Segar & Layak',
  'Khusus Kompos',
  'Tersedia Sesuai Jadwal',
] as const;

export const CLEANLINESS_OPTIONS = [
  'Bersih & Siap Pakai',
  'Cukup Bersih',
  'Perlu Dicuci',
  'Kemasan Tertutup Rapi',
  'Terpisah dari Sampah Basah',
] as const;

export const QUALITY_GRADES = ['A', 'B', 'C'] as const;

export const AVAILABILITY_LABELS: Record<string, string> = {
  available: 'Tersedia',
  matched: 'Cocok',
  pending_approval: 'Menunggu Persetujuan',
  allocated: 'Dialokasikan',
  in_transit: 'Dalam Pengiriman',
  rescued: 'Diselamatkan',
  unavailable: 'Tidak Tersedia',
  archived: 'Diarsipkan',
};

export const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  pending_approval: 'Menunggu Persetujuan',
  revision_requested: 'Perlu Revisi',
  rejected: 'Ditolak',
  approved: 'Disetujui',
  preparing_distribution: 'Menyiapkan Distribusi',
  in_transit: 'Dalam Pengiriman',
  received: 'Diterima',
  utilization_confirmed: 'Pemanfaatan Dikonfirmasi',
  completed: 'Selesai',
};

export const TRACKING_STAGES = [
  'Tersedia',
  'Cocok',
  'Menunggu Persetujuan',
  'Disetujui',
  'Menyiapkan Distribusi',
  'Dalam Pengiriman',
  'Diterima',
  'Pemanfaatan Dikonfirmasi',
  'Selesai',
] as const;

export const DEMO_PERSONAS = [
  {
    key: 'umkm_craft',
    name: 'UMKM Craft Studio',
    role: 'seeker' as const,
    organization: 'UMKM Craft Studio (Simulasi)',
    location: 'samarinda' as SupportedLocation,
    shortLabel: 'UMKM Craft Studio',
    roleLabel: 'Pencari barang',
    summary: 'Butuh 8 kg kain katun bersih buat tas patchwork dan pouch.',
  },
  {
    key: 'tailor_a',
    name: 'Penjahit A — Sari Busana',
    role: 'owner' as const,
    organization: 'Penjahit A (Simulasi)',
    location: 'samarinda' as SupportedLocation,
    shortLabel: 'Penjahit A (2 kg)',
    roleLabel: 'Menawarkan barang',
    summary: 'Punya 2 kg sisa kain katun bersih warna lembut.',
  },
  {
    key: 'tailor_b',
    name: 'Penjahit B — Konveksi Harmoni',
    role: 'owner' as const,
    organization: 'Penjahit B (Simulasi)',
    location: 'samarinda' as SupportedLocation,
    shortLabel: 'Penjahit B (3 kg)',
    roleLabel: 'Menawarkan barang',
    summary: 'Punya 3 kg kain katun campuran bersih siap pakai.',
  },
  {
    key: 'tailor_c',
    name: 'Penjahit C — Atelier Lingkar',
    role: 'owner' as const,
    organization: 'Penjahit C (Simulasi)',
    location: 'samarinda' as SupportedLocation,
    shortLabel: 'Penjahit C (4 kg)',
    roleLabel: 'Menawarkan barang',
    summary: 'Punya 4 kg sisa kain katun dan motif geometris bersih.',
  },
] as const;

export type DemoPersonaKey = (typeof DEMO_PERSONAS)[number]['key'];
export type UserRole = 'owner' | 'seeker' | 'both';

export function formatWeight(value: number, unit = 'kg'): string {
  return `${Number(value).toLocaleString('id-ID', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
    maximumFractionDigits: 2,
  })} ${unit}`;
}

export const MANDATORY_PRICE_ERROR = 'Masukkan harga lebih dari Rp0 untuk melanjutkan.';

export function formatRupiahDigits(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const digits = String(raw).replace(/\D+/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  const num = Number(digits);
  if (!Number.isFinite(num)) return '';
  return Math.floor(num).toLocaleString('id-ID');
}

export function parseRupiahInput(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) return null;
    return raw > 0 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('-')) return null;
  // Reject non-numeric stray characters other than Rp prefix, spaces, dots (thousands separator)
  if (!/^(?:rp\s*)?\d[\d.\s]*$/i.test(trimmed)) return null;
  const digits = trimmed.replace(/\D+/g, '');
  if (!digits) return null;
  const parsed = Number(digits);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export function validateMandatoryPrice(
  raw: unknown,
): { valid: true; value: number } | { valid: false; error: string } {
  const parsed = parseRupiahInput(raw);
  if (parsed === null) {
    return { valid: false, error: MANDATORY_PRICE_ERROR };
  }
  return { valid: true, value: parsed };
}

export function formatPrice(_isFree: boolean, priceAmount: number | null | undefined): string {
  if (
    priceAmount === null ||
    priceAmount === undefined ||
    !Number.isFinite(Number(priceAmount)) ||
    Number(priceAmount) <= 0
  ) {
    return 'Harga perlu diperbarui';
  }
  return `Rp${Math.round(Number(priceAmount)).toLocaleString('id-ID')}`;
}

export type DateFormatPreference = 'id_long' | 'numeric' | 'iso';

export function formatDateId(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateByPreference(
  iso: string | Date | null | undefined,
  format: DateFormatPreference = 'id_long',
  lang: 'id' | 'en' = 'id',
): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  if (format === 'iso') {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (format === 'numeric') {
    return date.toLocaleDateString(lang === 'en' ? 'en-GB' : 'id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
  return date.toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeId(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sanitizeImageSrc(url: string | null | undefined): string {
  if (!url) return GENERATED_IMAGES.cottonRemnants;
  if (
    url.startsWith('/src/assets/images/') ||
    url.startsWith('data:image/') ||
    /^\/assets\/[a-zA-Z0-9/_-]+\.(?:webp|png|jpe?g)$/i.test(url)
  ) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return url;
    }
  } catch {
    return GENERATED_IMAGES.cottonRemnants;
  }
  return GENERATED_IMAGES.cottonRemnants;
}

export function getGroupColor(group: string | undefined): { bg: string; text: string } {
  if (group === 'FOOD') return { bg: '#F4E6EA', text: '#7C4555' };
  if (group === 'SERVICE') return { bg: '#EFE8D2', text: '#5D4E2E' };
  return { bg: '#DDF1EA', text: '#17675F' };
}

export const AGENT_STEP_LABELS: Record<string, string> = {
  search_materials: 'Mencari daftar barang yang tersedia',
  get_material_requests: 'Membaca daftar kebutuhan komunitas',
  evaluate_compatibility: 'Mengecek kecocokan bahan dan kondisi',
  calculate_micro_aggregation: 'Menghitung penggabungan stok kecil',
  create_rescue_proposal: 'Menyusun rencana penyaluran untuk ditinjau',
  get_proposal_status: 'Mengecek status persetujuan dan pengiriman',
  analyze_material_image: 'Mengamati foto barang yang diunggah',
  approve_proposal: 'Menunggu persetujuan langsung dari pengguna',
  reject_proposal: 'Menunggu keputusan langsung dari pengguna',
  search_items: 'Mencari barang di database komunitas',
  filter_by_location: 'Menyaring hasil sesuai lokasi',
  check_availability: 'Memeriksa ketersediaan dan jumlah stok',
  search_by_category: 'Mencari berdasarkan kategori barang',
  find_alternatives: 'Mencari alternatif barang serupa',
  get_listing_details: 'Membaca detail barang',
  create_request: 'Menyimpan permintaan barang setelah konfirmasi',
  create_inquiry: 'Mengirim permintaan barang setelah konfirmasi',
  get_request_status: 'Mengecek status permintaan dan pesan',
  get_reuse_recommendations: 'Menyusun saran pemanfaatan barang',
  analyze_material: 'Menganalisis material yang dimasukkan',
  detect_material_components: 'Memisahkan komponen pada material campuran',
  classify_material: 'Mengelompokkan jenis material',
  assess_material_condition: 'Menilai kondisi & kebersihan material',
  check_special_handling: 'Memeriksa keamanan & risiko khusus',
  sort_materials: 'Menentukan kelas pemilahan',
  estimate_reuse_potential: 'Memperkirakan potensi pemanfaatan',
  recommend_recycling_method: 'Menyusun rekomendasi beserta alasannya',
  check_material_compatibility: 'Memeriksa kecocokan antar material',
  search_material_needs: 'Mencari kebutuhan pengguna di database',
  search_available_materials: 'Mencari penawaran barang yang tersedia',
  calculate_quantity_match: 'Menghitung kecukupan jumlah material',
  create_material_request: 'Menyiapkan permintaan menunggu persetujuan',
  save_material_analysis: 'Menyimpan hasil analisis ke database',
  match_materials: 'Mencocokkan kebutuhan dan ketersediaan',
};

export function getFriendlyAgentStepLabel(rawName: string): string {
  const key = rawName.trim().toLowerCase();
  return AGENT_STEP_LABELS[key] || 'Memeriksa data terbaru di aplikasi';
}

export function getFirebaseAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim()) return code.trim().toLowerCase();
  }
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = raw.match(/\(?(auth\/[a-z0-9-]+)\)?/i);
  return match ? match[1].toLowerCase() : '';
}

export function translateFirebaseAuthCode(code: string): string | null {
  switch (code) {
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return host
        ? `Domain "${host}" belum diizinkan untuk login Google. Tambahkan "${host}" di Firebase Console -> Authentication -> Settings -> Authorized domains.`
        : 'Domain website ini belum diotorisasi untuk login Google. Tambahkan domain ini pada Authorized Domains di Firebase Console.';
    }
    case 'auth/popup-closed-by-user':
      return 'Login Google dibatalkan sebelum selesai. Silakan coba lagi ya.';
    case 'auth/cancelled-popup-request':
      return 'Permintaan jendela login Google dibatalkan karena ada proses lain yang berjalan. Coba klik sekali lagi.';
    case 'auth/popup-blocked':
      return 'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini atau coba buka melalui Chrome/Safari.';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      return 'Metode login ini belum diaktifkan pada Firebase Console (Sign-in method).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Email/username atau kata sandi salah. Periksa kembali lalu coba lagi ya.';
    case 'auth/user-not-found':
      return 'Akun dengan email ini belum terdaftar. Silakan daftar terlebih dahulu.';
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan masuk atau gunakan fitur Lupa Kata Sandi.';
    case 'auth/invalid-email':
      return 'Format alamat email belum valid.';
    case 'auth/weak-password':
      return 'Kata sandi minimal 6 karakter agar akunmu lebih aman.';
    case 'auth/user-disabled':
      return 'Akun ini sedang dinonaktifkan oleh tim pengelola. Hubungi tim SECOND LIFE untuk bantuan.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login dalam waktu singkat. Tunggu beberapa menit lalu coba lagi ya.';
    case 'auth/network-request-failed':
      return 'Koneksi internet bermasalah. Periksa jaringan lalu coba lagi.';
    case 'auth/account-exists-with-different-credential':
      return 'Email ini sudah terdaftar dengan metode login lain. Gunakan metode masuk sebelumnya.';
    case 'auth/invalid-api-key':
    case 'auth/app-not-authorized':
    case 'auth/invalid-firebase-config':
      return 'Konfigurasi Firebase belum lengkap atau belum sesuai untuk domain ini.';
    case 'auth/web-storage-unsupported':
      return 'Browser memblokir penyimpanan sesi (cookie/storage). Nonaktifkan mode privat ketat lalu coba lagi.';
    case 'auth/internal-error':
      return 'Layanan autentikasi sedang mengalami kendala sementara. Coba lagi sebentar ya.';
    default:
      return null;
  }
}

export function toFriendlyErrorMessage(
  err: unknown,
  fallback = 'Terjadi kendala sebentar. Coba ulangi lagi ya.',
): string {
  const code = getFirebaseAuthErrorCode(err);
  if (code) {
    const mapped = translateFirebaseAuthCode(code);
    if (mapped) return mapped;
  }

  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  if (/unauthorized[-_\s]?domain|domain is not authorized|not authorized.*oauth/i.test(raw)) {
    return translateFirebaseAuthCode('auth/unauthorized-domain')!;
  }

  if (/status\s*\d{3}|kode\s*\d{3}|\/api\/|postgresql|sql|syntax error|econn|fetch failed|networkerror|json|undefined|null|stack|firebase\/|auth\//i.test(raw)) {
    if (/fetch failed|networkerror/i.test(raw)) {
      return 'Tidak dapat terhubung ke server Second Life. Periksa koneksi internet atau konfigurasi alamat API.';
    }
    if (/status\s*404|kode\s*404/i.test(raw)) {
      return 'Layanan server (/api) tidak ditemukan pada domain ini. Pastikan backend sudah terhubung dengan benar.';
    }
    return fallback;
  }
  return raw;
}
