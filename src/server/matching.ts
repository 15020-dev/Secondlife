export interface MaterialCandidate {
  id: number;
  ownerId: number;
  ownerName: string;
  ownerOrg: string;
  name: string;
  category: string;
  materialType: string;
  quantity: number;
  unit: string;
  color: string;
  condition: string;
  cleanliness: string;
  qualityGrade: string;
  location: string;
  availabilityStatus: string;
  verificationStatus: string;
  imageUrl?: string;
}

export interface RequirementTarget {
  id: number;
  requiredMaterial: string;
  category: string;
  materialType: string;
  requiredQuantity: number;
  unit: string;
  preferredColor: string;
  requiredCondition: string;
  minimumQuality: string;
  locationPreference: string;
  additionalRequirements?: string;
}

export interface CompatibilityResult {
  materialId: number;
  materialName: string;
  ownerId: number;
  ownerName: string;
  ownerOrg: string;
  quantity: number;
  unit: string;
  location: string;
  compatibilityScore: number;
  isCompatible: boolean;
  status: 'compatible' | 'warning' | 'incompatible';
  scoreBreakdown: {
    kategori: number;
    jenisKain: number;
    kondisi: number;
    kebersihan: number;
    kualitas: number;
    lokasi: number;
    kuantitas: number;
  };
  matchingReason: string;
  potentialIssues: string[];
}

export interface AggregationOption {
  label: string;
  selectedItems: Array<{
    materialId: number;
    materialName: string;
    ownerId: number;
    ownerName: string;
    ownerOrg: string;
    availableQuantity: number;
    allocatedQuantity: number;
    unit: string;
    compatibilityScore: number;
    location: string;
    materialType: string;
    condition: string;
    cleanliness: string;
    qualityGrade: string;
  }>;
  totalAvailableQuantity: number;
  totalAllocatedQuantity: number;
  targetQuantity: number;
  surplusQuantity: number;
  shortfallQuantity: number;
  meetsTarget: boolean;
  averageCompatibilityScore: number;
  explanation: string;
  potentialIssues: string[];
}

const CONDITION_RANK: Record<string, number> = {
  'Sangat Baik': 4,
  'Baik': 3,
  'Cukup': 2,
  'Perlu Pemilahan': 1,
};

const CLEANLINESS_RANK: Record<string, number> = {
  'Bersih & Siap Pakai': 3,
  'Cukup Bersih': 2,
  'Perlu Dicuci': 1,
};

const QUALITY_RANK: Record<string, number> = {
  A: 3,
  B: 2,
  C: 1,
};

function normalize(val: string): string {
  return (val || '').trim().toLowerCase();
}

function areFiberTypesCompatible(reqType: string, matType: string): { score: number; compatible: boolean; note: string } {
  const r = normalize(reqType);
  const m = normalize(matType);

  if (!r || r === 'bebas' || r === 'belum diketahui' || r === m) {
    return { score: 25, compatible: true, note: `Jenis kain sesuai (${matType}).` };
  }

  const cottonFamily = ['katun', 'campuran katun', 'kain batik sisa'];
  if (cottonFamily.includes(r) && cottonFamily.includes(m)) {
    return { score: 22, compatible: true, note: `Jenis kain serumpun dan kompatibel (${matType} cocok untuk kebutuhan ${reqType}).` };
  }

  if ((r.includes('katun') && m === 'linen') || (r === 'linen' && m.includes('katun'))) {
    return { score: 17, compatible: true, note: `Kombinasi serat alami ${matType} masih kompatibel terbatas dengan ${reqType}.` };
  }

  if ((r === 'denim' && m === 'kanvas') || (r === 'kanvas' && m === 'denim')) {
    return { score: 20, compatible: true, note: `Ketebalan ${matType} sebanding dengan ${reqType}.` };
  }

  return { score: 0, compatible: false, note: `Jenis kain tidak kompatibel (${matType} berbeda karakteristik dari ${reqType}).` };
}

function scoreCategory(reqCat: string, matCat: string): { score: number; note?: string } {
  const r = normalize(reqCat);
  const m = normalize(matCat);
  if (!r || r === 'semua' || r === 'bebas' || r === m) {
    return { score: 20 };
  }
  const remnantFamily = ['kain perca', 'kain sisa potong', 'kain batik sisa', 'linen & tenun'];
  if (remnantFamily.includes(r) && remnantFamily.includes(m)) {
    return { score: 16, note: `Kategori serupa (${matCat} terhadap ${reqCat}).` };
  }
  return { score: 5, note: `Kategori berbeda (${matCat} vs ${reqCat}).` };
}

function scoreLocation(reqLoc: string, matLoc: string): { score: number; note?: string } {
  const r = normalize(reqLoc);
  const m = normalize(matLoc);
  if (!r || r === 'bebas' || r === 'semua' || r === 'semua lokasi') {
    return { score: 10 };
  }
  const reqCity = r.includes('balikpapan') ? 'balikpapan' : r.includes('samarinda') ? 'samarinda' : r;
  const matCity = m.includes('balikpapan') ? 'balikpapan' : m.includes('samarinda') ? 'samarinda' : m;
  if (reqCity === matCity) {
    return { score: 10 };
  }
  if (
    (reqCity === 'samarinda' && matCity === 'balikpapan') ||
    (reqCity === 'balikpapan' && matCity === 'samarinda')
  ) {
    return {
      score: 6,
      note: 'Berada di kota layanan sebelah (Samarinda ↔ Balikpapan) — pertimbangkan waktu & ongkos pengantaran.',
    };
  }
  return { score: 0, note: 'Di luar wilayah layanan Samarinda dan Balikpapan.' };
}

export function evaluateCompatibility(
  requirement: RequirementTarget,
  material: MaterialCandidate,
): CompatibilityResult {
  const issues: string[] = [];
  const reasons: string[] = [];
  let hardFail = false;

  if (material.availabilityStatus !== 'available' && material.availabilityStatus !== 'matched') {
    hardFail = true;
    issues.push(`Status material saat ini tidak tersedia (${material.availabilityStatus}).`);
  }

  const catRes = scoreCategory(requirement.category, material.category);
  if (catRes.note) issues.push(catRes.note);
  else reasons.push(`Kategori cocok (${material.category})`);

  const fiberRes = areFiberTypesCompatible(requirement.materialType, material.materialType);
  if (!fiberRes.compatible) {
    hardFail = true;
    issues.push(fiberRes.note);
  } else {
    reasons.push(fiberRes.note);
  }

  const reqCondRank = CONDITION_RANK[requirement.requiredCondition] ?? 2;
  const matCondRank = CONDITION_RANK[material.condition] ?? 2;
  let condScore = 15;
  if (matCondRank >= reqCondRank) {
    condScore = 15;
    reasons.push(`Kondisi memenuhi standar (${material.condition})`);
  } else if (matCondRank === reqCondRank - 1) {
    condScore = 8;
    issues.push(`Kondisi sedikit di bawah permintaan (${material.condition} vs ${requirement.requiredCondition}).`);
  } else {
    condScore = 0;
    hardFail = true;
    issues.push(`Kondisi fisik tidak memenuhi syarat (${material.condition}).`);
  }

  const reqCleanNeeded = normalize(requirement.requiredMaterial + ' ' + (requirement.additionalRequirements || '')).includes('bersih') ? 2 : 1;
  const matCleanRank = CLEANLINESS_RANK[material.cleanliness] ?? 2;
  let cleanScore = 15;
  if (matCleanRank === 3) {
    cleanScore = 15;
    reasons.push('Material bersih dan siap digunakan');
  } else if (matCleanRank === 2) {
    cleanScore = 11;
    if (reqCleanNeeded >= 2) {
      issues.push('Kebersihan cukup, namun disarankan inspeksi cepat sebelum produksi.');
    }
  } else {
    cleanScore = 0;
    hardFail = true;
    issues.push('Material perlu dicuci terlebih dahulu sehingga tidak dapat digabung dengan stok bersih siap pakai.');
  }

  const reqQualRank = QUALITY_RANK[requirement.minimumQuality] ?? 2;
  const matQualRank = QUALITY_RANK[material.qualityGrade] ?? 2;
  let qualScore = 10;
  if (matQualRank >= reqQualRank) {
    qualScore = 10;
  } else if (matQualRank === reqQualRank - 1) {
    qualScore = 4;
    issues.push(`Kelas kualitas (${material.qualityGrade}) di bawah batas minimum (${requirement.minimumQuality}).`);
  } else {
    qualScore = 0;
    hardFail = true;
    issues.push(`Kelas kualitas terlalu rendah (${material.qualityGrade} vs ${requirement.minimumQuality}).`);
  }

  const locRes = scoreLocation(requirement.locationPreference, material.location);
  if (locRes.note) issues.push(locRes.note);
  else reasons.push(`Lokasi sesuai (${material.location})`);

  const ratio = requirement.requiredQuantity > 0 ? Math.min(1, material.quantity / requirement.requiredQuantity) : 1;
  const qtyScore = Math.max(1, Math.round(ratio * 5));

  if (material.verificationStatus !== 'Terverifikasi') {
    issues.push('Profil material belum dikonfirmasi penuh oleh pemilik — mohon verifikasi fisik sebelum pengiriman.');
  }

  const totalScore = Math.round(catRes.score + fiberRes.score + condScore + cleanScore + qualScore + locRes.score + qtyScore);
  const isCompatible = !hardFail && totalScore >= 60;
  const status: CompatibilityResult['status'] = hardFail || totalScore < 60
    ? 'incompatible'
    : totalScore >= 80 && issues.length <= 1
      ? 'compatible'
      : 'warning';

  return {
    materialId: material.id,
    materialName: material.name,
    ownerId: material.ownerId,
    ownerName: material.ownerName,
    ownerOrg: material.ownerOrg,
    quantity: Number(material.quantity),
    unit: material.unit,
    location: material.location,
    compatibilityScore: totalScore,
    isCompatible,
    status,
    scoreBreakdown: {
      kategori: catRes.score,
      jenisKain: fiberRes.score,
      kondisi: condScore,
      kebersihan: cleanScore,
      kualitas: qualScore,
      lokasi: locRes.score,
      kuantitas: qtyScore,
    },
    matchingReason: reasons.slice(0, 3).join('; ') || 'Material dievaluasi berdasarkan bobot kompatibilitas sistem.',
    potentialIssues: issues,
  };
}

export function calculateMicroAggregation(
  requirement: RequirementTarget,
  candidates: MaterialCandidate[],
): {
  compatibleResults: CompatibilityResult[];
  rejectedResults: CompatibilityResult[];
  options: AggregationOption[];
} {
  const evaluated = candidates.map((m) => ({
    material: m,
    result: evaluateCompatibility(requirement, m),
  }));

  const compatiblePool = evaluated
    .filter((entry) => entry.result.isCompatible)
    .sort((a, b) => {
      if (b.result.compatibilityScore !== a.result.compatibilityScore) {
        return b.result.compatibilityScore - a.result.compatibilityScore;
      }
      return b.material.quantity - a.material.quantity;
    });

  const rejectedPool = evaluated.filter((entry) => !entry.result.isCompatible);
  const options: AggregationOption[] = [];

  if (compatiblePool.length === 0) {
    return {
      compatibleResults: [],
      rejectedResults: rejectedPool.map((e) => e.result),
      options: [],
    };
  }

  // Build Option 1: Prioritas skor kompatibilitas tertinggi
  const buildOption = (
    pool: typeof compatiblePool,
    label: string,
  ): AggregationOption => {
    const selected: AggregationOption['selectedItems'] = [];
    let runningTotal = 0;
    const issuesSet = new Set<string>();

    for (const item of pool) {
      if (runningTotal >= requirement.requiredQuantity) break;
      const availableQty = Number(item.material.quantity);
      selected.push({
        materialId: item.material.id,
        materialName: item.material.name,
        ownerId: item.material.ownerId,
        ownerName: item.material.ownerName,
        ownerOrg: item.material.ownerOrg,
        availableQuantity: availableQty,
        allocatedQuantity: availableQty,
        unit: item.material.unit,
        compatibilityScore: item.result.compatibilityScore,
        location: item.material.location,
        materialType: item.material.materialType,
        condition: item.material.condition,
        cleanliness: item.material.cleanliness,
        qualityGrade: item.material.qualityGrade,
      });
      runningTotal += availableQty;
      for (const iss of item.result.potentialIssues) {
        if (!iss.includes('belum dikonfirmasi')) issuesSet.add(iss);
      }
    }

    const meetsTarget = runningTotal >= requirement.requiredQuantity;
    const surplus = meetsTarget ? Number((runningTotal - requirement.requiredQuantity).toFixed(2)) : 0;
    const shortfall = meetsTarget ? 0 : Number((requirement.requiredQuantity - runningTotal).toFixed(2));
    const avgScore = selected.length > 0
      ? Math.round(selected.reduce((s, i) => s + i.compatibilityScore, 0) / selected.length)
      : 0;

    if (selected.length > 1) {
      issuesSet.add('Penggabungan melibatkan lebih dari satu pemilik; setiap pemilik wajib memberi persetujuan sebelum alokasi.');
    }
    if (shortfall > 0) {
      issuesSet.add(`Stok kompatibel masih kurang ${shortfall} ${requirement.unit} dari target ${requirement.requiredQuantity} ${requirement.unit}.`);
    }

    const ownerList = selected.map((s) => `${s.ownerOrg || s.ownerName} (${s.availableQuantity} ${s.unit})`).join(', ');
    const explanation = meetsTarget
      ? `Menggabungkan ${selected.length} sumber kompatibel: ${ownerList}. Total tersedia ${runningTotal} ${requirement.unit} untuk kebutuhan ${requirement.requiredQuantity} ${requirement.unit}${surplus > 0 ? ` (kelebihan ${surplus} ${requirement.unit} sebagai cadangan)` : ''}.`
      : `Hanya ditemukan ${runningTotal} ${requirement.unit} material kompatibel dari ${ownerList}; masih kurang ${shortfall} ${requirement.unit}. Material tidak kompatibel tetap ditolak oleh sistem.`;

    return {
      label,
      selectedItems: selected,
      totalAvailableQuantity: Number(runningTotal.toFixed(2)),
      totalAllocatedQuantity: Number(runningTotal.toFixed(2)),
      targetQuantity: Number(requirement.requiredQuantity),
      surplusQuantity: surplus,
      shortfallQuantity: shortfall,
      meetsTarget,
      averageCompatibilityScore: avgScore,
      explanation,
      potentialIssues: Array.from(issuesSet),
    };
  };

  options.push(buildOption(compatiblePool, 'Rekomendasi Utama (Kompatibilitas Tertinggi)'));

  // Build Option 2: Minimalisasi jumlah sumber (stok terbesar lebih dulu) jika urutan berbeda
  const byQtyPool = [...compatiblePool].sort((a, b) => b.material.quantity - a.material.quantity);
  const alt = buildOption(byQtyPool, 'Alternatif (Jumlah Sumber Paling Ringkas)');
  const primaryIds = options[0].selectedItems.map((i) => i.materialId).join(',');
  const altIds = alt.selectedItems.map((i) => i.materialId).join(',');
  if (altIds !== primaryIds) {
    options.push(alt);
  }

  return {
    compatibleResults: compatiblePool.map((e) => e.result),
    rejectedResults: rejectedPool.map((e) => e.result),
    options,
  };
}
