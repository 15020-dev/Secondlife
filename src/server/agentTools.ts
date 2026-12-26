import { eq, and, desc, inArray } from 'drizzle-orm';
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
  rescueTracking,
  agentActivityLogs,
  agentSessions,
} from '../db/schema.ts';
import {
  evaluateCompatibility,
  calculateMicroAggregation,
  type MaterialCandidate,
  type RequirementTarget,
} from './matching.ts';
import {
  callDeepSeekChat,
  getDeepSeekConfig,
  type DeepSeekChatMessage,
} from './agent/adapter.ts';
import type { AppUser } from '../middleware/auth.ts';
import { formatLocationLabel, normalizeLocation } from '../shared/constants.ts';
import { computeStraightLineDistanceKm, formatStraightLineDistanceNote } from '../shared/locationUtils.ts';
import { getRegionDirectoryCache, parseIndonesianLocationsFromText } from './locationService.ts';

export interface AgentStreamEvent {
  type:
    | 'stage'
    | 'thinking'
    | 'tool_call'
    | 'tool_result'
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
      'Mencari barang, material sisa (ITEMS), makanan layak/organik (FOOD), atau jasa daur ulang (SERVICE) yang tersedia di seluruh Indonesia pada basis data SECOND LIFE. Mendukung filter grup, kategori, jenis bahan, kata kunci, jumlah minimum, kondisi, kebersihan, dan wilayah (kota/kabupaten atau provinsi di Indonesia).',
    parameters: {
      type: 'object',
      properties: {
        listing_group: { type: 'string', description: 'ITEMS, FOOD, atau SERVICE (opsional).' },
        keyword: { type: 'string', description: 'Kata kunci nama barang atau jenis (opsional, misal: kardus, katun, botol, kompos).' },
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
      'Membuat proposal penyelamatan material baru di basis data dengan status MENUNGGU PERSETUJUAN MANUSIA. Tidak pernah mengalokasikan stok secara otomatis.',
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
      'Memperbarui status ketersediaan material sesuai peristiwa nyata yang tervalidasi di basis data (bukan spekulasi).',
    parameters: {
      type: 'object',
      properties: {
        material_id: { type: 'number', description: 'ID material.' },
        status: { type: 'string', description: 'available, matched, pending_approval, allocated, in_transit, rescued.' },
      },
      required: ['material_id', 'status'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_rescue_tracking',
    description: 'Mengambil status pelacakan dan riwayat persetujuan suatu proposal penyelamatan.',
    parameters: {
      type: 'object',
      properties: {
        proposal_id: { type: 'number', description: 'ID proposal (opsional; kosongkan untuk melihat semua proposal di ruang kerja).' },
      },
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
    })
    .from(materials)
    .innerJoin(users, eq(materials.ownerId, users.id))
    .where(eq(materials.isDemo, isDemo))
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
}> {
  const args = rawArgs || {};

  try {
    switch (toolName) {
      case 'search_material_inventory': {
        const all = await fetchScopedMaterials(ctx.isDemo);
        const regionCache = await getRegionDirectoryCache();
        const regCoordMap = new Map(regionCache.regencies.map((r) => [r.id, r]));
        const provCoordMap = new Map(regionCache.provinces.map((p) => [p.id, p]));

        const groupFilter = String(args['listing_group'] || '').trim().toUpperCase();
        const keywordFilter = String(args['keyword'] || '').trim().toLowerCase();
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

        const matchesNonLocationFilters = (m: (typeof all)[number]) => {
          if (m.availabilityStatus !== 'available' && m.availabilityStatus !== 'matched') return false;
          if (groupFilter && groupFilter !== 'SEMUA' && groupFilter !== 'ALL' && m.listingGroup.toUpperCase() !== groupFilter) {
            return false;
          }
          if (keywordFilter) {
            const hay = `${m.name} ${m.category} ${m.materialType} ${m.handlingRule} ${m.location}`.toLowerCase();
            if (!hay.includes(keywordFilter)) return false;
          }
          if (catFilter && !m.category.toLowerCase().includes(catFilter) && !m.name.toLowerCase().includes(catFilter)) {
            return false;
          }
          if (typeFilter && !m.materialType.toLowerCase().includes(typeFilter)) return false;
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

        const out = {
          wilayah_dicari: requestedLabel,
          total_ditemukan: summaryItems.length,
          total_berat_tersedia: Number(summaryItems.reduce((acc, i) => acc + i.quantity, 0).toFixed(2)),
          materials: summaryItems,
          ...(alternatifWilayahLain ? { alternatif_wilayah_indonesia: alternatifWilayahLain } : {}),
          catatan:
            summaryItems.length === 0
              ? alternatifWilayahLain && alternatifWilayahLain.jumlah_ditemukan > 0
                ? `Belum ditemukan di ${requestedLabel}, namun ditemukan ${alternatifWilayahLain.jumlah_ditemukan} pilihan nyata di wilayah Indonesia lainnya. Sampaikan dengan jujur disertai jarak garis lurus (bila tersedia) dan tawarkan koordinasi pengiriman antarwilayah.`
                : `Belum ada barang yang cocok di ${requestedLabel} saat ini. Sampaikan dengan jujur dan sarankan memperluas pencarian atau menambahkan kebutuhan.`
              : `Data diambil langsung dari daftar barang SECOND LIFE (${requestedLabel}).`,
        };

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
        return { output: out, status: 'completed' };
      }

      case 'search_recipient_requirements': {
        const reqId = Number(args['request_id'] || 0);
        const rows = await db
          .select({
            id: materialRequests.id,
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
          .where(
            reqId > 0
              ? and(eq(materialRequests.id, reqId), eq(materialRequests.isDemo, ctx.isDemo))
              : eq(materialRequests.isDemo, ctx.isDemo),
          )
          .orderBy(desc(materialRequests.createdAt));

        const out = {
          total_kebutuhan: rows.length,
          requirements: rows,
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: 'Mengambil daftar kebutuhan material penerima',
          argsSummary: args,
          resultSummary: { total_kebutuhan: rows.length },
          status: 'completed',
        });
        return { output: out, status: 'completed' };
      }

      case 'check_material_compatibility': {
        const requestId = Number(args['request_id']);
        const reqRow = await fetchScopedRequest(requestId, ctx.isDemo);
        if (!reqRow) {
          return {
            output: { error: `Kebutuhan dengan ID ${requestId} tidak ditemukan.` },
            status: 'error',
          };
        }
        const allMats = await fetchScopedMaterials(ctx.isDemo);
        const specifiedIds = Array.isArray(args['material_ids'])
          ? args['material_ids'].map((id) => Number(id)).filter((id) => id > 0)
          : [];
        const pool = specifiedIds.length > 0 ? allMats.filter((m) => specifiedIds.includes(m.id)) : allMats;
        const target = toRequirementTarget(reqRow);

        const results = pool.map((m) => evaluateCompatibility(target, m));

        // Simpan pembaruan skor ke material_matches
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

        const compatible = results.filter((r) => r.isCompatible);
        const rejected = results.filter((r) => !r.isCompatible);
        const out = {
          request_id: reqRow.id,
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
          action: 'Menjalankan mesin kompatibilitas deterministik',
          argsSummary: args,
          resultSummary: {
            kompatibel: compatible.length,
            ditolak: rejected.length,
          },
          status: 'completed',
        });
        return { output: out, status: 'completed' };
      }

      case 'calculate_aggregation': {
        const requestId = Number(args['request_id']);
        const reqRow = await fetchScopedRequest(requestId, ctx.isDemo);
        if (!reqRow) {
          return {
            output: { error: `Kebutuhan dengan ID ${requestId} tidak ditemukan.` },
            status: 'error',
          };
        }
        const allMats = await fetchScopedMaterials(ctx.isDemo);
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
        return { output: out, status: 'completed' };
      }

      case 'create_rescue_proposal': {
        const requestId = Number(args['request_id']);
        const reqRow = await fetchScopedRequest(requestId, ctx.isDemo);
        if (!reqRow) {
          return {
            output: { error: `Kebutuhan dengan ID ${requestId} tidak ditemukan.` },
            status: 'error',
          };
        }

        const requestedIds = Array.isArray(args['material_ids'])
          ? Array.from(new Set(args['material_ids'].map((id) => Number(id)).filter((id) => id > 0)))
          : [];
        if (requestedIds.length === 0) {
          return {
            output: { error: 'Daftar material_ids tidak boleh kosong untuk membuat proposal.' },
            status: 'error',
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
          .where(and(inArray(materials.id, requestedIds), eq(materials.isDemo, ctx.isDemo)));

        if (selectedMats.length === 0) {
          return {
            output: { error: 'Tidak ada material valid yang ditemukan untuk proposal ini.' },
            status: 'error',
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
          return { output: { error: msg, blocked_by_compatibility_guard: true }, status: 'blocked' };
        }

        const totalQty = Number(selectedMats.reduce((s, m) => s + Number(m.quantity), 0).toFixed(2));
        const avgScore = Math.round(
          evaluations.reduce((s, e) => s + e.compatibilityScore, 0) / evaluations.length,
        );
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
            proposalSummary: String(args['proposal_summary'] || `Proposal agregasi ${totalQty} ${reqRow.unit} untuk ${reqRow.requiredMaterial}`),
            totalQuantity: totalQty,
            unit: reqRow.unit,
            distributionPlan: String(args['distribution_plan'] || 'Koordinasi penjemputan dilakukan setelah seluruh persetujuan diterima.'),
            potentialIssues: issues,
            compatibilityScore: avgScore,
            status: 'pending_approval',
            createdBy: 'agent',
            thinkingSummary: String(args['thinking_summary'] || ''),
            isDemo: ctx.isDemo,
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

        // Catat linimasa tracking awal
        await db.insert(rescueTracking).values({
          proposalId: createdProposal.id,
          status: 'Menunggu Persetujuan',
          notes: `Proposal ${proposalCode} dibuat oleh Agen Penyelamat AI. Menunggu persetujuan seluruh pemilik material dan penerima. Stok belum dialokasikan.`,
          updatedBy: ctx.user.id,
        });

        await db
          .update(materialRequests)
          .set({ status: 'proposal_pending', updatedAt: new Date() })
          .where(eq(materialRequests.id, reqRow.id));

        const out = {
          proposal_id: createdProposal.id,
          proposal_code: createdProposal.proposalCode,
          status: 'pending_approval',
          label_status: 'Menunggu Persetujuan Manusia',
          total_quantity: totalQty,
          unit: reqRow.unit,
          compatibility_score: avgScore,
          sources: selectedMats.map((m) => ({
            material_id: m.id,
            name: m.name,
            owner: m.ownerOrg || m.ownerName,
            quantity: m.quantity,
            unit: m.unit,
          })),
          catatan_penting: 'Stok BELUM dialokasikan. Wajib menunggu persetujuan manusia dari setiap pemilik dan penerima.',
        };

        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Membuat proposal ${proposalCode} (menunggu persetujuan manusia)`,
          argsSummary: args,
          resultSummary: {
            proposal_id: createdProposal.id,
            proposal_code: proposalCode,
            total_quantity: totalQty,
            sources: selectedMats.length,
          },
          status: 'completed',
        });

        return { output: out, status: 'completed', createdProposalId: createdProposal.id };
      }

      case 'record_human_approval': {
        const confirmed = Boolean(args['explicit_human_confirmation']);
        if (!confirmed) {
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: 'Gerbang keamanan memblokir persetujuan otomatis oleh AI',
            argsSummary: args,
            resultSummary: { blocked: true, reason: 'explicit_human_confirmation bernilai false' },
            status: 'blocked',
          });
          return {
            output: {
              blocked: true,
              message:
                'Ditolak oleh Gerbang Kendali Manusia: AI tidak boleh menyetujui proposal atas nama pengguna. Silakan arahkan pengguna menekan tombol Setujui/Tolak pada panel Persetujuan.',
            },
            status: 'blocked',
          };
        }

        const out = {
          recorded: false,
          message:
            'Untuk menjaga integritas audit human-in-the-loop, keputusan akhir tetap direkam langsung melalui tombol verifikasi pengguna pada antarmuka Persetujuan.',
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: 'Mengarahkan persetujuan ke tombol verifikasi manusia',
          argsSummary: args,
          resultSummary: out,
          status: 'blocked',
        });
        return { output: out, status: 'blocked' };
      }

      case 'execute_approved_rescue': {
        const proposalId = Number(args['proposal_id']);
        const [prop] = await db
          .select()
          .from(rescueProposals)
          .where(and(eq(rescueProposals.id, proposalId), eq(rescueProposals.isDemo, ctx.isDemo)))
          .limit(1);

        if (!prop) {
          return { output: { error: `Proposal ID ${proposalId} tidak ditemukan.` }, status: 'error' };
        }

        const items = await db
          .select()
          .from(rescueProposalItems)
          .where(eq(rescueProposalItems.proposalId, prop.id));
        const propApprovals = await db
          .select()
          .from(approvals)
          .where(eq(approvals.proposalId, prop.id));

        const allOwnersApproved = items.length > 0 && items.every((i) => i.ownerApprovalStatus === 'approved');
        const seekerApproved = propApprovals.some((a) => a.actorRole === 'seeker' && a.decision === 'approved');

        if (!allOwnersApproved || !seekerApproved) {
          const pendingOwners = items.filter((i) => i.ownerApprovalStatus !== 'approved').length;
          const out = {
            executed: false,
            blocked_by_approval_gate: true,
            pending_owners: pendingOwners,
            seeker_approved: seekerApproved,
            message:
              'Eksekusi dihentikan oleh gerbang persetujuan: seluruh pemilik material dan penerima wajib menyetujui proposal terlebih dahulu.',
          };
          await logToolActivity({
            userId: ctx.user.id,
            sessionId: ctx.sessionId,
            stepOrder: ctx.stepOrder,
            toolName,
            action: `Gerbang persetujuan menahan eksekusi proposal ${prop.proposalCode}`,
            argsSummary: args,
            resultSummary: out,
            status: 'blocked',
          });
          return { output: out, status: 'blocked' };
        }

        for (const item of items) {
          await db
            .update(materials)
            .set({ availabilityStatus: 'allocated', updatedAt: new Date() })
            .where(eq(materials.id, item.materialId));
        }

        await db
          .update(rescueProposals)
          .set({ status: 'approved', updatedAt: new Date() })
          .where(eq(rescueProposals.id, prop.id));

        await db.insert(rescueTracking).values({
          proposalId: prop.id,
          status: 'Disetujui',
          notes: `Seluruh persetujuan terverifikasi. Stok material pada proposal ${prop.proposalCode} resmi dialokasikan.`,
          updatedBy: ctx.user.id,
        });

        const out = {
          executed: true,
          proposal_code: prop.proposalCode,
          new_status: 'Disetujui',
          allocated_items: items.length,
        };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Mengeksekusi alokasi proposal ${prop.proposalCode} yang telah disetujui`,
          argsSummary: args,
          resultSummary: out,
          status: 'completed',
        });
        return { output: out, status: 'completed' };
      }

      case 'update_material_status': {
        const materialId = Number(args['material_id']);
        const newStatus = String(args['status'] || '');
        const allowed = ['available', 'matched', 'pending_approval', 'allocated', 'in_transit', 'rescued'];
        if (!allowed.includes(newStatus)) {
          return { output: { error: `Status '${newStatus}' tidak valid.` }, status: 'error' };
        }
        // Jangan izinkan AI memindahkan langsung ke 'allocated' / 'rescued' tanpa proposal disetujui
        if (newStatus === 'allocated' || newStatus === 'rescued' || newStatus === 'in_transit') {
          return {
            output: {
              blocked: true,
              message:
                'Status distribusi/alokasi hanya dapat diperbarui melalui alur Persetujuan dan Pelacakan yang sudah terverifikasi manusia.',
            },
            status: 'blocked',
          };
        }
        await db
          .update(materials)
          .set({ availabilityStatus: newStatus, updatedAt: new Date() })
          .where(and(eq(materials.id, materialId), eq(materials.isDemo, ctx.isDemo)));

        const out = { updated: true, material_id: materialId, new_status: newStatus };
        await logToolActivity({
          userId: ctx.user.id,
          sessionId: ctx.sessionId,
          stepOrder: ctx.stepOrder,
          toolName,
          action: `Memperbarui status material #${materialId} ke ${newStatus}`,
          argsSummary: args,
          resultSummary: out,
          status: 'completed',
        });
        return { output: out, status: 'completed' };
      }

      case 'get_rescue_tracking': {
        const proposalId = Number(args['proposal_id'] || 0);
        const props = await db
          .select()
          .from(rescueProposals)
          .where(
            proposalId > 0
              ? and(eq(rescueProposals.id, proposalId), eq(rescueProposals.isDemo, ctx.isDemo))
              : eq(rescueProposals.isDemo, ctx.isDemo),
          )
          .orderBy(desc(rescueProposals.createdAt));

        const results = [];
        for (const p of props) {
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
          action: 'Mengambil status pelacakan distribusi terbaru',
          argsSummary: args,
          resultSummary: { total_proposal: results.length },
          status: 'completed',
        });
        return { output: out, status: 'completed' };
      }

      default:
        return { output: { error: `Tool '${toolName}' tidak dikenal.` }, status: 'error' };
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
    return { output: { error: msg }, status: 'error' };
  }
}

export async function runRescueAgentLoop(params: {
  user: AppUser;
  isDemo: boolean;
  goal: string;
  requestId?: number;
  emit: (event: AgentStreamEvent) => void;
}) {
  const cfg = getDeepSeekConfig();
  if (!cfg) {
    throw new Error(
      'Layanan perencanaan lanjutan sedang tidak tersedia saat ini. Silakan gunakan pencarian cerdas SECOND LIFE AI.',
    );
  }
  const model = cfg.model;
  const sessionId = `agent-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

  await db.insert(agentSessions).values({
    userId: params.user.id,
    scope: params.isDemo ? 'demo' : 'live',
    title: params.goal.slice(0, 120),
    status: 'active',
  });

  const systemInstruction = `Kamu adalah **Asisten Pencari & Penyelamat SECOND LIFE** — teman komunitas ramah yang membantu warga dan UMKM menemukan barang, sisa kain, makanan layak, sisa organik kompos, atau jasa pendukung. Gunakan Bahasa Indonesia sehari-hari yang santai, sopan, dan jelas.

CAKUPAN WILAYAH NASIONAL:
SECOND LIFE melayani seluruh Indonesia (38 provinsi dan 514 kabupaten/kota). Bantu pengguna di kota mana pun di Indonesia tanpa membatasi wilayah tertentu.
- Selalu jujur tentang wilayah, jarak garis lurus (Haversine) bila koordinat tersedia, dan hasil nyata di database.

PRINSIP UTAMA:
"AI membantu mencari dan menyusun rencana. Sistem mengecek kecocokan. Manusia yang memutuskan."

ATURAN JUJUR & AMAN:
1. Selalu panggil \`search_material_inventory\` sebelum menyebutkan barang apa pun. JANGAN pernah mengarang stok, harga, jarak, nama pemilik, atau hasil yang tidak ada di basis data.
2. Kalau barang yang dicari tidak ketemu, bilang terus terang belum ada di daftar saat ini.
3. Pisahkan dengan tegas makanan layak dikonsumsi dari sisa organik untuk kompos — jangan pernah menyatukan keduanya.
4. Untuk skenario kebutuhan kain/material yang tercatat, panggil \`search_recipient_requirements\`, lalu \`check_material_compatibility\` dan \`calculate_aggregation\`. Jelaskan singkat kenapa barang yang tidak cocok dilewati.
5. Jika ada kombinasi cocok untuk kebutuhan terdaftar, panggil \`create_rescue_proposal\` supaya statusnya **Menunggu Persetujuan Manusia**.
6. Jangan pernah menyetujui atau menjalankan alokasi sendiri tanpa persetujuan manusia.
7. Sebut harga hanya bila tercatat dan lebih dari Rp0 dengan format seperti "Rp25.000" atau "Rp150.000". Jika data lama belum memiliki harga valid, tulis "Harga perlu diperbarui". Jangan menawarkan opsi gratis untuk penawaran baru.

Pengguna saat ini: ${params.user.name} (${params.user.role === 'seeker' ? 'Pencari barang' : params.user.role === 'both' ? 'Menawarkan & mencari' : 'Menawarkan barang'}, lokasi: ${formatLocationLabel(params.user.location)}). Mode: ${params.isDemo ? 'DATA SIMULASI' : 'DATA AKUN NYATA'}.`;

  const userPrompt = params.requestId
    ? `${params.goal}\n\n(Fokus pada kebutuhan material dengan request_id: ${params.requestId})`
    : params.goal;

  params.emit({
    type: 'stage',
    data: { stage: 'Memahami Permintaan', detail: 'Menyiapkan rencana analisis dan pencocokan cerdas...' },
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
  const maxTurns = 7;

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await callDeepSeekChat({
      messages,
      tools: deepSeekTools,
      temperature: 0.2,
      timeoutMs: 30_000,
    });

    if (response.reasoningContent) {
      params.emit({
        type: 'thinking',
        data: { turn: turn + 1, summary: response.reasoningContent },
      });
    }

    const toolCalls = response.toolCalls;
    if (toolCalls.length === 0) {
      const finalText = response.content || 'Proses analisis selesai.';
      params.emit({
        type: 'message',
        data: { text: finalText, createdProposalId },
      });
      params.emit({
        type: 'done',
        data: { sessionId, createdProposalId },
      });
      return { sessionId, finalText, createdProposalId, model: response.model || model };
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
      };

      params.emit({
        type: 'stage',
        data: { stage: stageMap[call.name] || call.name, tool: call.name },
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

      if (execution.createdProposalId) {
        createdProposalId = execution.createdProposalId;
        params.emit({
          type: 'proposal_created',
          data: { proposalId: execution.createdProposalId, summary: execution.output },
        });
      }

      params.emit({
        type: 'tool_result',
        data: {
          stepOrder,
          toolName: call.name,
          status: execution.status,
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

  const fallbackMsg = 'Agen telah mencapai batas langkah eksekusi. Silakan tinjau hasil alat dan proposal yang telah dibuat.';
  params.emit({
    type: 'message',
    data: { text: fallbackMsg, createdProposalId },
  });
  params.emit({
    type: 'done',
    data: { sessionId, createdProposalId },
  });
  return { sessionId, finalText: fallbackMsg, createdProposalId, model };
}
