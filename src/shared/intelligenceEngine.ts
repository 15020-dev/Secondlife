import { haversineDistanceKm } from './locationUtils.ts';

export type DistanceBasis = 'exact_coords' | 'admin_center' | 'unavailable';

export interface SmartDistanceInfo {
  distanceKm: number | null;
  basis: DistanceBasis;
  label: string;
  disclaimer: string;
}

export function buildSmartDistanceInfo(params: {
  originLat?: number | null;
  originLng?: number | null;
  targetLat?: number | null;
  targetLng?: number | null;
  basis?: DistanceBasis;
}): SmartDistanceInfo {
  const { originLat, originLng, targetLat, targetLng } = params;
  const hasOrigin =
    typeof originLat === 'number' &&
    Number.isFinite(originLat) &&
    typeof originLng === 'number' &&
    Number.isFinite(originLng);
  const hasTarget =
    typeof targetLat === 'number' &&
    Number.isFinite(targetLat) &&
    typeof targetLng === 'number' &&
    Number.isFinite(targetLng);

  if (!hasOrigin || !hasTarget) {
    return {
      distanceKm: null,
      basis: 'unavailable',
      label: 'Jarak belum tersedia',
      disclaimer: 'Koordinat lokasi belum lengkap; jarak tidak dihitung atau diperkirakan.',
    };
  }

  const km = haversineDistanceKm(originLat!, originLng!, targetLat!, targetLng!);
  const formatted = km < 1 ? `${Math.round(km * 1000)} m` : `${km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`;
  const effectiveBasis: DistanceBasis = params.basis ?? 'admin_center';

  if (effectiveBasis === 'exact_coords') {
    return {
      distanceKm: km,
      basis: 'exact_coords',
      label: `~${formatted} (garis lurus)`,
      disclaimer: 'Estimasi jarak garis lurus (Haversine) berdasarkan koordinat yang tersedia, bukan jarak tempuh jalan.',
    };
  }

  return {
    distanceKm: km,
    basis: 'admin_center',
    label: `~${formatted} (pusat wilayah)`,
    disclaimer: 'Estimasi berdasarkan titik pusat kota/kabupaten administratif, bukan jarak alamat atau jalur jalan.',
  };
}

export interface AlternativeCandidate {
  id: number;
  ownerId: number;
  ownerName: string;
  ownerOrg: string;
  name: string;
  category: string;
  materialType: string;
  listingGroup: string;
  color: string;
  condition: string;
  quantity: number;
  unit: string;
  location: string;
  provinceId: string | null;
  regencyId: string | null;
  imageUrl: string;
  isFree: boolean;
  priceAmount: number | null;
  availabilityStatus: string;
}

export interface SmartAlternativeQuery {
  excludeId?: number;
  listingGroup?: string;
  category?: string;
  materialType?: string;
  color?: string;
  condition?: string;
  requiredQuantity?: number;
  unit?: string;
  provinceId?: string | null;
  regencyId?: string | null;
}

export interface SmartAlternativeMatch {
  item: AlternativeCandidate;
  relevanceScore: number;
  sameFamily: boolean;
  stockSufficient: boolean;
  reasons: string[];
  differences: string[];
}

const TEXTILE_FAMILIES: Array<string[]> = [
  ['katun', 'cotton', 'combed', 'linen', 'canvas', 'kanvas', 'drill', 'twill'],
  ['denim', 'jeans', 'chambray', 'kanvas'],
  ['batik', 'tenun', 'songket', 'ikat', 'sarung'],
  ['poliester', 'polyester', 'spandex', 'rayon', 'viscose', 'sintetis'],
  ['perca', 'sisa potong', 'scrap', 'campuran', 'kain'],
];

const COLOR_GROUPS: Array<string[]> = [
  ['putih', 'white', 'ivory', 'krem', 'cream', 'broken white', 'off white', 'beige'],
  ['hitam', 'black', 'charcoal', 'abu tua', 'slate'],
  ['abu', 'grey', 'gray', 'silver'],
  ['biru', 'blue', 'navy', 'indigo', 'denim', 'teal', 'toska', 'aqua'],
  ['hijau', 'green', 'sage', 'mint', 'olive', 'emerald'],
  ['merah', 'red', 'maroon', 'pink', 'rose', 'salmon', 'peach'],
  ['coklat', 'brown', 'tan', 'khaki', 'milo', 'terracotta', 'cokelat'],
  ['kuning', 'yellow', 'mustard', 'gold', 'emas'],
];

function norm(v: string | null | undefined): string {
  return (v || '').trim().toLowerCase();
}

function sameTextileFamily(a: string, b: string): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  return TEXTILE_FAMILIES.some(
    (fam) => fam.some((k) => na.includes(k)) && fam.some((k) => nb.includes(k)),
  );
}

function similarColor(a: string, b: string): 'exact' | 'similar' | 'different' | 'unknown' {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb || na.includes('belum') || nb.includes('belum')) return 'unknown';
  if (na === nb || na.includes(nb) || nb.includes(na)) return 'exact';
  const grouped = COLOR_GROUPS.some(
    (g) => g.some((k) => na.includes(k)) && g.some((k) => nb.includes(k)),
  );
  return grouped ? 'similar' : 'different';
}

function conditionRank(c: string): number {
  const nc = norm(c);
  if (!nc || nc.includes('belum')) return 0;
  if (nc.includes('baru') || nc.includes('sangat baik') || nc.includes('segar')) return 4;
  if (nc.includes('baik') || nc.includes('layak')) return 3;
  if (nc.includes('cukup')) return 2;
  return 1;
}

export function findSmartAlternatives(
  query: SmartAlternativeQuery,
  candidates: AlternativeCandidate[],
  limit = 6,
): SmartAlternativeMatch[] {
  const targetGroup = norm(query.listingGroup).toUpperCase();
  const targetType = norm(query.materialType);
  const targetCat = norm(query.category);
  const targetColor = norm(query.color);
  const targetCondRank = conditionRank(query.condition || '');
  const reqQty = typeof query.requiredQuantity === 'number' && query.requiredQuantity > 0
    ? query.requiredQuantity
    : 0;

  const scored: SmartAlternativeMatch[] = [];

  for (const item of candidates) {
    if (query.excludeId && item.id === query.excludeId) continue;
    if (item.availabilityStatus !== 'available' || item.quantity <= 0) continue;

    // Jangan pernah menyamakan kategori yang berbeda secara sembarangan (misal Organic vs Textile)
    const itemGroup = norm(item.listingGroup).toUpperCase();
    if (targetGroup && itemGroup && targetGroup !== itemGroup) continue;

    const reasons: string[] = [];
    const differences: string[] = [];
    let score = 0;

    const itemType = norm(item.materialType || item.name);
    const itemCat = norm(item.category);
    const isExactType = Boolean(targetType && (itemType === targetType || itemType.includes(targetType) || targetType.includes(itemType)));
    const isFamilyMatch = Boolean(targetType && sameTextileFamily(targetType, `${itemType} ${item.name}`));
    const isCategoryMatch = Boolean(targetCat && (itemCat === targetCat || itemCat.includes(targetCat) || targetCat.includes(itemCat)));

    if (isExactType) {
      score += 42;
      reasons.push(`Jenis material sama (${item.materialType}).`);
    } else if (isFamilyMatch) {
      score += 30;
      reasons.push(`Berada dalam keluarga fungsi material yang serupa (${item.materialType || item.category}).`);
      differences.push(`Jenis berbeda: mencari ${query.materialType}, tersedia ${item.materialType}.`);
    } else if (isCategoryMatch) {
      score += 20;
      reasons.push(`Kategori serupa (${item.category}) untuk fungsi produksi berdekatan.`);
      if (query.materialType) {
        differences.push(`Jenis material berbeda (${item.materialType || 'Belum ditentukan'}).`);
      }
    } else if (targetGroup && itemGroup === targetGroup) {
      // Hanya sertakan jika tidak ada filter spesifik atau sangat minim
      if (targetType || targetCat) continue;
      score += 12;
      reasons.push(`Tersedia pada kategori utama yang sama.`);
    } else {
      continue;
    }

    // Evaluasi warna (hanya jika bukan SERVICE/FOOD tanpa konteks warna)
    if (targetColor && itemGroup !== 'SERVICE') {
      const colMatch = similarColor(targetColor, item.color);
      if (colMatch === 'exact') {
        score += 18;
        reasons.push(`Warna sesuai (${item.color}).`);
      } else if (colMatch === 'similar') {
        score += 12;
        reasons.push(`Nuansa warna berdekatan (${item.color}).`);
        differences.push(`Warna sedikit berbeda dari permintaan (${query.color}).`);
      } else if (colMatch === 'different') {
        differences.push(`Warna berbeda: tersedia ${item.color}.`);
      } else {
        differences.push('Data warna belum lengkap pada listing.');
      }
    }

    // Evaluasi kondisi
    const itemCondRank = conditionRank(item.condition);
    if (targetCondRank > 0 && itemCondRank > 0) {
      if (itemCondRank >= targetCondRank) {
        score += 15;
        reasons.push(`Kondisi memenuhi kebutuhan (${item.condition}).`);
      } else {
        score += 6;
        differences.push(`Kondisi di bawah target (${item.condition}).`);
      }
    } else if (itemCondRank >= 3) {
      score += 10;
      reasons.push(`Kondisi baik dan siap dimanfaatkan (${item.condition}).`);
    }

    // Evaluasi jumlah stok
    const stockSufficient = reqQty > 0 ? item.quantity >= reqQty : item.quantity > 0;
    if (reqQty > 0) {
      const ratio = Math.min(item.quantity / reqQty, 1);
      score += Math.round(ratio * 15);
      if (stockSufficient) {
        reasons.push(`Stok mencukupi (${item.quantity} ${item.unit}).`);
      } else {
        differences.push(
          `Stok tersedia ${item.quantity} ${item.unit} dari kebutuhan ${reqQty} ${query.unit || item.unit}.`,
        );
      }
    } else {
      score += 10;
      reasons.push(`Tersedia ${item.quantity} ${item.unit}.`);
    }

    // Lokasi
    if (query.regencyId && item.regencyId === query.regencyId) {
      score += 10;
      reasons.push('Berada di kota/kabupaten yang sama.');
    } else if (query.provinceId && item.provinceId === query.provinceId) {
      score += 6;
      reasons.push('Berada di provinsi yang sama.');
    }

    if (score >= 30) {
      scored.push({
        item,
        relevanceScore: Math.min(100, score),
        sameFamily: isExactType || isFamilyMatch,
        stockSufficient,
        reasons,
        differences,
      });
    }
  }

  return scored
    .sort((a, b) => b.relevanceScore - a.relevanceScore || b.item.quantity - a.item.quantity)
    .slice(0, limit);
}

export interface ImpactEstimateInput {
  materialGroup: 'ITEMS' | 'FOOD' | 'SERVICE';
  materialType?: string;
  quantity: number;
  unit: string;
}

export interface ImpactEstimateResult {
  isEstimate: true;
  estimatedWeightKg: number | null;
  conversionNote: string;
  potentialWasteDivertedKg: number | null;
  resourceReuseSummary: string;
  assumptions: string[];
  disclaimer: string;
}

const METER_TO_KG_FACTOR: Record<string, { factor: number; note: string }> = {
  denim: { factor: 0.42, note: 'Asumsi rata-rata denim sedang ~420 g/m (estimasi konservatif).' },
  kanvas: { factor: 0.36, note: 'Asumsi rata-rata kanvas ~360 g/m (estimasi konservatif).' },
  canvas: { factor: 0.36, note: 'Asumsi rata-rata kanvas ~360 g/m (estimasi konservatif).' },
  linen: { factor: 0.2, note: 'Asumsi rata-rata linen ~200 g/m (estimasi konservatif).' },
  katun: { factor: 0.18, note: 'Asumsi rata-rata kain katun ~180 g/m (estimasi konservatif).' },
  batik: { factor: 0.17, note: 'Asumsi rata-rata kain batik ~170 g/m (estimasi konservatif).' },
  tenun: { factor: 0.26, note: 'Asumsi rata-rata kain tenun ~260 g/m (estimasi konservatif).' },
};

export function estimateMaterialImpact(input: ImpactEstimateInput): ImpactEstimateResult {
  const qty = Number.isFinite(input.quantity) && input.quantity > 0 ? input.quantity : 0;
  const unitLower = norm(input.unit);
  const typeLower = norm(input.materialType);

  if (input.materialGroup === 'SERVICE') {
    return {
      isEstimate: true,
      estimatedWeightKg: null,
      conversionNote: 'Layanan/jasa tidak dihitung dalam berat material (kg).',
      potentialWasteDivertedKg: null,
      resourceReuseSummary:
        'Pemanfaatan jasa perbaikan atau upcycling membantu memperpanjang usia pakai barang yang sudah ada.',
      assumptions: [
        'Dampak fisik bergantung pada jumlah dan berat barang yang diperbaiki atau diolah oleh penyedia jasa.',
      ],
      disclaimer:
        'Ini merupakan penjelasan potensi kualitatif, bukan pengukuran dampak lingkungan aktual.',
    };
  }

  let estimatedKg: number | null = null;
  let conversionNote = '';
  const assumptions: string[] = [];

  if (unitLower === 'kg' || unitLower === 'kilogram') {
    estimatedKg = Math.round(qty * 100) / 100;
    conversionNote = 'Menggunakan berat langsung sesuai satuan input (kg).';
  } else if (unitLower === 'gram' || unitLower === 'gr' || unitLower === 'g') {
    estimatedKg = Math.round((qty / 1000) * 100) / 100;
    conversionNote = 'Konversi langsung dari gram ke kilogram (÷ 1.000).';
  } else if (unitLower === 'ton') {
    estimatedKg = Math.round(qty * 1000 * 100) / 100;
    conversionNote = 'Konversi langsung dari ton ke kilogram (× 1.000).';
  } else if (unitLower === 'meter' || unitLower === 'm') {
    const matchedKey = Object.keys(METER_TO_KG_FACTOR).find((k) => typeLower.includes(k));
    const entry = matchedKey
      ? METER_TO_KG_FACTOR[matchedKey]
      : { factor: 0.2, note: 'Asumsi umum kain tekstil ~200 g/m karena jenis spesifik belum diketahui.' };
    estimatedKg = Math.round(qty * entry.factor * 100) / 100;
    conversionNote = entry.note;
    assumptions.push(entry.note);
  } else {
    conversionNote = `Satuan "${input.unit || 'unit'}" belum memiliki faktor konversi berat yang akurat sehingga estimasi massa (kg) tidak dikarang.`;
    assumptions.push('Untuk perhitungan massa yang lebih akurat, gunakan satuan kg, gram, atau meter (khusus kain).');
  }

  if (estimatedKg !== null) {
    assumptions.push(
      'Asumsi tingkat pemanfaatan efektif diasumsikan 85%–100% tergantung proses sortir/potong ulang.',
    );
  }

  const conservativeDiverted =
    estimatedKg !== null ? Math.round(estimatedKg * 0.85 * 100) / 100 : null;

  return {
    isEstimate: true,
    estimatedWeightKg: estimatedKg,
    conversionNote,
    potentialWasteDivertedKg: conservativeDiverted,
    resourceReuseSummary:
      estimatedKg !== null
        ? `Jika seluruh ${qty.toLocaleString('id-ID')} ${input.unit} dimanfaatkan kembali, potensi pengurangan material terbuang berada pada kisaran konservatif ${conservativeDiverted?.toLocaleString('id-ID')}–${estimatedKg.toLocaleString('id-ID')} kg.`
        : `Potensi pemanfaatan kembali mencakup ${qty.toLocaleString('id-ID')} ${input.unit} material untuk memperpanjang siklus pakai di ekosistem lokal.`,
    assumptions,
    disclaimer:
      'Angka ini adalah ESTIMASI POTENSI berbasis asumsi transparan, bukan dampak lingkungan aktual yang telah diaudit atau terukur.',
  };
}
