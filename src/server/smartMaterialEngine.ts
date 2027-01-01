import crypto from 'node:crypto';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  approvalRequests,
  materialRequests,
  materials,
  smartMaterialAnalyses,
} from '../db/schema.ts';
import type { AppUser } from '../middleware/auth.ts';
import {
  normalizeLocation,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import {
  getMaterialGroupDefinition,
  getSortingClassDefinition,
  MATERIAL_TAXONOMY_GROUPS,
  SPECIAL_HANDLING_RULES,
  type AnalysisMethod,
  type ContaminationLevel,
  type DamageLevel,
  type MaterialGroupKey,
  type SortingClassKey,
} from '../shared/materialTaxonomy.ts';
import { callDeepSeekChat, extractJsonObject, getAgentProviderStatus } from './agent/adapter.ts';

export interface DetectedComponent {
  name: string;
  materialGroup: MaterialGroupKey;
  subcategory: string;
  confidence: string;
  needsVerification: boolean;
  note: string;
}

export interface ReusePotentialScore {
  reusable: number;
  repairable: number;
  upcyclable: number;
  recyclable: number;
  organic: number;
  basis: string;
}

export interface MaterialRecommendation {
  title: string;
  method: string;
  description: string;
  reason: string;
  channel: 'ITEMS' | 'FOOD' | 'SERVICE' | 'SPECIAL';
}

export interface SafetyWarningItem {
  label: string;
  warning: string;
  guidance: string;
}

export interface AnalysisStepTrace {
  step: number;
  toolName: string;
  label: string;
  status: 'done' | 'warning' | 'skipped';
  detail: string;
  durationMs: number;
}

export interface AnalyzeMaterialInput {
  method: AnalysisMethod;
  title?: string;
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  imageUrl?: string;
  manualGroup?: MaterialGroupKey;
  manualSubcategory?: string;
  quantity?: number;
  unit?: string;
  condition?: string;
  cleanliness?: string;
  damageLevel?: DamageLevel;
  contaminationLevel?: ContaminationLevel;
  sizeNote?: string;
  location?: SupportedLocation;
}

export interface SmartMaterialAnalysisResult {
  title: string;
  analysisMethod: AnalysisMethod;
  inputText: string;
  imageUrl: string;
  materialGroup: MaterialGroupKey;
  materialGroupLabel: string;
  subcategory: string;
  listingGroup: ListingGroup;
  detectedComponents: DetectedComponent[];
  quantity: number;
  unit: string;
  condition: string;
  cleanliness: string;
  damageLevel: DamageLevel;
  contaminationLevel: ContaminationLevel;
  sizeNote: string;
  sortingClass: SortingClassKey;
  sortingClassLabel: string;
  sortingReason: string;
  reusePotential: ReusePotentialScore;
  recommendations: MaterialRecommendation[];
  specialHandlingFlag: boolean;
  safetyWarnings: SafetyWarningItem[];
  uncertaintyNotes: string;
  missingInfo: string[];
  location: SupportedLocation;
  providerUsed: 'deepseek' | 'rule-based-local';
  confidenceLevel: string;
  trace: AnalysisStepTrace[];
}

export interface CompatibilityCandidateInput {
  materialGroup: MaterialGroupKey;
  subcategory: string;
  condition: string;
  cleanliness: string;
  contaminationLevel: ContaminationLevel;
  specialHandlingFlag?: boolean;
  sizeNote?: string;
  quantity?: number;
  unit?: string;
}

export interface CompatibilityCheckResult {
  compatible: boolean;
  score: number;
  status: 'compatible' | 'conditional' | 'incompatible';
  reasons: string[];
  warnings: string[];
}

const SUBCATEGORY_KEYWORD_RULES: Array<{
  group: MaterialGroupKey;
  subcategory: string;
  keywords: string[];
}> = [
  // Plastik
  { group: 'PLASTIK', subcategory: 'PET', keywords: ['pet', 'botol air', 'botol minum', 'botol mineral', 'botol soda', 'pete'] },
  { group: 'PLASTIK', subcategory: 'HDPE', keywords: ['hdpe', 'jerigen', 'botol sampo', 'botol deterjen', 'botol susu'] },
  { group: 'PLASTIK', subcategory: 'PVC', keywords: ['pvc', 'pipa pvc', 'paralon'] },
  { group: 'PLASTIK', subcategory: 'LDPE', keywords: ['ldpe', 'kantong kresek', 'plastik bungkus', 'plastik wrap'] },
  { group: 'PLASTIK', subcategory: 'PP', keywords: ['pp', 'cup minuman', 'gelas plastik', 'tutup botol', 'wadah makanan plastik'] },
  { group: 'PLASTIK', subcategory: 'PS', keywords: ['ps', 'styrofoam', 'sterofoam', 'polistirena'] },
  { group: 'PLASTIK', subcategory: 'Plastik campuran', keywords: ['plastik campuran', 'campuran plastik'] },
  { group: 'PLASTIK', subcategory: 'Plastik belum diketahui', keywords: ['plastik', 'botol plastik', 'ember'] },
  // Kertas
  { group: 'KERTAS', subcategory: 'Kardus', keywords: ['kardus', 'dus', 'box kardus', 'karton gelombang', 'corrugated'] },
  { group: 'KERTAS', subcategory: 'Karton', keywords: ['karton', 'dupleks', 'duplex', 'map karton'] },
  { group: 'KERTAS', subcategory: 'Kertas putih', keywords: ['kertas putih', 'hvs', 'kertas print', 'dokumen'] },
  { group: 'KERTAS', subcategory: 'Kertas koran', keywords: ['koran', 'kertas koran'] },
  { group: 'KERTAS', subcategory: 'Kertas majalah', keywords: ['majalah', 'katalog'] },
  { group: 'KERTAS', subcategory: 'Kertas berlapis', keywords: ['laminasi', 'kertas berlapis', 'tetrapak', 'kertas minyak', 'cup kertas'] },
  { group: 'KERTAS', subcategory: 'Kertas kemasan', keywords: ['kertas kemasan', 'kraft', 'kantong kertas', 'paper bag'] },
  { group: 'KERTAS', subcategory: 'Kertas campuran', keywords: ['kertas', 'buku'] },
  // Logam
  { group: 'LOGAM', subcategory: 'Aluminium', keywords: ['aluminium', 'alumunium', 'kaleng minuman', 'foil'] },
  { group: 'LOGAM', subcategory: 'Tembaga', keywords: ['tembaga', 'kabel tembaga'] },
  { group: 'LOGAM', subcategory: 'Kuningan', keywords: ['kuningan'] },
  { group: 'LOGAM', subcategory: 'Baja', keywords: ['baja', 'stainless', 'stanlis'] },
  { group: 'LOGAM', subcategory: 'Besi', keywords: ['besi', 'paku', 'kaleng besi', 'seng'] },
  { group: 'LOGAM', subcategory: 'Logam campuran', keywords: ['logam', 'metal', 'kaleng'] },
  // Kaca
  { group: 'KACA', subcategory: 'Kaca pecah', keywords: ['kaca pecah', 'beling', 'pecahan kaca', 'serpihan kaca'] },
  { group: 'KACA', subcategory: 'Botol kaca', keywords: ['botol kaca', 'botol sirup', 'botol kecap'] },
  { group: 'KACA', subcategory: 'Stoples', keywords: ['stoples', 'toples', 'jar kaca'] },
  { group: 'KACA', subcategory: 'Kaca berwarna', keywords: ['kaca hijau', 'kaca coklat', 'kaca berwarna', 'botol berwarna'] },
  { group: 'KACA', subcategory: 'Kaca bening', keywords: ['kaca bening', 'gelas kaca'] },
  { group: 'KACA', subcategory: 'Kaca khusus', keywords: ['cermin', 'kaca tempered', 'pyrex', 'kaca khusus'] },
  // Tekstil
  { group: 'TEKSTIL', subcategory: 'Denim', keywords: ['denim', 'jeans', 'celana jeans'] },
  { group: 'TEKSTIL', subcategory: 'Katun', keywords: ['katun', 'cotton', 'kaos katun'] },
  { group: 'TEKSTIL', subcategory: 'Poliester', keywords: ['poliester', 'polyester', 'spandex', 'jersey'] },
  { group: 'TEKSTIL', subcategory: 'Wol', keywords: ['wol', 'wool', 'rajut wol'] },
  { group: 'TEKSTIL', subcategory: 'Pakaian bekas', keywords: ['pakaian bekas', 'baju bekas', 'kemeja', 'kaos', 'jaket', 'gamis', 'celana', 'dress'] },
  { group: 'TEKSTIL', subcategory: 'Potongan kain', keywords: ['kain sisa', 'potongan kain', 'perca', 'sisa jahitan', 'konveksi', 'kain'] },
  { group: 'TEKSTIL', subcategory: 'Serat tekstil', keywords: ['serat', 'benang'] },
  { group: 'TEKSTIL', subcategory: 'Kain campuran', keywords: ['kain campuran', 'tekstil'] },
  // Kayu
  { group: 'KAYU', subcategory: 'Palet kayu', keywords: ['palet kayu', 'palet', 'pallet'] },
  { group: 'KAYU', subcategory: 'Serbuk kayu', keywords: ['serbuk kayu', 'gergaji', 'sekam kayu'] },
  { group: 'KAYU', subcategory: 'Papan olahan', keywords: ['triplek', 'plywood', 'mdf', 'partikel', 'papan olahan'] },
  { group: 'KAYU', subcategory: 'Potongan kayu', keywords: ['potongan kayu', 'sisa kayu', 'kayu sisa'] },
  { group: 'KAYU', subcategory: 'Furnitur bekas', keywords: ['furnitur kayu', 'lemari kayu', 'meja kayu', 'kursi kayu'] },
  { group: 'KAYU', subcategory: 'Kayu solid', keywords: ['kayu solid', 'kayu ulin', 'kayu jati', 'balok', 'kayu'] },
  // Elektronik
  { group: 'ELEKTRONIK', subcategory: 'Baterai', keywords: ['baterai', 'batere', 'battery', 'aki', 'accu', 'powerbank'] },
  { group: 'ELEKTRONIK', subcategory: 'Kabel', keywords: ['kabel', 'charger', 'wire'] },
  { group: 'ELEKTRONIK', subcategory: 'Komponen elektronik', keywords: ['pcb', 'sirkuit', 'kapasitor', 'resistor', 'motherboard', 'komponen elektronik'] },
  { group: 'ELEKTRONIK', subcategory: 'Peralatan rumah tangga', keywords: ['kipas', 'rice cooker', 'blender', 'setrika', 'tv', 'kulkas', 'mesin cuci'] },
  { group: 'ELEKTRONIK', subcategory: 'Aksesori elektronik', keywords: ['adaptor', 'headset', 'mouse', 'keyboard', 'casing hp'] },
  { group: 'ELEKTRONIK', subcategory: 'Perangkat elektronik', keywords: ['elektronik', 'hp', 'laptop', 'komputer', 'printer', 'lampu'] },
  // Organik
  { group: 'ORGANIK', subcategory: 'Ampas kopi', keywords: ['ampas kopi', 'bubuk kopi bekas'] },
  { group: 'ORGANIK', subcategory: 'Sisa makanan', keywords: ['sisa makanan', 'nasi', 'roti', 'makanan', 'kulit buah', 'sayur'] },
  { group: 'ORGANIK', subcategory: 'Daun', keywords: ['daun', 'daun kering'] },
  { group: 'ORGANIK', subcategory: 'Ranting', keywords: ['ranting', 'dahan kecil'] },
  { group: 'ORGANIK', subcategory: 'Limbah kebun', keywords: ['limbah kebun', 'rumput', 'kompos', 'organik'] },
  { group: 'ORGANIK', subcategory: 'Sisa pertanian', keywords: ['pertanian', 'sekam', 'jerami', 'tongkol'] },
  // Karet
  { group: 'KARET', subcategory: 'Ban bekas', keywords: ['ban bekas', 'ban motor', 'ban mobil', 'ban'] },
  { group: 'KARET', subcategory: 'Karet alami', keywords: ['karet alami', 'lateks'] },
  { group: 'KARET', subcategory: 'Karet sintetis', keywords: ['karet sintetis', 'neoprene'] },
  { group: 'KARET', subcategory: 'Potongan karet', keywords: ['potongan karet', 'karet'] },
  // Rumah tangga
  { group: 'RUMAH_TANGGA', subcategory: 'Furnitur', keywords: ['furnitur', 'furniture', 'meja', 'kursi', 'lemari', 'sofa', 'rak', 'kasur'] },
  { group: 'RUMAH_TANGGA', subcategory: 'Peralatan dapur', keywords: ['panci', 'wajan', 'piring', 'dapur', 'mangkuk', 'sendok'] },
  { group: 'RUMAH_TANGGA', subcategory: 'Wadah', keywords: ['wadah', 'kontainer', 'keranjang'] },
  { group: 'RUMAH_TANGGA', subcategory: 'Dekorasi', keywords: ['dekorasi', 'vas', 'pigura', 'hiasan'] },
  { group: 'RUMAH_TANGGA', subcategory: 'Peralatan lainnya', keywords: ['sepeda', 'mainan', 'tas bekas', 'sepatu', 'payung'] },
  // Lainnya
  { group: 'LAINNYA', subcategory: 'Keramik', keywords: ['keramik', 'porselen', 'ubin'] },
  { group: 'LAINNYA', subcategory: 'Kulit', keywords: ['kulit asli', 'kulit sintetis', 'tas kulit'] },
  { group: 'LAINNYA', subcategory: 'Material komposit', keywords: ['komposit', 'fiberglass'] },
  { group: 'LAINNYA', subcategory: 'Bahan bangunan', keywords: ['semen', 'bata', 'genteng', 'gypsum', 'bangunan'] },
  { group: 'LAINNYA', subcategory: 'Material campuran', keywords: ['campuran'] },
];

function extractQuantityAndUnit(rawText: string): { quantity?: number; unit?: string } {
  const match = rawText.match(
    /(\d+(?:[.,]\d+)?)\s*(kg|kilogram|gram|gr|g|liter|l|pcs|buah|unit|lembar|meter|m|karung|dus|kotak|botol|pasang|porsi)/i,
  );
  if (!match) return {};
  const num = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return {};
  const rawUnit = match[2].toLowerCase();
  const unitMap: Record<string, string> = {
    kilogram: 'kg',
    kg: 'kg',
    gram: 'gram',
    gr: 'gram',
    g: 'gram',
    liter: 'liter',
    l: 'liter',
    pcs: 'pcs',
    buah: 'buah',
    unit: 'unit',
    lembar: 'lembar',
    meter: 'm',
    m: 'm',
    karung: 'karung',
    dus: 'dus',
    kotak: 'kotak',
    botol: 'botol',
    pasang: 'pasang',
    porsi: 'porsi',
  };
  return { quantity: num, unit: unitMap[rawUnit] || rawUnit };
}

// 1. check_special_handling()
export function check_special_handling(input: {
  text: string;
  materialGroup?: MaterialGroupKey;
  subcategory?: string;
  contaminationLevel?: ContaminationLevel;
}): { required: boolean; warnings: SafetyWarningItem[] } {
  const haystack = `${input.text} ${input.materialGroup || ''} ${input.subcategory || ''}`.toLowerCase();
  const warnings: SafetyWarningItem[] = [];
  const seen = new Set<string>();

  for (const rule of SPECIAL_HANDLING_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      if (!seen.has(rule.id)) {
        seen.add(rule.id);
        warnings.push({
          label: rule.label,
          warning: rule.warning,
          guidance: rule.guidance,
        });
      }
    }
  }

  if (input.contaminationLevel === 'high' && !seen.has('contaminated')) {
    warnings.push({
      label: 'Kontaminasi Tinggi',
      warning: 'Material memiliki tingkat kontaminasi tinggi sehingga tidak boleh masuk ke distribusi normal.',
      guidance: 'Pisahkan dari barang bersih dan hubungi pengelola limbah berwenang untuk penanganan yang aman.',
    });
  }

  if (
    input.materialGroup === 'ELEKTRONIK' &&
    /rusak|bocor|meledak|terbakar|pcb|baterai/.test(haystack) &&
    !seen.has('ewaste') &&
    !seen.has('battery')
  ) {
    warnings.push({
      label: 'Perangkat Elektronik Berisiko',
      warning: 'Elektronik rusak atau mengandung komponen sensitif memerlukan penanganan hati-hati.',
      guidance: 'Jangan dibongkar atau dibakar sendiri. Serahkan ke teknisi kompeten atau pengumpul e-waste berizin.',
    });
  }

  return { required: warnings.length > 0, warnings };
}

// 2. detect_material_components()
export function detect_material_components(rawText: string): DetectedComponent[] {
  const lower = rawText.toLowerCase();
  const components: DetectedComponent[] = [];
  const usedGroups = new Set<string>();

  for (const rule of SUBCATEGORY_KEYWORD_RULES) {
    const matched = rule.keywords.find((kw) => {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(lower);
    });
    if (matched) {
      const key = `${rule.group}:${rule.subcategory}`;
      // Skip broad fallback subcategory if specific one in same group already found
      const isBroad =
        rule.subcategory === 'Plastik belum diketahui' ||
        rule.subcategory === 'Kertas campuran' ||
        rule.subcategory === 'Logam campuran' ||
        rule.subcategory === 'Kain campuran' ||
        rule.subcategory === 'Material campuran';
      if (isBroad && Array.from(usedGroups).some((k) => k.startsWith(`${rule.group}:`))) {
        continue;
      }
      if (!usedGroups.has(key)) {
        usedGroups.add(key);
        const safety = check_special_handling({
          text: matched,
          materialGroup: rule.group,
          subcategory: rule.subcategory,
        });
        components.push({
          name: rule.subcategory,
          materialGroup: rule.group,
          subcategory: rule.subcategory,
          confidence: isBroad ? 'Perkiraan awal (perlu konfirmasi)' : 'Terdeteksi dari deskripsi',
          needsVerification: isBroad || safety.required || rule.subcategory === 'Plastik belum diketahui',
          note: safety.required
            ? 'Memerlukan penanganan khusus; pisahkan dari material biasa.'
            : isBroad
              ? 'Jenis spesifik perlu dikonfirmasi pemilik (mis. jenis polimer plastik).'
              : `Kelompok ${getMaterialGroupDefinition(rule.group).label}.`,
        });
      }
    }
  }

  return components.slice(0, 8);
}

// 3. classify_material()
export function classify_material(input: {
  text: string;
  manualGroup?: MaterialGroupKey;
  manualSubcategory?: string;
  components?: DetectedComponent[];
}): {
  materialGroup: MaterialGroupKey;
  subcategory: string;
  listingGroup: ListingGroup;
  confidenceLevel: string;
  uncertaintyNotes: string;
} {
  if (input.manualGroup && input.manualGroup !== 'UNKNOWN') {
    const def = getMaterialGroupDefinition(input.manualGroup);
    const sub = input.manualSubcategory?.trim() || def.subcategories[0] || 'Belum ditentukan';
    return {
      materialGroup: def.key,
      subcategory: sub,
      listingGroup: def.listingGroup,
      confidenceLevel: 'Ditetapkan pengguna',
      uncertaintyNotes: 'Klasifikasi berasal dari pilihan manual pengguna. Tetap periksa kondisi fisik sebelum distribusi.',
    };
  }

  const comps = input.components ?? detect_material_components(input.text);
  if (comps.length === 0) {
    return {
      materialGroup: 'UNKNOWN',
      subcategory: 'Perlu pemeriksaan langsung',
      listingGroup: 'ITEMS',
      confidenceLevel: 'Rendah',
      uncertaintyNotes:
        'Deskripsi belum cukup untuk mengenali jenis material secara pasti. Sistem tidak memaksakan tebakan—silakan pilih kategori manual atau tambahkan foto/detail.',
    };
  }

  const primary = comps[0];
  const def = getMaterialGroupDefinition(primary.materialGroup);
  const multipleGroups = new Set(comps.map((c) => c.materialGroup)).size > 1;
  return {
    materialGroup: primary.materialGroup,
    subcategory: primary.subcategory,
    listingGroup: def.listingGroup,
    confidenceLevel: multipleGroups ? 'Sedang (Campuran)' : primary.needsVerification ? 'Rendah–Sedang' : 'Sedang–Tinggi',
    uncertaintyNotes: multipleGroups
      ? `Terdeteksi ${comps.length} komponen material berbeda. Harap pisahkan setiap komponen dan konfirmasi detail masing-masing sebelum disalurkan.`
      : primary.needsVerification
        ? 'Jenis spesifik (seperti polimer plastik atau campuran serat) tidak bisa dipastikan hanya dari deskripsi/foto. Konfirmasi ulang bila ada label/kode pada barang.'
        : 'Hasil merupakan identifikasi awal berbasis deskripsi. Konfirmasi kondisi fisik sebelum distribusi.',
  };
}

// 4. assess_material_condition()
export function assess_material_condition(input: {
  text: string;
  condition?: string;
  cleanliness?: string;
  damageLevel?: DamageLevel;
  contaminationLevel?: ContaminationLevel;
}): {
  condition: string;
  cleanliness: string;
  damageLevel: DamageLevel;
  contaminationLevel: ContaminationLevel;
  missingInfo: string[];
} {
  const lower = input.text.toLowerCase();
  const missingInfo: string[] = [];

  let damageLevel: DamageLevel = input.damageLevel || 'unknown';
  if (damageLevel === 'unknown') {
    const hasGood = /bagus|layak|utuh|mulus|baik|seperti baru|tidak rusak/.test(lower);
    const hasBad = /rusak|robek|sobek|patah|pecah|bocor|penyok|hancur/.test(lower);
    if (hasGood && hasBad) damageLevel = 'mixed';
    else if (/rusak berat|hancur|pecah parah/.test(lower)) damageLevel = 'heavy';
    else if (hasBad) damageLevel = /sedikit|ringan|kecil/.test(lower) ? 'light' : 'moderate';
    else if (hasGood) damageLevel = 'none';
  }

  let contaminationLevel: ContaminationLevel = input.contaminationLevel || 'unknown';
  if (contaminationLevel === 'unknown') {
    if (/terkontaminasi|berminyak berat|kena oli|kimia|berjamur berat|busuk|basi/.test(lower)) {
      contaminationLevel = 'high';
    } else if (/basah|lembab|berdebu|sedikit kotor|berminyak/.test(lower)) {
      contaminationLevel = 'medium';
    } else if (/bersih|kering|rapi|cuci|steril|tersegel/.test(lower)) {
      contaminationLevel = 'none';
    }
  }

  let condition = input.condition?.trim() || '';
  if (!condition) {
    if (damageLevel === 'mixed') condition = 'Campuran (perlu pemilahan)';
    else if (damageLevel === 'none') condition = 'Baik & Utuh';
    else if (damageLevel === 'light') condition = 'Cukup Baik (kerusakan ringan)';
    else if (damageLevel === 'moderate') condition = 'Perlu Perbaikan / Pemilahan';
    else if (damageLevel === 'heavy') condition = 'Rusak Berat';
    else condition = 'Perlu Pemilahan';
  }

  let cleanliness = input.cleanliness?.trim() || '';
  if (!cleanliness) {
    if (contaminationLevel === 'none') cleanliness = 'Bersih & Kering';
    else if (contaminationLevel === 'medium') cleanliness = 'Perlu Dibersihkan / Dikeringkan';
    else if (contaminationLevel === 'high') cleanliness = 'Terkontaminasi (Pisahkan)';
    else cleanliness = 'Belum dikonfirmasi';
  }

  if (damageLevel === 'unknown') missingInfo.push('Tingkat kerusakan fisik belum dikonfirmasi.');
  if (contaminationLevel === 'unknown') missingInfo.push('Tingkat kebersihan / kontaminasi belum dijelaskan.');
  if (!/(\d+(?:[.,]\d+)?)\s*(kg|gram|liter|pcs|buah|unit|lembar|meter|karung|dus|kotak|botol)/i.test(input.text)) {
    missingInfo.push('Perkiraan jumlah atau berat material sebaiknya dipastikan.');
  }

  return { condition, cleanliness, damageLevel, contaminationLevel, missingInfo };
}

// 5. estimate_reuse_potential()
export function estimate_reuse_potential(input: {
  materialGroup: MaterialGroupKey;
  damageLevel: DamageLevel;
  contaminationLevel: ContaminationLevel;
  specialHandlingRequired: boolean;
}): ReusePotentialScore {
  if (input.specialHandlingRequired) {
    return {
      reusable: 0,
      repairable: 0,
      upcyclable: 0,
      recyclable: 0,
      organic: 0,
      basis: 'Diblokir dari distribusi normal karena terdeteksi kebutuhan penanganan khusus.',
    };
  }
  if (input.materialGroup === 'UNKNOWN') {
    return {
      reusable: 0,
      repairable: 0,
      upcyclable: 0,
      recyclable: 0,
      organic: 0,
      basis: 'Jenis material belum diketahui sehingga potensi belum dapat diperkirakan secara jujur.',
    };
  }
  if (input.materialGroup === 'ORGANIK') {
    const clean = input.contaminationLevel === 'none' || input.contaminationLevel === 'low';
    return {
      reusable: clean ? 35 : 0,
      repairable: 0,
      upcyclable: 15,
      recyclable: 0,
      organic: input.contaminationLevel === 'high' ? 20 : 88,
      basis: 'Material organik lebih sesuai diarahkan ke kompos/pengolahan organik sesuai kebersihannya.',
    };
  }

  let reusable = 40;
  let repairable = 30;
  let upcyclable = 55;
  let recyclable = 50;

  if (input.damageLevel === 'none') {
    reusable = 85;
    repairable = 15;
    upcyclable = 75;
    recyclable = 70;
  } else if (input.damageLevel === 'light') {
    reusable = 55;
    repairable = 78;
    upcyclable = 72;
    recyclable = 68;
  } else if (input.damageLevel === 'moderate') {
    reusable = 20;
    repairable = 65;
    upcyclable = 68;
    recyclable = 65;
  } else if (input.damageLevel === 'mixed') {
    reusable = 45;
    repairable = 45;
    upcyclable = 75;
    recyclable = 65;
  } else if (input.damageLevel === 'heavy') {
    reusable = 5;
    repairable = 20;
    upcyclable = 40;
    recyclable = 55;
  }

  if (input.contaminationLevel === 'medium') {
    reusable = Math.max(0, reusable - 25);
    recyclable = Math.max(10, recyclable - 20);
  } else if (input.contaminationLevel === 'high') {
    reusable = 0;
    repairable = 0;
    upcyclable = 0;
    recyclable = 0;
  }

  if (['PLASTIK', 'KERTAS', 'LOGAM', 'KACA'].includes(input.materialGroup)) {
    recyclable = Math.min(90, recyclable + 10);
  }

  return {
    reusable,
    repairable,
    upcyclable,
    recyclable,
    organic: 0,
    basis: 'Skor heuristik berdasarkan kelompok material, kondisi kerusakan, dan kebersihan — bukan jaminan fasilitas daur ulang.',
  };
}

// 6. sort_materials()
export function sort_materials(input: {
  materialGroup: MaterialGroupKey;
  subcategory: string;
  damageLevel: DamageLevel;
  contaminationLevel: ContaminationLevel;
  specialHandlingRequired: boolean;
  hasMixedComponents: boolean;
  text: string;
}): { sortingClass: SortingClassKey; reason: string } {
  if (input.specialHandlingRequired) {
    return {
      sortingClass: 'SPECIAL_HANDLING',
      reason: 'Terdeteksi indikasi material berisiko/khusus yang tidak boleh masuk ke alur distribusi normal.',
    };
  }
  if (input.materialGroup === 'UNKNOWN') {
    return {
      sortingClass: 'NEEDS_VERIFICATION',
      reason: 'Jenis material belum teridentifikasi secara pasti sehingga perlu pemeriksaan atau input tambahan.',
    };
  }
  if (input.materialGroup === 'ORGANIK') {
    return {
      sortingClass: 'ORGANIC_PROCESSING',
      reason: 'Material termasuk kelompok organik dan sebaiknya diarahkan ke pengolahan organik/kompos sesuai kondisinya.',
    };
  }
  if (input.contaminationLevel === 'medium' && /basah|lembab/.test(input.text.toLowerCase()) && input.materialGroup === 'KERTAS') {
    return {
      sortingClass: 'NEEDS_VERIFICATION',
      reason: 'Kertas/kardus dalam kondisi basah atau lembab perlu dikeringkan/dicek ulang dan dipisahkan dari kertas kering.',
    };
  }
  if (input.damageLevel === 'mixed' || input.hasMixedComponents) {
    return {
      sortingClass: 'UPCYCLABLE',
      reason: 'Kondisi atau material bersifat campuran — pisahkan bagian yang masih layak pakai, dapat dikreasikan (upcycle), dan yang perlu didaur ulang.',
    };
  }
  if (input.damageLevel === 'none' && (input.contaminationLevel === 'none' || input.contaminationLevel === 'low')) {
    return {
      sortingClass: 'REUSABLE',
      reason: `${input.subcategory} dalam kondisi baik dan bersih sehingga paling optimal untuk digunakan kembali secara langsung.`,
    };
  }
  if (
    (input.damageLevel === 'light' || input.damageLevel === 'moderate') &&
    ['RUMAH_TANGGA', 'ELEKTRONIK', 'KAYU', 'TEKSTIL'].includes(input.materialGroup)
  ) {
    return {
      sortingClass: 'REPAIRABLE',
      reason: `${input.subcategory} memiliki kerusakan ringan–sedang yang masih berpotensi dipulihkan lewat perbaikan.`,
    };
  }
  if (['TEKSTIL', 'KAYU', 'KACA'].includes(input.materialGroup) && input.damageLevel !== 'heavy') {
    return {
      sortingClass: 'UPCYCLABLE',
      reason: `${input.subcategory} berpotensi tinggi diubah menjadi produk kerajinan atau fungsi baru.`,
    };
  }
  if (['PLASTIK', 'KERTAS', 'LOGAM', 'KACA', 'KARET'].includes(input.materialGroup)) {
    return {
      sortingClass: 'RECYCLABLE',
      reason: `${input.subcategory} berpotensi masuk jalur daur ulang bila fasilitas penerima sesuai dan material sudah dipilah bersih.`,
    };
  }
  return {
    sortingClass: 'NEEDS_VERIFICATION',
    reason: 'Diperlukan konfirmasi tambahan mengenai kondisi dan spesifikasi material sebelum menentukan jalur distribusi.',
  };
}

// 7. recommend_recycling_method()
export function recommend_recycling_method(input: {
  materialGroup: MaterialGroupKey;
  subcategory: string;
  sortingClass: SortingClassKey;
  condition: string;
  cleanliness: string;
  safetyWarnings: SafetyWarningItem[];
}): MaterialRecommendation[] {
  if (input.sortingClass === 'SPECIAL_HANDLING') {
    return input.safetyWarnings.map((w) => ({
      title: `Penanganan Khusus: ${w.label}`,
      method: 'Rujukan Pihak Kompeten',
      description: w.guidance,
      reason: w.warning,
      channel: 'SPECIAL',
    }));
  }

  if (input.sortingClass === 'NEEDS_VERIFICATION') {
    return [
      {
        title: 'Lengkapi Verifikasi Manual',
        method: 'Pemeriksaan Langsung',
        description: 'Periksa label/kode material, tingkat kebersihan, dan ambil foto dari beberapa sudut dengan pencahayaan terang.',
        reason: 'Sistem menolak menebak secara pasti agar material tidak salah masuk ke jalur distribusi.',
        channel: 'ITEMS',
      },
      {
        title: 'Konsultasi Jasa Pengolahan Lokal',
        method: 'Cek Kategori SERVICE',
        description: 'Tanyakan kepada penyedia jasa pengolahan atau bank sampah terdekat di wilayah Anda terkait penerimaannya.',
        reason: 'Penerimaan daur ulang bergantung pada fasilitas dan spesifikasi lokal yang tersedia.',
        channel: 'SERVICE',
      },
    ];
  }

  if (input.materialGroup === 'TEKSTIL') {
    return [
      {
        title: 'Pemanfaatan Kerajinan & Patchwork',
        method: 'Upcycling Kreatif',
        description: 'Ubah menjadi pouch, tote bag, keset, atau aksesori kain setelah dipilah berdasarkan jenis dan ukuran.',
        reason: `Cocok untuk ${input.subcategory} dengan kondisi ${input.condition.toLowerCase()}.`,
        channel: 'ITEMS',
      },
      {
        title: 'Salurkan ke Komunitas Jahit / UMKM',
        method: 'Distribusi Ulang',
        description: 'Tawarkan kepada penjahit, pengrajin, atau komunitas lokal di seluruh Indonesia.',
        reason: 'Menghemat bahan baku baru sekaligus menjaga nilai pakai tekstil.',
        channel: 'ITEMS',
      },
      {
        title: 'Perbaikan / Alterasi Pakaian',
        method: 'Gunakan Jasa SERVICE',
        description: 'Manfaatkan penjahit lokal untuk memperbaiki kancing, resleting, atau bagian robek kecil.',
        reason: 'Memperpanjang usia pakai sebelum kain turun kelas menjadi bahan daur ulang.',
        channel: 'SERVICE',
      },
    ];
  }

  if (input.materialGroup === 'KERTAS') {
    return [
      {
        title: 'Gunakan Kembali untuk Kemasan',
        method: 'Reuse Langsung',
        description: 'Pakai ulang kardus/karton kering untuk pindahan, penyimpanan dokumen, atau paket UMKM.',
        reason: `Dipilih karena status kebersihan (${input.cleanliness}) sangat menentukan daya tahan kertas.`,
        channel: 'ITEMS',
      },
      {
        title: 'Bahan Kerajinan / Pelindung Lantai',
        method: 'Upcycling Sederhana',
        description: 'Potongan bersih bisa dimanfaatkan untuk organizer meja atau alas pengecatan.',
        reason: 'Menjaga kardus tetap berguna sebelum serat kertas diolah kembali.',
        channel: 'ITEMS',
      },
      {
        title: 'Penyaluran ke Pengumpul Kertas',
        method: 'Jalur Daur Ulang',
        description: 'Pisahkan dari kertas berlapis plastik/minyak dan ikat rapi dalam kondisi kering.',
        reason: 'Kertas kering terpisah lebih mudah diterima fasilitas daur ulang.',
        channel: 'SERVICE',
      },
    ];
  }

  if (input.materialGroup === 'PLASTIK') {
    return [
      {
        title: 'Pemakaian Ulang Wadah / Pot Tanaman',
        method: 'Reuse / Upcycle',
        description: 'Gunakan kembali botol/wadah bersih sebagai wadah penyimpanan non-pangan atau pot tanaman hias.',
        reason: 'Memanfaatkan bentuk utuh kemasan tanpa proses peleburan energi tinggi.',
        channel: 'ITEMS',
      },
      {
        title: 'Pisahkan Sesuai Kode Polimer',
        method: 'Sorting Sebelum Daur Ulang',
        description: 'Cek kode segitiga (PET/HDPE/PP) di bagian bawah wadah dan pisahkan sebelum disalurkan.',
        reason: 'Plastik dengan jenis polimer berbeda tidak dapat otomatis digabung dalam satu batch daur ulang.',
        channel: 'SERVICE',
      },
    ];
  }

  if (input.materialGroup === 'ORGANIK') {
    return [
      {
        title: 'Pengolahan Kompos / Pupuk Organik',
        method: 'Organic Processing',
        description: 'Pisahkan dari kemasan plastik/logam dan arahkan ke komposter rumah tangga atau komunitas kebun lokal.',
        reason: 'Mencegah pencemaran ke material kering dan mengembalikan nutrisi ke tanah.',
        channel: 'FOOD',
      },
      {
        title: 'Berbagi Pangan Layak (Jika Masih Segar)',
        method: 'Kategori FOOD',
        description: 'Hanya untuk makanan berlebih yang masih higienis, tertutup rapat, dan aman dikonsumsi.',
        reason: 'Memastikan penerima menerima bahan pangan yang benar-benar layak.',
        channel: 'FOOD',
      },
    ];
  }

  return [
    {
      title: `Penggunaan Ulang ${input.subcategory}`,
      method: input.sortingClass === 'REPAIRABLE' ? 'Perbaikan Lokal' : 'Distribusi Ulang',
      description:
        input.sortingClass === 'REPAIRABLE'
          ? 'Koordinasikan perbaikan melalui kategori SERVICE sebelum digunakan kembali.'
          : 'Tawarkan melalui kategori ITEMS agar dapat dimanfaatkan oleh pelaku UMKM dan komunitas di seluruh Indonesia.',
      reason: `Disesuaikan dengan klasifikasi ${getSortingClassDefinition(input.sortingClass).shortLabel} dan kondisi ${input.condition.toLowerCase()}.`,
      channel: input.sortingClass === 'REPAIRABLE' ? 'SERVICE' : 'ITEMS',
    },
    {
      title: 'Konfirmasi Jalur Pengolahan Lokal',
      method: 'Cek Penerimaan Fasilitas',
      description: 'Pastikan penerima atau pengumpul setempat menerima jenis dan kondisi material ini.',
      reason: 'Tidak semua fasilitas lokal menerima setiap jenis material secara otomatis.',
      channel: 'SERVICE',
    },
  ];
}

// 8. check_material_compatibility()
export function check_material_compatibility(
  a: CompatibilityCandidateInput,
  b: CompatibilityCandidateInput,
): CompatibilityCheckResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  let score = 100;

  if (a.specialHandlingFlag || b.specialHandlingFlag) {
    return {
      compatible: false,
      score: 0,
      status: 'incompatible',
      reasons: ['Salah satu material memerlukan penanganan khusus sehingga dilarang dicampur ke distribusi normal.'],
      warnings: ['Pisahkan material berisiko dan arahkan ke pengelola berizin.'],
    };
  }

  if (a.contaminationLevel === 'high' || b.contaminationLevel === 'high') {
    return {
      compatible: false,
      score: 0,
      status: 'incompatible',
      reasons: ['Terdapat material dengan kontaminasi tinggi yang dapat merusak kualitas material lain.'],
      warnings: ['Jangan campurkan material terkontaminasi dengan material bersih.'],
    };
  }

  // Electronics must never mix with plastics or normal materials
  if ((a.materialGroup === 'ELEKTRONIK') !== (b.materialGroup === 'ELEKTRONIK')) {
    return {
      compatible: false,
      score: 5,
      status: 'incompatible',
      reasons: ['Barang elektronik tidak boleh disamakan atau dicampur dengan material biasa (plastik/kertas/kain).'],
      warnings: ['Elektronik membutuhkan pemeriksaan fungsi dan jalur penanganan tersendiri.'],
    };
  }

  // Organics must never mix with dry recyclables
  if ((a.materialGroup === 'ORGANIK') !== (b.materialGroup === 'ORGANIK')) {
    return {
      compatible: false,
      score: 0,
      status: 'incompatible',
      reasons: ['Material organik tidak kompatibel dicampur dengan material kering karena risiko kelembapan dan bau.'],
      warnings: ['Pisahkan sisa organik ke kategori FOOD / kompos.'],
    };
  }

  if (a.materialGroup !== b.materialGroup) {
    return {
      compatible: false,
      score: 15,
      status: 'incompatible',
      reasons: [
        `Kelompok material berbeda (${getMaterialGroupDefinition(a.materialGroup).label} vs ${getMaterialGroupDefinition(b.materialGroup).label}).`,
      ],
      warnings: ['Kelompok material berbeda harus dipisah agar tetap bernilai guna.'],
    };
  }

  // Strict polymer check for plastics
  if (a.materialGroup === 'PLASTIK') {
    const subA = a.subcategory.toUpperCase();
    const subB = b.subcategory.toUpperCase();
    const unknownA = subA.includes('BELUM') || subA.includes('CAMPURAN');
    const unknownB = subB.includes('BELUM') || subB.includes('CAMPURAN');
    if (unknownA || unknownB) {
      score -= 30;
      warnings.push('Jenis polimer salah satu plastik belum diketahui — wajib konfirmasi kode kemasan sebelum dicampur.');
    } else if (subA !== subB) {
      return {
        compatible: false,
        score: 20,
        status: 'incompatible',
        reasons: [`Jenis polimer plastik berbeda (${a.subcategory} vs ${b.subcategory}).`],
        warnings: ['Polimer plastik yang berbeda tidak boleh otomatis dianggap kompatibel.'],
      };
    } else {
      reasons.push(`Jenis polimer sama (${a.subcategory}).`);
    }
  } else if (a.subcategory.toLowerCase() !== b.subcategory.toLowerCase()) {
    score -= 20;
    warnings.push(`Subkategori berbeda (${a.subcategory} vs ${b.subcategory}) — periksa apakah penerima menerima keduanya.`);
  } else {
    reasons.push(`Subkategori cocok (${a.subcategory}).`);
  }

  // Strict dry vs wet check for paper/cardboard
  if (a.materialGroup === 'KERTAS') {
    const wetA = /basah|lembab|minyak/.test(`${a.condition} ${a.cleanliness}`.toLowerCase());
    const wetB = /basah|lembab|minyak/.test(`${b.condition} ${b.cleanliness}`.toLowerCase());
    if (wetA !== wetB) {
      return {
        compatible: false,
        score: 15,
        status: 'incompatible',
        reasons: ['Kertas/kardus kering dan basah/lembab tidak boleh digabungkan dalam satu kelompok.'],
        warnings: ['Kelembapan dapat merusak seluruh tumpukan kertas kering.'],
      };
    }
  }

  if (
    (a.contaminationLevel === 'none' && b.contaminationLevel === 'medium') ||
    (b.contaminationLevel === 'none' && a.contaminationLevel === 'medium')
  ) {
    score -= 30;
    warnings.push('Tingkat kebersihan berbeda — pisahkan atau bersihkan dulu sebelum digabungkan.');
  } else {
    reasons.push('Tingkat kebersihan sebanding.');
  }

  const compatible = score >= 60;
  return {
    compatible,
    score: Math.max(0, Math.min(100, score)),
    status: score >= 80 ? 'compatible' : score >= 55 ? 'conditional' : 'incompatible',
    reasons,
    warnings,
  };
}

// 9. search_material_needs()
export async function search_material_needs(params: {
  materialGroup: MaterialGroupKey;
  subcategory: string;
  location: SupportedLocation | 'semua';
}) {
  const rows = await db
    .select()
    .from(materialRequests)
    .where(and(eq(materialRequests.isDemo, false), eq(materialRequests.status, 'open')))
    .orderBy(desc(materialRequests.createdAt));

  const groupDef = getMaterialGroupDefinition(params.materialGroup);
  const rawLoc = (params.location || 'semua').trim().toLowerCase();
  return rows.filter((r) => {
    const locOk =
      !rawLoc ||
      rawLoc === 'semua' ||
      rawLoc === 'indonesia' ||
      rawLoc === 'all_indonesia' ||
      rawLoc === 'all_kalimantan' ||
      (/^\d{2}$/.test(rawLoc) && r.provinceId === rawLoc) ||
      (/^\d{2}\.\d{2}$/.test(rawLoc) && r.regencyId === rawLoc) ||
      normalizeLocation(r.locationPreference) === normalizeLocation(rawLoc);
    if (!locOk) return false;
    const text = `${r.requiredMaterial} ${r.category} ${r.materialType}`.toLowerCase();
    return (
      text.includes(params.subcategory.toLowerCase()) ||
      groupDef.keywords.some((kw) => text.includes(kw))
    );
  });
}

// 10. search_available_materials()
export async function search_available_materials(params: {
  materialGroup: MaterialGroupKey;
  subcategory: string;
  location: SupportedLocation | 'semua';
  excludeOwnerId?: number;
}) {
  const rows = await db
    .select()
    .from(materials)
    .where(
      and(
        eq(materials.isDemo, false),
        eq(materials.isDraft, false),
        eq(materials.availabilityStatus, 'available'),
        ...(params.excludeOwnerId ? [ne(materials.ownerId, params.excludeOwnerId)] : []),
      ),
    )
    .orderBy(desc(materials.createdAt));

  const groupDef = getMaterialGroupDefinition(params.materialGroup);
  const rawLoc = (params.location || 'semua').trim().toLowerCase();
  return rows.filter((m) => {
    const locOk =
      !rawLoc ||
      rawLoc === 'semua' ||
      rawLoc === 'indonesia' ||
      rawLoc === 'all_indonesia' ||
      rawLoc === 'all_kalimantan' ||
      (/^\d{2}$/.test(rawLoc) && m.provinceId === rawLoc) ||
      (/^\d{2}\.\d{2}$/.test(rawLoc) && m.regencyId === rawLoc) ||
      normalizeLocation(m.location) === normalizeLocation(rawLoc);
    if (!locOk) return false;
    const text = `${m.name} ${m.category} ${m.materialType}`.toLowerCase();
    return (
      text.includes(params.subcategory.toLowerCase()) ||
      groupDef.keywords.some((kw) => text.includes(kw))
    );
  });
}

// 11. calculate_quantity_match()
export function calculate_quantity_match(params: {
  availableQuantity: number;
  unit: string;
  needs: Array<{ id: number; title: string; quantity: number; unit: string; location: string }>;
}) {
  let remaining = params.availableQuantity;
  const recommendations: Array<{
    needId: number;
    title: string;
    requestedQty: number;
    unit: string;
    location: string;
    coveragePercent: number;
    suggestedNonBindingQty: number;
    fitLabel: string;
  }> = [];

  for (const n of params.needs) {
    const sameUnit = n.unit.toLowerCase() === params.unit.toLowerCase();
    if (!sameUnit) {
      recommendations.push({
        needId: n.id,
        title: n.title,
        requestedQty: n.quantity,
        unit: n.unit,
        location: n.location,
        coveragePercent: 0,
        suggestedNonBindingQty: 0,
        fitLabel: `Satuan berbeda (${n.unit} vs ${params.unit}) — konfirmasi konversi terlebih dahulu.`,
      });
      continue;
    }

    const suggested = Math.max(0, Math.min(remaining, n.quantity));
    const coverage = n.quantity > 0 ? Math.round((Math.min(params.availableQuantity, n.quantity) / n.quantity) * 100) : 0;
    recommendations.push({
      needId: n.id,
      title: n.title,
      requestedQty: n.quantity,
      unit: n.unit,
      location: n.location,
      coveragePercent: coverage,
      suggestedNonBindingQty: suggested,
      fitLabel:
        n.quantity <= params.availableQuantity
          ? 'Mencukupi penuh (belum dialokasikan otomatis)'
          : `Mencukupi sebagian (${coverage}%)`,
    });
    remaining = Math.max(0, remaining - suggested);
  }

  return {
    totalAvailable: params.availableQuantity,
    unit: params.unit,
    unallocatedRemainder: remaining,
    notice: 'Rekomendasi ini tidak mengikat dan tidak membagi atau menjanjikan stok secara otomatis tanpa persetujuan pemilik dan setiap pihak.',
    recommendations,
  };
}

// 12. match_materials()
export async function smart_match_materials(params: {
  source: CompatibilityCandidateInput & { quantity: number; unit: string; location: SupportedLocation };
  excludeUserId?: number;
}) {
  const [needs, offers] = await Promise.all([
    search_material_needs({
      materialGroup: params.source.materialGroup,
      subcategory: params.source.subcategory,
      location: params.source.location,
    }),
    search_available_materials({
      materialGroup: params.source.materialGroup,
      subcategory: params.source.subcategory,
      location: params.source.location,
      excludeOwnerId: params.excludeUserId,
    }),
  ]);

  const compatibleNeeds: Array<{
    id: number;
    title: string;
    quantity: number;
    unit: string;
    location: string;
    conditionRequired: string;
    compatibility: CompatibilityCheckResult;
  }> = [];
  const rejectedNeeds: Array<{ id: number; title: string; reasons: string[] }> = [];

  for (const n of needs) {
    const inferred = classify_material({ text: `${n.requiredMaterial} ${n.category} ${n.materialType}` });
    const compat = check_material_compatibility(params.source, {
      materialGroup: inferred.materialGroup,
      subcategory: inferred.subcategory,
      condition: n.requiredCondition,
      cleanliness: n.additionalRequirements,
      contaminationLevel: 'none',
    });
    if (compat.compatible) {
      compatibleNeeds.push({
        id: n.id,
        title: n.requiredMaterial,
        quantity: n.requiredQuantity,
        unit: n.unit,
        location: normalizeLocation(n.locationPreference) || 'indonesia',
        conditionRequired: n.requiredCondition,
        compatibility: compat,
      });
    } else {
      rejectedNeeds.push({
        id: n.id,
        title: n.requiredMaterial,
        reasons: compat.reasons,
      });
    }
  }

  const compatibleOffers = offers
    .map((m) => {
      const inferred = classify_material({ text: `${m.name} ${m.category} ${m.materialType}` });
      const cond = assess_material_condition({
        text: `${m.condition} ${m.cleanliness}`,
        condition: m.condition,
        cleanliness: m.cleanliness,
      });
      const compat = check_material_compatibility(params.source, {
        materialGroup: inferred.materialGroup,
        subcategory: inferred.subcategory,
        condition: m.condition,
        cleanliness: m.cleanliness,
        contaminationLevel: cond.contaminationLevel,
      });
      return {
        id: m.id,
        name: m.name,
        quantity: m.quantity,
        unit: m.unit,
        location: normalizeLocation(m.location) || 'indonesia',
        condition: m.condition,
        isFree: m.isFree,
        priceAmount: m.priceAmount,
        compatibility: compat,
      };
    })
    .filter((o) => o.compatibility.compatible);

  const qtyMatch = calculate_quantity_match({
    availableQuantity: params.source.quantity,
    unit: params.source.unit,
    needs: compatibleNeeds.map((n) => ({
      id: n.id,
      title: n.title,
      quantity: n.quantity,
      unit: n.unit,
      location: n.location,
    })),
  });

  return {
    compatibleNeeds,
    rejectedNeeds,
    compatibleOffers,
    quantityMatch: qtyMatch,
  };
}

// 13. create_material_request() — HITL-gated approval queue
export async function create_material_request_approval(params: {
  user: AppUser;
  materialId: number;
  materialName: string;
  quantity: number;
  unit: string;
  message: string;
  sessionId?: string;
}) {
  const actionId = `smr_${crypto.randomUUID()}`;
  const sessionId = params.sessionId || `smart_sort_${params.user.id}`;
  const payload = {
    actionId,
    actionType: 'create_request',
    materialId: params.materialId,
    materialName: params.materialName,
    quantity: params.quantity,
    unit: params.unit,
    message: params.message,
    title: `Ajukan permintaan: ${params.materialName}`,
    summary: `Permintaan ${params.quantity} ${params.unit} untuk "${params.materialName}" menunggu persetujuanmu sebelum dikirim ke pemilik.`,
  };

  await db.insert(approvalRequests).values({
    actionId,
    userId: params.user.id,
    sessionId,
    actionType: 'create_request',
    title: payload.title.slice(0, 200),
    summary: payload.summary.slice(0, 500),
    payload,
    status: 'pending',
  });

  return payload;
}

// 14. save_material_analysis()
export async function save_material_analysis(params: {
  userId: number;
  materialId?: number | null;
  result: SmartMaterialAnalysisResult;
}) {
  const [saved] = await db
    .insert(smartMaterialAnalyses)
    .values({
      userId: params.userId,
      materialId: params.materialId ?? null,
      analysisMethod: params.result.analysisMethod,
      title: params.result.title.slice(0, 160),
      inputText: params.result.inputText.slice(0, 2500),
      imageUrl: params.result.imageUrl,
      materialGroup: params.result.materialGroup,
      subcategory: params.result.subcategory.slice(0, 120),
      listingGroup: params.result.listingGroup,
      detectedComponents: params.result.detectedComponents,
      quantity: params.result.quantity,
      unit: params.result.unit.slice(0, 30),
      condition: params.result.condition.slice(0, 120),
      cleanliness: params.result.cleanliness.slice(0, 120),
      damageLevel: params.result.damageLevel,
      contaminationLevel: params.result.contaminationLevel,
      sizeNote: params.result.sizeNote.slice(0, 160),
      sortingClass: params.result.sortingClass,
      sortingReason: params.result.sortingReason.slice(0, 800),
      reusePotential: params.result.reusePotential,
      recommendations: params.result.recommendations,
      specialHandlingFlag: params.result.specialHandlingFlag,
      safetyWarnings: params.result.safetyWarnings,
      uncertaintyNotes: params.result.uncertaintyNotes.slice(0, 800),
      missingInfo: params.result.missingInfo.slice(0, 8),
      location: params.result.location,
      providerUsed: params.result.providerUsed,
      confidenceLevel: params.result.confidenceLevel.slice(0, 80),
      userCorrected: false,
      correctionHistory: [],
    })
    .returning();
  return saved;
}

// Optional Gemini vision/text helper (strictly honest; falls back cleanly to rule-based-local)
async function tryDeepSeekMaterialObserve(params: {
  text: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{
  title?: string;
  materialGroup?: MaterialGroupKey;
  subcategory?: string;
  visualNotes?: string;
  damageHint?: DamageLevel;
  safetyAlert?: string;
  components?: DetectedComponent[];
} | null> {
  const status = getAgentProviderStatus();
  if (status.mode !== 'deepseek') return null;

  // DeepSeek standard chat API processes text/metadata only; avoid pretending to inspect raw image bytes.
  if (!params.text || params.text.trim().length < 4) return null;

  try {
    const groupList = MATERIAL_TAXONOMY_GROUPS.map((g) => `${g.key} (${g.subcategories.join(', ')})`).join('\n');
    const prompt = [
      'Identifikasi awal material berikut secara jujur dalam format JSON.',
      'ATURAN: Deskripsi hanya perkiraan awal. Jangan mengklaim pasti jenis polimer plastik atau komposisi kimia.',
      'Kelompok valid:',
      groupList,
      `Deskripsi pengguna: "${params.text}"`,
      params.imageBase64
        ? 'Catatan: Pengguna juga melampirkan foto, namun kamu hanya membaca teks. Tambahkan catatan agar foto diperiksa manual.'
        : '',
      'Kembalikan JSON dengan field: title (string), materialGroup (salah satu key valid), subcategory (string), visualNotes (string), damageHint (none|light|moderate|heavy|mixed|unknown), safetyAlert (string kosong jika aman), components (array of {name, materialGroup, subcategory, confidence, needsVerification, note}).',
    ]
      .filter(Boolean)
      .join('\n');

    const res = await callDeepSeekChat({
      messages: [
        {
          role: 'system',
          content: 'Kamu adalah pengklasifikasi material SECOND LIFE. Jawab hanya dengan JSON valid dalam Bahasa Indonesia.',
        },
        { role: 'user', content: prompt },
      ],
      responseFormatJson: true,
      temperature: 0.2,
      timeoutMs: 7_000,
      maxRetries: 0,
      maxQueueWaitMs: 1_500,
    });

    const raw = res.content.trim();
    if (!raw) return null;
    const parsed = extractJsonObject<{
      title?: string;
      materialGroup?: string;
      subcategory?: string;
      visualNotes?: string;
      damageHint?: DamageLevel;
      safetyAlert?: string;
      components?: DetectedComponent[];
    }>(raw);
    const validKey = MATERIAL_TAXONOMY_GROUPS.some((g) => g.key === parsed.materialGroup)
      ? (parsed.materialGroup as MaterialGroupKey)
      : 'UNKNOWN';

    return {
      title: typeof parsed.title === 'string' ? parsed.title.slice(0, 120) : undefined,
      materialGroup: validKey,
      subcategory: typeof parsed.subcategory === 'string' ? parsed.subcategory.slice(0, 100) : undefined,
      visualNotes: typeof parsed.visualNotes === 'string' ? parsed.visualNotes.slice(0, 500) : undefined,
      damageHint: parsed.damageHint,
      safetyAlert: typeof parsed.safetyAlert === 'string' ? parsed.safetyAlert.slice(0, 300) : undefined,
      components: Array.isArray(parsed.components) ? parsed.components.slice(0, 6) : undefined,
    };
  } catch (err) {
    console.warn('DeepSeek smart material observation fallback:', err instanceof Error ? err.message : err);
    return null;
  }
}

// 15. analyze_material() — full multi-step orchestrator returning real trace durations
export async function analyze_material(input: AnalyzeMaterialInput): Promise<SmartMaterialAnalysisResult> {
  const trace: AnalysisStepTrace[] = [];
  const rawText = (input.text || input.title || '').trim();
  const extracted = extractQuantityAndUnit(rawText);
  const quantity = input.quantity && input.quantity > 0 ? input.quantity : extracted.quantity || 1;
  const unit = input.unit?.trim() || extracted.unit || 'unit';
  const location: SupportedLocation = normalizeLocation(input.location) || 'semua';

  let providerUsed: 'deepseek' | 'rule-based-local' = 'rule-based-local';
  let observed: Awaited<ReturnType<typeof tryDeepSeekMaterialObserve>> = null;

  // Step 1: Observe via DeepSeek text/metadata model if available
  const t1 = Date.now();
  if ((input.method === 'image' || input.method === 'mixed') || (input.method === 'text' && rawText.length >= 6)) {
    observed = await tryDeepSeekMaterialObserve({
      text: rawText,
      imageBase64: input.imageBase64,
      imageMimeType: input.imageMimeType,
    });
    if (observed) providerUsed = 'deepseek';
  }
  trace.push({
    step: 1,
    toolName: 'analyze_material',
    label:
      input.method === 'image'
        ? 'Memeriksa metadata & visual foto'
        : input.method === 'manual'
          ? 'Membaca klasifikasi manual dari pengguna'
          : 'Membaca deskripsi & jumlah material',
    status: observed || input.method === 'manual' || rawText ? 'done' : 'warning',
    detail: observed
      ? 'Analisis awal diselesaikan oleh sistem cerdas SECOND LIFE.'
      : input.imageBase64 && input.method === 'image'
        ? 'Analisis awal memproses teks dan metadata — lengkapi deskripsi atau verifikasi manual untuk akurasi foto.'
        : 'Analisis dijalankan dengan sistem klasifikasi SECOND LIFE.',
    durationMs: Date.now() - t1,
  });

  // Step 2: Detect components
  const t2 = Date.now();
  const ruleComponents = detect_material_components(rawText);
  const combinedComponents: DetectedComponent[] =
    observed?.components && observed.components.length > 0
      ? observed.components.map((c) => ({
          name: c.name || 'Komponen',
          materialGroup: MATERIAL_TAXONOMY_GROUPS.some((g) => g.key === c.materialGroup)
            ? c.materialGroup
            : 'UNKNOWN',
          subcategory: c.subcategory || 'Perlu pemeriksaan langsung',
          confidence: c.confidence || 'Perkiraan awal',
          needsVerification: true,
          note: c.note || 'Hasil pengenalan awal — harap verifikasi.',
        }))
      : ruleComponents;
  trace.push({
    step: 2,
    toolName: 'detect_material_components',
    label: 'Mendeteksi komponen & material campuran',
    status: combinedComponents.length > 0 ? 'done' : 'warning',
    detail:
      combinedComponents.length > 1
        ? `Terdeteksi ${combinedComponents.length} komponen material berbeda.`
        : combinedComponents.length === 1
          ? `Terdeteksi 1 komponen utama: ${combinedComponents[0].subcategory}.`
          : 'Belum ditemukan kata kunci material yang pasti.',
    durationMs: Date.now() - t2,
  });

  // Step 3: Classify
  const t3 = Date.now();
  const effectiveManualGroup =
    input.manualGroup && input.manualGroup !== 'UNKNOWN'
      ? input.manualGroup
      : observed?.materialGroup && observed.materialGroup !== 'UNKNOWN' && ruleComponents.length === 0
        ? observed.materialGroup
        : undefined;
  const effectiveManualSub = input.manualSubcategory || observed?.subcategory;
  const classified = classify_material({
    text: rawText,
    manualGroup: effectiveManualGroup,
    manualSubcategory: effectiveManualSub,
    components: combinedComponents,
  });
  trace.push({
    step: 3,
    toolName: 'classify_material',
    label: 'Mengelompokkan ke taksonomi material universal',
    status: classified.materialGroup === 'UNKNOWN' ? 'warning' : 'done',
    detail: `${getMaterialGroupDefinition(classified.materialGroup).label} — ${classified.subcategory}`,
    durationMs: Date.now() - t3,
  });

  // Step 4: Assess condition
  const t4 = Date.now();
  const cond = assess_material_condition({
    text: `${rawText} ${observed?.visualNotes || ''}`,
    condition: input.condition,
    cleanliness: input.cleanliness,
    damageLevel: input.damageLevel !== 'unknown' ? input.damageLevel : observed?.damageHint,
    contaminationLevel: input.contaminationLevel,
  });
  const missingInfo = [...cond.missingInfo];
  if (input.method === 'image') {
    missingInfo.unshift('Foto hanya memberi perkiraan visual — komposisi kimia dan jenis polimer tidak bisa dipastikan dari gambar saja.');
  }
  trace.push({
    step: 4,
    toolName: 'assess_material_condition',
    label: 'Menilai kondisi fisik, kebersihan & informasi kurang',
    status: 'done',
    detail: `Kondisi: ${cond.condition} · Kebersihan: ${cond.cleanliness}`,
    durationMs: Date.now() - t4,
  });

  // Step 5: Safety check
  const t5 = Date.now();
  const safety = check_special_handling({
    text: `${rawText} ${observed?.safetyAlert || ''}`,
    materialGroup: classified.materialGroup,
    subcategory: classified.subcategory,
    contaminationLevel: cond.contaminationLevel,
  });
  trace.push({
    step: 5,
    toolName: 'check_special_handling',
    label: 'Memeriksa keamanan & risiko penanganan khusus',
    status: safety.required ? 'warning' : 'done',
    detail: safety.required
      ? `Peringatan: ${safety.warnings.map((w) => w.label).join(', ')}`
      : 'Tidak ditemukan indikasi risiko penanganan khusus.',
    durationMs: Date.now() - t5,
  });

  // Step 6: Sorting class
  const t6 = Date.now();
  const sorted = sort_materials({
    materialGroup: classified.materialGroup,
    subcategory: classified.subcategory,
    damageLevel: cond.damageLevel,
    contaminationLevel: cond.contaminationLevel,
    specialHandlingRequired: safety.required,
    hasMixedComponents: combinedComponents.length > 1,
    text: rawText,
  });
  trace.push({
    step: 6,
    toolName: 'sort_materials',
    label: 'Menentukan kelas pemilahan material',
    status: sorted.sortingClass === 'SPECIAL_HANDLING' ? 'warning' : 'done',
    detail: `${sorted.sortingClass} — ${sorted.reason}`,
    durationMs: Date.now() - t6,
  });

  // Step 7: Potential & Recommendations
  const t7 = Date.now();
  const potential = estimate_reuse_potential({
    materialGroup: classified.materialGroup,
    damageLevel: cond.damageLevel,
    contaminationLevel: cond.contaminationLevel,
    specialHandlingRequired: safety.required,
  });
  const recommendations = recommend_recycling_method({
    materialGroup: classified.materialGroup,
    subcategory: classified.subcategory,
    sortingClass: sorted.sortingClass,
    condition: cond.condition,
    cleanliness: cond.cleanliness,
    safetyWarnings: safety.warnings,
  });
  trace.push({
    step: 7,
    toolName: 'recommend_recycling_method',
    label: 'Menyusun rekomendasi pemanfaatan beserta alasannya',
    status: 'done',
    detail: `${recommendations.length} rekomendasi dihasilkan sesuai kondisi.`,
    durationMs: Date.now() - t7,
  });

  const groupDef = getMaterialGroupDefinition(classified.materialGroup);
  const sortDef = getSortingClassDefinition(sorted.sortingClass);
  const title =
    input.title?.trim() ||
    observed?.title ||
    (classified.materialGroup === 'UNKNOWN'
      ? 'Material Perlu Verifikasi'
      : `${classified.subcategory} (${quantity} ${unit})`);

  return {
    title,
    analysisMethod: input.method,
    inputText: rawText,
    imageUrl: input.imageUrl || '',
    materialGroup: classified.materialGroup,
    materialGroupLabel: groupDef.label,
    subcategory: classified.subcategory,
    listingGroup: classified.listingGroup,
    detectedComponents: combinedComponents,
    quantity,
    unit,
    condition: cond.condition,
    cleanliness: cond.cleanliness,
    damageLevel: cond.damageLevel,
    contaminationLevel: cond.contaminationLevel,
    sizeNote: input.sizeNote?.trim() || '',
    sortingClass: sorted.sortingClass,
    sortingClassLabel: sortDef.label,
    sortingReason: sorted.reason,
    reusePotential: potential,
    recommendations,
    specialHandlingFlag: safety.required,
    safetyWarnings: safety.warnings,
    uncertaintyNotes:
      input.method === 'image'
        ? `${classified.uncertaintyNotes} Identifikasi berbasis foto hanya perkiraan visual dan tidak dapat memastikan komposisi kimia atau jenis polimer.`
        : classified.uncertaintyNotes,
    missingInfo,
    location,
    providerUsed,
    confidenceLevel: classified.confidenceLevel,
    trace,
  };
}
