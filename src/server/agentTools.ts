import { eq, and, desc, inArray, ne, or } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from '../db/index.ts';
import {
  users,
  materials,
  materialRequests,
  materialMatches,
  rescueProposals,
  rescueProposalItems,
  approvals,
  approvalRequests,
  rescueTracking,
  agentActivityLogs,
  agentSessions,
} from '../db/schema.ts';
import {
  evaluateCompatibility,
  calculateMicroAggregation,
  type RequirementTarget,
} from './matching.ts';
import {
  callDeepSeekChat,
  formatPlainAgentReply,
  getDeepSeekConfig,
  isTextApprovalAttempt,
  type AgentProviderMode,
  type DeepSeekChatMessage,
} from './agent/adapter.ts';
import { recordAgentToolCall } from './agent/tools.ts';
import type {
  AgentExecutedStep,
  AgentItemResult,
  AgentPendingConfirmation,
} from './ruleBasedAgent.ts';
import type { AppUser } from '../middleware/auth.ts';
import { formatLocationLabel, formatPrice, normalizeLocation } from '../shared/constants.ts';
import { computeStraightLineDistanceKm, formatStraightLineDistanceNote } from '../shared/locationUtils.ts';
import { getRegionDirectoryCache, parseIndonesianLocationsFromText } from './locationService.ts';

export interface AgentStreamEvent {
  type:
    | 'provider_status'
    | 'stage'
    | 'plan'
    | 'thinking'
    | 'tool_call'
    | 'tool_result'
    | 'approval_required'
    | 'proposal_created'
    | 'message'
    | 'error'
    | 'done';
  data: Record<string, unknown>;
}

const AGENT_TOOLS_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'search_material_inventory',
    description:
      'Mencari barang, material sisa (ITEMS), makanan layak/organik (FOOD), atau jasa daur ulang (SERVICE) di basis data SECOND LIFE (fokus MVP sisa kain di Samarinda; filter wilayah mendukung referensi 38 provinsi Indonesia). Mendukung filter grup, kategori, jenis bahan, kata kunci, jumlah minimum, kondisi, kebersihan, dan wilayah.',
    parameters: {
      type: 'object',
      properties: {
        listing_group: { type: 'string', description: 'ITEMS, FOOD, atau SERVICE (opsional).' },
        keyword: { type: 'string', description: 'Kata kunci nama barang atau jenis (opsional, misal: kardus, katun, botol, kompos).' },
        color: { type: 'string', description: 'Filter warna bahan (opsional, misal: biru, putih, hitam).' },
        category: { type: 'string', description: 'Kategori material (opsional, misal: Kertas dan kardus, Tekstil).' },
        material_type: { type: 'string', description: 'Jenis bahan (opsional, misal: Katun, Denim, Kardus).' },
        min_quantity: { type: 'number', description: 'Jumlah minimum (opsional).' },
        cleanliness: { type: 'string', description: 'Filter kebersihan (opsional, misal: Bersih & Siap Pakai).' },
        location: { type: 'string', description: 'Filter kota/kabupaten atau provinsi di Indonesia (opsional, misal: Surabaya, Bandung, Bali, Jakarta, Samarinda, atau "semua").' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'search_recipient_requirements',
    description:
      'Mencari daftar kebutuhan material dari pihak pencari/UMKM yang tercatat aktif di basis data.',
    parameters: {
      type: 'object',
      properties: {
        request_id: { type: 'number', description: 'ID permintaan spesifik (opsional).' },
        category: { type: 'string', description: 'Filter kategori material (opsional).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'check_material_compatibility',
    description:
      'Memeriksa kompatibilitas antara satu kebutuhan penerima dan stok material yang tersedia menggunakan algoritma deterministik backend (tanpa LLM).',
    parameters: {
      type: 'object',
      properties: {
        request_id: { type: 'number', description: 'ID kebutuhan material.' },
        material_ids: {
          type: 'array',
          items: { type: 'number' },
          description: 'Daftar ID material yang ingin diperiksa (kosongkan untuk mengecek semua stok tersedia).',
        },
      },
      required: ['request_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'calculate_aggregation',
    description:
      'Menghitung kombinasi penggabungan stok mikro yang benar-benar kompatibel untuk memenuhi kuantitas kebutuhan penerima secara deterministik.',
    parameters: {
      type: 'object',
      properties: {
        request_id: { type: 'number', description: 'ID kebutuhan material.' },
      },
      required: ['request_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_rescue_proposal',
    description:
      'Menyiapkan usulan proposal penyelamatan material di antrean persetujuan manusia (approval_requests). Tidak langsung menyimpan proposal ke database atau mengalokasikan stok sebelum pengguna menekan tombol Setuju.',
    parameters: {
      type: 'object',
      properties: {
        request_id: { type: 'number', description: 'ID kebutuhan material.' },
        material_ids: {
          type: 'array',
          items: { type: 'number' },
          description: 'Daftar ID material kompatibel yang diusulkan untuk digabung.',
        },
        proposal_summary: {
          type: 'string',
          description: 'Ringkasan proposal dalam Bahasa Indonesia.',
        },
        distribution_plan: {
          type: 'string',
          description: 'Rencana koordinasi penjemputan/distribusi bertahap dalam Bahasa Indonesia.',
        },
        thinking_summary: {
          type: 'string',
          description: 'Ringkasan singkat alasan pemilihan kombinasi material.',
        },
      },
      required: ['request_id', 'material_ids', 'proposal_summary', 'distribution_plan'],
    },
  },
  {
    type: 'function' as const,
    name: 'record_human_approval',
    description:
      'Mencatat keputusan persetujuan manusia terhadap proposal. Wajib hanya dipanggil bila pengguna secara eksplisit menyatakan persetujuan/penolakan. AI tidak boleh menyetujui atas nama manusia.',
    parameters: {
      type: 'object',
      properties: {
        proposal_id: { type: 'number', description: 'ID proposal.' },
        decision: { type: 'string', description: 'approved, rejected, atau revision_requested.' },
        reason: { type: 'string', description: 'Alasan keputusan manusia.' },
        explicit_human_confirmation: {
          type: 'boolean',
          description: 'Harus bernilai true hanya jika manusia benar-benar telah mengonfirmasi.',
        },
      },
      required: ['proposal_id', 'decision', 'explicit_human_confirmation'],
    },
  },
  {
    type: 'function' as const,
    name: 'execute_approved_rescue',
    description:
      'Menjalankan eksekusi alokasi distribusi HANYA jika seluruh pemilik material terkait DAN penerima telah memberikan persetujuan valid di basis data.',
    parameters: {
      type: 'object',
      properties: {
        proposal_id: { type: 'number', description: 'ID proposal yang ingin dieksekusi.' },
      },
      required: ['proposal_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_material_status',
    description:
      'Mengusulkan perubahan status ketersediaan material milik pengguna ke antrean persetujuan manusia (approval_requests). Tidak langsung mengubah basis data sebelum pengguna menekan tombol Setuju.',
    parameters: {
      type: 'object',
      properties: {
        material_id: { type: 'number', description: 'ID material milik pengguna.' },
        status: { type: 'string', description: 'available, matched, atau pending_approval.' },
      },
      required: ['material_id', 'status'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_rescue_tracking',
    description: 'Mengambil status pelacakan dan riwayat persetujuan suatu proposal penyelamatan yang melibatkan pengguna saat ini.',
    parameters: {
      type: 'object',
      properties: {
        proposal_id: { type: 'number', description: 'ID proposal (opsional; kosongkan untuk melihat proposal terkait pengguna).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'queue_material_request_approval',
    description:
      'Menyiapkan draf permintaan kebutuhan material di antrean persetujuan manusia (approval_requests) dengan status MENUNGGU PERSETUJUAN. Gunakan saat pengguna menyatakan membutuhkan material (terutama bila stok belum cukup atau belum ada di database). Tidak langsung menyimpan ke daftar kebutuhan aktif sebelum pengguna menekan tombol Setujui.',
    parameters: {
      type: 'object',
      properties: {
        required_material: { type: 'string', description: 'Nama kebutuhan material, misal: Kain katun biru.' },
        category: { type: 'string', description: 'Kategori material, misal: Tekstil.' },
        material_type: { type: 'string', description: 'Jenis bahan, misal: Katun.' },
        quantity: { type: 'number', description: 'Jumlah yang dibutuhkan (harus > 0).' },
        unit: { type: 'string', description: 'Satuan sesuai permintaan pengguna, misal: meter, kg, buah, pcs.' },
        location: { type: 'string', description: 'Kota/kabupaten atau provinsi di Indonesia, misal: Samarinda.' },
        notes: { type: 'string', description: 'Catatan tambahan seperti warna/kondisi yang diminta (opsional).' },
        material_ids: {
          type: 'array',
          items: { type: 'number' },
          description: 'Daftar ID material nyata dari search_material_inventory yang diusulkan untuk digabung (opsional).',
        },
      },
      required: ['required_material', 'category', 'material_type', 'quantity', 'unit', 'location'],
    },
  },
  {
    type: 'function' as const,
    name: 'queue_item_inquiry_approval',
    description:
      'Menyiapkan permintaan barang spesifik milik pengguna lain di antrean persetujuan manusia (approval_requests) dengan status MENUNGGU PERSETUJUAN. Tidak langsung mengirim permintaan sebelum pengguna menekan tombol Setujui.',
    parameters: {
      type: 'object',
      properties: {
        material_id: { type: 'number', description: 'ID material tersedia yang ingin diminta.' },
        quantity: { type: 'number', description: 'Jumlah yang ingin diminta (tidak boleh melebihi stok).' },
        notes: { type: 'string', description: 'Pesan singkat untuk pemilik barang (opsional).' },
      },
      required: ['material_id', 'quantity'],
    },
  },
];

async function logToolActivity(params: {
  userId: number;
  sessionId: string;
  stepOrder: number;
  toolName: string;
  action: string;
  argsSummary: Record<string, unknown>;
  resultSummary: Record<string, unknown>;
  status: 'running' | 'completed' | 'blocked' | 'error';
}) {
  await db.insert(agentActivityLogs).values({
    userId: params.userId,
    sessionId: params.sessionId,
    stepOrder: params.stepOrder,
    toolName: params.toolName,
    action: params.action,
    argsSummary: params.argsSummary,
    resultSummary: params.resultSummary,
    status: params.status,
  });
}

async function fetchScopedMaterials(isDemo: boolean) {
  const rows = await db
    .select({
      id: materials.id,
      ownerId: materials.ownerId,
      ownerName: users.name,
      ownerOrg: users.organization,
      name: materials.name,
      category: materials.category,
      materialType: materials.materialType,
      quantity: materials.quantity,
      unit: materials.unit,
      color: materials.color,
      condition: materials.condition,
      cleanliness: materials.cleanliness,
      qualityGrade: materials.qualityGrade,
      location: materials.location,
      provinceId: materials.provinceId,
      regencyId: materials.regencyId,
      availabilityStatus: materials.availabilityStatus,
      verificationStatus: materials.verificationStatus,
      imageUrl: materials.imageUrl,
      listingGroup: materials.listingGroup,
      itemStatus: materials.itemStatus,
      isFree: materials.isFree,
      priceAmount: materials.priceAmount,
      distanceLabel: materials.distanceLabel,
      handlingRule: materials.handlingRule,
      isDraft: materials.isDraft,
    })
    .from(materials)
    .innerJoin(users, eq(materials.ownerId, users.id))
    .where(and(eq(materials.isDemo, isDemo), eq(materials.isDraft, false), ne(materials.availabilityStatus, 'archived')))
    .orderBy(desc(materials.createdAt));
  return rows;
}

async function fetchScopedRequest(requestId: number, isDemo: boolean) {
  const [reqRow] = await db
    .select()
    .from(materialRequests)
    .where(and(eq(materialRequests.id, requestId), eq(materialRequests.isDemo, isDemo)))
    .limit(1);
  return reqRow ?? null;
}

function toRequirementTarget(r: typeof materialRequests.$inferSelect): RequirementTarget {
  return {
    id: r.id,
    requiredMaterial: r.requiredMaterial,
    category: r.category,
    materialType: r.materialType,
    requiredQuantity: r.requiredQuantity,
    unit: r.unit,
    preferredColor: r.preferredColor,
    requiredCondition: r.requiredCondition,
    minimumQuality: r.minimumQuality,
    locationPreference: r.locationPreference,
    additionalRequirements: r.additionalRequirements,
  };
}

export async function executeAgentTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: {
    user: AppUser;
    isDemo: boolean;
    sessionId: string;
    stepOrder: number;
  },
): Promise<{
  output: Record<string, unknown>;
  status: 'completed' | 'blocked' | 'error';
  createdProposalId?: number;
  pendingConfirmation?: AgentPendingConfirmation;
  uiItems?: AgentItemResult[];
  durationMs: number;
}> {
  const args = rawArgs || {};
  const startedAt = Date.now();
  const isAdmin = Boolean(ctx.user.isAdmin);

  try {
    switch (toolName) {
      case 'search_material_inventory': {
        const all = await fetchScopedMaterials(ctx.isDemo);
        const regionCache = await getRegionDirectoryCache();
        const regCoordMap = new Map(regionCache.regencies.map((r) => [r.id, r]));
        const provCoordMap = new Map(regionCache.provinces.map((p) => [p.id, p]));

        const groupFilter = String(args['listing_group'] || '').trim().toUpperCase();
        const keywordFilter = String(args['keyword'] || '').trim().toLowerCase();
        const colorFilter = String(args['color'] || '').trim().toLowerCase();
        const catFilter = String(args['category'] || '').trim().toLowerCase();
        const typeFilter = String(args['material_type'] || '').trim().toLowerCase();
        const cleanFilter = String(args['cleanliness'] || '').trim().toLowerCase();
        const rawLocFilter = String(args['location'] || '').trim();
        const rawLocLower = rawLocFilter.toLowerCase();
        const isAllLoc =
          !rawLocLower ||
          rawLocLower === 'semua' ||
          rawLocLower === 'semua lokasi' ||
          rawLocLower === 'indonesia' ||
          rawLocLower === 'all_indonesia' ||
          rawLocLower === 'seluruh indonesia';
        const minQty = Number(args['min_quantity'] || 0);

        const parsedLocIntent = isAllLoc
          ? null
          : await parseIndonesianLocationsFromText(rawLocFilter);
        const normFallbackLoc = isAllLoc ? null : normalizeLocation(rawLocFilter);

        let originPoint: { latitude: number | null; longitude: number | null } | null = null;
        if (parsedLocIntent?.regencyIds[0]) {
          originPoint = regCoordMap.get(parsedLocIntent.regencyIds[0]) ?? null;
        } else if (parsedLocIntent?.provinceIds[0]) {
          originPoint = provCoordMap.get(parsedLocIntent.provinceIds[0]) ?? null;
        } else if (rawLocLower && /^\d{2}\.\d{2}$/.test(rawLocLower)) {
          originPoint = regCoordMap.get(rawLocLower) ?? null;
        } else if (rawLocLower && /^\d{2}$/.test(rawLocLower)) {
          originPoint = provCoordMap.get(rawLocLower) ?? null;
        }

        const kwStopwords = new Set(['saya', 'aku', 'butuh', 'cari', 'carikan', 'di', 'dan', 'yang', 'untuk', 'dengan', 'warna', 'berwarna', 'meter', 'kg', 'buah', 'pcs']);
        const kwTokens = keywordFilter
          .split(/\s+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 2 && !kwStopwords.has(t));

        const matchesNonLocationFilters = (m: (typeof all)[number]) => {
          if (m.availabilityStatus !== 'available' && m.availabilityStatus !== 'matched') return false;
          if (groupFilter && groupFilter !== 'SEMUA' && groupFilter !== 'ALL' && m.listingGroup.toUpperCase() !== groupFilter) {
            return false;
          }
          if (keywordFilter) {
            const hay = `${m.name} ${m.category} ${m.materialType} ${m.color} ${m.handlingRule} ${m.location}`.toLowerCase();
            if (!hay.includes(keywordFilter)) {
              if (kwTokens.length === 0 || !kwTokens.every((tok) => hay.includes(tok))) {
                return false;
              }
            }
          }
          if (colorFilter && !`${m.color} ${m.name}`.toLowerCase().includes(colorFilter)) {
            return false;
          }
          if (catFilter && !m.category.toLowerCase().includes(catFilter) && !m.name.toLowerCase().includes(catFilter)) {
            return false;
          }
          if (typeFilter && !`${m.materialType} ${m.name}`.toLowerCase().includes(typeFilter)) return false;
          if (cleanFilter && !m.cleanliness.toLowerCase().includes(cleanFilter)) return false;
          if (minQty > 0 && m.quantity < minQty) return false;
          return true;
        };

        const matchesRequestedLocation = (m: (typeof all)[number]) => {
          if (isAllLoc) return true;
          if (parsedLocIntent && parsedLocIntent.scope === 'all_indonesia') return true;
          if (parsedLocIntent && parsedLocIntent.regencyIds.length > 0) {
            if (m.regencyId && parsedLocIntent.regencyIds.includes(m.regencyId)) return true;
          }
          if (parsedLocIntent && parsedLocIntent.provinceIds.length > 0 && parsedLocIntent.regencyIds.length === 0) {
            if (m.provinceId && parsedLocIntent.provinceIds.includes(m.provinceId)) return true;
          }
          if (/^\d{2}\.\d{2}$/.test(rawLocLower) && m.regencyId === rawLocLower) return true;
          if (/^\d{2}$/.test(rawLocLower) && m.provinceId === rawLocLower) return true;
          const itemLocNorm = (normalizeLocation(m.location) || m.location || '').toLowerCase();
          const regName = (m.regencyId ? regCoordMap.get(m.regencyId)?.name : '') || '';
          const provName = (m.provinceId ? provCoordMap.get(m.provinceId)?.name : '') || '';
          if (normFallbackLoc && (itemLocNorm === normFallbackLoc || itemLocNorm.includes(normFallbackLoc))) return true;
          if (rawLocLower && (`${regName} ${provName} ${m.location}`.toLowerCase().includes(rawLocLower))) return true;
          return false;
        };

        const toSummary = (m: (typeof all)[number]) => {
          const itemReg = m.regencyId ? regCoordMap.get(m.regencyId) : undefined;
          const itemProv = m.provinceId ? provCoordMap.get(m.provinceId) : undefined;
          const targetPt = itemReg ?? itemProv ?? null;
          const distKm = originPoint ? computeStraightLineDistanceKm(originPoint, targetPt) : null;
          return {
            material_id: m.id,
            name: m.name,
            listing_group: m.listingGroup,
            item_status: m.itemStatus,
            owner: m.ownerOrg || m.ownerName,
            category: m.category,
            material_type: m.materialType,
            quantity: m.quantity,
            unit: m.unit,
            is_free: m.isFree,
            price_amount: m.priceAmount,
            distance_label: m.distanceLabel,
            jarak_garis_lurus_km: distKm,
            catatan_jarak: distKm !== null ? formatStraightLineDistanceNote(distKm) : null,
            handling_rule: m.handlingRule,
            condition: m.condition,
            cleanliness: m.cleanliness,
            quality_grade: m.qualityGrade,
            location: itemReg
              ? `${itemReg.name}${itemProv ? `, ${itemProv.name}` : ''}`
              : formatLocationLabel(m.location),
            availability_status: m.availabilityStatus,
          };
        };

        const baseMatches = all.filter(matchesNonLocationFilters);
        const filtered = isAllLoc ? baseMatches : baseMatches.filter(matchesRequestedLocation);
        const summaryItems = filtered.map(toSummary);

        const requestedLabel = isAllLoc
          ? 'Seluruh Indonesia'
          : parsedLocIntent?.matchedLabels.join(', ') || formatLocationLabel(rawLocFilter);

        // Jika di kota/provinsi yang diminta kosong, tampilkan alternatif lintas wilayah Indonesia (diurutkan berdasarkan jarak garis lurus jika koordinat tersedia)
        let alternatifWilayahLain: {
          jumlah_ditemukan: number;
          materials: ReturnType<typeof toSummary>[];
        } | null = null;

        if (!isAllLoc && summaryItems.length === 0 && baseMatches.length > 0) {
          const sortedAlt = baseMatches
            .map(toSummary)
            .sort((a, b) => (a.jarak_garis_lurus_km ?? Number.MAX_SAFE_INTEGER) - (b.jarak_garis_lurus_km ?? Number.MAX_SAFE_INTEGER));
          alternatifWilayahLain = {
            jumlah_ditemukan: sortedAlt.length,
            materials: sortedAlt.slice(0, 6),
          };
        }

        const userLocationNormalized = normalizeLocation(ctx.user.regencyId || ctx.user.location || '');
        const userLocationLabel = formatLocationLabel(ctx.user.regencyId || ctx.user.location || 'indonesia');
        const effectiveCheckItems = summaryItems.length > 0 ? summaryItems : (alternatifWilayahLain?.materials ?? []);
        const mismatchedLocations = Array.from(
          new Set(
            effectiveCheckItems
              .filter((item) => {
                if (!userLocationNormalized || userLocationNormalized === 'indonesia' || userLocationNormalized === 'semua') {
                  return false;
                }
                const itemNorm = normalizeLocation(item.location || '');
                return Boolean(itemNorm && itemNorm !== userLocationNormalized);
              })
              .map((item) => item.location),
          ),
        );
        const lokasiBerbeda = mismatchedLocations.length > 0;
        const catatanLokasi = lokasiBerbeda
          ? `Lokasi stok (${mismatchedLocations.join(', ')}) berbeda dari lokasi akun pengguna (${userLocationLabel}). Sebutkan perbedaan lokasi ini dalam satu kalimat pendek.`
          : '';

        const out = {
          wilayah_dicari: requestedLabel,
          lokasi_pengguna: userLocationLabel,
          lokasi_berbeda_dengan_user: lokasiBerbeda,
          ...(catatanLokasi ? { catatan_lokasi: catatanLokasi } : {}),
          total_ditemukan: summaryItems.length,
          total_berat_tersedia: Number(summaryItems.reduce((acc, i) => acc + i.quantity, 0).toFixed(2)),
          materials: summaryItems,
          ...(alternatifWilayahLain ? { alternatif_wilayah_indonesia: alternatifWilayahLain } : {}),
          catatan:
            summaryItems.length === 0
              ? alternatifWilayahLain && alternatifWilayahLain.jumlah_ditemukan > 0
                ? `Belum ditemukan di ${requestedLabel}, namun ditemukan ${alternatifWilayahLain.jumlah_ditemukan} pilihan nyata di wilayah Indonesia lainnya.${catatanLokasi ? ` ${catatanLokasi}` : ''}`
                : `Belum ada barang yang cocok di ${requestedLabel} saat ini. Sampaikan dengan jujur dan sarankan memperluas pencarian atau menambahkan kebutuhan.`
              : `Data diambil langsung dari daftar barang SECOND LIFE (${requestedLabel}). Rincian stok sudah ditampilkan lewat kartu produk, jadi jangan menulis ulang daftar stok panjang di teks.${catatanLokasi ? ` ${catatanLokasi}` : ''}`,
        };

        const uiItems: AgentItemResult[] = filtered.slice(0, 8).map((m) => {
          const itemReg = m.regencyId ? regCoordMap.get(m.regencyId) : undefined;
          const itemProv = m.provinceId ? provCoordMap.get(m.provinceId) : undefined;
          const group = (m.listingGroup === 'FOOD' || m.listingGroup === 'SERVICE' ? m.listingGroup : 'ITEMS') as AgentItemResult['listingGroup'];
          return {
            id: m.id,
            name: m.name,
            category: m.category,
            materialType: m.materialType,
            listingGroup: group,
            quantity: m.quantity,
            unit: m.unit,
            condition: m.condition,
            cleanliness: m.cleanliness,
            location: m.location,
            locationLabel: itemReg
              ? `${itemReg.name}${itemProv ? `, ${itemProv.name}` : ''}`
              : formatLocationLabel(m.location),
            isFree: m.isFree,
            priceAmount: m.priceAmount,
            priceText: formatPrice(Boolean(m.isFree), m.priceAmount ?? null),
            ownerName: m.ownerOrg || m.ownerName,
            ownerOrg: m.ownerOrg || '',
            imageUrl: m.imageUrl || '',
            availabilityStatus: m.availabilityStatus,
            availabilityLabel:
              m.availabilityStatus === 'available'
                ? 'Tersedia'
                : m.availabilityStatus === 'matched'
                  ? 'Sudah dicocokkan'
                  : m.availabilityStatus,
            distanceLabel: m.distanceLabel || 'Sekitar lokasi',
            handlingRule: m.handlingRule || '',
            pickupMethod: 'Ambil langsung di lokasi umum atau janji temu',
            description: m.handlingRule || '',
          };
        });

        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Mencari barang di ${requestedLabel}`,
          argsSummary: args,
          resultSummary: {
            total_ditemukan: out.total_ditemukan,
            total_berat_tersedia: out.total_berat_tersedia,
            ...(alternatifWilayahLain ? { alternatif_indonesia: alternatifWilayahLain.jumlah_ditemukan } : {}),
          },
          status: 'completed',
        });
        return { output: out, status: 'completed', uiItems, durationMs: Date.now() - startedAt };
      }

      case 'search_recipient_requirements': {
        const reqId = Number(args['request_id'] || 0);
        const visibilityFilter = isAdmin
          ? eq(materialRequests.isDemo, ctx.isDemo)
          : and(
              eq(materialRequests.isDemo, ctx.isDemo),
              or(
                eq(materialRequests.seekerId, ctx.user.id),
                eq(materialRequests.status, 'open'),
                eq(materialRequests.status, 'proposal_pending'),
              ),
            );
        const rows = await db
          .select({
            id: materialRequests.id,
            seekerId: materialRequests.seekerId,
            seekerName: users.name,
            seekerOrg: users.organization,
            requiredMaterial: materialRequests.requiredMaterial,
            category: materialRequests.category,
            materialType: materialRequests.materialType,
            requiredQuantity: materialRequests.requiredQuantity,
            unit: materialRequests.unit,
            requiredCondition: materialRequests.requiredCondition,
            minimumQuality: materialRequests.minimumQuality,
            locationPreference: materialRequests.locationPreference,
            deadline: materialRequests.deadline,
            additionalRequirements: materialRequests.additionalRequirements,
            status: materialRequests.status,
          })
          .from(materialRequests)
          .innerJoin(users, eq(materialRequests.seekerId, users.id))
          .where(reqId > 0 ? and(eq(materialRequests.id, reqId), visibilityFilter) : visibilityFilter)
          .orderBy(desc(materialRequests.createdAt));

        const safeRows = rows.map((r) => ({
          id: r.id,
          is_owner: r.seekerId === ctx.user.id,
          seekerLabel: r.seekerId === ctx.user.id ? r.seekerName : r.seekerOrg || 'Anggota Komunitas',
          requiredMaterial: r.requiredMaterial,
          category: r.category,
          materialType: r.materialType,
          requiredQuantity: r.requiredQuantity,
          unit: r.unit,
          requiredCondition: r.requiredCondition,
          minimumQuality: r.minimumQuality,
          locationPreference: formatLocationLabel(r.locationPreference),
          deadline: r.deadline,
          additionalRequirements: r.additionalRequirements,
          status: r.status,
        }));

        const out = {
          total_kebutuhan: safeRows.length,
          requirements: safeRows,
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: 'Mengambil daftar kebutuhan material penerima',
          argsSummary: args,
          resultSummary: { total_kebutuhan: safeRows.length },
          status: 'completed',
        });
        return { output: out, status: 'completed', durationMs: Date.now() - startedAt };
      }

      case 'check_material_compatibility': {
        const requestId = Number(args['request_id']);
        const reqRow = await fetchScopedRequest(requestId, ctx.isDemo);
        if (!reqRow) {
          return {
            output: { error: `Kebutuhan dengan ID ${requestId} tidak ditemukan.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }
        const canPersistMatches = reqRow.seekerId === ctx.user.id || isAdmin;
        const allMats = await fetchScopedMaterials(ctx.isDemo);
        const specifiedIds = Array.isArray(args['material_ids'])
          ? args['material_ids'].map((id) => Number(id)).filter((id) => id > 0)
          : [];
        const pool = specifiedIds.length > 0 ? allMats.filter((m) => specifiedIds.includes(m.id)) : allMats;
        const target = toRequirementTarget(reqRow);

        const results = pool.map((m) => evaluateCompatibility(target, m));

        // Hanya pemilik kebutuhan atau admin yang boleh menimpa material_matches di database
        if (canPersistMatches) {
          await db.delete(materialMatches).where(eq(materialMatches.requestId, reqRow.id));
          for (const res of results) {
            await db.insert(materialMatches).values({
              requestId: reqRow.id,
              materialId: res.materialId,
              compatibilityScore: res.compatibilityScore,
              scoreBreakdown: res.scoreBreakdown,
              matchingReason: res.matchingReason,
              potentialIssues: res.potentialIssues,
              status: res.status,
            });
          }
        }

        const compatible = results.filter((r) => r.isCompatible);
        const rejected = results.filter((r) => !r.isCompatible);
        const out = {
          request_id: reqRow.id,
          persisted_to_db: canPersistMatches,
          target: `${reqRow.requiredQuantity} ${reqRow.unit} ${reqRow.materialType}`,
          jumlah_kompatibel: compatible.length,
          jumlah_ditolak: rejected.length,
          compatible_materials: compatible,
          rejected_materials: rejected.map((r) => ({
            materialId: r.materialId,
            materialName: r.materialName,
            score: r.compatibilityScore,
            alasan_penolakan: r.potentialIssues,
          })),
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: canPersistMatches
            ? 'Menjalankan mesin kompatibilitas deterministik'
            : 'Menjalankan evaluasi kompatibilitas (read-only, bukan pemilik)',
          argsSummary: args,
          resultSummary: {
            kompatibel: compatible.length,
            ditolak: rejected.length,
            persisted_to_db: canPersistMatches,
          },
          status: 'completed',
        });
        return { output: out, status: 'completed', durationMs: Date.now() - startedAt };
      }

      case 'calculate_aggregation': {
        const requestId = Number(args['request_id']);
        const reqRow = await fetchScopedRequest(requestId, ctx.isDemo);
        if (!reqRow) {
          return {
            output: { error: `Kebutuhan dengan ID ${requestId} tidak ditemukan.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }
        const allMats = (await fetchScopedMaterials(ctx.isDemo)).filter(
          (m) => m.availabilityStatus === 'available' || m.availabilityStatus === 'matched',
        );
        const agg = calculateMicroAggregation(toRequirementTarget(reqRow), allMats);

        const out = {
          request_id: reqRow.id,
          target_quantity: reqRow.requiredQuantity,
          unit: reqRow.unit,
          total_opsi: agg.options.length,
          rekomendasi_utama: agg.options[0] ?? null,
          opsi_alternatif: agg.options.slice(1),
          material_ditolak_karena_tidak_kompatibel: agg.rejectedResults.map((r) => ({
            materialId: r.materialId,
            materialName: r.materialName,
            score: r.compatibilityScore,
            alasan: r.potentialIssues,
          })),
        };

        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: 'Menghitung agregasi stok mikro kompatibel',
          argsSummary: args,
          resultSummary: {
            total_opsi: agg.options.length,
            total_teragregasi: agg.options[0]?.totalAllocatedQuantity ?? 0,
            memenuhi_target: agg.options[0]?.meetsTarget ?? false,
          },
          status: 'completed',
        });
        return { output: out, status: 'completed', durationMs: Date.now() - startedAt };
      }

      case 'create_rescue_proposal': {
        const requestId = Number(args['request_id']);
        const reqRow = await fetchScopedRequest(requestId, ctx.isDemo);
        if (!reqRow) {
          return {
            output: { error: `Kebutuhan dengan ID ${requestId} tidak ditemukan.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        if (reqRow.seekerId !== ctx.user.id && !isAdmin) {
          const blockedOut = {
            blocked: true,
            message: 'Hanya pemilik kebutuhan yang dapat membuat proposal penyelamatan untuk permintaan ini.',
          };
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: `Ditolak: bukan pemilik kebutuhan #${requestId}`,
            argsSummary: args,
            resultSummary: blockedOut,
            status: 'blocked',
          });
          return { output: blockedOut, status: 'blocked', durationMs: Date.now() - startedAt };
        }

        const requestedIds = Array.isArray(args['material_ids'])
          ? Array.from(new Set(args['material_ids'].map((id) => Number(id)).filter((id) => id > 0)))
          : [];
        if (requestedIds.length === 0) {
          return {
            output: { error: 'Daftar material_ids tidak boleh kosong untuk membuat proposal.' },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        const selectedMats = await db
          .select({
            id: materials.id,
            ownerId: materials.ownerId,
            ownerName: users.name,
            ownerOrg: users.organization,
            name: materials.name,
            category: materials.category,
            materialType: materials.materialType,
            quantity: materials.quantity,
            unit: materials.unit,
            color: materials.color,
            condition: materials.condition,
            cleanliness: materials.cleanliness,
            qualityGrade: materials.qualityGrade,
            location: materials.location,
            availabilityStatus: materials.availabilityStatus,
            verificationStatus: materials.verificationStatus,
          })
          .from(materials)
          .innerJoin(users, eq(materials.ownerId, users.id))
          .where(
            and(
              inArray(materials.id, requestedIds),
              eq(materials.isDemo, ctx.isDemo),
              eq(materials.isDraft, false),
              or(eq(materials.availabilityStatus, 'available'), eq(materials.availabilityStatus, 'matched')),
            ),
          );

        if (selectedMats.length === 0) {
          return {
            output: { error: 'Tidak ada material aktif yang ditemukan untuk proposal ini.' },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        // Validasi deterministik ketat: AI tidak boleh memaksa penggabungan material tidak kompatibel!
        const target = toRequirementTarget(reqRow);
        const evaluations = selectedMats.map((m) => evaluateCompatibility(target, m));
        const incompatible = evaluations.filter((e) => !e.isCompatible);
        if (incompatible.length > 0) {
          const msg = `Proposal diblokir oleh validasi deterministik karena material berikut tidak kompatibel: ${incompatible
            .map((i) => `${i.materialName} (${i.potentialIssues.join('; ')})`)
            .join(' | ')}`;
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: 'Validasi deterministik menolak penggabungan material tidak kompatibel',
            argsSummary: args,
            resultSummary: { blocked: true, incompatible_count: incompatible.length },
            status: 'blocked',
          });
          return {
            output: { error: msg, blocked_by_compatibility_guard: true },
            status: 'blocked',
            durationMs: Date.now() - startedAt,
          };
        }

        const totalQty = Number(selectedMats.reduce((s, m) => s + Number(m.quantity), 0).toFixed(2));
        const primaryLoc = selectedMats[0]?.location || reqRow.locationPreference || ctx.user.location || 'indonesia';
        const locLabels = Array.from(new Set(selectedMats.map((m) => formatLocationLabel(m.location || primaryLoc))));
        const ownerPlans = selectedMats.map((m) => ({
          materialId: m.id,
          materialName: m.name,
          ownerName: m.ownerOrg || m.ownerName,
          quantity: m.quantity,
          unit: m.unit,
          location: formatLocationLabel(m.location || primaryLoc),
        }));
        const proposalSummaryText = String(
          args['proposal_summary'] || `Usulan proposal ${totalQty} ${reqRow.unit} untuk ${reqRow.requiredMaterial}`,
        ).trim();
        const distributionPlanText = String(
          args['distribution_plan'] || 'Koordinasi penjemputan dilakukan setelah seluruh persetujuan diterima.',
        ).trim();
        const thinkingSummaryText = String(args['thinking_summary'] || '').trim();

        // Strict HITL: JANGAN insert ke rescue_proposals / rescue_proposal_items / rescue_tracking
        // atau update material_requests sebelum pengguna menekan tombol Setuju.
        const actionId = `prop-${crypto.randomUUID()}`;
        const pending: AgentPendingConfirmation = {
          actionId,
          actionType: 'create_rescue_proposal',
          title: selectedMats.length > 1 ? 'Usulan Proposal Gabungan' : 'Usulan Proposal Penyelamatan',
          summary: `${proposalSummaryText} Belum disimpan sebelum kamu menekan tombol Setuju.`,
          ownerName:
            selectedMats.length > 1
              ? `${selectedMats.length} pemilik`
              : ownerPlans[0]?.ownerName || 'Pemilik material',
          owners: ownerPlans,
          requestId: reqRow.id,
          materialIds: selectedMats.map((m) => m.id),
          proposalSummary: proposalSummaryText,
          distributionPlan: distributionPlanText,
          thinkingSummary: thinkingSummaryText,
          requiredMaterial: reqRow.requiredMaterial,
          category: reqRow.category || 'Tekstil',
          materialType: reqRow.materialType || 'Belum Diketahui',
          quantity: totalQty,
          unit: reqRow.unit,
          location: normalizeLocation(primaryLoc) || primaryLoc.toLowerCase() || 'indonesia',
          notes: distributionPlanText,
        };

        await db.insert(approvalRequests).values({
          actionId,
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          actionType: pending.actionType,
          title: pending.title.slice(0, 200),
          summary: pending.summary.slice(0, 500),
          payload: pending as unknown as Record<string, unknown>,
          status: 'pending',
        });

        const out = {
          queued: true,
          created: false,
          action_id: actionId,
          request_id: reqRow.id,
          status: 'waiting_approval',
          label_status: 'Menunggu Persetujuan Manusia',
          total_quantity: totalQty,
          unit: reqRow.unit,
          lokasi_stok: locLabels.join(', '),
          sources: ownerPlans.map((p) => ({
            material_id: p.materialId,
            name: p.materialName,
            owner: p.ownerName,
            quantity: p.quantity,
            unit: p.unit,
            location: p.location,
          })),
          catatan_penting:
            'Proposal BELUM dibuat dan status kebutuhan BELUM diubah di database. Wajib menunggu pengguna menekan tombol Setuju pada kartu usulan.',
        };

        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Menyiapkan usulan proposal ${actionId} di antrean persetujuan (belum disimpan)`,
          argsSummary: args,
          resultSummary: {
            action_id: actionId,
            request_id: reqRow.id,
            total_quantity: totalQty,
            sources: selectedMats.length,
            created: false,
          },
          status: 'completed',
        });

        return {
          output: out,
          status: 'completed',
          pendingConfirmation: pending,
          durationMs: Date.now() - startedAt,
        };
      }

      case 'record_human_approval': {
        const out = {
          recorded: false,
          blocked: true,
          message:
            'Ditolak oleh Gerbang Kendali Manusia: LLM tidak boleh menyetujui atau menolak proposal atas nama pengguna. Arahkan pengguna menekan tombol Setujui/Tolak pada panel Persetujuan.',
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: 'Gerbang HITL memblokir keputusan persetujuan oleh LLM',
          argsSummary: args,
          resultSummary: { blocked: true },
          status: 'blocked',
        });
        return { output: out, status: 'blocked', durationMs: Date.now() - startedAt };
      }

      case 'execute_approved_rescue': {
        const proposalId = Number(args['proposal_id']);
        const [prop] = await db
          .select({
            id: rescueProposals.id,
            proposalCode: rescueProposals.proposalCode,
            requestId: rescueProposals.requestId,
            status: rescueProposals.status,
          })
          .from(rescueProposals)
          .where(and(eq(rescueProposals.id, proposalId), eq(rescueProposals.isDemo, ctx.isDemo)))
          .limit(1);

        if (!prop) {
          return {
            output: { error: `Proposal ID ${proposalId} tidak ditemukan.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        const reqRow = await fetchScopedRequest(prop.requestId, ctx.isDemo);
        const items = await db
          .select()
          .from(rescueProposalItems)
          .where(eq(rescueProposalItems.proposalId, prop.id));

        const isParticipant =
          isAdmin ||
          reqRow?.seekerId === ctx.user.id ||
          items.some((i) => i.ownerId === ctx.user.id);

        if (!isParticipant) {
          const out = {
            executed: false,
            blocked: true,
            message: 'Akses ditolak: Anda bukan pemilik material maupun penerima pada proposal ini.',
          };
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: `Ditolak: bukan peserta proposal ${prop.proposalCode}`,
            argsSummary: args,
            resultSummary: out,
            status: 'blocked',
          });
          return { output: out, status: 'blocked', durationMs: Date.now() - startedAt };
        }

        // Strict HITL: LLM tidak boleh mengeksekusi alokasi secara langsung
        const propApprovals = await db
          .select()
          .from(approvals)
          .where(eq(approvals.proposalId, prop.id));
        const allOwnersApproved = items.length > 0 && items.every((i) => i.ownerApprovalStatus === 'approved');
        const seekerApproved = propApprovals.some((a) => a.actorRole === 'seeker' && a.decision === 'approved');

        const out = {
          executed: false,
          blocked_by_approval_gate: true,
          proposal_code: prop.proposalCode,
          current_status: prop.status,
          all_owners_approved: allOwnersApproved,
          seeker_approved: seekerApproved,
          message:
            'Eksekusi langsung oleh LLM dinonaktifkan oleh Gerbang Kendali Manusia. Alokasi hanya dijalankan sekali melalui tombol Setujui/Tolak pada panel Persetujuan.',
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Gerbang HITL menahan eksekusi langsung proposal ${prop.proposalCode}`,
          argsSummary: args,
          resultSummary: out,
          status: 'blocked',
        });
        return { output: out, status: 'blocked', durationMs: Date.now() - startedAt };
      }

      case 'update_material_status': {
        const materialId = Number(args['material_id']);
        const newStatus = String(args['status'] || '').trim();
        const allowed = ['available', 'matched', 'pending_approval', 'allocated', 'in_transit', 'rescued'];
        if (!Number.isInteger(materialId) || materialId <= 0) {
          return {
            output: { error: 'ID material tidak valid.' },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }
        if (!allowed.includes(newStatus)) {
          return {
            output: { error: `Status '${newStatus}' tidak valid.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }
        // Jangan izinkan AI memindahkan langsung ke 'allocated' / 'rescued' / 'in_transit' tanpa proposal disetujui
        if (newStatus === 'allocated' || newStatus === 'rescued' || newStatus === 'in_transit') {
          return {
            output: {
              blocked: true,
              message:
                'Status distribusi/alokasi hanya dapat diperbarui melalui alur Persetujuan dan Pelacakan yang sudah terverifikasi manusia.',
            },
            status: 'blocked',
            durationMs: Date.now() - startedAt,
          };
        }

        const [mat] = await db
          .select({
            id: materials.id,
            ownerId: materials.ownerId,
            name: materials.name,
            category: materials.category,
            materialType: materials.materialType,
            quantity: materials.quantity,
            unit: materials.unit,
            location: materials.location,
            availabilityStatus: materials.availabilityStatus,
            ownerName: users.name,
            ownerOrg: users.organization,
          })
          .from(materials)
          .innerJoin(users, eq(users.id, materials.ownerId))
          .where(and(eq(materials.id, materialId), eq(materials.isDemo, ctx.isDemo)))
          .limit(1);

        if (!mat) {
          return {
            output: { error: `Material #${materialId} tidak ditemukan.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        if (mat.ownerId !== ctx.user.id) {
          const blockedOut = {
            blocked: true,
            material_id: materialId,
            message: 'Hanya pemilik material yang berhak mengusulkan perubahan status material ini.',
          };
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: `Ditolak: bukan pemilik material #${materialId}`,
            argsSummary: args,
            resultSummary: blockedOut,
            status: 'blocked',
          });
          return { output: blockedOut, status: 'blocked', durationMs: Date.now() - startedAt };
        }

        // Strict HITL: usulan perubahan status wajib masuk antrean approval_requests (TIDAK langsung mengubah DB)
        const actionId = `upd-${crypto.randomUUID()}`;
        const ownerLabel = mat.ownerOrg || mat.ownerName;
        const pending: AgentPendingConfirmation = {
          actionId,
          actionType: 'update_listing',
          title: 'Konfirmasi Perubahan Status Material',
          summary: `Usulan ubah status "${mat.name}" dari "${mat.availabilityStatus}" menjadi "${newStatus}". Belum berubah sebelum kamu menekan Setuju.`,
          materialId: mat.id,
          materialName: mat.name,
          ownerName: ownerLabel,
          proposedStatus: newStatus,
          requiredMaterial: mat.name,
          category: mat.category,
          materialType: mat.materialType,
          quantity: mat.quantity,
          unit: mat.unit,
          location: formatLocationLabel(mat.location || 'indonesia'),
          notes: `Perubahan status yang diusulkan: ${mat.availabilityStatus} → ${newStatus}.`,
        };

        await db.insert(approvalRequests).values({
          actionId,
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          actionType: pending.actionType,
          title: pending.title.slice(0, 200),
          summary: pending.summary.slice(0, 500),
          payload: pending as unknown as Record<string, unknown>,
          status: 'pending',
        });

        const out = {
          queued: true,
          updated: false,
          action_id: actionId,
          material_id: materialId,
          material_name: mat.name,
          owner: ownerLabel,
          current_status: mat.availabilityStatus,
          proposed_status: newStatus,
          status: 'waiting_approval',
          label_status: 'Menunggu Persetujuan Manusia',
          catatan_penting: 'Status BELUM diubah di database. Pengguna wajib menekan tombol Setuju atau Tolak.',
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Menyiapkan usulan perubahan status material #${materialId} ke ${newStatus} (pending)`,
          argsSummary: args,
          resultSummary: out,
          status: 'completed',
        });
        return {
          output: out,
          status: 'completed',
          pendingConfirmation: pending,
          durationMs: Date.now() - startedAt,
        };
      }

      case 'get_rescue_tracking': {
        const proposalId = Number(args['proposal_id'] || 0);
        const props = await db
          .select({
            id: rescueProposals.id,
            proposalCode: rescueProposals.proposalCode,
            requestId: rescueProposals.requestId,
            status: rescueProposals.status,
            totalQuantity: rescueProposals.totalQuantity,
            unit: rescueProposals.unit,
            createdAt: rescueProposals.createdAt,
            seekerId: materialRequests.seekerId,
          })
          .from(rescueProposals)
          .innerJoin(materialRequests, eq(materialRequests.id, rescueProposals.requestId))
          .where(
            proposalId > 0
              ? and(eq(rescueProposals.id, proposalId), eq(rescueProposals.isDemo, ctx.isDemo))
              : eq(rescueProposals.isDemo, ctx.isDemo),
          )
          .orderBy(desc(rescueProposals.createdAt));

        const results = [];
        for (const p of props) {
          if (!isAdmin && p.seekerId !== ctx.user.id) {
            const ownerRows = await db
              .select({ ownerId: rescueProposalItems.ownerId })
              .from(rescueProposalItems)
              .where(
                and(
                  eq(rescueProposalItems.proposalId, p.id),
                  eq(rescueProposalItems.ownerId, ctx.user.id),
                ),
              )
              .limit(1);
            if (ownerRows.length === 0) continue;
          }

          const hist = await db
            .select()
            .from(rescueTracking)
            .where(eq(rescueTracking.proposalId, p.id))
            .orderBy(desc(rescueTracking.updatedAt));
          results.push({
            proposal_id: p.id,
            proposal_code: p.proposalCode,
            status: p.status,
            total_quantity: p.totalQuantity,
            unit: p.unit,
            latest_note: hist[0]?.notes ?? '',
            riwayat_jumlah: hist.length,
          });
        }
        const out = { total_proposal: results.length, proposals: results };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: 'Mengambil status pelacakan distribusi milik pengguna',
          argsSummary: args,
          resultSummary: { total_proposal: results.length },
          status: 'completed',
        });
        return { output: out, status: 'completed', durationMs: Date.now() - startedAt };
      }

      case 'queue_material_request_approval': {
        const requiredMaterial = String(args['required_material'] || '').trim().slice(0, 200);
        const category = String(args['category'] || 'Lainnya').trim().slice(0, 100);
        const materialType = String(args['material_type'] || 'Belum Diketahui').trim().slice(0, 100);
        const quantity = Number(args['quantity'] || 0);
        const unit = String(args['unit'] || 'unit').trim().slice(0, 20);
        const rawLoc = String(args['location'] || ctx.user.location || 'indonesia').trim();
        const location = normalizeLocation(rawLoc) || rawLoc.toLowerCase() || 'indonesia';
        const notes = String(args['notes'] || '').trim().slice(0, 1000);

        if (!requiredMaterial || !Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) {
          return {
            output: { error: 'Parameter nama material atau jumlah kebutuhan tidak valid.' },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        const requestedMatIds = Array.isArray(args['material_ids'])
          ? Array.from(new Set(args['material_ids'].map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)))
          : [];
        const matchedSourceRows =
          requestedMatIds.length > 0
            ? await db
                .select({
                  id: materials.id,
                  name: materials.name,
                  quantity: materials.quantity,
                  unit: materials.unit,
                  location: materials.location,
                  ownerName: users.name,
                  ownerOrg: users.organization,
                })
                .from(materials)
                .innerJoin(users, eq(materials.ownerId, users.id))
                .where(
                  and(
                    inArray(materials.id, requestedMatIds),
                    eq(materials.isDemo, ctx.isDemo),
                    eq(materials.isDraft, false),
                    or(eq(materials.availabilityStatus, 'available'), eq(materials.availabilityStatus, 'matched')),
                  ),
                )
            : [];
        const ownerPlans =
          matchedSourceRows.length > 0
            ? matchedSourceRows.map((m) => ({
                materialId: m.id,
                materialName: m.name,
                ownerName: m.ownerOrg || m.ownerName,
                quantity: m.quantity,
                unit: m.unit,
                location: formatLocationLabel(m.location || location),
              }))
            : undefined;
        const isMultiOwner = matchedSourceRows.length >= 2;
        const totalMatchedQty = Number(matchedSourceRows.reduce((sum, m) => sum + Number(m.quantity), 0).toFixed(2));
        const multiSummaryPrefix = isMultiOwner
          ? `Gabungan ${matchedSourceRows.length} stok (${totalMatchedQty} ${unit}): ${matchedSourceRows
              .map((m) => `${m.ownerOrg || m.ownerName} (${m.quantity} ${m.unit})`)
              .join(' + ')}. `
          : '';

        const actionId = `req-${crypto.randomUUID()}`;
        const pending: AgentPendingConfirmation = {
          actionId,
          actionType: 'create_request',
          title: isMultiOwner ? 'Usulan gabungan stok dari beberapa pemilik' : 'Konfirmasi Permintaan Baru',
          summary: `${multiSummaryPrefix}Usulan catat kebutuhan "${requiredMaterial}" (${quantity} ${unit}) di ${formatLocationLabel(location)}. Belum disimpan sebelum kamu menekan Setuju.`,
          ownerName: isMultiOwner
            ? `${matchedSourceRows.length} pemilik`
            : ownerPlans?.[0]?.ownerName || ctx.user.name,
          owners: ownerPlans,
          requiredMaterial,
          category,
          materialType,
          quantity,
          unit,
          location,
          notes:
            notes ||
            (isMultiOwner
              ? `Rencana gabungan lintas pemilik (menunggu persetujuan sebelum disimpan): ${multiSummaryPrefix.trim()}`
              : 'Usulan melalui SECOND LIFE AI Tool Calling (menunggu persetujuan pengguna).'),
        };

        await db.insert(approvalRequests).values({
          actionId,
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          actionType: pending.actionType,
          title: pending.title.slice(0, 200),
          summary: pending.summary.slice(0, 500),
          payload: pending as unknown as Record<string, unknown>,
          status: 'pending',
        });

        const out = {
          queued: true,
          action_id: actionId,
          status: 'waiting_approval',
          label_status: 'Menunggu Persetujuan Manusia',
          summary: pending.summary,
          catatan_penting: 'Data BELUM disimpan ke daftar kebutuhan aktif. Pengguna wajib menekan tombol Setujui/Tolak.',
        };

        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Menyiapkan permintaan persetujuan ${actionId} (pending)`,
          argsSummary: args,
          resultSummary: out,
          status: 'completed',
        });

        return {
          output: out,
          status: 'completed',
          pendingConfirmation: pending,
          durationMs: Date.now() - startedAt,
        };
      }

      case 'queue_item_inquiry_approval': {
        const materialId = Number(args['material_id'] || 0);
        const requestedQty = Number(args['quantity'] || 0);
        const notes = String(args['notes'] || '').trim().slice(0, 1000);

        if (!Number.isInteger(materialId) || materialId <= 0 || !Number.isFinite(requestedQty) || requestedQty <= 0) {
          return {
            output: { error: 'ID material atau jumlah permintaan tidak valid.' },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        const [matRow] = await db
          .select({
            id: materials.id,
            ownerId: materials.ownerId,
            name: materials.name,
            category: materials.category,
            materialType: materials.materialType,
            quantity: materials.quantity,
            unit: materials.unit,
            location: materials.location,
            availabilityStatus: materials.availabilityStatus,
            isDraft: materials.isDraft,
            ownerName: users.name,
            ownerOrg: users.organization,
          })
          .from(materials)
          .innerJoin(users, eq(users.id, materials.ownerId))
          .where(and(eq(materials.id, materialId), eq(materials.isDemo, ctx.isDemo)))
          .limit(1);

        if (!matRow || matRow.isDraft || matRow.availabilityStatus !== 'available') {
          return {
            output: { error: `Material #${materialId} tidak ditemukan atau sedang tidak tersedia.` },
            status: 'error',
            durationMs: Date.now() - startedAt,
          };
        }

        if (matRow.ownerId === ctx.user.id) {
          const blockedOut = {
            blocked: true,
            message: 'Kamu tidak bisa mengirim permintaan untuk listing milikmu sendiri.',
          };
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: `Ditolak: permintaan ke listing milik sendiri #${materialId}`,
            argsSummary: args,
            resultSummary: blockedOut,
            status: 'blocked',
          });
          return { output: blockedOut, status: 'blocked', durationMs: Date.now() - startedAt };
        }

        const cappedQty = Math.min(requestedQty, matRow.quantity);
        const ownerLabel = matRow.ownerOrg || matRow.ownerName;
        const actionId = `inq-${crypto.randomUUID()}`;
        const pending: AgentPendingConfirmation = {
          actionId,
          actionType: 'create_inquiry',
          title: 'Konfirmasi Permintaan Barang',
          summary: `Usulan kirim permintaan "${matRow.name}" (${cappedQty} ${matRow.unit}) kepada ${ownerLabel}. Belum dikirim sebelum kamu menekan Setuju.`,
          materialId: matRow.id,
          materialName: matRow.name,
          ownerName: ownerLabel,
          requiredMaterial: matRow.name,
          category: matRow.category,
          materialType: matRow.materialType,
          quantity: cappedQty,
          unit: matRow.unit,
          location: formatLocationLabel(matRow.location || 'indonesia'),
          notes: notes || `Halo, saya tertarik memanfaatkan ${matRow.name}.`,
        };

        await db.insert(approvalRequests).values({
          actionId,
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          actionType: pending.actionType,
          title: pending.title.slice(0, 200),
          summary: pending.summary.slice(0, 500),
          payload: pending as unknown as Record<string, unknown>,
          status: 'pending',
        });

        const out = {
          queued: true,
          action_id: actionId,
          status: 'waiting_approval',
          label_status: 'Menunggu Persetujuan Manusia',
          summary: pending.summary,
          catatan_penting: 'Permintaan BELUM dikirim ke pemilik. Pengguna wajib menekan tombol Setujui/Tolak.',
        };

        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Menyiapkan permintaan barang ${actionId} (pending)`,
          argsSummary: args,
          resultSummary: out,
          status: 'completed',
        });

        return {
          output: out,
          status: 'completed',
          pendingConfirmation: pending,
          durationMs: Date.now() - startedAt,
        };
      }

      default:
        return {
          output: { error: `Tool '${toolName}' tidak dikenal.` },
          status: 'error',
          durationMs: Date.now() - startedAt,
        };
    }
  } catch (error) {
    console.error(`Kesalahan eksekusi tool ${toolName}:`, error);
    const msg = error instanceof Error ? error.message : 'Gagal menjalankan tool sistem.';
    await logToolActivity({
      userId: ctx.user.id,
      sessionId: ctx.sessionId,
      stepOrder: ctx.stepOrder,
      toolName,
      action: `Gagal menjalankan ${toolName}`,
      argsSummary: args,
      resultSummary: { error: msg },
      status: 'error',
    });
    return { output: { error: msg }, status: 'error', durationMs: Date.now() - startedAt };
  }
}

export interface RescueAgentLoopResult {
  sessionId: string;
  finalText: string;
  createdProposalId?: number;
  pendingConfirmation: AgentPendingConfirmation | null;
  executedSteps: AgentExecutedStep[];
  items: AgentItemResult[];
  model: string;
}

function summarizeToolOutput(toolName: string, status: 'completed' | 'blocked' | 'error', output: Record<string, unknown>): string {
  if (status === 'blocked') {
    return String(output['message'] || output['error'] || 'Tindakan ditahan oleh gerbang keamanan.');
  }
  if (status === 'error') {
    return String(output['error'] || 'Gagal menjalankan alat.');
  }
  switch (toolName) {
    case 'search_material_inventory': {
      const found = Number(output['total_ditemukan'] ?? 0);
      const region = String(output['wilayah_dicari'] || 'Indonesia');
      const alt = output['alternatif_wilayah_indonesia'] as { jumlah_ditemukan?: number } | undefined;
      return found > 0
        ? `Ditemukan ${found} listing di ${region}.`
        : alt?.jumlah_ditemukan
          ? `0 listing di ${region} (${alt.jumlah_ditemukan} alternatif di wilayah lain).`
          : `0 listing cocok di ${region}.`;
    }
    case 'search_recipient_requirements':
      return `${Number(output['total_kebutuhan'] ?? 0)} kebutuhan ditemukan.`;
    case 'check_material_compatibility':
      return `${Number(output['jumlah_kompatibel'] ?? 0)} kompatibel, ${Number(output['jumlah_ditolak'] ?? 0)} tidak kompatibel.`;
    case 'calculate_aggregation':
      return `${Number(output['total_opsi'] ?? 0)} opsi agregasi dihitung.`;
    case 'create_rescue_proposal':
      return `Proposal ${String(output['proposal_code'] || '')} dibuat (Menunggu Persetujuan Manusia).`;
    case 'queue_material_request_approval':
    case 'queue_item_inquiry_approval':
      return `Menunggu Persetujuan Manusia (${String(output['action_id'] || '')}).`;
    case 'get_rescue_tracking':
      return `${Number(output['total_proposal'] ?? 0)} proposal ditemukan.`;
    case 'update_material_status':
      return output['queued']
        ? `Usulan ubah status material #${String(output['material_id'] || '')} ke ${String(output['proposed_status'] || '')} (Menunggu Persetujuan Manusia).`
        : String(output['message'] || 'Status material belum diubah.');
    default:
      return 'Langkah selesai dijalankan.';
  }
}

export async function executeApprovedRescueProposal(params: {
  user: AppUser;
  sessionId: string;
  action: AgentPendingConfirmation;
}): Promise<{
  ok: boolean;
  reply: string;
  executedSteps: AgentExecutedStep[];
  createdId?: number;
}> {
  const startedAt = Date.now();
  const isAdmin = Boolean(params.user.isAdmin);
  const requestId = Number(params.action.requestId || 0);
  if (!requestId) {
    return {
      ok: false,
      reply: 'ID kebutuhan pada usulan proposal tidak ditemukan. Tidak ada proposal yang dibuat.',
      executedSteps: [],
    };
  }
  const reqRow = await fetchScopedRequest(requestId, Boolean(params.user.isDemo));
  if (!reqRow) {
    return {
      ok: false,
      reply: 'Kebutuhan terkait tidak ditemukan. Tidak ada proposal yang dibuat.',
      executedSteps: [],
    };
  }
  if (reqRow.seekerId !== params.user.id && !isAdmin) {
    return {
      ok: false,
      reply: 'Hanya pemilik kebutuhan yang dapat menyetujui pembuatan proposal ini.',
      executedSteps: [],
    };
  }

  const materialIds = Array.isArray(params.action.materialIds)
    ? Array.from(new Set(params.action.materialIds.map((id) => Number(id)).filter((id) => id > 0)))
    : (params.action.owners || []).map((o) => Number(o.materialId || 0)).filter((id) => id > 0);
  if (materialIds.length === 0) {
    return {
      ok: false,
      reply: 'Daftar material pada usulan proposal kosong. Tidak ada proposal yang dibuat.',
      executedSteps: [],
    };
  }

  const selectedMats = await db
    .select({
      id: materials.id,
      ownerId: materials.ownerId,
      ownerName: users.name,
      ownerOrg: users.organization,
      name: materials.name,
      category: materials.category,
      materialType: materials.materialType,
      quantity: materials.quantity,
      unit: materials.unit,
      color: materials.color,
      condition: materials.condition,
      cleanliness: materials.cleanliness,
      qualityGrade: materials.qualityGrade,
      location: materials.location,
      availabilityStatus: materials.availabilityStatus,
      verificationStatus: materials.verificationStatus,
    })
    .from(materials)
    .innerJoin(users, eq(materials.ownerId, users.id))
    .where(
      and(
        inArray(materials.id, materialIds),
        eq(materials.isDemo, Boolean(params.user.isDemo)),
        eq(materials.isDraft, false),
        or(eq(materials.availabilityStatus, 'available'), eq(materials.availabilityStatus, 'matched')),
      ),
    );

  if (selectedMats.length === 0) {
    return {
      ok: false,
      reply: 'Material pada usulan sudah tidak tersedia. Tidak ada proposal yang dibuat.',
      executedSteps: [],
    };
  }

  const target = toRequirementTarget(reqRow);
  const evaluations = selectedMats.map((m) => evaluateCompatibility(target, m));
  const incompatible = evaluations.filter((e) => !e.isCompatible);
  if (incompatible.length > 0) {
    return {
      ok: false,
      reply: 'Ada material yang sudah tidak cocok dengan kebutuhan. Tidak ada proposal yang dibuat.',
      executedSteps: [],
    };
  }

  const totalQty = Number(selectedMats.reduce((s, m) => s + Number(m.quantity), 0).toFixed(2));
  const avgScore = Math.round(evaluations.reduce((s, e) => s + e.compatibilityScore, 0) / evaluations.length);
  const issues = Array.from(
    new Set(
      evaluations
        .flatMap((e) => e.potentialIssues)
        .concat(
          selectedMats.length > 1
            ? ['Memerlukan persetujuan masing-masing pemilik material dan pihak penerima sebelum eksekusi.']
            : ['Memerlukan persetujuan pemilik material dan pihak penerima sebelum eksekusi.'],
        ),
    ),
  );
  const proposalCode = `SL-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const [createdProposal] = await db
    .insert(rescueProposals)
    .values({
      proposalCode,
      requestId: reqRow.id,
      proposalSummary:
        params.action.proposalSummary ||
        `Proposal agregasi ${totalQty} ${reqRow.unit} untuk ${reqRow.requiredMaterial}`,
      totalQuantity: totalQty,
      unit: reqRow.unit,
      distributionPlan:
        params.action.distributionPlan ||
        params.action.notes ||
        'Koordinasi penjemputan dilakukan setelah seluruh persetujuan diterima.',
      potentialIssues: issues,
      compatibilityScore: avgScore,
      status: 'pending_approval',
      createdBy: 'agent',
      thinkingSummary: params.action.thinkingSummary || '',
      isDemo: Boolean(params.user.isDemo),
    })
    .returning();

  for (const mat of selectedMats) {
    await db.insert(rescueProposalItems).values({
      proposalId: createdProposal.id,
      materialId: mat.id,
      ownerId: mat.ownerId,
      allocatedQuantity: mat.quantity,
      ownerApprovalStatus: 'pending',
    });
  }

  await db.insert(rescueTracking).values({
    proposalId: createdProposal.id,
    status: 'Menunggu Persetujuan',
    notes: `Proposal ${proposalCode} dibuat setelah persetujuan pengguna. Menunggu persetujuan seluruh pemilik material sebelum stok dialokasikan.`,
    updatedBy: params.user.id,
  });

  await db
    .update(materialRequests)
    .set({ status: 'proposal_pending', updatedAt: new Date() })
    .where(eq(materialRequests.id, reqRow.id));

  await logToolActivity({
    userId: params.user.id,
    sessionId: params.sessionId,
    stepOrder: 1,
    toolName: 'create_rescue_proposal',
    action: `Membuat proposal ${proposalCode} setelah pengguna menekan tombol Setuju`,
    argsSummary: { requestId: reqRow.id, materialIds },
    resultSummary: { proposal_id: createdProposal.id, proposal_code: proposalCode },
    status: 'completed',
  });

  return {
    ok: true,
    createdId: createdProposal.id,
    executedSteps: [
      {
        stepNumber: 1,
        label: 'Membuat proposal penyelamatan',
        toolName: 'create_rescue_proposal',
        status: 'done',
        detail: `Proposal ${proposalCode} (${totalQty} ${reqRow.unit}) tersimpan menunggu persetujuan pemilik.`,
        durationMs: Date.now() - startedAt,
      },
    ],
    reply: `Proposal ${proposalCode} untuk ${totalQty} ${reqRow.unit} ${reqRow.requiredMaterial} sudah disimpan dan menunggu persetujuan pemilik. Langkah berikutnya, pantau balasan pemilik di tab Permintaan & Tracking.`,
  };
}

function ensureHonestPendingWording(
  text: string,
  hasPendingApproval: boolean,
): string {
  const cleaned = formatPlainAgentReply(text, 4);
  if (!hasPendingApproval) return cleaned;
  const prematureClaim =
    /(?<!belum\s)(?<!tidak\s)\b(sudah|telah|berhasil)\s+(dilakukan|disimpan|dikirim|dikirimkan|diubah|direservasi|dieksekusi|dicatat|diproses|disetujui)\b/i;
  if (!prematureClaim.test(cleaned)) return cleaned;
  const shortened = formatPlainAgentReply(cleaned, 3);
  return formatPlainAgentReply(
    `Usulan ini belum disimpan atau dikirim karena menunggu kamu menekan tombol Setuju atau Tolak pada kartu di bawah. ${shortened}`,
    4,
  );
}

export function isSimpleGreeting(text: string): boolean {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!normalized || normalized.length > 48) return false;
  return /^(halo|hai|hi|hello|hey|assalamualaikum|assalamu'?alaikum|selamat pagi|selamat siang|selamat sore|selamat malam|pagi|siang|sore|malam|tes|test|permisi|apa kabar|halo kak|hai kak|halo min|hai min|halo admin|hai admin)[!.?,\s]*$/.test(
    normalized,
  );
}

export async function runRescueAgentLoop(params: {
  user: AppUser;
  isDemo: boolean;
  goal: string;
  sessionId?: string;
  providerMode?: AgentProviderMode;
  requestId?: number;
  deadlineAt?: number;
  signal?: AbortSignal;
  emit: (event: AgentStreamEvent) => void;
}): Promise<RescueAgentLoopResult> {
  const cfg = getDeepSeekConfig();
  if (!cfg) {
    throw new Error(
      'API key LLM belum dikonfigurasi.',
    );
  }
  const model = cfg.model;
  const sessionId = params.sessionId?.trim() || `agent-${crypto.randomUUID()}`;
  const deadlineAt = params.deadlineAt ?? Date.now() + 75_000;
  const providerMode: AgentProviderMode =
    params.providerMode ||
    (cfg.model.toLowerCase().includes('deepseek') || cfg.baseUrl.toLowerCase().includes('deepseek')
      ? 'deepseek'
      : 'openai-compatible');

  await db.insert(agentSessions).values({
    userId: params.user.id,
    scope: params.isDemo ? 'demo' : 'live',
    title: params.goal.slice(0, 120),
    status: 'active',
  });

  // Fast-path untuk sapaan sederhana: 1 panggilan LLM ringan tanpa schema 11 tool
  if (!params.requestId && isSimpleGreeting(params.goal)) {
    const remainingMs = deadlineAt - Date.now();
    if (params.signal?.aborted || remainingMs <= 1_500) {
      throw new Error('TIMEOUT: Batas total waktu agen 75 detik tercapai.');
    }
    const greetingSystemPrompt =
      `Kamu adalah Asisten Pencari & Penyelamat SECOND LIFE (platform sirkulasi sisa kain & material UMKM, fokus MVP di Kota Samarinda, Kalimantan Timur). ` +
      `Balas sapaan "${params.user.name}" dalam Bahasa Indonesia santai dan sopan, maksimal 2 sampai 3 kalimat pendek. ` +
      `Jangan gunakan Markdown (tanpa #, **, daftar bullet, atau tabel) dan jangan gunakan emoji. ` +
      `Tawarkan bantuan singkat seperti mencari stok sisa kain atau menyiapkan usulan yang menunggu tombol Setuju. ` +
      `Jangan memanggil alat, jangan mengarang stok, dan jangan menyebut nama model/provider AI.`;
    const response = await callDeepSeekChat({
      messages: [
        { role: 'system', content: greetingSystemPrompt },
        { role: 'user', content: params.goal },
      ],
      temperature: 0.4,
      maxTokens: 160,
      timeoutMs: Math.min(12_000, Math.max(2_500, remainingMs - 1_000)),
      maxRetries: remainingMs > 12_000 ? 1 : 0,
      maxQueueWaitMs: Math.min(4_000, Math.max(1_000, remainingMs - 2_000)),
      signal: params.signal,
    });
    const finalText = formatPlainAgentReply(
      response.content ||
        `Halo ${params.user.name}. Ada sisa kain atau material yang sedang kamu cari? Aku bisa bantu cek stok dan siapkan usulan yang baru dijalankan setelah kamu menekan Setuju.`,
      4,
    );
    return {
      sessionId,
      finalText,
      pendingConfirmation: null,
      executedSteps: [],
      items: [],
      model: response.model || model,
    };
  }

  // Guard keras: jika user hanya mengetik kata persetujuan ("setuju", "ya", "ok") di chat, jangan pernah mengeksekusi lewat teks.
  if (!params.requestId && isTextApprovalAttempt(params.goal)) {
    const [pendingRow] = await db
      .select({ actionId: approvalRequests.actionId })
      .from(approvalRequests)
      .where(and(eq(approvalRequests.userId, params.user.id), eq(approvalRequests.status, 'pending')))
      .orderBy(desc(approvalRequests.createdAt))
      .limit(1);
    if (pendingRow) {
      return {
        sessionId,
        finalText:
          'Persetujuan lewat teks di chat tidak dijalankan demi keamanan data. Silakan tekan tombol Setuju, Ubah, atau Tolak langsung pada kartu usulan.',
        pendingConfirmation: null,
        executedSteps: [],
        items: [],
        model,
      };
    }
  }

  const systemInstruction = `Kamu adalah Asisten Pencari & Penyelamat SECOND LIFE. Gunakan Bahasa Indonesia santai dan sopan.

ATURAN GAYA JAWABAN (WAJIB):
- Maksimal 4 kalimat pendek.
- Tanpa Markdown (dilarang memakai #, **, *, backtick, daftar bullet, nomor, atau tabel) dan tanpa emoji.
- Rincian stok sudah ditampilkan lewat kartu produk di bawah chat, jadi jangan menulis ulang daftar stok, harga satu per satu, atau tabel di teks.
- Jika hasil pencarian menunjukkan lokasi_berbeda_dengan_user bernilai true, sebutkan perbedaan lokasi user dan lokasi stok dalam satu kalimat pendek.

CAKUPAN WILAYAH:
Fokus MVP saat ini adalah sirkulasi sisa kain UMKM di Kota Samarinda, Kalimantan Timur, dengan referensi wilayah 38 provinsi Indonesia yang siap diperluas. Jangan mengklaim seluruh wilayah Indonesia sudah aktif digunakan. Sebut jarak garis lurus hanya bila tersedia di hasil alat.

ATURAN HUMAN-IN-THE-LOOP (WAJIB):
1. Tool baca boleh dijalankan otomatis: search_material_inventory, search_recipient_requirements, check_material_compatibility, calculate_aggregation, dan get_rescue_tracking. Selalu panggil search_material_inventory sebelum menyebutkan barang apa pun dan jangan mengarang stok, harga, pemilik, atau jarak.
2. Semua perubahan data (catat kebutuhan, kirim permintaan barang, buat proposal, ubah status) hanya boleh diusulkan lewat queue_material_request_approval, queue_item_inquiry_approval, update_material_status, atau create_rescue_proposal yang semuanya masuk antrean persetujuan manusia.
3. Jangan pernah mengatakan sudah disimpan, sudah dikirim, sudah diubah, sudah dibuat, atau sudah disetujui sebelum pengguna menekan tombol Setuju pada kartu.
4. Jika pengguna mengetik setuju, ya, ok, atau tolak di chat, jangan mengeksekusi atau mengklaim disetujui. Ingatkan dengan singkat agar menekan tombol Setuju atau Tolak pada kartu usulan.
5. Jika stok yang dicari ditemukan lewat gabungan beberapa pemilik atau belum cukup, sebutkan singkat dan langsung usulkan lewat queue_material_request_approval dengan menyertakan material_ids dari hasil pencarian agar kartu Setuju, Ubah, Tolak muncul.
6. Pisahkan makanan layak dari sisa organik kompos. Jangan menyebut nama provider atau model AI eksternal.

Pengguna saat ini: ${params.user.name} (${params.user.role === 'seeker' ? 'Pencari barang' : params.user.role === 'both' ? 'Menawarkan & mencari' : 'Menawarkan barang'}, lokasi: ${formatLocationLabel(params.user.regencyId || params.user.location)}). Mode: ${params.isDemo ? 'DATA SIMULASI' : 'DATA AKUN NYATA'}.`;

  const userPrompt = params.requestId
    ? `${params.goal}\n\n(Fokus pada kebutuhan material dengan request_id: ${params.requestId})`
    : params.goal;

  params.emit({
    type: 'stage',
    data: { stage: 'Memahami Permintaan', detail: 'LLM menyusun rencana dan memilih alat yang sesuai...' },
  });

  const deepSeekTools = AGENT_TOOLS_DECLARATIONS.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters as Record<string, unknown>,
    },
  }));

  const messages: DeepSeekChatMessage[] = [
    { role: 'system', content: systemInstruction },
    { role: 'user', content: userPrompt },
  ];

  let stepOrder = 0;
  let createdProposalId: number | undefined;
  let pendingConfirmation: AgentPendingConfirmation | null = null;
  const executedSteps: AgentExecutedStep[] = [];
  const itemsById = new Map<number, AgentItemResult>();
  const maxTurns = 7;

  const stageMap: Record<string, string> = {
    search_material_inventory: 'Mencari Inventaris',
    search_recipient_requirements: 'Membaca Kebutuhan',
    check_material_compatibility: 'Memeriksa Kompatibilitas',
    calculate_aggregation: 'Menghitung Agregasi Mikro',
    create_rescue_proposal: 'Menyusun Proposal',
    record_human_approval: 'Gerbang Persetujuan Manusia',
    execute_approved_rescue: 'Memeriksa Izin Eksekusi',
    update_material_status: 'Memperbarui Status Material',
    get_rescue_tracking: 'Memeriksa Pelacakan',
    queue_material_request_approval: 'Menyiapkan Persetujuan Kebutuhan',
    queue_item_inquiry_approval: 'Menyiapkan Persetujuan Permintaan Barang',
  };

  for (let turn = 0; turn < maxTurns; turn++) {
    const remainingMs = deadlineAt - Date.now();
    if (params.signal?.aborted || remainingMs <= 1_500) {
      throw new Error('TIMEOUT: Batas total waktu agen 75 detik tercapai.');
    }

    const waitingForHuman = Boolean(pendingConfirmation);
    const response = await callDeepSeekChat({
      messages: waitingForHuman
        ? [
            ...messages,
            {
              role: 'system',
              content:
                'Usulan perubahan data sudah berada di antrean Menunggu Persetujuan Manusia. Jangan memanggil tool lagi. Jawab maksimal 4 kalimat pendek dalam Bahasa Indonesia santai dan sopan, tanpa Markdown (tanpa #, **, daftar, tabel) dan tanpa emoji. Jangan menulis ulang daftar stok karena sudah tampil di kartu. Sampaikan tegas bahwa belum ada data yang berubah sebelum pengguna menekan tombol Setuju atau Tolak pada kartu, dan sebut satu kalimat jika lokasi user berbeda dengan lokasi stok.',
            },
          ]
        : messages,
      tools: waitingForHuman ? undefined : deepSeekTools,
      temperature: 0.2,
      timeoutMs: Math.min(28_000, Math.max(2_000, remainingMs - 1_000)),
      maxRetries: remainingMs > 15_000 ? 1 : 0,
      maxQueueWaitMs: Math.min(10_000, Math.max(1_500, remainingMs - 2_000)),
      signal: params.signal,
    });

    if (response.reasoningContent) {
      params.emit({
        type: 'thinking',
        data: { turn: turn + 1, summary: response.reasoningContent },
      });
    }

    const toolCalls = waitingForHuman ? [] : response.toolCalls;
    if (toolCalls.length === 0) {
      const rawFinal = response.content || 'Proses analisis selesai.';
      const finalText = ensureHonestPendingWording(rawFinal, Boolean(pendingConfirmation || createdProposalId));
      return {
        sessionId,
        finalText,
        createdProposalId,
        pendingConfirmation,
        executedSteps,
        items: Array.from(itemsById.values()),
        model: response.model || model,
      };
    }

    messages.push({
      role: 'assistant',
      content: response.content || null,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.function.arguments ? (JSON.parse(tc.function.arguments) as Record<string, unknown>) : {};
      } catch {
        parsedArgs = {};
      }
      const call = {
        id: tc.id,
        name: tc.function.name,
        arguments: parsedArgs,
      };
      stepOrder += 1;
      const stageLabel = stageMap[call.name] || call.name;

      params.emit({
        type: 'stage',
        data: { stage: stageLabel, tool: call.name },
      });

      params.emit({
        type: 'tool_call',
        data: {
          stepOrder,
          toolName: call.name,
          arguments: call.arguments ?? {},
        },
      });

      const execution = await executeAgentTool(
        call.name,
        (call.arguments ?? {}) as Record<string, unknown>,
        {
          user: params.user,
          isDemo: params.isDemo,
          sessionId,
          stepOrder,
        },
      );

      const stepDetail = summarizeToolOutput(call.name, execution.status, execution.output);

      // Catat setiap tool call tepat SEKALI ke tabel agent_tool_calls
      await recordAgentToolCall({
        userId: params.user.id,
        sessionId,
        stepNumber: stepOrder,
        providerMode,
        toolName: call.name,
        inputSummary: parsedArgs,
        outputSummary: {
          status: execution.status,
          detail: stepDetail.slice(0, 200),
          ...(execution.createdProposalId ? { createdProposalId: execution.createdProposalId } : {}),
          ...(execution.pendingConfirmation ? { actionId: execution.pendingConfirmation.actionId } : {}),
        },
        status:
          execution.status === 'blocked'
            ? 'blocked'
            : execution.status === 'error'
              ? 'error'
              : 'done',
        durationMs: execution.durationMs,
      });

      executedSteps.push({
        stepNumber: stepOrder,
        label: stageLabel,
        toolName: call.name,
        status: execution.status === 'completed' ? 'done' : 'warning',
        detail: stepDetail,
        durationMs: execution.durationMs,
      });

      if (execution.uiItems && execution.uiItems.length > 0) {
        for (const item of execution.uiItems) {
          itemsById.set(item.id, item);
        }
      }

      if (execution.createdProposalId) {
        createdProposalId = execution.createdProposalId;
        params.emit({
          type: 'proposal_created',
          data: { proposalId: execution.createdProposalId, summary: execution.output },
        });
      }

      if (execution.pendingConfirmation) {
        pendingConfirmation = execution.pendingConfirmation;
        params.emit({
          type: 'approval_required',
          data: { action: execution.pendingConfirmation },
        });
      }

      params.emit({
        type: 'tool_result',
        data: {
          stepOrder,
          toolName: call.name,
          status: execution.status,
          detail: stepDetail,
          durationMs: execution.durationMs,
          result: execution.output,
        },
      });

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.name,
        content: JSON.stringify(execution.output),
      });
    }
  }

  const fallbackMsg = 'Agen telah mencapai batas langkah eksekusi. Silakan tinjau hasil alat dan permintaan persetujuan yang tersedia.';
  return {
    sessionId,
    finalText: fallbackMsg,
    createdProposalId,
    pendingConfirmation,
    executedSteps,
    items: Array.from(itemsById.values()),
    model,
  };
}
