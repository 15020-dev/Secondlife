/**
 * Second Life — Deterministic AI Compatibility Score Engine
 *
 * Weights (configurable):
 *   Material Type: 30%
 *   Color:         25%
 *   Condition:     20%
 *   Quantity:      25%
 *
 * Honesty Rules:
 *   - Never treat missing/empty/unknown material attributes as 100% match.
 *   - Missing attributes return `score: null` and label "Data belum tersedia".
 *   - Missing attributes contribute 0 to the raw weighted score (never inflated).
 *   - Quantity uses MIN(availableMeters / requiredMeters, 1) * 100 when units are compatible.
 *   - Multi-supplier suggestions are read-only hints; stock is never auto-combined.
 */

import { formatLocationLabel } from './constants.ts';

export interface CompatibilityWeights {
  materialType: number;
  color: number;
  condition: number;
  quantity: number;
}

export interface ScoreTierConfig {
  min: number;
  key: 'excellent' | 'good' | 'moderate' | 'low';
  label: string;
  color: string;
  bgColor: string;
  borderColor: string;
}

export const DEFAULT_COMPATIBILITY_WEIGHTS: CompatibilityWeights = {
  materialType: 0.3,
  color: 0.25,
  condition: 0.2,
  quantity: 0.25,
};

export const SCORE_TIERS: ScoreTierConfig[] = [
  {
    min: 90,
    key: 'excellent',
    label: 'Excellent Match',
    color: '#17675F',
    bgColor: '#DDF1EA',
    borderColor: '#287A70',
  },
  {
    min: 75,
    key: 'good',
    label: 'Good Match',
    color: '#287A70',
    bgColor: '#E8F6F3',
    borderColor: '#A5DCD0',
  },
  {
    min: 60,
    key: 'moderate',
    label: 'Moderate Match',
    color: '#7A6329',
    bgColor: '#F3ECD8',
    borderColor: '#D8C99A',
  },
  {
    min: 0,
    key: 'low',
    label: 'Low Match',
    color: '#7C4555',
    bgColor: '#F8ECF0',
    borderColor: '#D9AEBB',
  },
];

export const MATERIAL_TYPE_OPTIONS = [
  { value: 'Cotton', label: 'Cotton (Katun)' },
  { value: 'Polyester', label: 'Polyester (Poliester)' },
  { value: 'Linen', label: 'Linen' },
  { value: 'Denim', label: 'Denim' },
  { value: 'Silk', label: 'Silk (Sutra)' },
  { value: 'Rayon', label: 'Rayon' },
  { value: 'Wool', label: 'Wool (Wol)' },
  { value: 'Other', label: 'Other (Lainnya)' },
] as const;

export const COLOR_OPTIONS = [
  { value: 'Black', label: 'Black (Hitam)', hex: '#1E2423' },
  { value: 'White', label: 'White (Putih)', hex: '#F7F7F5' },
  { value: 'Red', label: 'Red (Merah)', hex: '#C2414B' },
  { value: 'Blue', label: 'Blue (Biru)', hex: '#2B6CB0' },
  { value: 'Green', label: 'Green (Hijau)', hex: '#2E7D5B' },
  { value: 'Yellow', label: 'Yellow (Kuning)', hex: '#D4A72C' },
  { value: 'Brown', label: 'Brown (Cokelat)', hex: '#8A5A3B' },
  { value: 'Grey', label: 'Grey (Abu-abu)', hex: '#7B8582' },
  { value: 'Other', label: 'Other (Lainnya)', hex: '#287A70' },
] as const;

export const CONDITION_FORM_OPTIONS = [
  { value: 'Excellent', label: 'Excellent (Sangat Baik)' },
  { value: 'Good', label: 'Good (Baik)' },
  { value: 'Fair', label: 'Fair (Cukup)' },
  { value: 'Recycled', label: 'Recycled (Daur Ulang)' },
  { value: 'Other', label: 'Other (Lainnya)' },
] as const;

export type CompatibilitySortMode =
  | 'compatibility'
  | 'quantity'
  | 'condition'
  | 'color'
  | 'recent';

export interface CompatibilityRequirement {
  materialType: string;
  customMaterialType?: string;
  preferredColor: string;
  colorQuery?: string; // color name or hex code like #1E3A8A
  condition: string;
  requiredQuantity: number;
  unit?: string; // default 'meter'
  additionalRequirements?: string;
  location?: string;
}

export interface ScoringMaterialInput {
  id: number;
  ownerId: number;
  ownerName: string;
  ownerOrg?: string;
  name: string;
  category: string;
  materialType: string | null | undefined;
  color: string | null | undefined;
  condition: string | null | undefined;
  quantity: number | null | undefined;
  unit: string | null | undefined;
  location: string;
  publicAreaLabel?: string;
  availabilityStatus: string;
  isFree?: boolean;
  priceAmount?: number | null;
  imageUrl?: string | null;
  description?: string | null;
  cleanliness?: string | null;
  qualityGrade?: string | null;
  listingGroup?: string;
  createdAt?: string | Date | null;
}

export interface ParameterScoreDetail {
  score: number | null; // null means "Data belum tersedia"
  weight: number;
  weightedContribution: number;
  status: 'exact' | 'compatible' | 'partial' | 'mismatch' | 'missing' | 'unit_mismatch';
  label: string;
  explanation: string;
}

export interface CompatibilityMatchResult {
  materialId: number;
  ownerId: number;
  materialName: string;
  supplierName: string;
  supplierOrg: string;
  category: string;
  materialType: string | null;
  color: string | null;
  condition: string | null;
  availableQuantity: number;
  availableQuantityMeters: number | null;
  requiredQuantityMeters: number;
  shortfallMeters: number | null;
  surplusMeters: number | null;
  unit: string;
  location: string;
  publicAreaLabel: string;
  availabilityStatus: string;
  isFree: boolean;
  priceAmount: number | null;
  imageUrl: string | null;
  description: string;
  createdAt: string | null;
  compatibilityScore: number; // 0-100 rounded integer
  tier: ScoreTierConfig;
  dataCompletenessPct: number;
  missingAttributes: string[];
  breakdown: {
    materialType: ParameterScoreDetail;
    color: ParameterScoreDetail;
    condition: ParameterScoreDetail;
    quantity: ParameterScoreDetail;
  };
  conditionRank: number;
  colorScoreValue: number;
  summaryExplanation: string;
  warnings: string[];
  isCompatibleForMultiSupplier: boolean;
}

export interface MultiSupplierSuggestion {
  canSuggest: boolean;
  requiredQuantityMeters: number;
  combinedAvailableMeters: number;
  meetsTargetWithCombination: boolean;
  shortfallAfterCombination: number;
  suppliers: Array<{
    materialId: number;
    materialName: string;
    supplierName: string;
    availableQuantityMeters: number;
    compatibilityScore: number;
  }>;
  explanation: string;
}

export interface CompatibilityEvaluationSummary {
  requirement: CompatibilityRequirement;
  weights: CompatibilityWeights;
  totalEvaluated: number;
  matches: CompatibilityMatchResult[];
  multiSupplierSuggestion: MultiSupplierSuggestion | null;
  hasMissingDataResults: boolean;
}

const MISSING_MARKERS = new Set([
  '',
  '-',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'tidak diketahui',
  'belum diketahui',
  'tidak tersedia',
  'belum tersedia',
  'tidak ada',
  'belum diisi',
  'unknown',
]);

function cleanStr(val: string | null | undefined): string {
  return (val || '').trim();
}

function isMissingValue(val: string | null | undefined): boolean {
  const c = cleanStr(val).toLowerCase();
  return !c || MISSING_MARKERS.has(c);
}

export function getScoreTier(score: number): ScoreTierConfig {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  for (const tier of SCORE_TIERS) {
    if (clamped >= tier.min) return tier;
  }
  return SCORE_TIERS[SCORE_TIERS.length - 1];
}

// ==========================================
// 1. MATERIAL TYPE NORMALIZATION & SCORING
// ==========================================

type CanonicalMaterial =
  | 'cotton'
  | 'polyester'
  | 'linen'
  | 'denim'
  | 'silk'
  | 'rayon'
  | 'wool'
  | 'cotton_blend'
  | 'polyester_blend'
  | 'canvas'
  | 'batik'
  | 'other'
  | 'non_textile';

const MATERIAL_SYNONYMS: Array<{ canonical: CanonicalMaterial; keywords: string[] }> = [
  { canonical: 'cotton_blend', keywords: ['campuran katun', 'cotton blend', 'polycotton', 'katun campuran', 'tc', 'cvc'] },
  { canonical: 'polyester_blend', keywords: ['campuran poliester', 'polyester blend'] },
  { canonical: 'cotton', keywords: ['cotton', 'katun', 'combed', 'mori', 'primisima', 'prima'] },
  { canonical: 'polyester', keywords: ['polyester', 'poliester', 'poly', 'drifit', 'spandek', 'spandex', 'nylon', 'nilon', 'fleece'] },
  { canonical: 'linen', keywords: ['linen', 'rami', 'tenun', 'samarinda', 'sarung samarinda', 'flax'] },
  { canonical: 'denim', keywords: ['denim', 'jeans', 'chambray'] },
  { canonical: 'canvas', keywords: ['canvas', 'kanvas', 'drill', 'twill'] },
  { canonical: 'silk', keywords: ['silk', 'sutra', 'sutera', 'satin', 'organza'] },
  { canonical: 'rayon', keywords: ['rayon', 'viscose', 'viskosa', 'tencel', 'modal', 'lyocell'] },
  { canonical: 'wool', keywords: ['wool', 'wol', 'kasmir', 'cashmere', 'flanel'] },
  { canonical: 'batik', keywords: ['batik'] },
  { canonical: 'non_textile', keywords: ['kardus', 'kertas', 'plastik', 'pet', 'kayu', 'palet', 'logam', 'kaleng', 'kaca', 'elektronik', 'baterai', 'kompos', 'organik', 'makanan', 'pangan'] },
];

const MATERIAL_COMPATIBILITY_RULES: Record<string, Record<string, { score: number; reason: string }>> = {
  cotton: {
    cotton_blend: { score: 78, reason: 'Campuran katun memiliki karakter mendekati katun murni.' },
    linen: { score: 65, reason: 'Sama-sama serat alami yang breathable dan cocok sebagai alternatif.' },
    batik: { score: 75, reason: 'Kain batik umumnya berbahan dasar katun sehingga cukup kompatibel.' },
    rayon: { score: 58, reason: 'Rayon bertekstur lembut namun lebih jatuh dibanding katun.' },
    canvas: { score: 45, reason: 'Lebih tebal dan kaku dari katun biasa.' },
    denim: { score: 40, reason: 'Berbasis katun tetapi jauh lebih tebal dan berat.' },
    polyester: { score: 25, reason: 'Serat sintetis berbeda daya serap dan kenyamanan dari katun.' },
  },
  linen: {
    cotton: { score: 68, reason: 'Sama-sama serat alami, meski tekstur linen lebih berserat.' },
    cotton_blend: { score: 58, reason: 'Alternatif serat campuran dengan struktur lebih halus.' },
    rayon: { score: 52, reason: 'Karakter jatuhnya berbeda namun masih nyaman untuk busana.' },
    batik: { score: 60, reason: 'Kain batik dapat menjadi alternatif motif serat alami.' },
  },
  denim: {
    canvas: { score: 75, reason: 'Ketebalan dan daya tahan kanvas sebanding dengan denim.' },
    cotton: { score: 40, reason: 'Sama-sama serat katun namun jauh lebih tipis dari denim.' },
    cotton_blend: { score: 35, reason: 'Struktur lebih ringan dibanding kebutuhan denim.' },
  },
  polyester: {
    polyester_blend: { score: 80, reason: 'Campuran poliester memiliki sifat ketahanan serupa.' },
    cotton_blend: { score: 55, reason: 'Mengandung serat sintetis meski sebagian bercampur katun.' },
    rayon: { score: 40, reason: 'Keduanya serat olahan namun daya tahan dan panas berbeda.' },
  },
  silk: {
    rayon: { score: 62, reason: 'Rayon memiliki tekstur halus dan jatuh mendekati sutra.' },
    cotton: { score: 35, reason: 'Katun tidak memiliki kilau dan kehalusan seperti sutra.' },
    polyester: { score: 30, reason: 'Berbeda jenis serat dibanding sutra alami.' },
  },
  rayon: {
    cotton: { score: 60, reason: 'Sama-sama nyaman dipakai namun struktur katun lebih kokoh.' },
    silk: { score: 60, reason: 'Tekstur jatuh serupa meski sutra lebih mewah.' },
    linen: { score: 50, reason: 'Alternatif serat adem dengan tekstur berbeda.' },
  },
  wool: {
    polyester_blend: { score: 40, reason: 'Dapat memberi kehangatan terbatas namun bukan serat wol alami.' },
    cotton_blend: { score: 30, reason: 'Karakter insulasi jauh berbeda dari wol.' },
  },
};

function detectCanonicalMaterial(raw: string): CanonicalMaterial {
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'other';
  for (const entry of MATERIAL_SYNONYMS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.canonical;
    }
  }
  return 'other';
}

function scoreMaterialType(
  reqTypeRaw: string,
  reqCustomRaw: string | undefined,
  matTypeRaw: string | null | undefined,
  matNameRaw: string,
  matCategoryRaw: string,
  weight: number,
): ParameterScoreDetail {
  const reqEffective =
    reqTypeRaw.trim().toLowerCase() === 'other' && cleanStr(reqCustomRaw)
      ? cleanStr(reqCustomRaw)
      : cleanStr(reqTypeRaw);

  if (isMissingValue(matTypeRaw) && isMissingValue(matCategoryRaw)) {
    return {
      score: null,
      weight,
      weightedContribution: 0,
      status: 'missing',
      label: 'Data belum tersedia',
      explanation: 'Atribut jenis material belum diisi pada listing sehingga tidak dianggap cocok 100%.',
    };
  }

  // If materialType itself is explicitly missing/unknown, flag as missing (do NOT infer 100% silently)
  if (isMissingValue(matTypeRaw)) {
    return {
      score: null,
      weight,
      weightedContribution: 0,
      status: 'missing',
      label: 'Data belum tersedia',
      explanation: 'Jenis material spesifik belum dicantumkan supplier. Skor tidak mengasumsikan kecocokan 100%.',
    };
  }

  const matClean = cleanStr(matTypeRaw);
  const reqLower = reqEffective.toLowerCase();
  const matLower = matClean.toLowerCase();

  const reqCanon = detectCanonicalMaterial(reqEffective);
  const matCanon = detectCanonicalMaterial(`${matClean} ${matCategoryRaw}`);
  const matNameCanon = detectCanonicalMaterial(matNameRaw);

  // Check explicit non-textile material mismatch (e.g., kardus vs cotton)
  if (matCanon === 'non_textile' && reqCanon !== 'non_textile') {
    return {
      score: 0,
      weight,
      weightedContribution: 0,
      status: 'mismatch',
      label: 'Tidak relevan',
      explanation: `Jenis "${matClean}" bukan material tekstil yang sesuai dengan permintaan ${reqEffective}.`,
    };
  }

  // Direct exact match
  if (reqLower === matLower || (reqCanon !== 'other' && reqCanon === matCanon)) {
    return {
      score: 100,
      weight,
      weightedContribution: 100 * weight,
      status: 'exact',
      label: 'Sangat sesuai',
      explanation: `Jenis material cocok persis (${matClean}).`,
    };
  }

  // Name indicates same canonical material even if materialType says generic "tekstil" or "kain perca"
  if (
    reqCanon !== 'other' &&
    matCanon === 'other' &&
    (matLower.includes('tekstil') || matLower.includes('perca') || matLower.includes('kain')) &&
    matNameCanon === reqCanon
  ) {
    return {
      score: 85,
      weight,
      weightedContribution: 85 * weight,
      status: 'compatible',
      label: 'Kompatibel tinggi',
      explanation: `Nama listing menyebutkan ${reqEffective}, meski atribut jenis masih umum (${matClean}).`,
    };
  }

  // Direct custom string containment for "Other"
  if (reqTypeRaw.trim().toLowerCase() === 'other' && cleanStr(reqCustomRaw)) {
    if (matLower.includes(reqLower) || matNameRaw.toLowerCase().includes(reqLower)) {
      return {
        score: 90,
        weight,
        weightedContribution: 90 * weight,
        status: 'compatible',
        label: 'Sesuai',
        explanation: `Material "${matClean}" sesuai dengan spesifikasi khusus "${reqEffective}".`,
      };
    }
  }

  // Defined compatibility rules
  const rule = MATERIAL_COMPATIBILITY_RULES[reqCanon]?.[matCanon];
  if (rule) {
    return {
      score: rule.score,
      weight,
      weightedContribution: rule.score * weight,
      status: 'compatible',
      label: 'Alternatif kompatibel',
      explanation: `${matClean} vs ${reqEffective}: ${rule.reason}`,
    };
  }

  // Generic textile when asking specific fiber
  if (matLower.includes('kain') || matLower.includes('tekstil') || matLower.includes('perca')) {
    return {
      score: 35,
      weight,
      weightedContribution: 35 * weight,
      status: 'partial',
      label: 'Perlu verifikasi jenis',
      explanation: `Tercatat umum sebagai "${matClean}" tanpa kepastian serat ${reqEffective}.`,
    };
  }

  return {
    score: 10,
    weight,
    weightedContribution: 10 * weight,
    status: 'mismatch',
    label: 'Berbeda jenis',
    explanation: `Jenis material "${matClean}" berbeda dari kebutuhan ${reqEffective}.`,
  };
}

// ==========================================
// 2. COLOR NORMALIZATION, HEX & SCORING
// ==========================================

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const COLOR_HEX_MAP: Record<string, string> = {
  black: '#1A1A1A',
  hitam: '#1A1A1A',
  charcoal: '#374151',
  white: '#F8F8F6',
  putih: '#F8F8F6',
  ivory: '#FFFFF0',
  gading: '#F5F0DC',
  cream: '#F5F0E1',
  krem: '#F5F0E1',
  red: '#DC2626',
  merah: '#DC2626',
  maroon: '#7F1D1D',
  burgundy: '#6B1F30',
  pink: '#E28BA3',
  'merah muda': '#E28BA3',
  blue: '#2563EB',
  biru: '#2563EB',
  navy: '#1E3A8A',
  'biru tua': '#1E3A8A',
  'biru muda': '#60A5FA',
  indigo: '#3730A3',
  teal: '#17675F',
  toska: '#14B8A6',
  aqua: '#67E8F9',
  cyan: '#06B6D4',
  green: '#16A34A',
  hijau: '#16A34A',
  sage: '#86A789',
  mint: '#A5DCD0',
  olive: '#556B2F',
  emerald: '#059669',
  yellow: '#EAB308',
  kuning: '#EAB308',
  gold: '#D4AF37',
  emas: '#D4AF37',
  mustard: '#CA8A04',
  brown: '#8A5A3B',
  cokelat: '#8A5A3B',
  coklat: '#8A5A3B',
  beige: '#E8DFC0',
  khaki: '#BDB089',
  tan: '#C4A484',
  mocha: '#6F4E37',
  grey: '#6B7280',
  gray: '#6B7280',
  abu: '#6B7280',
  'abu-abu': '#6B7280',
  silver: '#B8C0C8',
  perak: '#B8C0C8',
};

const COLOR_FAMILIES: Array<{ family: string; keywords: string[] }> = [
  { family: 'black', keywords: ['black', 'hitam', 'charcoal', 'gelap pekat'] },
  { family: 'white', keywords: ['white', 'putih', 'broken white', 'ivory', 'gading', 'cream', 'krem', 'off white'] },
  { family: 'red', keywords: ['red', 'merah', 'maroon', 'burgundy', 'crimson', 'pink', 'merah muda', 'rose', 'salmon', 'terakota'] },
  { family: 'blue', keywords: ['blue', 'biru', 'navy', 'indigo', 'cobalt', 'denim blue', 'teal', 'toska', 'aqua', 'cyan', 'langit'] },
  { family: 'green', keywords: ['green', 'hijau', 'sage', 'mint', 'olive', 'emerald', 'army', 'lumut', 'pandan'] },
  { family: 'yellow', keywords: ['yellow', 'kuning', 'gold', 'emas', 'mustard', 'ochre', 'lemon'] },
  { family: 'brown', keywords: ['brown', 'cokelat', 'coklat', 'beige', 'khaki', 'tan', 'mocha', 'karamel', 'sienna', 'kayu'] },
  { family: 'grey', keywords: ['grey', 'gray', 'abu-abu', 'abu', 'silver', 'perak', 'slate'] },
];

const NEARBY_COLOR_FAMILIES: Record<string, Record<string, { score: number; note: string }>> = {
  blue: {
    green: { score: 52, note: 'Bernuansa dingin berdekatan (biru ↔ hijau/toska), namun tetap berbeda warna utama.' },
    grey: { score: 45, note: 'Netral dingin yang cukup serasi, tetapi bukan warna biru.' },
  },
  green: {
    blue: { score: 52, note: 'Bernuansa dingin berdekatan (hijau ↔ biru/toska), namun warna dasar berbeda.' },
    yellow: { score: 48, note: 'Turunan warna berdekatan (hijau ↔ kuning), tetapi berbeda nuansa.' },
    brown: { score: 45, note: 'Sama-sama bernuansa alam (earth tone), namun berbeda warna.' },
  },
  white: {
    brown: { score: 55, note: 'Warna krem/beige berdekatan dengan putih, perlu dicek kecerahan aslinya.' },
    grey: { score: 55, note: 'Abu-abu sangat muda masih dekat dengan putih, namun lebih gelap.' },
    yellow: { score: 45, note: 'Nuansa gading hangat mendekati kuning sangat muda.' },
  },
  black: {
    grey: { score: 62, note: 'Abu-abu tua berdekatan dengan hitam namun tampak lebih terang.' },
    blue: { score: 45, note: 'Navy/biru gelap bisa menyerupai hitam, perlu konfirmasi visual.' },
    brown: { score: 40, note: 'Cokelat tua bernuansa gelap namun tidak netral seperti hitam.' },
  },
  grey: {
    black: { score: 62, note: 'Hitam lebih pekat dibanding abu-abu yang diminta.' },
    white: { score: 58, note: 'Putih lebih terang dibanding abu-abu yang diminta.' },
    blue: { score: 42, note: 'Berbeda warna utama meski bernada netral dingin.' },
  },
  brown: {
    yellow: { score: 52, note: 'Cokelat muda/tan berdekatan dengan nuansa emas/kuning hangat.' },
    white: { score: 50, note: 'Beige/krem terang berdekatan dengan putih gading.' },
    red: { score: 42, note: 'Cokelat kemerahan/terakota sedikit dekat dengan merah.' },
  },
  red: {
    brown: { score: 45, note: 'Maroon/terakota berdekatan dengan cokelat hangat.' },
    yellow: { score: 40, note: 'Sama-sama bernuansa hangat namun berbeda warna utama.' },
  },
  yellow: {
    brown: { score: 55, note: 'Nuansa mustard/gold berdekatan dengan cokelat muda.' },
    white: { score: 45, note: 'Kuning lembut cukup dekat dengan putih gading.' },
  },
};

function parseHexToRgb(raw: string): Rgb | null {
  const m = raw.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const hex =
    m[1].length === 3
      ? m[1]
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : m[1];
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function findHexFromText(raw: string): Rgb | null {
  const inlineHex = raw.match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/i);
  if (inlineHex) return parseHexToRgb(inlineHex[0]);
  const lower = raw.trim().toLowerCase();
  if (COLOR_HEX_MAP[lower]) return parseHexToRgb(COLOR_HEX_MAP[lower]);
  for (const [key, hex] of Object.entries(COLOR_HEX_MAP)) {
    if (lower.includes(key)) return parseHexToRgb(hex);
  }
  return null;
}

function detectColorFamily(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (!lower) return null;
  for (const fam of COLOR_FAMILIES) {
    if (fam.keywords.some((kw) => lower.includes(kw))) return fam.family;
  }
  return null;
}

function rgbDistanceScore(a: Rgb, b: Rgb): number {
  const dist = Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  // max Euclidean distance in RGB cube is ~441.67
  const normalized = Math.max(0, 1 - dist / 340);
  return Math.round(normalized * 100);
}

function scoreColor(
  reqColorRaw: string,
  reqColorQueryRaw: string | undefined,
  matColorRaw: string | null | undefined,
  weight: number,
): ParameterScoreDetail {
  if (
    isMissingValue(matColorRaw) ||
    cleanStr(matColorRaw).toLowerCase() === 'tidak ada warna'
  ) {
    return {
      score: null,
      weight,
      weightedContribution: 0,
      status: 'missing',
      label: 'Data belum tersedia',
      explanation: 'Atribut warna belum diisi supplier sehingga tidak dianggap cocok 100%.',
    };
  }

  const matColor = cleanStr(matColorRaw);
  const matLower = matColor.toLowerCase();
  const reqTarget =
    cleanStr(reqColorQueryRaw) || cleanStr(reqColorRaw);

  if (!reqTarget || reqTarget.toLowerCase() === 'other' && !cleanStr(reqColorQueryRaw)) {
    return {
      score: 75,
      weight,
      weightedContribution: 75 * weight,
      status: 'compatible',
      label: 'Fleksibel',
      explanation: `Warna tersedia (${matColor}). Kamu dapat memasukkan nama atau kode hex warna untuk pencocokan lebih presisi.`,
    };
  }

  const reqLower = reqTarget.toLowerCase();

  // Direct exact string match
  if (matLower === reqLower) {
    return {
      score: 100,
      weight,
      weightedContribution: 100 * weight,
      status: 'exact',
      label: 'Warna cocok',
      explanation: `Warna cocok persis (${matColor}).`,
    };
  }

  // Hex RGB comparison when query or material contains hex code
  const reqRgb = parseHexToRgb(reqTarget) || findHexFromText(reqTarget);
  const matRgb = parseHexToRgb(matColor) || findHexFromText(matColor);
  const hasExplicitHex = Boolean(
    reqTarget.includes('#') || matColor.includes('#'),
  );
  if (hasExplicitHex && reqRgb && matRgb) {
    const sc = rgbDistanceScore(reqRgb, matRgb);
    const label =
      sc >= 90 ? 'Warna sangat mirip' : sc >= 65 ? 'Nuansa berdekatan' : 'Warna berbeda';
    return {
      score: sc,
      weight,
      weightedContribution: sc * weight,
      status: sc >= 90 ? 'exact' : sc >= 55 ? 'partial' : 'mismatch',
      label,
      explanation:
        sc >= 90
          ? `Kode warna "${matColor}" sangat mendekati target "${reqTarget}".`
          : `Terdapat perbedaan warna antara "${matColor}" dan target "${reqTarget}" (skor kedekatan RGB ${sc}%).`,
    };
  }

  // Family match
  const reqFam = detectColorFamily(reqTarget);
  const matFam = detectColorFamily(matColor);

  if (reqFam && matFam && reqFam === matFam) {
    const isExactWord = matLower.includes(reqLower) || reqLower.includes(matLower);
    const sc = isExactWord ? 100 : 84;
    return {
      score: sc,
      weight,
      weightedContribution: sc * weight,
      status: sc === 100 ? 'exact' : 'compatible',
      label: sc === 100 ? 'Warna cocok' : 'Satu rumpun warna',
      explanation:
        sc === 100
          ? `Warna cocok (${matColor}).`
          : `Warna "${matColor}" masih serumpun dengan "${reqTarget}", namun terdapat perbedaan gradasi/shade.`,
    };
  }

  // Mixed / patterned color mention
  if (matLower.includes('campuran') || matLower.includes('motif') || matLower.includes('multi')) {
    if (reqFam && COLOR_FAMILIES.find((f) => f.family === reqFam)?.keywords.some((kw) => matLower.includes(kw))) {
      return {
        score: 70,
        weight,
        weightedContribution: 70 * weight,
        status: 'partial',
        label: 'Kombinasi sebagian cocok',
        explanation: `Material bermotif/campuran (${matColor}) yang memuat unsur warna ${reqTarget}.`,
      };
    }
    return {
      score: 40,
      weight,
      weightedContribution: 40 * weight,
      status: 'partial',
      label: 'Warna campuran',
      explanation: `Warna tercatat sebagai "${matColor}" (campuran), berbeda dari warna solid "${reqTarget}" yang diminta.`,
    };
  }

  // Nearby color family
  if (reqFam && matFam) {
    const nearby = NEARBY_COLOR_FAMILIES[reqFam]?.[matFam];
    if (nearby) {
      return {
        score: nearby.score,
        weight,
        weightedContribution: nearby.score * weight,
        status: 'partial',
        label: 'Warna berdekatan',
        explanation: `${matColor} vs ${reqTarget}: ${nearby.note}`,
      };
    }
  }

  // Fallback RGB distance if both names resolve to colors
  if (reqRgb && matRgb) {
    const distScore = Math.min(35, Math.max(10, Math.round(rgbDistanceScore(reqRgb, matRgb) * 0.6)));
    return {
      score: distScore,
      weight,
      weightedContribution: distScore * weight,
      status: 'mismatch',
      label: 'Warna berbeda',
      explanation: `Warna material "${matColor}" berbeda dengan warna yang diminta ("${reqTarget}").`,
    };
  }

  return {
    score: 15,
    weight,
    weightedContribution: 15 * weight,
    status: 'mismatch',
    label: 'Warna berbeda',
    explanation: `Warna material "${matColor}" berbeda dengan warna yang diminta ("${reqTarget}").`,
  };
}

// ==========================================
// 3. CONDITION SCORING (NEVER EQUATE BAD TO GOOD)
// ==========================================

function getConditionRank(raw: string): { rank: number; isRecycled: boolean; normalizedLabel: string } | null {
  if (isMissingValue(raw)) return null;
  const lower = raw.trim().toLowerCase();

  if (lower.includes('recycled') || lower.includes('daur ulang') || lower.includes('upcycl')) {
    return { rank: 2.5, isRecycled: true, normalizedLabel: 'Recycled' };
  }
  if (
    lower.includes('excellent') ||
    lower.includes('sangat baik') ||
    lower.includes('sisa baru') ||
    lower === 'baru'
  ) {
    return { rank: 4, isRecycled: false, normalizedLabel: 'Excellent' };
  }
  if (
    lower.includes('good') ||
    lower.includes('baik') ||
    lower.includes('layak pakai') ||
    lower.includes('segar')
  ) {
    return { rank: 3, isRecycled: false, normalizedLabel: 'Good' };
  }
  if (
    lower.includes('fair') ||
    lower.includes('cukup') ||
    lower.includes('perbaikan ringan') ||
    lower.includes('sedang')
  ) {
    return { rank: 2, isRecycled: false, normalizedLabel: 'Fair' };
  }
  if (
    lower.includes('poor') ||
    lower.includes('buruk') ||
    lower.includes('rusak') ||
    lower.includes('pemilahan') ||
    lower.includes('kotor') ||
    lower.includes('perlu dicuci')
  ) {
    return { rank: 1, isRecycled: false, normalizedLabel: 'Perlu Pemilahan / Kurang Baik' };
  }
  return { rank: 2, isRecycled: false, normalizedLabel: raw.trim() };
}

function scoreCondition(
  reqCondRaw: string,
  matCondRaw: string | null | undefined,
  weight: number,
): { detail: ParameterScoreDetail; rank: number } {
  const matInfo = getConditionRank(cleanStr(matCondRaw));
  if (!matInfo) {
    return {
      detail: {
        score: null,
        weight,
        weightedContribution: 0,
        status: 'missing',
        label: 'Data belum tersedia',
        explanation: 'Kondisi aktual material belum diisi sehingga tidak dianggap cocok 100%.',
      },
      rank: 0,
    };
  }

  const matCond = cleanStr(matCondRaw);
  const reqLower = cleanStr(reqCondRaw).toLowerCase();

  if (!reqLower || reqLower === 'other') {
    const base = matInfo.rank >= 3 ? 90 : matInfo.rank >= 2 ? 75 : 40;
    return {
      detail: {
        score: base,
        weight,
        weightedContribution: base * weight,
        status: 'compatible',
        label: matInfo.normalizedLabel,
        explanation: `Kondisi aktual tercatat "${matCond}".`,
      },
      rank: matInfo.rank,
    };
  }

  const reqInfo = getConditionRank(reqCondRaw) || {
    rank: 3,
    isRecycled: false,
    normalizedLabel: reqCondRaw,
  };

  if (reqInfo.isRecycled) {
    if (matInfo.isRecycled) {
      return {
        detail: {
          score: 100,
          weight,
          weightedContribution: 100 * weight,
          status: 'exact',
          label: 'Sesuai (Recycled)',
          explanation: `Material sesuai kategori daur ulang (${matCond}).`,
        },
        rank: matInfo.rank,
      };
    }
    const sc = matInfo.rank >= 3 ? 80 : matInfo.rank === 2 ? 65 : 30;
    return {
      detail: {
        score: sc,
        weight,
        weightedContribution: sc * weight,
        status: sc >= 75 ? 'compatible' : 'mismatch',
        label: matInfo.normalizedLabel,
        explanation: `Status bukan label "Recycled", melainkan kondisi "${matCond}".`,
      },
      rank: matInfo.rank,
    };
  }

  // Strictly penalize bad condition vs requested good/excellent
  if (matInfo.isRecycled) {
    const sc = reqInfo.rank >= 4 ? 50 : reqInfo.rank >= 3 ? 70 : 85;
    return {
      detail: {
        score: sc,
        weight,
        weightedContribution: sc * weight,
        status: sc >= 70 ? 'partial' : 'mismatch',
        label: 'Daur ulang (Recycled)',
        explanation: `Material berstatus daur ulang (${matCond}), berbeda dari standar "${reqCondRaw}".`,
      },
      rank: matInfo.rank,
    };
  }

  if (matInfo.rank >= reqInfo.rank) {
    return {
      detail: {
        score: 100,
        weight,
        weightedContribution: 100 * weight,
        status: 'exact',
        label: 'Memenuhi standar',
        explanation: `Kondisi material (${matCond}) memenuhi standar yang diminta (${reqCondRaw}).`,
      },
      rank: matInfo.rank,
    };
  }

  const gap = reqInfo.rank - matInfo.rank;
  if (gap <= 1) {
    return {
      detail: {
        score: 65,
        weight,
        weightedContribution: 65 * weight,
        status: 'partial',
        label: 'Sedikit di bawah standar',
        explanation: `Kondisi "${matCond}" satu tingkat di bawah permintaan "${reqCondRaw}".`,
      },
      rank: matInfo.rank,
    };
  }
  if (gap <= 2) {
    return {
      detail: {
        score: 30,
        weight,
        weightedContribution: 30 * weight,
        status: 'mismatch',
        label: 'Di bawah standar',
        explanation: `Kondisi "${matCond}" cukup jauh di bawah permintaan "${reqCondRaw}". Periksa langsung sebelum dipakai.`,
      },
      rank: matInfo.rank,
    };
  }
  return {
    detail: {
      score: 10,
      weight,
      weightedContribution: 10 * weight,
      status: 'mismatch',
      label: 'Tidak memenuhi standar',
      explanation: `Kondisi "${matCond}" tidak setara dengan kondisi "${reqCondRaw}" yang dibutuhkan.`,
    },
    rank: matInfo.rank,
  };
}

// ==========================================
// 4. QUANTITY SCORING: MIN(Available / Required, 1) * 100
// ==========================================

function toMetersIfCompatible(qty: number, unitRaw: string): { meters: number | null; note?: string } {
  const u = unitRaw.trim().toLowerCase();
  if (!u || u === 'm' || u === 'meter' || u === 'mtr') {
    return { meters: qty };
  }
  if (u === 'cm' || u === 'sentimeter' || u === 'centimeter') {
    return { meters: Number((qty / 100).toFixed(2)), note: `Dikonversi dari ${qty} cm.` };
  }
  if (u === 'yard' || u === 'yd') {
    return { meters: Number((qty * 0.9144).toFixed(2)), note: `Dikonversi dari ${qty} yard.` };
  }
  return {
    meters: null,
    note: `Satuan berbeda (${unitRaw} vs meter) sehingga tidak dapat dibandingkan langsung secara akurat.`,
  };
}

function scoreQuantity(
  reqQty: number,
  matQtyRaw: number | null | undefined,
  matUnitRaw: string | null | undefined,
  weight: number,
): {
  detail: ParameterScoreDetail;
  availableMeters: number | null;
  shortfallMeters: number | null;
  surplusMeters: number | null;
} {
  if (matQtyRaw === null || matQtyRaw === undefined || !Number.isFinite(Number(matQtyRaw))) {
    return {
      detail: {
        score: null,
        weight,
        weightedContribution: 0,
        status: 'missing',
        label: 'Data belum tersedia',
        explanation: 'Jumlah stok tersedia belum tercatat pada listing.',
      },
      availableMeters: null,
      shortfallMeters: null,
      surplusMeters: null,
    };
  }

  const safeAvailable = Math.max(0, Number(matQtyRaw));
  const unit = cleanStr(matUnitRaw) || 'unit';
  const conv = toMetersIfCompatible(safeAvailable, unit);

  if (conv.meters === null) {
    return {
      detail: {
        score: null,
        weight,
        weightedContribution: 0,
        status: 'unit_mismatch',
        label: 'Data belum tersedia',
        explanation: conv.note || 'Satuan tidak sepadan dengan meter.',
      },
      availableMeters: null,
      shortfallMeters: null,
      surplusMeters: null,
    };
  }

  const availM = conv.meters;
  const safeReq = Math.max(0.01, Number(reqQty) || 0.01);
  const ratio = Math.min(availM / safeReq, 1);
  const score = Math.round(ratio * 100);
  const shortfall = Number(Math.max(0, safeReq - availM).toFixed(2));
  const surplus = Number(Math.max(0, availM - safeReq).toFixed(2));

  if (availM <= 0) {
    return {
      detail: {
        score: 0,
        weight,
        weightedContribution: 0,
        status: 'mismatch',
        label: 'Stok habis',
        explanation: `Stok tersedia 0 meter (kurang ${safeReq} meter dari kebutuhan).`,
      },
      availableMeters: 0,
      shortfallMeters: safeReq,
      surplusMeters: 0,
    };
  }

  if (availM >= safeReq) {
    return {
      detail: {
        score: 100,
        weight,
        weightedContribution: 100 * weight,
        status: 'exact',
        label: 'Stok mencukupi',
        explanation: `Tersedia ${availM} meter untuk kebutuhan ${safeReq} meter${
          surplus > 0 ? ` (kelebihan ${surplus} meter).` : '.'
        }${conv.note ? ` ${conv.note}` : ''}`,
      },
      availableMeters: availM,
      shortfallMeters: 0,
      surplusMeters: surplus,
    };
  }

  return {
    detail: {
      score,
      weight,
      weightedContribution: score * weight,
      status: score >= 50 ? 'partial' : 'mismatch',
      label: `Kurang ${shortfall} meter`,
      explanation: `Tersedia ${availM} meter (${score}% dari ${safeReq} meter). Masih kurang ${shortfall} meter dari kebutuhan produksi.${
        conv.note ? ` ${conv.note}` : ''
      }`,
    },
    availableMeters: availM,
    shortfallMeters: shortfall,
    surplusMeters: 0,
  };
}

// ==========================================
// 5. DETERMINISTIC EXPLANATION BUILDER
// ==========================================

function buildSummaryExplanation(
  breakdown: CompatibilityMatchResult['breakdown'],
  missingAttributes: string[],
  shortfallMeters: number | null,
  totalScore: number,
): string {
  const positives: string[] = [];
  const caveats: string[] = [];

  if (breakdown.materialType.score !== null && breakdown.materialType.score >= 75) {
    positives.push('jenis material');
  } else if (breakdown.materialType.score !== null && breakdown.materialType.score < 60) {
    caveats.push('jenis material berbeda');
  }

  if (breakdown.color.score !== null && breakdown.color.score >= 80) {
    positives.push('warna');
  } else if (breakdown.color.score !== null && breakdown.color.score < 60) {
    caveats.push('terdapat perbedaan warna');
  }

  if (breakdown.condition.score !== null && breakdown.condition.score >= 75) {
    positives.push('kondisi memenuhi standar');
  } else if (breakdown.condition.score !== null && breakdown.condition.score < 60) {
    caveats.push('kondisi di bawah standar yang diminta');
  }

  if (breakdown.quantity.score !== null && breakdown.quantity.score >= 100) {
    positives.push('jumlah mencukupi');
  } else if (shortfallMeters !== null && shortfallMeters > 0) {
    caveats.push(`jumlah yang tersedia belum sepenuhnya memenuhi kebutuhan (kurang ${shortfallMeters} meter)`);
  }

  const parts: string[] = [];
  if (positives.length > 0) {
    const joined = positives.join(', ').replace(/, ([^,]*)$/, ' dan $1');
    const strength =
      totalScore >= 90 ? 'sangat tinggi' : totalScore >= 75 ? 'tinggi' : 'cukup';
    parts.push(`Material ini memiliki kecocokan ${strength} pada ${joined}.`);
  } else {
    parts.push('Material ini memiliki tingkat kecocokan terbatas terhadap kebutuhanmu.');
  }

  if (caveats.length > 0) {
    parts.push(`Namun, ${caveats.join('; ')}.`);
  }

  if (missingAttributes.length > 0) {
    parts.push(
      `Atribut ${missingAttributes.join(', ')} belum tersedia di database sehingga skor disesuaikan dan tidak dianggap cocok 100%.`,
    );
  }

  return parts.join(' ');
}

// ==========================================
// 6. MAIN EVALUATOR & MULTI-SUPPLIER HINT
// ==========================================

export function evaluateSingleMaterialCompatibility(
  requirement: CompatibilityRequirement,
  material: ScoringMaterialInput,
  weights: CompatibilityWeights = DEFAULT_COMPATIBILITY_WEIGHTS,
): CompatibilityMatchResult {
  const matTypeDetail = scoreMaterialType(
    requirement.materialType,
    requirement.customMaterialType,
    material.materialType,
    material.name,
    material.category,
    weights.materialType,
  );
  const colorDetail = scoreColor(
    requirement.preferredColor,
    requirement.colorQuery,
    material.color,
    weights.color,
  );
  const condRes = scoreCondition(
    requirement.condition,
    material.condition,
    weights.condition,
  );
  const qtyRes = scoreQuantity(
    requirement.requiredQuantity,
    material.quantity,
    material.unit,
    weights.quantity,
  );

  const entries: Array<{ name: string; detail: ParameterScoreDetail }> = [
    { name: 'Jenis Material', detail: matTypeDetail },
    { name: 'Warna', detail: colorDetail },
    { name: 'Kondisi', detail: condRes.detail },
    { name: 'Kuantitas', detail: qtyRes.detail },
  ];

  const missingAttributes = entries
    .filter((e) => e.detail.score === null)
    .map((e) => e.name);

  const knownWeight = entries.reduce(
    (sum, e) => sum + (e.detail.score !== null ? e.detail.weight : 0),
    0,
  );
  const dataCompletenessPct = Math.round(knownWeight * 100);

  // Raw weighted sum: missing attributes contribute 0 (NEVER inflated to 100%)
  const rawScore = entries.reduce((sum, e) => sum + e.detail.weightedContribution, 0);
  const compatibilityScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const tier = getScoreTier(compatibilityScore);

  const warnings: string[] = [];
  if (material.availabilityStatus !== 'available') {
    warnings.push(`Status stok saat ini: ${material.availabilityStatus}.`);
  }
  if (missingAttributes.length > 0) {
    warnings.push(
      `Data belum tersedia: ${missingAttributes.join(', ')}.`,
    );
  }
  if (qtyRes.shortfallMeters !== null && qtyRes.shortfallMeters > 0) {
    warnings.push(
      `Kekurangan jumlah: ${qtyRes.shortfallMeters} meter dari target ${requirement.requiredQuantity} meter.`,
    );
  }
  if (qtyRes.detail.status === 'unit_mismatch') {
    warnings.push(qtyRes.detail.explanation);
  }
  if (colorDetail.status === 'mismatch' || colorDetail.status === 'partial') {
    warnings.push(colorDetail.explanation);
  }
  if (matTypeDetail.status === 'mismatch') {
    warnings.push(matTypeDetail.explanation);
  }
  if (condRes.detail.status === 'mismatch') {
    warnings.push(condRes.detail.explanation);
  }

  const isCompatibleForMultiSupplier =
    material.availabilityStatus === 'available' &&
    qtyRes.availableMeters !== null &&
    qtyRes.availableMeters > 0 &&
    matTypeDetail.score !== null &&
    matTypeDetail.score >= 65 &&
    colorDetail.score !== null &&
    colorDetail.score >= 60 &&
    condRes.detail.score !== null &&
    condRes.detail.score >= 65;

  const breakdown = {
    materialType: matTypeDetail,
    color: colorDetail,
    condition: condRes.detail,
    quantity: qtyRes.detail,
  };

  return {
    materialId: material.id,
    ownerId: material.ownerId,
    materialName: material.name,
    supplierName: material.ownerName,
    supplierOrg: material.ownerOrg || '',
    category: material.category,
    materialType: isMissingValue(material.materialType) ? null : cleanStr(material.materialType),
    color: isMissingValue(material.color) ? null : cleanStr(material.color),
    condition: isMissingValue(material.condition) ? null : cleanStr(material.condition),
    availableQuantity: Math.max(0, Number(material.quantity ?? 0)),
    availableQuantityMeters: qtyRes.availableMeters,
    requiredQuantityMeters: Math.max(0, Number(requirement.requiredQuantity)),
    shortfallMeters: qtyRes.shortfallMeters,
    surplusMeters: qtyRes.surplusMeters,
    unit: cleanStr(material.unit) || 'meter',
    location: material.location,
    publicAreaLabel: formatLocationLabel(material.publicAreaLabel || material.location, true),
    availabilityStatus: material.availabilityStatus,
    isFree: Boolean(material.isFree),
    priceAmount: material.priceAmount ?? null,
    imageUrl: material.imageUrl || null,
    description: cleanStr(material.description),
    createdAt: material.createdAt ? new Date(material.createdAt).toISOString() : null,
    compatibilityScore,
    tier,
    dataCompletenessPct,
    missingAttributes,
    breakdown,
    conditionRank: condRes.rank,
    colorScoreValue: colorDetail.score ?? -1,
    summaryExplanation: buildSummaryExplanation(
      breakdown,
      missingAttributes,
      qtyRes.shortfallMeters,
      compatibilityScore,
    ),
    warnings,
    isCompatibleForMultiSupplier,
  };
}

export function sortCompatibilityMatches(
  matches: CompatibilityMatchResult[],
  sortBy: CompatibilitySortMode = 'compatibility',
): CompatibilityMatchResult[] {
  const copy = [...matches];
  copy.sort((a, b) => {
    if (sortBy === 'quantity') {
      const qa = a.availableQuantityMeters ?? -1;
      const qb = b.availableQuantityMeters ?? -1;
      if (qb !== qa) return qb - qa;
      return b.compatibilityScore - a.compatibilityScore;
    }
    if (sortBy === 'condition') {
      if (b.conditionRank !== a.conditionRank) return b.conditionRank - a.conditionRank;
      return b.compatibilityScore - a.compatibilityScore;
    }
    if (sortBy === 'color') {
      if (b.colorScoreValue !== a.colorScoreValue) return b.colorScoreValue - a.colorScoreValue;
      return b.compatibilityScore - a.compatibilityScore;
    }
    if (sortBy === 'recent') {
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      if (tb !== ta) return tb - ta;
      return b.compatibilityScore - a.compatibilityScore;
    }
    // Default: Highest Compatibility
    if (b.compatibilityScore !== a.compatibilityScore) {
      return b.compatibilityScore - a.compatibilityScore;
    }
    return (b.availableQuantityMeters ?? -1) - (a.availableQuantityMeters ?? -1);
  });
  return copy;
}

export function evaluateMaterialCompatibilityBatch(
  requirement: CompatibilityRequirement,
  materials: ScoringMaterialInput[],
  options?: {
    sortBy?: CompatibilitySortMode;
    weights?: CompatibilityWeights;
  },
): CompatibilityEvaluationSummary {
  const weights = options?.weights || DEFAULT_COMPATIBILITY_WEIGHTS;
  const sortBy = options?.sortBy || 'compatibility';

  const evaluated = materials.map((m) =>
    evaluateSingleMaterialCompatibility(requirement, m, weights),
  );
  const sorted = sortCompatibilityMatches(evaluated, sortBy);

  // Read-only multi-supplier suggestion ONLY when no single item covers required quantity
  // AND multiple compatible items share compatible type/color/condition/unit
  const compatibleSingleCoversAll = sorted.some(
    (m) => m.isCompatibleForMultiSupplier && (m.availableQuantityMeters ?? 0) >= requirement.requiredQuantity,
  );
  const compatiblePool = sorted.filter((m) => m.isCompatibleForMultiSupplier);
  const distinctSuppliers = new Set(compatiblePool.map((m) => m.ownerId));

  let multiSupplierSuggestion: MultiSupplierSuggestion | null = null;
  if (!compatibleSingleCoversAll && compatiblePool.length >= 2 && distinctSuppliers.size >= 2) {
    const picked: MultiSupplierSuggestion['suppliers'] = [];
    let running = 0;
    for (const item of compatiblePool) {
      if (running >= requirement.requiredQuantity) break;
      const qty = item.availableQuantityMeters ?? 0;
      picked.push({
        materialId: item.materialId,
        materialName: item.materialName,
        supplierName: item.supplierName,
        availableQuantityMeters: qty,
        compatibilityScore: item.compatibilityScore,
      });
      running += qty;
    }
    const combined = Number(running.toFixed(2));
    const meets = combined >= requirement.requiredQuantity;
    const shortfall = meets
      ? 0
      : Number((requirement.requiredQuantity - combined).toFixed(2));
    multiSupplierSuggestion = {
      canSuggest: true,
      requiredQuantityMeters: requirement.requiredQuantity,
      combinedAvailableMeters: combined,
      meetsTargetWithCombination: meets,
      shortfallAfterCombination: shortfall,
      suppliers: picked,
      explanation: meets
        ? `Jika kamu membutuhkan ${requirement.requiredQuantity} meter, kamu juga dapat mempertimbangkan kombinasi material dari ${picked.length} supplier kompatibel (${combined} meter total) apabila jenis, warna, dan kondisinya sesuai. Stok tidak digabung otomatis — konfirmasi langsung dengan masing-masing supplier.`
        : `Terdapat ${picked.length} supplier kompatibel dengan total ${combined} meter (masih kurang ${shortfall} meter dari ${requirement.requiredQuantity} meter). Stok tidak digabung otomatis tanpa konfirmasi ketersediaan aktual.`,
    };
  }

  return {
    requirement,
    weights,
    totalEvaluated: sorted.length,
    matches: sorted,
    multiSupplierSuggestion,
    hasMissingDataResults: sorted.some((m) => m.missingAttributes.length > 0),
  };
}

// ==========================================
// 7. NATURAL-LANGUAGE PARSER FOR AI AGENT
// ==========================================

export function parseCompatibilityPrompt(
  message: string,
): { isMatchQuery: boolean; requirement: CompatibilityRequirement | null } {
  const lower = message.toLowerCase();

  // Extract quantity in meters / cm / yard
  const qtyMatch = lower.match(
    /(\d+(?:[.,]\d+)?)\s*(meter|mtr|m\b|cm\b|yard|yd\b)/i,
  );
  const requiredQuantity = qtyMatch
    ? Math.max(0.1, parseFloat(qtyMatch[1].replace(',', '.')))
    : null;
  const qtyUnit = qtyMatch?.[2]?.toLowerCase() || 'meter';
  const normalizedQty =
    requiredQuantity !== null
      ? qtyUnit === 'cm'
        ? Number((requiredQuantity / 100).toFixed(2))
        : qtyUnit.startsWith('y')
          ? Number((requiredQuantity * 0.9144).toFixed(2))
          : requiredQuantity
      : null;

  // Detect material type
  let detectedType = '';
  if (/(katun|cotton)/i.test(lower)) detectedType = 'Cotton';
  else if (/(poliester|polyester)/i.test(lower)) detectedType = 'Polyester';
  else if (/(linen|tenun)/i.test(lower)) detectedType = 'Linen';
  else if (/(denim|jeans)/i.test(lower)) detectedType = 'Denim';
  else if (/(sutra|sutera|silk)/i.test(lower)) detectedType = 'Silk';
  else if (/(rayon|viscose|viskosa)/i.test(lower)) detectedType = 'Rayon';
  else if (/(wol|wool)/i.test(lower)) detectedType = 'Wool';

  // Detect color (hex or name)
  const hexMatch = lower.match(/#[0-9a-f]{3,6}\b/i);
  let detectedColor = '';
  if (/(hitam|black)/i.test(lower)) detectedColor = 'Black';
  else if (/(putih|white|krem|cream|ivory)/i.test(lower)) detectedColor = 'White';
  else if (/(merah|red|maroon|pink)/i.test(lower)) detectedColor = 'Red';
  else if (/(biru|blue|navy|toska|teal)/i.test(lower)) detectedColor = 'Blue';
  else if (/(hijau|green|sage|mint)/i.test(lower)) detectedColor = 'Green';
  else if (/(kuning|yellow|emas|gold|mustard)/i.test(lower)) detectedColor = 'Yellow';
  else if (/(cokelat|coklat|brown|beige|khaki)/i.test(lower)) detectedColor = 'Brown';
  else if (/(abu-abu|abu|grey|gray|silver)/i.test(lower)) detectedColor = 'Grey';

  // Detect condition
  let detectedCondition = 'Good';
  if (/(sangat baik|excellent|sisa baru|kondisi baru)/i.test(lower)) {
    detectedCondition = 'Excellent';
  } else if (/(daur ulang|recycled|upcycl)/i.test(lower)) {
    detectedCondition = 'Recycled';
  } else if (/(cukup|fair|sedang)/i.test(lower)) {
    detectedCondition = 'Fair';
  } else if (/(baik|good|layak)/i.test(lower)) {
    detectedCondition = 'Good';
  }

  const intentSignals =
    /(butuh|membutuhkan|cari|carikan|cocok|kecocokan|compatibility|rekomendasi|match|meter)/i.test(
      lower,
    );

  // Trigger deterministic Compatibility Score engine whenever user states a material requirement
  const hasRichSpec = Boolean(
    detectedType && (normalizedQty !== null || detectedColor || /(kondisi|baik|excellent|fair|recycled)/i.test(lower)),
  );
  const isMatchQuery = intentSignals && (hasRichSpec || (detectedType && normalizedQty !== null));

  if (!isMatchQuery || !detectedType) {
    return { isMatchQuery: false, requirement: null };
  }

  return {
    isMatchQuery: true,
    requirement: {
      materialType: detectedType,
      preferredColor: detectedColor || 'Other',
      colorQuery: hexMatch ? hexMatch[0] : detectedColor || '',
      condition: detectedCondition,
      requiredQuantity: normalizedQty ?? 1,
      unit: 'meter',
      additionalRequirements: message.trim(),
    },
  };
}
