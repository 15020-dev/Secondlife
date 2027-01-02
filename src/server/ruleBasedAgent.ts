import crypto from 'node:crypto';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agentActivityLogs,
  agentSessions,
  itemInquiries,
  materialRequests,
  materials,
  rescueProposalItems,
  rescueProposals,
  rescueTracking,
  users,
} from '../db/schema.ts';
import type { AppUser } from '../middleware/auth.ts';
import {
  AVAILABILITY_LABELS,
  formatLocationLabel,
  formatPrice,
  formatWeight,
  normalizeLocation,
  PROPOSAL_STATUS_LABELS,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { evaluateCompatibility, type MaterialCandidate } from './matching.ts';
import {
  getRegionDirectoryCache,
  parseIndonesianLocationsFromText,
  resolveAndValidateHierarchy,
} from './locationService.ts';
import {
  computeStraightLineDistanceKm,
  INDONESIA_PROVINCES,
  REGENCY_TO_PROVINCE_PREFIX,
} from '../shared/locationUtils.ts';

export type AgentIntent =
  | 'search_item'
  | 'offer_item'
  | 'check_availability'
  | 'search_by_location'
  | 'reuse_recommendation'
  | 'create_request'
  | 'check_request_status'
  | 'app_help'
  | 'followup_filter';

export interface AgentConversationState {
  sessionId: string;
  lastIntent?: AgentIntent;
  keyword?: string;
  listingGroup?: ListingGroup;
  location?: SupportedLocation | 'semua';
  minQuantity?: number;
  unit?: string;
  isFreeOnly?: boolean;
  lastItemIds?: number[];
  awaitingLocationFor?: boolean;
  awaitingQuantityFor?: boolean;
  pendingConfirmation?: AgentPendingConfirmation | null;
}

export interface AgentExecutedStep {
  stepNumber: number;
  label: string;
  toolName?: string;
  status: 'done' | 'skipped' | 'warning';
  detail: string;
  durationMs: number;
}

export interface AgentItemResult {
  id: number;
  name: string;
  category: string;
  materialType: string;
  listingGroup: ListingGroup;
  quantity: number;
  unit: string;
  condition: string;
  cleanliness: string;
  location: SupportedLocation;
  locationLabel: string;
  provinceId?: string | null;
  regencyId?: string | null;
  isFree: boolean;
  priceAmount: number | null;
  priceText: string;
  availabilityStatus: string;
  availabilityLabel: string;
  ownerName: string;
  ownerOrg: string;
  distanceLabel: string;
  imageUrl: string;
  handlingRule: string;
  pickupMethod: string;
  description: string;
}

export interface AgentReuseRecommendation {
  materialKey: string;
  title: string;
  ideas: string[];
  conditionNote: string;
  safetyNote: string;
  matchingGroup: ListingGroup;
}

export interface AgentRequestStatusItem {
  id: number;
  kind: 'request' | 'inquiry' | 'proposal';
  code?: string;
  title: string;
  quantityText?: string;
  locationLabel?: string;
  statusLabel: string;
  note: string;
  updatedAt: string;
}

export interface AgentPendingConfirmationOwner {
  materialId?: number;
  materialName?: string;
  ownerName: string;
  quantity: number;
  unit: string;
  location?: string;
}

export interface AgentPendingConfirmation {
  actionId: string;
  actionType: 'create_request' | 'create_inquiry' | 'update_listing' | 'create_rescue_proposal';
  title: string;
  summary: string;
  materialId?: number;
  materialName?: string;
  ownerName?: string;
  owners?: AgentPendingConfirmationOwner[];
  proposedStatus?: string;
  requestId?: number;
  materialIds?: number[];
  proposalSummary?: string;
  distributionPlan?: string;
  thinkingSummary?: string;
  requiredMaterial: string;
  category: string;
  materialType: string;
  quantity: number;
  unit: string;
  location: SupportedLocation;
  notes: string;
}

export interface AgentChatResponse {
  sessionId: string;
  intent: AgentIntent;
  reply: string;
  state: AgentConversationState;
  executedSteps: AgentExecutedStep[];
  items: AgentItemResult[];
  alternatives: AgentItemResult[];
  alternativesHeading?: string;
  recommendations: AgentReuseRecommendation[];
  requestStatuses: AgentRequestStatusItem[];
  pendingConfirmation: AgentPendingConfirmation | null;
  quickActions?: Array<{
    label: string;
    action: 'send_message' | 'navigate';
    value: string;
  }>;
  followUpSuggestions: string[];
  notice?: string;
}

// Memori state percakapan ringan (cepat & dibersihkan saat sesi baru)
const SESSION_STATE_TTL_MS = 1000 * 60 * 90;
const sessionStateStore = new Map<string, { state: AgentConversationState; touchedAt: number }>();

function pruneOldSessions() {
  const now = Date.now();
  for (const [k, v] of sessionStateStore.entries()) {
    if (now - v.touchedAt > SESSION_STATE_TTL_MS) {
      sessionStateStore.delete(k);
    }
  }
}

export function clearAgentSessionState(userId: number, sessionId: string) {
  sessionStateStore.delete(`${userId}:${sessionId}`);
}

function getMergedState(
  userId: number,
  sessionId: string,
  clientState?: Partial<AgentConversationState> | null,
): AgentConversationState {
  pruneOldSessions();
  const key = `${userId}:${sessionId}`;
  const stored = sessionStateStore.get(key)?.state;
  const base: AgentConversationState = stored
    ? { ...stored }
    : { sessionId };

  if (clientState) {
    if (clientState.lastIntent) base.lastIntent = clientState.lastIntent;
    if (clientState.keyword !== undefined) base.keyword = clientState.keyword;
    if (clientState.listingGroup !== undefined) base.listingGroup = clientState.listingGroup;
    if (clientState.location !== undefined) base.location = clientState.location;
    if (clientState.minQuantity !== undefined) base.minQuantity = clientState.minQuantity;
    if (clientState.unit !== undefined) base.unit = clientState.unit;
    if (clientState.isFreeOnly !== undefined) base.isFreeOnly = clientState.isFreeOnly;
    if (clientState.lastItemIds !== undefined) base.lastItemIds = clientState.lastItemIds;
    if (clientState.awaitingLocationFor !== undefined) {
      base.awaitingLocationFor = clientState.awaitingLocationFor;
    }
    if (clientState.awaitingQuantityFor !== undefined) {
      base.awaitingQuantityFor = clientState.awaitingQuantityFor;
    }
    if (clientState.pendingConfirmation !== undefined) {
      base.pendingConfirmation = clientState.pendingConfirmation;
    }
  }
  base.sessionId = sessionId;
  return base;
}

function saveState(userId: number, state: AgentConversationState) {
  sessionStateStore.set(`${userId}:${state.sessionId}`, {
    state,
    touchedAt: Date.now(),
  });
}

// ==================================================
// KAMUS SINONIM, MATERIAL, & REKOMENDASI PEMANFAATAN
// ==================================================

interface MaterialSynonymEntry {
  canonical: string;
  displayLabel: string;
  group: ListingGroup;
  categoryHint: string;
  materialTypeHint: string;
  synonyms: string[];
  matchTokens: string[];
}

const MATERIAL_SYNONYMS: MaterialSynonymEntry[] = [
  {
    canonical: 'kardus',
    displayLabel: 'kardus',
    group: 'ITEMS',
    categoryHint: 'Kertas dan kardus',
    materialTypeHint: 'Kardus',
    synonyms: ['kardus', 'dus', 'karton', 'kotak bekas', 'boks', 'box', 'kertas', 'kertas bekas', 'koran', 'arsip'],
    matchTokens: ['kardus', 'karton', 'kertas', 'kraft', 'dus'],
  },
  {
    canonical: 'botol plastik',
    displayLabel: 'botol plastik',
    group: 'ITEMS',
    categoryHint: 'Plastik',
    materialTypeHint: 'Plastik PET',
    synonyms: ['botol plastik', 'botol', 'plastik', 'pet', 'kemasan plastik', 'aqua bekas', 'gelas plastik'],
    matchTokens: ['botol', 'plastik', 'pet'],
  },
  {
    canonical: 'kain katun',
    displayLabel: 'kain katun',
    group: 'ITEMS',
    categoryHint: 'Tekstil',
    materialTypeHint: 'Katun',
    synonyms: ['kain katun', 'katun', 'perca katun', 'kain', 'kain perca', 'sisa kain', 'batik', 'linen', 'tekstil'],
    matchTokens: ['katun', 'kain', 'perca', 'batik', 'tekstil', 'linen'],
  },
  {
    canonical: 'denim',
    displayLabel: 'kain denim',
    group: 'ITEMS',
    categoryHint: 'Tekstil',
    materialTypeHint: 'Denim',
    synonyms: ['denim', 'jeans', 'jins', 'celana jeans'],
    matchTokens: ['denim', 'jeans', 'indigo'],
  },
  {
    canonical: 'pakaian',
    displayLabel: 'pakaian',
    group: 'ITEMS',
    categoryHint: 'Tekstil',
    materialTypeHint: 'Katun',
    synonyms: ['pakaian', 'baju', 'baju bekas', 'kaos', 'kemeja', 'celana', 'jaket', 'seragam'],
    matchTokens: ['baju', 'pakaian', 'kemeja', 'kain', 'perca', 'denim', 'tas'],
  },
  {
    canonical: 'kayu',
    displayLabel: 'kayu',
    group: 'ITEMS',
    categoryHint: 'Kayu',
    materialTypeHint: 'Kayu Jati/Palet',
    synonyms: ['kayu', 'kayu bekas', 'palet', 'papan', 'triplek', 'balok', 'furnitur', 'mebel', 'jati belanda'],
    matchTokens: ['kayu', 'palet', 'papan', 'triplek', 'furnitur'],
  },
  {
    canonical: 'kaca',
    displayLabel: 'kaca',
    group: 'ITEMS',
    categoryHint: 'Kaca',
    materialTypeHint: 'Kaca',
    synonyms: ['kaca', 'botol kaca', 'toples', 'jar', 'galon', 'beling'],
    matchTokens: ['kaca', 'botol kaca', 'toples', 'galon'],
  },
  {
    canonical: 'logam',
    displayLabel: 'logam',
    group: 'ITEMS',
    categoryHint: 'Logam',
    materialTypeHint: 'Logam',
    synonyms: ['logam', 'besi', 'kaleng', 'aluminium', 'alumunium', 'tembaga', 'seng'],
    matchTokens: ['logam', 'besi', 'kaleng', 'aluminium'],
  },
  {
    canonical: 'elektronik',
    displayLabel: 'elektronik',
    group: 'ITEMS',
    categoryHint: 'Elektronik',
    materialTypeHint: 'Elektronik',
    synonyms: ['elektronik', 'kabel', 'charger', 'kipas', 'lampu', 'hp bekas', 'laptop', 'gadget'],
    matchTokens: ['elektronik', 'kabel', 'lampu', 'kipas'],
  },
  {
    canonical: 'makanan layak',
    displayLabel: 'makanan layak berbagi',
    group: 'FOOD',
    categoryHint: 'Makanan berlebih layak dibagikan',
    materialTypeHint: 'Makanan Layak',
    synonyms: ['makanan layak', 'makanan', 'makan', 'roti', 'kue', 'nasi', 'snack', 'jajanan', 'surplus makanan', 'food'],
    matchTokens: ['roti', 'kue', 'makanan', 'layak', 'segel'],
  },
  {
    canonical: 'kompos',
    displayLabel: 'bahan organik kompos',
    group: 'FOOD',
    categoryHint: 'Sisa organik untuk kompos',
    materialTypeHint: 'Organik Kompos',
    synonyms: ['kompos', 'organik', 'ampas kopi', 'kulit buah', 'sayur', 'sayuran', 'sisa sayur', 'pupuk', 'maggot', 'eco enzyme'],
    matchTokens: ['kompos', 'organik', 'ampas', 'kopi', 'buah', 'sayur'],
  },
  {
    canonical: 'jasa jahit',
    displayLabel: 'jasa jahit & upcycling',
    group: 'SERVICE',
    categoryHint: 'Jasa kerajinan atau upcycling',
    materialTypeHint: 'Layanan / Jasa',
    synonyms: ['jasa jahit', 'permak', 'upcycling', 'jahit', 'perbaikan tas', 'perbaikan baju', 'servis baju'],
    matchTokens: ['permak', 'jahit', 'upcycling', 'tas', 'baju'],
  },
  {
    canonical: 'jasa jemput',
    displayLabel: 'jasa jemput material',
    group: 'SERVICE',
    categoryHint: 'Penjemputan material',
    materialTypeHint: 'Layanan / Jasa',
    synonyms: ['jasa jemput', 'jemput', 'pick up', 'pickup', 'angkut', 'penjemputan', 'kurir'],
    matchTokens: ['jemput', 'angkut', 'penjemputan', 'rute'],
  },
  {
    canonical: 'jasa',
    displayLabel: 'layanan & jasa',
    group: 'SERVICE',
    categoryHint: 'Perbaikan barang',
    materialTypeHint: 'Layanan / Jasa',
    synonyms: ['jasa', 'service', 'layanan', 'perbaikan', 'servis', 'reparasi', 'olah'],
    matchTokens: ['jasa', 'perbaikan', 'jemput', 'permak', 'upcycling'],
  },
];

const REUSE_RULES: Record<string, AgentReuseRecommendation> = {
  kardus: {
    materialKey: 'kardus',
    title: 'Ide Pemanfaatan Kardus & Kertas Bekas',
    ideas: [
      'Tempat penyimpanan atau organizer laci dan dokumen.',
      'Kemasan ulang untuk pengiriman paket UMKM atau pindahan.',
      'Bahan kerajinan tangan seperti bingkai foto, mainan edukasi, atau maket.',
      'Daur ulang kertas melalui bank sampah atau pengepul lokal.',
    ],
    conditionNote: 'Paling cocok memakai kardus yang kering, tidak berminyak, dan belum berjamur.',
    safetyNote: 'Jauhkan dari api dan simpan di tempat kering. Potong dengan hati-hati saat membuat kerajinan.',
    matchingGroup: 'ITEMS',
  },
  'botol plastik': {
    materialKey: 'botol plastik',
    title: 'Ide Pemanfaatan Botol Plastik',
    ideas: [
      'Pot tanaman gantung atau wadah semai bibit sayuran.',
      'Wadah tertentu untuk menyimpan alat tulis, paku, atau kancing (bukan makanan panas).',
      'Bahan kerajinan dan dekorasi taman atau ruang belajar.',
      'Daur ulang melalui bank sampah atau fasilitas pengolahan plastik yang sesuai.',
    ],
    conditionNote: 'Bilas bersih dan keringkan dulu sebelum disimpan atau dibagikan ulang.',
    safetyNote: 'Jangan pakai ulang botol sekali pakai untuk minuman panas atau bahan kimia berbahaya.',
    matchingGroup: 'ITEMS',
  },
  kayu: {
    materialKey: 'kayu',
    title: 'Ide Pemanfaatan Kayu Bekas & Palet',
    ideas: [
      'Rak sederhana untuk buku, sepatu, atau pot tanaman.',
      'Kerajinan tangan seperti tatakan gelas, papan nama, atau bingkai.',
      'Perbaikan furnitur lama seperti meja, kursi, atau pagar kayu.',
    ],
    conditionNote: 'Periksa dulu apakah kayu masih kokoh, tidak lapuk, dan bebas rayap.',
    safetyNote: 'Selalu cabut paku berkarat, amplas bagian tajam, dan gunakan sarung tangan saat memotong.',
    matchingGroup: 'ITEMS',
  },
  pakaian: {
    materialKey: 'pakaian',
    title: 'Ide Pemanfaatan Pakaian & Kain Bekas',
    ideas: [
      'Perbaikan kecil seperti menjahit robekan atau mengganti resleting/kancing.',
      'Penggunaan ulang dengan disumbangkan atau dibagikan ke yang membutuhkan.',
      'Bahan kerajinan seperti tote bag, pouch serut, sarung bantal, atau keset patchwork.',
    ],
    conditionNote: 'Pastikan kain bersih dan sudah dicuci sebelum dibagikan atau diolah jadi produk baru.',
    safetyNote: 'Pisahkan bahan katun ringan dari bahan tebal seperti denim agar mudah dijahit.',
    matchingGroup: 'ITEMS',
  },
  'kain katun': {
    materialKey: 'kain katun',
    title: 'Ide Pemanfaatan Kain Perca Katun',
    ideas: [
      'Tas patchwork, pouch serut, atau dompet kain.',
      'Sarung bantal, taplak meja kecil, atau lap dapur bersih.',
      'Aksesori rambut, masker kain dekoratif, atau pembungkus kado kain.',
    ],
    conditionNote: 'Potongan yang sudah bersih dan rapi bisa langsung digabung dengan stok penjahit lain.',
    safetyNote: 'Jangan campurkan kain yang masih lembap atau bernoda minyak ke stok kain bersih.',
    matchingGroup: 'ITEMS',
  },
  kaca: {
    materialKey: 'kaca',
    title: 'Ide Pemanfaatan Botol & Wadah Kaca',
    ideas: [
      'Vas bunga sederhana atau tempat lilin hias.',
      'Wadah penyimpanan kering seperti rempah, biji kopi, atau bahan dapur.',
      'Wadah isi ulang untuk sabun cair atau minuman dingin.',
    ],
    conditionNote: 'Pilih kaca yang utuh tanpa retak tajam, lalu cuci dan rendam label hingga bersih.',
    safetyNote: 'Bungkus dengan kertas atau kardus saat dibawa agar tidak pecah di perjalanan.',
    matchingGroup: 'ITEMS',
  },
  logam: {
    materialKey: 'logam',
    title: 'Ide Pemanfaatan Kaleng & Logam Ringan',
    ideas: [
      'Wadah alat tulis, kuas, atau peralatan kecil di meja kerja.',
      'Pot tanaman kecil dengan tambahan lubang drainase di bagian bawah.',
      'Diserahkan ke pengepul atau bank sampah logam.',
    ],
    conditionNote: 'Pastikan bagian dalam kaleng sudah dicuci dan dikeringkan agar tidak cepat berkarat.',
    safetyNote: 'Hati-hati dengan tepi kaleng yang tajam; rapikan atau lapisi sebelum dipakai.',
    matchingGroup: 'ITEMS',
  },
  elektronik: {
    materialKey: 'elektronik',
    title: 'Ide Penanganan Barang Elektronik Bekas',
    ideas: [
      'Cek kemungkinan perbaikan ringan lewat jasa servis lokal sebelum dibuang.',
      'Manfaatkan komponen yang masih bagus oleh teknisi atau komunitas kreatif.',
      'Serahkan barang rusak ke titik pengumpulan limbah elektronik resmi.',
    ],
    conditionNote: 'Tulis kondisi dengan jelas apakah masih menyala, rusak sebagian, atau mati total.',
    safetyNote: 'Jangan membongkar baterai atau komponen listrik bertegangan tanpa keahlian khusus.',
    matchingGroup: 'ITEMS',
  },
  kompos: {
    materialKey: 'kompos',
    title: 'Ide Pemanfaatan Sisa Organik Kompos',
    ideas: [
      'Bahan kompos rumah tangga atau pupuk tanaman.',
      'Eco-enzyme dari kulit buah segar yang masih bersih.',
      'Campuran media tanam atau pakan budidaya maggot.',
    ],
    conditionNote: 'Pisahkan sepenuhnya dari plastik, karet, dan sampah dapur berminyak.',
    safetyNote: 'Khusus kompos — bukan untuk dikonsumsi manusia. Simpan dalam wadah tertutup.',
    matchingGroup: 'FOOD',
  },
  'makanan layak': {
    materialKey: 'makanan layak',
    title: 'Panduan Berbagi Makanan Berlebih Layak Konsumsi',
    ideas: [
      'Bagikan secepatnya kepada warga, komunitas, atau relawan terdekat.',
      'Cantumkan waktu pembuatan dan saran penyimpanan pada catatan barang.',
      'Gunakan wadah tertutup rapat agar tetap bersih selama perjalanan.',
    ],
    conditionNote: 'Hanya bagikan makanan yang masih segar, layak makan, dan belum kedaluwarsa.',
    safetyNote: 'Selalu pisahkan dari sisa organik kompos. Penerima wajib cek aroma dan kemasan dulu.',
    matchingGroup: 'FOOD',
  },
};

// ==================================================
// UTILITAS VARIASI BAHASA ALAMI (Tidak Kaku / Tidak Robotik)
// ==================================================

function pickVariant(options: string[], seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return options[hash % options.length];
}

function formatLocationPhrase(loc?: SupportedLocation | 'semua'): string {
  if (!loc || loc === 'semua' || loc === 'all_indonesia' || loc === 'indonesia') {
    return 'Seluruh Indonesia';
  }
  if (loc === 'all_kalimantan') return 'Seluruh Pulau Kalimantan';
  return formatLocationLabel(loc);
}

// ==================================================
// INTENT RECOGNITION & SLOT EXTRACTION
// ==================================================

function extractLocation(text: string): {
  location?: SupportedLocation | 'semua';
} {
  const lower = text.toLowerCase();
  if (
    /\b(semua lokasi|semua kota|seluruh indonesia|se-?indonesia|nusantara|semua provinsi|semua wilayah)\b/.test(
      lower,
    )
  ) {
    return { location: 'semua' };
  }
  if (/\b(seluruh kalimantan|pulau kalimantan|se-?kalimantan)\b/.test(lower)) {
    return { location: 'all_kalimantan' };
  }

  for (const prov of INDONESIA_PROVINCES) {
    for (const alias of prov.aliases) {
      if (new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) {
        return { location: prov.id };
      }
    }
    if (new RegExp(`\\b${prov.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) {
      return { location: prov.id };
    }
  }

  return {};
}

function extractQuantity(text: string): { quantity?: number; unit?: string } {
  const lower = text.toLowerCase().replace(/,/g, '.');
  const match = lower.match(
    /(?:minimal|min\.?|sekitar|sebanyak|butuh|perlu|cari|minta|jumlah(?:nya)?|sampai)?\s*(\d+(?:\.\d+)?)\s*(kg|kilogram|kilo|gram|gr|g|buah|pcs|biji|pack|bungkus|kotak|meter|m|slot|rute)\b/,
  );
  if (!match) return {};
  const val = Number(match[1]);
  if (!Number.isFinite(val) || val <= 0) return {};
  const rawUnit = match[2];
  let unit = rawUnit;
  if (['kilogram', 'kilo'].includes(rawUnit)) unit = 'kg';
  else if (['gram', 'gr', 'g'].includes(rawUnit)) unit = 'kg';
  else if (['pcs', 'biji'].includes(rawUnit)) unit = 'buah';
  else if (rawUnit === 'bungkus') unit = 'pack';
  else if (rawUnit === 'm') unit = 'meter';
  const normalizedQty = ['gram', 'gr', 'g'].includes(rawUnit) ? Number((val / 1000).toFixed(2)) : val;
  return { quantity: normalizedQty, unit };
}

function extractCategoryGroup(text: string): ListingGroup | undefined {
  const lower = text.toLowerCase();
  if (/\b(service|layanan|jasa|permak|jemput|angkut|upcycling|reparasi|perbaikan)\b/.test(lower)) {
    return 'SERVICE';
  }
  if (/\b(food|makanan|roti|kue|sayur|sayuran|kompos|organik|ampas kopi|kulit buah)\b/.test(lower)) {
    return 'FOOD';
  }
  if (/\b(items|barang|material|kardus|botol|plastik|kain|katun|denim|kayu|kaca|logam|elektronik|pakaian)\b/.test(lower)) {
    return 'ITEMS';
  }
  return undefined;
}

function extractMaterialMatch(text: string): MaterialSynonymEntry | null {
  const lower = text.toLowerCase();
  let best: { entry: MaterialSynonymEntry; score: number } | null = null;

  for (const entry of MATERIAL_SYNONYMS) {
    for (const syn of entry.synonyms) {
      if (lower.includes(syn)) {
        // Prioritaskan sinonim yang lebih spesifik (lebih panjang)
        const score = syn.length;
        if (!best || score > best.score) {
          best = { entry, score };
        }
      }
    }
  }
  return best?.entry ?? null;
}

function extractItemIndex(text: string): number | null {
  const lower = text.toLowerCase();
  const match = lower.match(/(?:nomor|no\.?|pilihan|barang|item)\s*(\d+)/);
  if (match) return Number(match[1]);
  if (/\b(pertama|yang pertama|paling atas)\b/.test(lower)) return 1;
  if (/\b(kedua|yang kedua)\b/.test(lower)) return 2;
  if (/\b(ketiga|yang ketiga)\b/.test(lower)) return 3;
  return null;
}

function isNearbyRequest(text: string): boolean {
  return /\b(sekitarku|sekitar saya|terdekat|dekat sini|dekatku|di dekat|area saya|sekitarmu)\b/i.test(text);
}

function isFreeOnlyRequest(text: string): boolean {
  return /\b(gratis|cuma-cuma|free|tanpa biaya|gratisan)\b/i.test(text);
}

function recognizeIntent(
  text: string,
  prevState: AgentConversationState,
): { intent: AgentIntent; isShortFollowUp: boolean; detailIndex: number | null } {
  const lower = text.trim().toLowerCase();

  // 1. Cek permintaan detail nomor tertentu dari hasil sebelumnya
  const idx = extractItemIndex(lower);
  if (idx && (/\b(detail|lihat|info|spesifikasi|cek|yang)\b/.test(lower) || lower.length <= 20)) {
    return { intent: 'check_availability', isShortFollowUp: true, detailIndex: idx };
  }

  // 2. Cek apakah ini jawaban singkat untuk pertanyaan lanjutan sebelumnya
  const locOnly = extractLocation(lower);
  const qtyOnly = extractQuantity(lower);
  const matMatch = extractMaterialMatch(lower);
  const isBareLocation = Boolean(locOnly.location && !matMatch && lower.split(/\s+/).length <= 4);
  const isBareQuantity = Boolean(qtyOnly.quantity && !matMatch && lower.split(/\s+/).length <= 6);
  const isBareFree = isFreeOnlyRequest(lower) && !matMatch && lower.split(/\s+/).length <= 4;

  if (prevState.keyword && (isBareLocation || isBareQuantity || isBareFree)) {
    return { intent: 'followup_filter', isShortFollowUp: true, detailIndex: null };
  }

  // 3. Permintaan cek status permintaan / proposal
  if (
    /\b(cek permintaan|status permintaan|permintaanku|riwayat permintaan|proposal|tracking|pelacakan|status pesan|pengiriman|sampai mana|perkembangan|sudah disetujui)\b/.test(
      lower,
    )
  ) {
    return { intent: 'check_request_status', isShortFollowUp: false, detailIndex: null };
  }

  // 4. Rekomendasi pemanfaatan / cara daur ulang
  if (
    /\b(cara memanfaatkan|memanfaatkan|manfaatkan|bisa jadi apa|diolah jadi|olah jadi|rekomendasi pemanfaatan|ide pemanfaatan|ide daur ulang|cara daur ulang|kegunaan|fungsinya|dipakai buat apa|dipakai untuk apa|dijadikan apa|tips mengolah|bikin apa dari)\b/.test(
      lower,
    )
  ) {
    return { intent: 'reuse_recommendation', isShortFollowUp: false, detailIndex: null };
  }

  // 5. Bantuan penggunaan aplikasi / sapaan awal
  if (
    /\b(bantuan|cara pakai|gimana cara|bagaimana cara pakai|panduan|fitur|apa itu second life|bingung|mulai dari mana|bisa bantu apa)\b/.test(
      lower,
    ) ||
    /^(halo|hai|hi|hello|assalamualaikum|selamat pagi|selamat siang|selamat sore|selamat malam|pagi|siang|sore|malam|tes|test)[!.?,\s]*$/.test(
      lower,
    )
  ) {
    return { intent: 'app_help', isShortFollowUp: false, detailIndex: null };
  }

  // 6. Menawarkan / membagikan barang
  if (
    /\b(mau menawarkan|mau bagikan|mau kasih|mau sumbang|mau donasi|aku punya sisa|saya punya sisa|punya barang bekas|ingin membagikan|mau upload|mau tambah barang|pasang iklan|jual murah|mau lepas|mau kasih gratis)\b/.test(
      lower,
    )
  ) {
    return { intent: 'offer_item', isShortFollowUp: false, detailIndex: null };
  }

  // 7. Membuat permintaan barang (butuh Human Approval!)
  if (
    /\b(buat permintaan|buatkan permintaan|bikin permintaan|ajukan permintaan|kirim permintaan|buat request|simpan kebutuhan|catat kebutuhan|saya mau pesan|aku mau pesan|tolong pesankan|tolong ajukan|mau ambil semua|ambil barang ini)\b/.test(
      lower,
    )
  ) {
    return { intent: 'create_request', isShortFollowUp: false, detailIndex: null };
  }

  // 8. Menanyakan ketersediaan / stok
  if (/\b(masih ada|tersedia gak|tersedia tidak|apakah masih|ready|stoknya|ada berapa|cukup gak|cukup tidak|sisa berapa)\b/.test(lower)) {
    return { intent: 'check_availability', isShortFollowUp: false, detailIndex: null };
  }

  // 9. Mencari berdasarkan lokasi sekitar / kota atau provinsi tertentu
  if (isNearbyRequest(lower) || (/\b(apa saja yang ada|barang apa aja|ada apa aja|di sekitar)\b/.test(lower) && !matMatch)) {
    return { intent: 'search_by_location', isShortFollowUp: false, detailIndex: null };
  }

  // 10. Default: mencari barang (jika ada kata kunci cari/butuh/ada/material)
  if (
    matMatch ||
    /\b(cari|carikan|butuh|membutuhkan|perlu|memerlukan|nyari|ada|tampilkan|lihat|daftar|kasih lihat|punya)\b/.test(
      lower,
    )
  ) {
    return { intent: 'search_item', isShortFollowUp: false, detailIndex: null };
  }

  return { intent: 'app_help', isShortFollowUp: false, detailIndex: null };
}

// ==================================================
// BACKEND TOOLS NYATA (TERHUBUNG LANGSUNG KE POSTGRESQL)
// ==================================================

function toAgentItem(row: {
  id: number;
  name: string;
  category: string;
  materialType: string;
  listingGroup: string;
  quantity: number;
  unit: string;
  condition: string;
  cleanliness: string;
  location: string;
  provinceId?: string | null;
  regencyId?: string | null;
  isFree: boolean;
  priceAmount: number | null;
  availabilityStatus: string;
  ownerName: string;
  ownerOrg: string;
  distanceLabel: string;
  imageUrl: string;
  handlingRule: string;
  pickupMethod: string;
  description: string;
}): AgentItemResult {
  const normLoc = row.regencyId || normalizeLocation(row.location) || row.location || 'indonesia';
  const group: ListingGroup =
    row.listingGroup === 'FOOD' || row.listingGroup === 'SERVICE' ? row.listingGroup : 'ITEMS';
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    materialType: row.materialType,
    listingGroup: group,
    quantity: Number(row.quantity),
    unit: row.unit,
    condition: row.condition,
    cleanliness: row.cleanliness,
    location: normLoc,
    locationLabel: formatLocationLabel(normLoc),
    provinceId: row.provinceId || REGENCY_TO_PROVINCE_PREFIX(row.regencyId) || null,
    regencyId: row.regencyId || null,
    isFree: row.isFree,
    priceAmount: row.priceAmount,
    priceText: formatPrice(row.isFree, row.priceAmount),
    availabilityStatus: row.availabilityStatus,
    availabilityLabel: AVAILABILITY_LABELS[row.availabilityStatus] || row.availabilityStatus,
    ownerName: row.ownerName,
    ownerOrg: row.ownerOrg,
    distanceLabel: row.distanceLabel,
    imageUrl: row.imageUrl,
    handlingRule: row.handlingRule,
    pickupMethod: row.pickupMethod,
    description: row.description,
  };
}

async function fetchRawListings(isDemo: boolean) {
  return db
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
      isFree: materials.isFree,
      priceAmount: materials.priceAmount,
      availabilityStatus: materials.availabilityStatus,
      verificationStatus: materials.verificationStatus,
      ownerName: users.name,
      ownerOrg: users.organization,
      distanceLabel: materials.distanceLabel,
      imageUrl: materials.imageUrl,
      handlingRule: materials.handlingRule,
      pickupMethod: materials.pickupMethod,
      description: materials.description,
    })
    .from(materials)
    .innerJoin(users, eq(materials.ownerId, users.id))
    .where(and(eq(materials.isDemo, isDemo), eq(materials.isDraft, false), ne(materials.availabilityStatus, 'archived')))
    .orderBy(desc(materials.createdAt));
}

async function logInternalActivity(params: {
  userId: number;
  sessionId: string;
  stepOrder: number;
  toolName: string;
  action: string;
  argsSummary: Record<string, unknown>;
  resultSummary: Record<string, unknown>;
  status?: 'completed' | 'blocked' | 'error';
}) {
  try {
    await db.insert(agentActivityLogs).values({
      userId: params.userId,
      sessionId: params.sessionId,
      stepOrder: params.stepOrder,
      toolName: params.toolName,
      action: params.action,
      argsSummary: params.argsSummary,
      resultSummary: params.resultSummary,
      status: params.status || 'completed',
    });
  } catch (err) {
    console.error('Gagal mencatat log aktivitas agen (non-fatal):', err);
  }
}

// Tool 1: search_items() — mencari berdasarkan nama & sinonim di DB nyata
export async function search_items(
  isDemo: boolean,
  keyword?: string,
  synonymEntry?: MaterialSynonymEntry | null,
  freeOnly?: boolean,
) {
  const rows = await fetchRawListings(isDemo);
  const kw = (keyword || '').trim().toLowerCase();
  const tokens = synonymEntry
    ? Array.from(new Set([...synonymEntry.matchTokens, ...kw.split(/\s+/).filter((t) => t.length >= 2)]))
    : kw
      ? kw.split(/\s+/).filter((t) => t.length >= 2)
      : [];

  const matched = rows.filter((r) => {
    if (freeOnly && !r.isFree) return false;
    if (tokens.length === 0) return true;
    const hay = `${r.name} ${r.category} ${r.materialType} ${r.color} ${r.description} ${r.handlingRule}`.toLowerCase();
    return tokens.some((tok) => hay.includes(tok));
  });

  return {
    allRows: rows.map(toAgentItem),
    matched: matched.map(toAgentItem),
  };
}

// Tool 2: filter_by_location() — mendukung seluruh Indonesia (provinsi, kab/kota, Pulau Kalimantan, atau semua wilayah)
export function filter_by_location(
  items: AgentItemResult[],
  location: SupportedLocation | 'semua' | undefined,
  extraIds?: { regencyIds?: string[]; provinceIds?: string[] },
): AgentItemResult[] {
  if (extraIds && ((extraIds.regencyIds?.length ?? 0) > 0 || (extraIds.provinceIds?.length ?? 0) > 0)) {
    const regSet = new Set(extraIds.regencyIds || []);
    const provSet = new Set(extraIds.provinceIds || []);
    return items.filter(
      (item) =>
        (item.regencyId && regSet.has(item.regencyId)) ||
        (item.provinceId && provSet.has(item.provinceId) && regSet.size === 0),
    );
  }
  if (!location || location === 'semua' || location === 'all_indonesia' || location === 'indonesia') {
    return items;
  }
  if (location === 'all_kalimantan') {
    return items.filter((item) => item.provinceId && ['61', '62', '63', '64', '65'].includes(item.provinceId));
  }
  const clean = location.trim().toLowerCase();
  if (/^\d{2}$/.test(clean)) {
    return items.filter((item) => item.provinceId === clean || item.location.startsWith(`${clean}.`));
  }
  if (/^\d{2}\.\d{2}$/.test(clean)) {
    return items.filter((item) => item.regencyId === clean || item.location === clean);
  }
  return items.filter((item) => {
    const itemNorm = (normalizeLocation(item.location) || item.location || '').toLowerCase();
    return (
      itemNorm === clean ||
      item.location.toLowerCase() === clean ||
      item.locationLabel.toLowerCase().includes(clean)
    );
  });
}

// Tool 3: search_by_category() — ITEMS / FOOD / SERVICE
export function search_by_category(
  items: AgentItemResult[],
  group: ListingGroup | undefined,
): AgentItemResult[] {
  if (!group) return items;
  return items.filter((item) => item.listingGroup === group);
}

// Tool 4: check_availability() — memeriksa ketersediaan & kecukupan jumlah
export function check_availability(
  items: AgentItemResult[],
  minQuantity?: number,
): {
  availableItems: AgentItemResult[];
  enoughSingleItems: AgentItemResult[];
  shortItems: AgentItemResult[];
  totalAvailableQuantity: number;
  meetsQuantityTarget: boolean;
} {
  const availableItems = items.filter(
    (item) => item.availabilityStatus === 'available' || item.availabilityStatus === 'matched',
  );
  const totalAvailableQuantity = Number(
    availableItems.reduce((sum, item) => sum + item.quantity, 0).toFixed(2),
  );

  if (!minQuantity || minQuantity <= 0) {
    return {
      availableItems,
      enoughSingleItems: availableItems,
      shortItems: [],
      totalAvailableQuantity,
      meetsQuantityTarget: availableItems.length > 0,
    };
  }

  const enoughSingleItems = availableItems.filter((item) => item.quantity >= minQuantity);
  const shortItems = availableItems.filter((item) => item.quantity < minQuantity);
  return {
    availableItems,
    enoughSingleItems,
    shortItems,
    totalAvailableQuantity,
    meetsQuantityTarget: totalAvailableQuantity >= minQuantity,
  };
}

// Tool 5: find_alternatives() — mencari alternatif nyata dari DB across all Indonesian regions
export function find_alternatives(params: {
  allItems: AgentItemResult[];
  primaryMatches: AgentItemResult[];
  requestedLocation?: SupportedLocation | 'semua';
  requestedGroup?: ListingGroup;
  synonymEntry?: MaterialSynonymEntry | null;
  minQuantity?: number;
  regionCoords?: Map<string, { latitude: number | null; longitude: number | null }>;
}): { items: AgentItemResult[]; heading: string; reason: 'other_city' | 'less_quantity' | 'same_category' | 'none' } {
  const availableAll = params.allItems.filter(
    (i) => i.availabilityStatus === 'available' || i.availabilityStatus === 'matched',
  );
  const primaryIds = new Set(params.primaryMatches.map((i) => i.id));

  // 1) Jika di wilayah yang diminta kosong/kurang, cek wilayah Indonesia lainnya yang punya listing nyata
  if (
    params.requestedLocation &&
    params.requestedLocation !== 'semua' &&
    params.requestedLocation !== 'all_indonesia' &&
    params.requestedLocation !== 'indonesia'
  ) {
    const otherRegionMatches = availableAll.filter((i) => {
      if (primaryIds.has(i.id)) return false;
      if (i.regencyId === params.requestedLocation || i.provinceId === params.requestedLocation || i.location === params.requestedLocation) {
        return false;
      }
      if (params.synonymEntry) {
        const hay = `${i.name} ${i.category} ${i.materialType} ${i.description}`.toLowerCase();
        return params.synonymEntry.matchTokens.some((t) => hay.includes(t));
      }
      if (params.requestedGroup) return i.listingGroup === params.requestedGroup;
      return Boolean(i.id);
    });

    if (otherRegionMatches.length > 0) {
      const originCoord = params.regionCoords?.get(params.requestedLocation);
      const sortedOther = [...otherRegionMatches].sort((a, b) => {
        if (!originCoord || !params.regionCoords) return 0;
        const aCoord = params.regionCoords.get(a.regencyId || a.provinceId || '');
        const bCoord = params.regionCoords.get(b.regencyId || b.provinceId || '');
        const da = computeStraightLineDistanceKm(originCoord, aCoord) ?? Number.MAX_SAFE_INTEGER;
        const dbDist = computeStraightLineDistanceKm(originCoord, bCoord) ?? Number.MAX_SAFE_INTEGER;
        return da - dbDist;
      });
      const topRegions = Array.from(new Set(sortedOther.slice(0, 3).map((x) => x.locationLabel)));
      const headingLabel = topRegions.length === 1 ? topRegions[0] : 'wilayah Indonesia lainnya';
      return {
        items: sortedOther.slice(0, 4),
        heading: `Pilihan serupa di ${headingLabel}`,
        reason: 'other_city',
      };
    }
  }

  // 2) Jika jumlah diminta tidak tercapai, tampilkan yang jumlahnya lebih sedikit (sama material/kategori)
  if (params.minQuantity && params.minQuantity > 0 && params.primaryMatches.length > 0) {
    const lowerQty = params.primaryMatches.filter((i) => i.quantity < params.minQuantity!);
    if (lowerQty.length > 0) {
      return {
        items: lowerQty.slice(0, 4),
        heading: 'Pilihan dengan jumlah lebih sedikit',
        reason: 'less_quantity',
      };
    }
  }

  // 3) Alternatif dalam grup/kategori yang sama (hindari mencampur makanan layak & kompos!)
  const targetGroup = params.requestedGroup || params.synonymEntry?.group;
  if (targetGroup) {
    const isTargetCompost = params.synonymEntry?.canonical === 'kompos';
    const isTargetEdible = params.synonymEntry?.canonical === 'makanan layak';
    const related = availableAll.filter((i) => {
      if (primaryIds.has(i.id)) return false;
      if (i.listingGroup !== targetGroup) return false;
      if (
        params.requestedLocation &&
        params.requestedLocation !== 'semua' &&
        params.requestedLocation !== 'all_indonesia' &&
        params.requestedLocation !== 'indonesia' &&
        i.location !== params.requestedLocation &&
        i.regencyId !== params.requestedLocation &&
        i.provinceId !== params.requestedLocation
      ) {
        return false;
      }
      if (targetGroup === 'FOOD') {
        const itemIsCompost =
          i.category.toLowerCase().includes('kompos') || i.category.toLowerCase().includes('organik');
        if (isTargetCompost && !itemIsCompost) return false;
        if (isTargetEdible && itemIsCompost) return false;
      }
      return true;
    });
    if (related.length > 0) {
      return {
        items: related.slice(0, 4),
        heading: 'Pilihan lain yang masih tersedia',
        reason: 'same_category',
      };
    }
  }

  return { items: [], heading: '', reason: 'none' };
}

// Tool 6: get_listing_details()
export async function get_listing_details(isDemo: boolean, materialId: number): Promise<AgentItemResult | null> {
  const rows = await db
    .select({
      id: materials.id,
      name: materials.name,
      category: materials.category,
      materialType: materials.materialType,
      listingGroup: materials.listingGroup,
      quantity: materials.quantity,
      unit: materials.unit,
      condition: materials.condition,
      cleanliness: materials.cleanliness,
      location: materials.location,
      provinceId: materials.provinceId,
      regencyId: materials.regencyId,
      isFree: materials.isFree,
      priceAmount: materials.priceAmount,
      availabilityStatus: materials.availabilityStatus,
      ownerName: users.name,
      ownerOrg: users.organization,
      distanceLabel: materials.distanceLabel,
      imageUrl: materials.imageUrl,
      handlingRule: materials.handlingRule,
      pickupMethod: materials.pickupMethod,
      description: materials.description,
    })
    .from(materials)
    .innerJoin(users, eq(materials.ownerId, users.id))
    .where(and(eq(materials.id, materialId), eq(materials.isDemo, isDemo)))
    .limit(1);

  if (!rows[0]) return null;
  return toAgentItem(rows[0]);
}

// Tool 7: get_reuse_recommendations()
export function get_reuse_recommendations(
  keyOrText: string,
  synonymEntry?: MaterialSynonymEntry | null,
): AgentReuseRecommendation[] {
  const lower = keyOrText.toLowerCase();
  const keys: string[] = [];

  if (synonymEntry && REUSE_RULES[synonymEntry.canonical]) {
    keys.push(synonymEntry.canonical);
  }
  for (const key of Object.keys(REUSE_RULES)) {
    if (lower.includes(key) && !keys.includes(key)) {
      keys.push(key);
    }
  }
  if (lower.includes('botol') && !keys.includes('botol plastik')) keys.push('botol plastik');
  if ((lower.includes('baju') || lower.includes('jeans') || lower.includes('denim')) && !keys.includes('pakaian')) {
    keys.push('pakaian');
  }
  if ((lower.includes('dus') || lower.includes('karton') || lower.includes('kertas')) && !keys.includes('kardus')) {
    keys.push('kardus');
  }
  if ((lower.includes('sayur') || lower.includes('organik') || lower.includes('ampas')) && !keys.includes('kompos')) {
    keys.push('kompos');
  }
  if ((lower.includes('roti') || lower.includes('kue') || lower.includes('makanan')) && !keys.includes('makanan layak')) {
    keys.push('makanan layak');
  }

  return keys.slice(0, 2).map((k) => REUSE_RULES[k]);
}

// Tool 8: get_request_status()
export async function get_request_status(user: AppUser): Promise<AgentRequestStatusItem[]> {
  const results: AgentRequestStatusItem[] = [];

  const reqRows = await db
    .select()
    .from(materialRequests)
    .where(and(eq(materialRequests.isDemo, user.isDemo), eq(materialRequests.seekerId, user.id)))
    .orderBy(desc(materialRequests.updatedAt))
    .limit(5);

  for (const r of reqRows) {
    const statusMap: Record<string, string> = {
      open: 'Terbuka (menunggu kecocokan)',
      matched: 'Sudah ada barang cocok',
      proposal_pending: 'Menunggu persetujuan',
      completed: 'Selesai',
      cancelled: 'Dibatalkan',
    };
    results.push({
      id: r.id,
      kind: 'request',
      title: r.requiredMaterial,
      quantityText: formatWeight(r.requiredQuantity, r.unit),
      locationLabel: formatLocationLabel(r.locationPreference),
      statusLabel: statusMap[r.status] || r.status,
      note: `Kategori ${r.category} · Min. kondisi ${r.requiredCondition}`,
      updatedAt: r.updatedAt.toISOString(),
    });
  }

  const propRows = await db
    .select()
    .from(rescueProposals)
    .where(eq(rescueProposals.isDemo, user.isDemo))
    .orderBy(desc(rescueProposals.updatedAt))
    .limit(4);

  const propIds = propRows.map((p) => p.id);
  const trackRows = propIds.length
    ? await db
        .select()
        .from(rescueTracking)
        .where(inArray(rescueTracking.proposalId, propIds))
        .orderBy(desc(rescueTracking.updatedAt))
    : [];
  const latestTrackByProp = new Map<number, string>();
  for (const t of trackRows) {
    if (!latestTrackByProp.has(t.proposalId)) latestTrackByProp.set(t.proposalId, t.notes);
  }

  // Ambil proposal terkait user (sebagai pemilik item atau pembuat kebutuhan)
  const itemRows = propIds.length
    ? await db
        .select({ proposalId: rescueProposalItems.proposalId, ownerId: rescueProposalItems.ownerId })
        .from(rescueProposalItems)
        .where(inArray(rescueProposalItems.proposalId, propIds))
    : [];
  const reqIdSet = new Set(reqRows.map((r) => r.id));

  for (const p of propRows) {
    const involvesOwner = itemRows.some((it) => it.proposalId === p.id && it.ownerId === user.id);
    if (reqIdSet.has(p.requestId) || involvesOwner) {
      results.push({
        id: p.id,
        kind: 'proposal',
        code: p.proposalCode,
        title: p.proposalSummary.slice(0, 90),
        quantityText: formatWeight(p.totalQuantity, p.unit),
        statusLabel: PROPOSAL_STATUS_LABELS[p.status] || p.status,
        note: latestTrackByProp.get(p.id) || 'Menunggu tindak lanjut berikutnya.',
        updatedAt: p.updatedAt.toISOString(),
      });
    }
  }

  const inqRows = await db
    .select({
      id: itemInquiries.id,
      materialName: materials.name,
      materialLocation: materials.location,
      requestedQuantity: itemInquiries.requestedQuantity,
      unit: materials.unit,
      status: itemInquiries.status,
      message: itemInquiries.message,
      senderId: itemInquiries.senderId,
      ownerId: materials.ownerId,
      createdAt: itemInquiries.createdAt,
    })
    .from(itemInquiries)
    .innerJoin(materials, eq(itemInquiries.materialId, materials.id))
    .orderBy(desc(itemInquiries.createdAt))
    .limit(10);

  for (const inq of inqRows) {
    if (inq.senderId === user.id || inq.ownerId === user.id) {
      results.push({
        id: inq.id,
        kind: 'inquiry',
        title: inq.materialName,
        quantityText: inq.requestedQuantity ? formatWeight(inq.requestedQuantity, inq.unit) : undefined,
        locationLabel: formatLocationLabel(inq.materialLocation),
        statusLabel:
          inq.status === 'replied'
            ? 'Sudah dibalas pemilik'
            : inq.status === 'closed'
              ? 'Selesai'
              : inq.ownerId === user.id
                ? 'Pesan masuk baru'
                : 'Terkirim ke pemilik',
        note: inq.message.slice(0, 90),
        updatedAt: inq.createdAt.toISOString(),
      });
    }
  }

  return results
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 8);
}

// Tool 9: create_request() — HANYA dijalankan setelah konfirmasi eksplisit manusia!
export async function executeApprovedAgentAction(params: {
  user: AppUser;
  sessionId: string;
  action: AgentPendingConfirmation;
}): Promise<{
  ok: boolean;
  reply: string;
  executedSteps: AgentExecutedStep[];
  createdId?: number;
}> {
  const { user, sessionId, action } = params;
  const steps: AgentExecutedStep[] = [];
  const tStart = Date.now();

  if (action.actionType === 'create_inquiry' && action.materialId) {
    const [mat] = await db
      .select({
        id: materials.id,
        ownerId: materials.ownerId,
        name: materials.name,
        quantity: materials.quantity,
        unit: materials.unit,
        availabilityStatus: materials.availabilityStatus,
        isDraft: materials.isDraft,
      })
      .from(materials)
      .where(and(eq(materials.id, action.materialId), eq(materials.isDemo, user.isDemo)))
      .limit(1);

    if (!mat || mat.isDraft || mat.availabilityStatus !== 'available') {
      return {
        ok: false,
        reply: 'Maaf, barang itu sepertinya sudah tidak tersedia atau masih berupa draf. Tidak ada permintaan yang dikirim.',
        executedSteps: [
          {
            stepNumber: 1,
            label: 'Memeriksa barang yang dipilih',
            toolName: 'get_listing_details',
            status: 'warning',
            detail: 'Barang sudah tidak tersedia di daftar saat ini.',
            durationMs: Date.now() - tStart,
          },
        ],
      };
    }

    if (mat.ownerId === user.id) {
      return {
        ok: false,
        reply: 'Kamu tidak bisa mengirim permintaan untuk listing milikmu sendiri.',
        executedSteps: [
          {
            stepNumber: 1,
            label: 'Memeriksa kepemilikan barang',
            toolName: 'get_listing_details',
            status: 'warning',
            detail: 'Ditolak karena barang milik akun sendiri.',
            durationMs: Date.now() - tStart,
          },
        ],
      };
    }

    const tWrite = Date.now();
    const qtyToRequest = Math.min(action.quantity, mat.quantity);
    const [created] = await db
      .insert(itemInquiries)
      .values({
        materialId: mat.id,
        senderId: user.id,
        inquiryType: 'request',
        message: action.notes || `Halo, aku tertarik meminta ${formatWeight(qtyToRequest, mat.unit)} "${mat.name}". Apakah masih tersedia?`,
        requestedQuantity: qtyToRequest,
        status: 'sent',
      })
      .returning();

    steps.push({
      stepNumber: 1,
      label: 'Memeriksa ketersediaan barang',
      toolName: 'check_availability',
      status: 'done',
      detail: `${mat.name} tersedia (${formatWeight(mat.quantity, mat.unit)}).`,
      durationMs: tWrite - tStart,
    });
    steps.push({
      stepNumber: 2,
      label: 'Mengirim permintaan ke pemilik barang',
      toolName: 'create_request',
      status: 'done',
      detail: `Permintaan ${formatWeight(qtyToRequest, mat.unit)} tercatat.`,
      durationMs: Date.now() - tWrite,
    });

    await logInternalActivity({
      userId: user.id,
      sessionId,
      stepOrder: 1,
      toolName: 'create_request',
      action: `Permintaan barang "${mat.name}" dikirim setelah konfirmasi pengguna`,
      argsSummary: { materialId: mat.id, quantity: qtyToRequest },
      resultSummary: { inquiryId: created.id },
    });

    return {
      ok: true,
      createdId: created.id,
      executedSteps: steps,
      reply: `Permintaan "${mat.name}" sebanyak ${formatWeight(qtyToRequest, mat.unit)} sudah dikirim ke pemiliknya. Langkah berikutnya, tunggu balasan pemilik atau pantau statusnya di menu Permintaan & Tracking.`,
    };
  }

  // Default: simpan ke material_requests + jalankan pencocokan deterministik nyata
  const tInsert = Date.now();
  const safeLocation = normalizeLocation(action.location) || action.location || 'indonesia';
  const isAllIndonesia = ['semua', 'indonesia', 'all_indonesia'].includes(safeLocation.toLowerCase());
  const resolvedHierarchy = !isAllIndonesia
    ? await resolveAndValidateHierarchy({ legacyLocation: safeLocation }).catch(() => null)
    : null;
  const [createdReq] = await db
    .insert(materialRequests)
    .values({
      seekerId: user.id,
      requiredMaterial: action.requiredMaterial,
      category: action.category || 'Lainnya',
      materialType: action.materialType || 'Belum Diketahui',
      requiredQuantity: action.quantity,
      unit: action.unit || 'kg',
      preferredColor: 'Bebas',
      requiredCondition: 'Baik',
      minimumQuality: 'B',
      locationPreference: resolvedHierarchy?.legacyLocationKey || safeLocation,
      locationScope: isAllIndonesia ? 'all_indonesia' : resolvedHierarchy ? 'regency' : 'all_indonesia',
      provinceId: resolvedHierarchy?.provinceId || user.provinceId || null,
      regencyId: resolvedHierarchy?.regencyId || user.regencyId || null,
      districtId: resolvedHierarchy?.districtId || user.districtId || null,
      villageId: resolvedHierarchy?.villageId || user.villageId || null,
      deadline: '',
      additionalRequirements: action.notes || 'Dibuat melalui SECOND LIFE Agent setelah konfirmasi pengguna.',
      status: 'open',
      isDemo: user.isDemo,
    })
    .returning();

  steps.push({
    stepNumber: 1,
    label: 'Menyimpan kebutuhan barang',
    toolName: 'create_request',
    status: 'done',
    detail: `${action.requiredMaterial} (${formatWeight(action.quantity, action.unit)}) di ${formatLocationLabel(safeLocation)}.`,
    durationMs: Date.now() - tInsert,
  });

  // Cek kecocokan deterministik terhadap barang yang tersedia
  const tMatch = Date.now();
  const rawMats = await fetchRawListings(user.isDemo);
  const candidates: MaterialCandidate[] = rawMats.map((m) => ({
    id: m.id,
    ownerId: m.ownerId,
    ownerName: m.ownerName,
    ownerOrg: m.ownerOrg,
    name: m.name,
    category: m.category,
    materialType: m.materialType,
    quantity: m.quantity,
    unit: m.unit,
    color: m.color,
    condition: m.condition,
    cleanliness: m.cleanliness,
    qualityGrade: m.qualityGrade,
    location: m.location,
    availabilityStatus: m.availabilityStatus,
    verificationStatus: m.verificationStatus,
    imageUrl: m.imageUrl,
  }));

  const matches = candidates
    .map((c) =>
      evaluateCompatibility(
        {
          id: createdReq.id,
          requiredMaterial: createdReq.requiredMaterial,
          category: createdReq.category,
          materialType: createdReq.materialType,
          requiredQuantity: createdReq.requiredQuantity,
          unit: createdReq.unit,
          preferredColor: createdReq.preferredColor,
          requiredCondition: createdReq.requiredCondition,
          minimumQuality: createdReq.minimumQuality,
          locationPreference: createdReq.locationPreference,
          additionalRequirements: createdReq.additionalRequirements,
        },
        c,
      ),
    )
    .filter((r) => r.isCompatible);

  if (matches.length > 0) {
    await db
      .update(materialRequests)
      .set({ status: 'matched', updatedAt: new Date() })
      .where(eq(materialRequests.id, createdReq.id));
  }

  steps.push({
    stepNumber: 2,
    label: 'Mengecek barang yang cocok',
    toolName: 'check_availability',
    status: 'done',
    detail:
      matches.length > 0
        ? `Ditemukan ${matches.length} pilihan barang yang cocok.`
        : 'Belum ada barang cocok saat ini, kebutuhan tetap disimpan.',
    durationMs: Date.now() - tMatch,
  });

  await logInternalActivity({
    userId: user.id,
    sessionId,
    stepOrder: 1,
    toolName: 'create_request',
    action: `Membuat kebutuhan "${createdReq.requiredMaterial}" di ${formatLocationLabel(safeLocation)}`,
    argsSummary: {
      quantity: createdReq.requiredQuantity,
      unit: createdReq.unit,
      location: safeLocation,
    },
    resultSummary: { requestId: createdReq.id, matchedCount: matches.length },
  });

  const matchText =
    matches.length > 0
      ? ` Ditemukan ${matches.length} stok yang cocok. Langkah berikutnya, buka menu Permintaan & Tracking untuk melihat kecocokan atau koordinasi dengan pemilik.`
      : ' Belum ada stok yang pas saat ini, tetapi kebutuhanmu sudah tercatat. Langkah berikutnya, pantau pembaruannya di menu Permintaan & Tracking.';

  return {
    ok: true,
    createdId: createdReq.id,
    executedSteps: steps,
    reply: `Kebutuhan "${createdReq.requiredMaterial}" sebanyak ${formatWeight(createdReq.requiredQuantity, createdReq.unit)} di ${formatLocationLabel(safeLocation)} sudah disimpan.${matchText}`,
  };
}

// ==================================================
// ORCHESTRATOR MULTI-STEP RULE-BASED AGENT
// ==================================================

export async function runRuleBasedAgent(params: {
  user: AppUser;
  message: string;
  sessionId?: string;
  clientState?: Partial<AgentConversationState> | null;
}): Promise<AgentChatResponse> {
  const sessionId =
    params.sessionId && params.sessionId.trim().length > 0
      ? params.sessionId.trim()
      : `sl-agent-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const text = params.message.trim();
  const prevState = getMergedState(params.user.id, sessionId, params.clientState);
  const nextState: AgentConversationState = { ...prevState, pendingConfirmation: null };
  const steps: AgentExecutedStep[] = [];
  let stepCounter = 0;

  const pushStep = (
    label: string,
    detail: string,
    startedAt: number,
    toolName?: string,
    status: 'done' | 'skipped' | 'warning' = 'done',
  ) => {
    stepCounter += 1;
    steps.push({
      stepNumber: stepCounter,
      label,
      toolName,
      status,
      detail,
      durationMs: Math.max(0, Date.now() - startedAt),
    });
  };

  // Simpan sesi baru jika belum pernah dicatat
  if (!prevState.lastIntent) {
    try {
      await db.insert(agentSessions).values({
        userId: params.user.id,
        scope: params.user.isDemo ? 'demo' : 'live',
        title: text.slice(0, 100),
        status: 'active',
      });
    } catch {
      // Non-fatal
    }
  }

  // STEP 1: Kenali maksud pengguna
  const tIntent = Date.now();
  const { intent, isShortFollowUp, detailIndex } = recognizeIntent(text, prevState);
  const intentLabelMap: Record<AgentIntent, string> = {
    search_item: 'mencari barang',
    offer_item: 'menawarkan barang',
    check_availability: 'mengecek ketersediaan barang',
    search_by_location: 'mencari berdasarkan lokasi',
    reuse_recommendation: 'meminta ide pemanfaatan barang',
    create_request: 'membuat permintaan barang',
    check_request_status: 'mengecek status permintaan',
    app_help: 'bantuan penggunaan aplikasi',
    followup_filter: 'melanjutkan filter pencarian sebelumnya',
  };
  pushStep(
    'Mengenali maksud pesan',
    `Maksud terdeteksi: ${intentLabelMap[intent]}.`,
    tIntent,
  );

  // Ekstraksi slot dari pesan sekarang (gabung dengan state sebelumnya bila follow-up)
  const tSlots = Date.now();
  const matMatch = extractMaterialMatch(text);
  const parsedLocIntent = await parseIndonesianLocationsFromText(text);
  const locExtracted = extractLocation(text);
  if (!locExtracted.location && parsedLocIntent.scope !== 'unspecified') {
    if (parsedLocIntent.scope === 'all_indonesia') locExtracted.location = 'semua';
    else if (parsedLocIntent.scope === 'all_kalimantan') locExtracted.location = 'all_kalimantan';
    else if (parsedLocIntent.regencyIds[0]) locExtracted.location = parsedLocIntent.regencyIds[0];
    else if (parsedLocIntent.provinceIds[0]) locExtracted.location = parsedLocIntent.provinceIds[0];
  }
  const qtyExtracted = extractQuantity(text);
  const groupExtracted = extractCategoryGroup(text);
  const freeRequested = isFreeOnlyRequest(text);
  const nearbyRequested = isNearbyRequest(text) || parsedLocIntent.isNearbyQuery;

  // Detail barang berdasarkan nomor dari hasil sebelumnya (get_listing_details)
  if (detailIndex && prevState.lastItemIds && prevState.lastItemIds.length >= detailIndex) {
    const tDet = Date.now();
    const targetId = prevState.lastItemIds[detailIndex - 1];
    const detail = await get_listing_details(params.user.isDemo, targetId);
    if (detail) {
      pushStep(
        'Mengambil detail barang',
        `Membuka detail "${detail.name}".`,
        tDet,
        'get_listing_details',
      );
      saveState(params.user.id, nextState);
      return {
        sessionId,
        intent: 'check_availability',
        reply: `Ini detail untuk "${detail.name}": lokasinya di ${detail.locationLabel}, jumlah tersedia ${formatWeight(detail.quantity, detail.unit)}, harga ${detail.priceText}, dan kondisinya ${detail.condition.toLowerCase()}. Mau langsung ajukan permintaan untuk barang ini?`,
        state: nextState,
        executedSteps: steps,
        items: [detail],
        alternatives: [],
        recommendations: [],
        requestStatuses: [],
        pendingConfirmation: {
          actionId: `inq-${crypto.randomUUID()}`,
          actionType: 'create_inquiry',
          title: 'Ajukan Permintaan Barang Ini?',
          summary: `Usulan kirim permintaan untuk "${detail.name}" milik ${detail.ownerOrg || detail.ownerName} di ${detail.locationLabel}. Belum dikirim sebelum kamu menekan Setuju.`,
          materialId: detail.id,
          materialName: detail.name,
          ownerName: detail.ownerOrg || detail.ownerName,
          requiredMaterial: detail.name,
          category: detail.category,
          materialType: detail.materialType,
          quantity: detail.quantity,
          unit: detail.unit,
          location: detail.location,
          notes: `Halo, aku tertarik meminta "${detail.name}". Apakah masih tersedia?`,
        },
        followUpSuggestions: [
          `Bagaimana cara memanfaatkan ${detail.category.toLowerCase()}?`,
          'Cek permintaanku',
        ],
      };
    }
  }

  // Update state dengan konteks percakapan
  const effectiveKeyword = matMatch?.canonical || (isShortFollowUp || intent === 'followup_filter' ? prevState.keyword : undefined);
  const effectiveSynonym =
    matMatch ||
    (effectiveKeyword
      ? MATERIAL_SYNONYMS.find((s) => s.canonical === effectiveKeyword) || null
      : null);
  const effectiveGroup = groupExtracted || (isShortFollowUp || intent === 'followup_filter' ? prevState.listingGroup : undefined);
  const effectiveLocation: SupportedLocation | 'semua' | undefined = locExtracted.location
    ? locExtracted.location
    : nearbyRequested
      ? params.user.regencyId || normalizeLocation(params.user.location) || params.user.provinceId || 'semua'
      : isShortFollowUp || intent === 'followup_filter' || prevState.awaitingLocationFor
        ? prevState.location
        : prevState.location;
  const effectiveQty = qtyExtracted.quantity ?? (isShortFollowUp || intent === 'followup_filter' ? prevState.minQuantity : undefined);
  const effectiveUnit = qtyExtracted.unit ?? (isShortFollowUp || intent === 'followup_filter' ? prevState.unit : undefined);
  const effectiveFreeOnly = freeRequested ? true : isShortFollowUp ? prevState.isFreeOnly : undefined;

  if (intent !== 'app_help' && intent !== 'check_request_status' && intent !== 'offer_item') {
    nextState.lastIntent = intent;
  }
  if (effectiveKeyword) nextState.keyword = effectiveKeyword;
  if (effectiveGroup) nextState.listingGroup = effectiveGroup;
  if (locExtracted.location || nearbyRequested) nextState.location = effectiveLocation;
  if (qtyExtracted.quantity) {
    nextState.minQuantity = qtyExtracted.quantity;
    nextState.unit = qtyExtracted.unit || 'kg';
  }
  if (freeRequested) nextState.isFreeOnly = true;

  // ==================================================
  // CABANG 1: BANTUAN PENGGUNAAN APLIKASI & SAPAAN
  // ==================================================
  if (intent === 'app_help') {
    saveState(params.user.id, nextState);
    const isGreeting = /^(halo|hai|hi|hello|assalamualaikum|selamat|pagi|siang|sore|malam)/i.test(text);
    return {
      sessionId,
      intent,
      reply: isGreeting
        ? pickVariant(
            [
              'Halo! Lagi cari barang bekas, sisa bahan, atau mau cek cara memanfaatkan barang di rumah? Tinggal cerita saja, ya.',
              'Hai! Aku bisa bantu cari material & jasa di seluruh Indonesia, kasih ide pemanfaatan, atau cek status permintaanmu. Mau mulai dari mana?',
            ],
            text,
          )
        : 'Kamu bisa tanya langsung dengan bahasa sehari-hari, misalnya cari kardus di Surabaya, botol plastik di Bandung, kain katun di Bali, tanya cara memanfaatkan kayu bekas, atau cek status permintaanmu. Semua permintaan baru akan selalu minta konfirmasimu dulu sebelum dikirim.',
      state: nextState,
      executedSteps: steps,
      items: [],
      alternatives: [],
      recommendations: [],
      requestStatuses: [],
      pendingConfirmation: null,
      followUpSuggestions: [
        'Cari barang di sekitarku.',
        'Aku butuh kardus di Jawa Timur.',
        'Ada kain katun di Bandung?',
        'Bagaimana cara memanfaatkan kayu bekas?',
        'Cek permintaanku.',
      ],
    };
  }

  // ==================================================
  // CABANG 2: MENAWARKAN BARANG
  // ==================================================
  if (intent === 'offer_item') {
    saveState(params.user.id, nextState);
    const itemName = matMatch ? matMatch.displayLabel : 'barang atau bahan';
    return {
      sessionId,
      intent,
      reply: `Mantap, makasih sudah mau menawarkan ${itemName}! Kamu bisa langsung menambahkannya lewat menu Tambah / Scan Barang. Nanti kamu tinggal pilih provinsi dan kabupaten/kota lokasimu di seluruh Indonesia lalu masukkan harga penawaran lebih dari Rp0.`,
      state: nextState,
      executedSteps: steps,
      items: [],
      alternatives: [],
      recommendations: matMatch ? get_reuse_recommendations(matMatch.canonical, matMatch) : [],
      requestStatuses: [],
      pendingConfirmation: null,
      quickActions: [
        { label: 'Buka Tambah Barang', action: 'navigate', value: 'materials' },
      ],
      followUpSuggestions: [
        'Cari barang di sekitarku.',
        matMatch ? `Bagaimana cara memanfaatkan ${matMatch.displayLabel}?` : 'Cek permintaanku.',
      ],
    };
  }

  // ==================================================
  // CABANG 3: CEK STATUS PERMINTAAN
  // ==================================================
  if (intent === 'check_request_status') {
    const tStatus = Date.now();
    const statuses = await get_request_status(params.user);
    pushStep(
      'Membaca daftar permintaan & pesan',
      `Ditemukan ${statuses.length} catatan terkait akunmu.`,
      tStatus,
      'get_request_status',
    );
    await logInternalActivity({
      userId: params.user.id,
      sessionId,
      stepOrder: stepCounter,
      toolName: 'get_request_status',
      action: 'Mengecek perkembangan permintaan dan pesan pengguna',
      argsSummary: {},
      resultSummary: { total: statuses.length },
    });
    saveState(params.user.id, nextState);

    const reply =
      statuses.length === 0
        ? 'Saat ini belum ada permintaan barang atau pesan aktif di akunmu. Kalau lagi butuh sesuatu, bilang saja ke aku supaya kita cari bersama.'
        : `Ini perkembangan terbaru untuk ${statuses.length} permintaan dan pesan yang tercatat di akunmu.`;

    return {
      sessionId,
      intent,
      reply,
      state: nextState,
      executedSteps: steps,
      items: [],
      alternatives: [],
      recommendations: [],
      requestStatuses: statuses,
      pendingConfirmation: null,
      quickActions: [
        { label: 'Buka Persetujuan & Tracking', action: 'navigate', value: 'approvals' },
      ],
      followUpSuggestions: [
        'Cari barang di sekitarku.',
        'Aku butuh kardus.',
      ],
    };
  }

  // ==================================================
  // CABANG 4: REKOMENDASI PEMANFAATAN
  // ==================================================
  if (intent === 'reuse_recommendation') {
    const tRec = Date.now();
    const queryForReuse = matMatch?.canonical || prevState.keyword || text;
    const recs = get_reuse_recommendations(queryForReuse, matMatch);
    pushStep(
      'Menyusun ide pemanfaatan barang',
      recs.length > 0
        ? `Menyiapkan panduan untuk ${recs.map((r) => r.materialKey).join(', ')}.`
        : 'Jenis barang belum terdeteksi jelas.',
      tRec,
      'get_reuse_recommendations',
      recs.length > 0 ? 'done' : 'warning',
    );

    if (recs.length === 0) {
      saveState(params.user.id, nextState);
      return {
        sessionId,
        intent,
        reply: 'Barang apa nih yang ingin kamu manfaatkan? Coba sebutkan bahannya, misalnya kardus, botol plastik, kayu bekas, pakaian, kaca, atau sisa organik.',
        state: nextState,
        executedSteps: steps,
        items: [],
        alternatives: [],
        recommendations: [],
        requestStatuses: [],
        pendingConfirmation: null,
        followUpSuggestions: [
          'Bagaimana cara memanfaatkan kardus?',
          'Bagaimana cara memanfaatkan botol plastik?',
          'Bagaimana cara memanfaatkan kayu bekas?',
          'Bagaimana cara memanfaatkan pakaian bekas?',
        ],
      };
    }

    // Sekalian cari stok terkait jika memang ada di database (nyata)
    const { matched } = await search_items(params.user.isDemo, queryForReuse, matMatch);
    const availableRelated = check_availability(
      filter_by_location(matched, effectiveLocation),
    ).availableItems.slice(0, 3);

    saveState(params.user.id, nextState);
    const mainTitle = recs[0].materialKey;
    return {
      sessionId,
      intent,
      reply:
        availableRelated.length > 0
          ? `Ini beberapa cara aman buat memanfaatkan ${mainTitle}. Di daftar barang juga ada ${availableRelated.length} pilihan terkait kalau kamu mau lihat.`
          : `Ini beberapa ide sederhana untuk memanfaatkan ${mainTitle}. Jangan lupa sesuaikan dengan kondisi barangnya, ya.`,
      state: nextState,
      executedSteps: steps,
      items: availableRelated,
      alternatives: [],
      recommendations: recs,
      requestStatuses: [],
      pendingConfirmation: null,
      followUpSuggestions: [
        `Cari ${mainTitle} di Surabaya`,
        `Cari ${mainTitle} di Bandung`,
        'Cari barang di seluruh Indonesia.',
      ],
    };
  }

  // ==================================================
  // CABANG 5: MEMBUAT PERMINTAAN BARANG (WAJIB HUMAN APPROVAL)
  // ==================================================
  if (intent === 'create_request') {
    const reqKeyword = effectiveKeyword;
    const reqQty = effectiveQty;
    const reqUnit = effectiveUnit || 'kg';
    const reqLoc = locExtracted.location || prevState.location;

    if (!reqKeyword) {
      nextState.awaitingQuantityFor = false;
      saveState(params.user.id, nextState);
      return {
        sessionId,
        intent,
        reply: 'Sepertinya ada informasi yang belum lengkap. Barang apa yang ingin kamu minta, dan kira-kira berapa jumlahnya?',
        state: nextState,
        executedSteps: steps,
        items: [],
        alternatives: [],
        recommendations: [],
        requestStatuses: [],
        pendingConfirmation: null,
        followUpSuggestions: [
          'Buat permintaan kardus 10 kg di Surabaya',
          'Buat permintaan kain katun 15 meter di Bandung',
        ],
      };
    }

    if (!reqQty) {
      nextState.keyword = reqKeyword;
      nextState.awaitingQuantityFor = true;
      saveState(params.user.id, nextState);
      return {
        sessionId,
        intent,
        reply: `Oke, aku siap bantu buatkan permintaan untuk ${reqKeyword}. Sepertinya jumlahnya belum disebutkan — kira-kira kamu butuh berapa?`,
        state: nextState,
        executedSteps: steps,
        items: [],
        alternatives: [],
        recommendations: [],
        requestStatuses: [],
        pendingConfirmation: null,
        followUpSuggestions: [
          '5 kg',
          '10 kg',
          '15 buah',
        ],
      };
    }

    if (!reqLoc || reqLoc === 'semua') {
      nextState.keyword = reqKeyword;
      nextState.minQuantity = reqQty;
      nextState.unit = reqUnit;
      nextState.awaitingLocationFor = true;
      saveState(params.user.id, nextState);
      return {
        sessionId,
        intent,
        reply: `Siap, permintaan ${reqKeyword} sebanyak ${formatWeight(reqQty, reqUnit)}. Mau dicatat untuk kota atau provinsi mana di Indonesia?`,
        state: nextState,
        executedSteps: steps,
        items: [],
        alternatives: [],
        recommendations: [],
        requestStatuses: [],
        pendingConfirmation: null,
        followUpSuggestions: ['Jakarta', 'Surabaya', 'Bandung', 'Samarinda'],
      };
    }

    const syn = MATERIAL_SYNONYMS.find((s) => s.canonical === reqKeyword);
    const confirmation: AgentPendingConfirmation = {
      actionId: `req-${crypto.randomUUID()}`,
      actionType: 'create_request',
      title: 'Konfirmasi Permintaan Baru',
      summary: `Simpan kebutuhan ${syn?.displayLabel || reqKeyword} sebanyak ${formatWeight(reqQty, reqUnit)} di ${formatLocationLabel(reqLoc)}.`,
      requiredMaterial: `Kebutuhan ${syn?.displayLabel || reqKeyword}`,
      category: syn?.categoryHint || 'Lainnya',
      materialType: syn?.materialTypeHint || 'Belum Diketahui',
      quantity: reqQty,
      unit: reqUnit,
      location: reqLoc,
      notes: 'Dibuat lewat percakapan SECOND LIFE Agent.',
    };

    nextState.pendingConfirmation = confirmation;
    nextState.awaitingLocationFor = false;
    nextState.awaitingQuantityFor = false;
    saveState(params.user.id, nextState);

    pushStep(
      'Menyiapkan ringkasan permintaan',
      'Menunggu konfirmasi pengguna sebelum menyimpan ke daftar kebutuhan.',
      tSlots,
      'create_request',
      'warning',
    );

    return {
      sessionId,
      intent,
      reply: 'Usulan rencana kebutuhan sudah disiapkan dan belum disimpan. Silakan cek kartu di bawah, lalu tekan Setuju untuk menyimpan atau Tolak untuk membatalkan.',
      state: nextState,
      executedSteps: steps,
      items: [],
      alternatives: [],
      recommendations: [],
      requestStatuses: [],
      pendingConfirmation: confirmation,
      followUpSuggestions: ['Cek permintaanku', 'Cari barang di sekitarku.'],
    };
  }

  // ==================================================
  // CABANG 6: PENCARIAN BARANG MULTI-STEP (NYATA KE DB)
  // ==================================================
  if (effectiveKeyword) {
    pushStep('Mengambil kata kunci barang', `Kata kunci: "${effectiveKeyword}".`, tSlots);
  } else if (effectiveGroup) {
    pushStep('Mengenali kategori barang', `Kategori: ${effectiveGroup}.`, tSlots);
  }

  if (effectiveQty) {
    pushStep(
      'Mengenali jumlah kebutuhan',
      `Target minimal: ${formatWeight(effectiveQty, effectiveUnit || 'kg')}.`,
      tSlots,
    );
  }

  if (locExtracted.location || nearbyRequested || (isShortFollowUp && prevState.location)) {
    pushStep(
      'Mengenali lokasi pencarian',
      `Wilayah: ${formatLocationPhrase(effectiveLocation)}.`,
      tSlots,
    );
  }

  // Jika user bertanya umum tanpa menyebut wilayah, cari di seluruh Indonesia
  const tSearch = Date.now();
  const { allRows, matched } = await search_items(
    params.user.isDemo,
    effectiveKeyword,
    effectiveSynonym,
    effectiveFreeOnly,
  );
  pushStep(
    'Mencari barang di database',
    `Menjalankan search_items() — ditemukan ${matched.length} kecocokan awal.`,
    tSearch,
    'search_items',
  );

  let working = matched;

  // Filter kategori bila disebutkan
  if (effectiveGroup) {
    const tCat = Date.now();
    working = search_by_category(working, effectiveGroup);
    pushStep(
      'Menyaring berdasarkan kategori',
      `Menjalankan search_by_category(${effectiveGroup}) — tersisa ${working.length} pilihan.`,
      tCat,
      'search_by_category',
    );
  }

  // Pisahkan makanan layak vs kompos secara ketat jika user mencari salah satunya
  if (effectiveSynonym?.canonical === 'kompos') {
    working = working.filter(
      (i) => i.category.toLowerCase().includes('kompos') || i.category.toLowerCase().includes('organik'),
    );
  } else if (effectiveSynonym?.canonical === 'makanan layak') {
    working = working.filter(
      (i) => !i.category.toLowerCase().includes('kompos') && !i.category.toLowerCase().includes('organik'),
    );
  }

  // Filter lokasi (mendukung provinsi, kab/kota, multi-region, atau Seluruh Indonesia)
  const tLoc = Date.now();
  const locFiltered = filter_by_location(
    working,
    effectiveLocation,
    parsedLocIntent.scope === 'regency' || parsedLocIntent.scope === 'multi_regency'
      ? { regencyIds: parsedLocIntent.regencyIds, provinceIds: parsedLocIntent.provinceIds }
      : undefined,
  );
  pushStep(
    'Menyaring berdasarkan lokasi',
    `Menjalankan filter_by_location(${effectiveLocation || 'semua'}) — tersisa ${locFiltered.length} pilihan.`,
    tLoc,
    'filter_by_location',
  );

  // Cek ketersediaan & kecukupan jumlah (utamakan satuan yang sama jika disebutkan, mis. meter)
  const tAvail = Date.now();
  const unitMatchedLocFiltered = effectiveUnit
    ? locFiltered.filter((i) => i.unit.toLowerCase() === effectiveUnit.toLowerCase())
    : locFiltered;
  const availability = check_availability(
    unitMatchedLocFiltered.length > 0 ? unitMatchedLocFiltered : locFiltered,
    effectiveQty,
  );
  pushStep(
    'Memeriksa ketersediaan dan jumlah',
    effectiveQty
      ? `Menjalankan check_availability(min ${formatWeight(effectiveQty, effectiveUnit || 'kg')}) — total tersedia ${formatWeight(availability.totalAvailableQuantity, effectiveUnit || 'kg')}.`
      : `Menjalankan check_availability() — ${availability.availableItems.length} barang masih tersedia.`,
    tAvail,
    'check_availability',
  );

  // Siapkan alternatif nyata bila hasil kosong atau jumlah tidak mencukupi
  let alternatives: AgentItemResult[] = [];
  let alternativesHeading = '';
  let altReason: 'other_city' | 'less_quantity' | 'same_category' | 'none' = 'none';

  const needsAlternatives =
    availability.availableItems.length === 0 ||
    (effectiveQty !== undefined && !availability.meetsQuantityTarget);

  if (needsAlternatives) {
    const tAlt = Date.now();
    const cache = await getRegionDirectoryCache().catch(() => null);
    const coordMap = new Map<string, { latitude: number | null; longitude: number | null }>();
    if (cache) {
      for (const p of cache.provinces) coordMap.set(p.id, { latitude: p.latitude, longitude: p.longitude });
      for (const r of cache.regencies) coordMap.set(r.id, { latitude: r.latitude, longitude: r.longitude });
    }
    const alt = find_alternatives({
      allItems: allRows,
      primaryMatches: availability.availableItems,
      requestedLocation: effectiveLocation,
      requestedGroup: effectiveGroup,
      synonymEntry: effectiveSynonym,
      minQuantity: effectiveQty,
      regionCoords: coordMap,
    });
    alternatives = alt.items;
    alternativesHeading = alt.heading;
    altReason = alt.reason;
    if (alternatives.length > 0) {
      pushStep(
        'Mencari pilihan alternatif',
        `Menjalankan find_alternatives() — ditemukan ${alternatives.length} pilihan alternatif.`,
        tAlt,
        'find_alternatives',
      );
    }
  }

  // Catat log aktivitas ringkas (non-blocking)
  await logInternalActivity({
    userId: params.user.id,
    sessionId,
    stepOrder: stepCounter,
    toolName: 'search_items',
    action: `Mencari ${effectiveKeyword || effectiveGroup || 'semua barang'} di ${formatLocationPhrase(effectiveLocation)}`,
    argsSummary: {
      keyword: effectiveKeyword || null,
      group: effectiveGroup || null,
      location: effectiveLocation || 'semua',
      minQuantity: effectiveQty || null,
    },
    resultSummary: {
      found: availability.availableItems.length,
      alternatives: alternatives.length,
    },
  });

  const shownItems =
    effectiveQty && availability.enoughSingleItems.length > 0
      ? availability.enoughSingleItems
      : availability.availableItems;

  nextState.lastItemIds = shownItems.map((i) => i.id);
  nextState.awaitingLocationFor = Boolean(!locExtracted.location && !nearbyRequested && !prevState.location && effectiveKeyword);
  saveState(params.user.id, nextState);

  // Susun balasan natural berbahasa Indonesia
  const itemPhrase = effectiveSynonym?.displayLabel || effectiveKeyword || (effectiveGroup === 'FOOD' ? 'makanan atau bahan organik' : effectiveGroup === 'SERVICE' ? 'layanan & jasa' : 'barang');
  const locPhrase = formatLocationPhrase(effectiveLocation);

  let reply = '';
  const distinctCities = Array.from(new Set(shownItems.map((i) => i.locationLabel)));

  if (intent === 'followup_filter') {
    const filterAdded = locExtracted.location
      ? `di ${formatLocationPhrase(locExtracted.location)}`
      : qtyExtracted.quantity
        ? `dengan jumlah minimal ${formatWeight(qtyExtracted.quantity, qtyExtracted.unit || effectiveUnit || 'kg')}`
        : 'dengan harga penawaran tersedia';

    if (shownItems.length > 0 && (!effectiveQty || availability.meetsQuantityTarget)) {
      reply = pickVariant(
        [
          `Baik, aku sesuaikan pencariannya untuk ${itemPhrase} ${filterAdded}. Ketemu ${shownItems.length} pilihan yang bisa kamu cek.`,
          `Oke, aku cari ${itemPhrase} ${filterAdded}. Ada ${shownItems.length} barang yang masih tersedia.`,
        ],
        text,
      );
    } else if (availability.availableItems.length > 0 && effectiveQty && !availability.meetsQuantityTarget) {
      reply = `Baik, aku tambahkan kebutuhan minimal ${formatWeight(effectiveQty, effectiveUnit || 'kg')}. Sepertinya belum ada ${itemPhrase} sebanyak itu di ${locPhrase}. Mau lihat pilihan yang jumlahnya lebih sedikit?`;
    } else {
      reply = `Sudah kuperbarui untuk ${itemPhrase} ${filterAdded}, tapi sepertinya belum ada yang pas di ${locPhrase}.${
        altReason === 'other_city' && alternatives.length > 0
          ? ` Ada pilihan serupa di ${alternativesHeading.replace('Pilihan serupa di ', '')} kalau mau lihat.`
          : ''
      }`;
    }
  } else if (shownItems.length === 0) {
    if (altReason === 'other_city' && alternatives.length > 0) {
      reply = `Sepertinya belum ada ${itemPhrase} di ${locPhrase} saat ini. Tapi ada beberapa pilihan serupa di ${alternativesHeading.replace('Pilihan serupa di ', '')} — mau sekalian dicek?`;
    } else if (alternatives.length > 0) {
      reply = `Aku sudah cek daftarnya, tapi belum ada ${itemPhrase} yang pas di ${locPhrase} sekarang. Ini beberapa pilihan lain yang masih tersedia.`;
    } else {
      reply = `Sepertinya belum ada ${itemPhrase} yang cocok di ${locPhrase} saat ini. Coba ganti kata kunci atau perluas pencarian ke seluruh Indonesia, ya.`;
    }
  } else if (effectiveQty && !availability.meetsQuantityTarget) {
    reply = pickVariant(
      [
        `Sepertinya belum ada ${itemPhrase} sebanyak ${formatWeight(effectiveQty, effectiveUnit || 'kg')} di ${locPhrase}. Mau lihat pilihan yang jumlahnya lebih sedikit?`,
        `Aku baru menemukan total ${formatWeight(availability.totalAvailableQuantity, effectiveUnit || 'kg')} ${itemPhrase} di ${locPhrase}, masih di bawah kebutuhanmu. Kamu bisa lihat pilihan yang tersedia di bawah.`,
      ],
      text,
    );
  } else if (effectiveQty && availability.enoughSingleItems.length === 0 && availability.meetsQuantityTarget) {
    reply = `Tidak ada satu pemilik yang punya ${formatWeight(effectiveQty, effectiveUnit || 'kg')} sekaligus, tapi kalau digabung dari ${availability.availableItems.length} pilihan ini totalnya jadi ${formatWeight(availability.totalAvailableQuantity, effectiveUnit || 'kg')}.`;
  } else {
    const citySummary =
      distinctCities.length > 1
        ? `Tersebar di ${distinctCities.slice(0, 3).join(', ')}${distinctCities.length > 3 ? ` (+${distinctCities.length - 3} wilayah lain)` : ''}.`
        : distinctCities.length === 1
          ? `Lokasinya ada di ${distinctCities[0]}.`
          : '';
    reply = pickVariant(
      [
        `Oke, aku carikan ${itemPhrase} yang tersedia, ya. Ada ${shownItems.length} pilihan yang bisa kamu lihat. ${citySummary}`.trim(),
        `Ada beberapa ${itemPhrase} yang bisa kamu lihat di daftar ini. ${citySummary}`.trim(),
        `Ketemu ${shownItems.length} pilihan ${itemPhrase} yang masih tersedia. ${citySummary}`.trim(),
      ],
      text,
    );
  }

  if (!effectiveLocation && effectiveKeyword && shownItems.length > 0 && distinctCities.length > 1) {
    reply += ' Kamu bisa sebutkan nama kota atau provinsi di Indonesia jika ingin menyaring lebih spesifik.';
  }

  const followUps: string[] = [];
  if (!effectiveLocation || effectiveLocation === 'semua') {
    followUps.push('Jakarta', 'Surabaya', 'Bandung');
  } else {
    followUps.push('Seluruh Indonesia');
  }
  if (!effectiveQty && effectiveKeyword) {
    followUps.push(`Minimal 5 ${effectiveSynonym?.group === 'SERVICE' ? 'slot' : 'kg'}`);
  }
  if (effectiveKeyword && REUSE_RULES[effectiveKeyword]) {
    followUps.push(`Bagaimana cara memanfaatkan ${effectiveSynonym?.displayLabel || effectiveKeyword}?`);
  }
  if (shownItems.length === 0 || (effectiveQty && !availability.meetsQuantityTarget)) {
    const targetSugLoc =
      effectiveLocation && !['semua', 'indonesia', 'all_indonesia'].includes(effectiveLocation)
        ? formatLocationLabel(effectiveLocation)
        : formatLocationLabel(params.user.regencyId || params.user.location || 'Indonesia');
    followUps.push(
      `Buat permintaan ${effectiveKeyword || 'barang'} ${effectiveQty || 5} ${effectiveUnit || 'kg'} di ${targetSugLoc}`,
    );
  }

  // Tambahkan opsi konfirmasi HITL (menunggu persetujuan pengguna, TIDAK dieksekusi otomatis)
  // saat stok belum cukup atau saat gabungan lintas pemilik memenuhi target.
  let pendingConfirmation: AgentPendingConfirmation | null = null;
  const isMultiOwnerMatch =
    Boolean(effectiveQty) &&
    availability.enoughSingleItems.length === 0 &&
    availability.meetsQuantityTarget &&
    availability.availableItems.length >= 2;
  const resolvedConfirmLocation =
    effectiveLocation && effectiveLocation !== 'semua'
      ? effectiveLocation
      : params.user.regencyId || params.user.location || '64.72';

  if (
    effectiveKeyword &&
    effectiveQty &&
    resolvedConfirmLocation &&
    resolvedConfirmLocation !== 'semua' &&
    (!availability.meetsQuantityTarget || isMultiOwnerMatch)
  ) {
    const ownerSummary = isMultiOwnerMatch
      ? `Gabungan ${availability.availableItems.length} stok (${formatWeight(availability.totalAvailableQuantity, effectiveUnit || 'kg')}): ` +
        availability.availableItems
          .map((i) => `${i.ownerName} (${formatWeight(i.quantity, i.unit)})`)
          .join(' + ')
      : '';
    const ownerPlans = isMultiOwnerMatch
      ? availability.availableItems.map((i) => ({
          materialId: i.id,
          materialName: i.name,
          ownerName: i.ownerOrg || i.ownerName,
          quantity: i.quantity,
          unit: i.unit,
          location: formatLocationLabel(i.location || resolvedConfirmLocation),
        }))
      : undefined;
    pendingConfirmation = {
      actionId: `req-suggest-${crypto.randomUUID()}`,
      actionType: 'create_request',
      title: isMultiOwnerMatch
        ? 'Usulan gabungan stok dari beberapa pemilik'
        : 'Usulan simpan sebagai permintaan kebutuhan',
      summary: isMultiOwnerMatch
        ? `${ownerSummary}. Usulan catat kebutuhan ${itemPhrase} (${formatWeight(effectiveQty, effectiveUnit || 'kg')}) di ${formatLocationLabel(resolvedConfirmLocation)}. Belum ada data yang diubah sebelum kamu menekan Setuju.`
        : `Usulan catat kebutuhan ${itemPhrase} (${formatWeight(effectiveQty, effectiveUnit || 'kg')}) di ${formatLocationLabel(resolvedConfirmLocation)}. Belum ada data yang diubah sebelum kamu menekan Setuju.`,
      ownerName: isMultiOwnerMatch
        ? `${availability.availableItems.length} pemilik`
        : params.user.name,
      owners: ownerPlans,
      requiredMaterial: `Kebutuhan ${itemPhrase}`,
      category: effectiveSynonym?.categoryHint || 'Tekstil',
      materialType: effectiveSynonym?.materialTypeHint || 'Belum Diketahui',
      quantity: effectiveQty,
      unit: effectiveUnit || 'kg',
      location: resolvedConfirmLocation,
      notes: isMultiOwnerMatch
        ? `Rencana gabungan lintas pemilik (menunggu persetujuan sebelum disimpan): ${ownerSummary}.`
        : 'Usulan permintaan lewat SECOND LIFE Agent (belum disimpan sampai disetujui).',
    };
    nextState.pendingConfirmation = pendingConfirmation;
  }

  return {
    sessionId,
    intent,
    reply,
    state: nextState,
    executedSteps: steps,
    items: shownItems.slice(0, 6),
    alternatives,
    alternativesHeading: alternativesHeading || undefined,
    recommendations: [],
    requestStatuses: [],
    pendingConfirmation,
    followUpSuggestions: Array.from(new Set(followUps)).slice(0, 4),
  };
}
