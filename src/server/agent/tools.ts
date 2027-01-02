import { and, eq, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  agentActivityLogs,
  agentToolCalls,
  itemRequests,
  materials,
} from '../../db/schema.ts';
import type { AppUser } from '../../middleware/auth.ts';
import { normalizeLocation } from '../../shared/constants.ts';
import { calculateMicroAggregation, type MaterialCandidate } from '../matching.ts';
import {
  check_availability,
  filter_by_location,
  find_alternatives,
  get_listing_details,
  get_request_status,
  get_reuse_recommendations,
  search_by_category,
  search_items,
} from '../ruleBasedAgent.ts';
import type { AgentProviderMode } from './adapter.ts';

export interface AgentToolDefinition {
  name: string;
  description: string;
  mutating: boolean;
  requiresApproval: boolean;
}

export const AGENT_TOOL_REGISTRY: AgentToolDefinition[] = [
  {
    name: 'search_items',
    description: 'Mencari barang, makanan, atau jasa di database PostgreSQL berdasarkan kata kunci.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'filter_by_location',
    description: 'Menyaring hasil berdasarkan wilayah resmi Indonesia (Provinsi, Kabupaten/Kota, Kecamatan).',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'search_by_category',
    description: 'Menyaring listing berdasarkan kategori ITEMS, FOOD, atau SERVICE.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'check_availability',
    description: 'Memeriksa ketersediaan dan kecukupan jumlah stok barang.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'get_listing_details',
    description: 'Mengambil rincian lengkap satu listing dari database.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'find_alternatives',
    description: 'Mencari opsi alternatif di kota sama atau kategori terkait bila hasil utama kurang.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'match_materials',
    description: 'Menghitung skor kecocokan material dan agregasi mikro menggunakan algoritma deterministik.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'get_reuse_recommendations',
    description: 'Memberikan ide pemanfaatan ulang, perbaikan, atau kompos yang aman.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'get_request_status',
    description: 'Mengambil status permintaan dan proposal aktif milik pengguna.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'create_request',
    description: 'Membuat permintaan barang baru setelah persetujuan eksplisit pengguna.',
    mutating: true,
    requiresApproval: true,
  },
  {
    name: 'update_listing',
    description: 'Memperbarui status ketersediaan atau detail listing milik pengguna setelah konfirmasi.',
    mutating: true,
    requiresApproval: true,
  },
  {
    name: 'create_activity_log',
    description: 'Mencatat jejak eksekusi langkah agen ke database untuk audit transparan.',
    mutating: true,
    requiresApproval: false,
  },
  {
    name: 'analyze_material',
    description: 'Menganalisis material dari foto, deskripsi teks, manual, atau material campuran.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'classify_material',
    description: 'Mengelompokkan material ke taksonomi universal 12 kelompok (termasuk UNKNOWN).',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'detect_material_components',
    description: 'Memisahkan komponen berbeda dalam deskripsi material campuran.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'assess_material_condition',
    description: 'Menilai kondisi fisik, kebersihan, kerusakan, dan informasi yang kurang.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'estimate_reuse_potential',
    description: 'Menghitung perkiraan potensi pakai ulang, perbaikan, upcycle, daur ulang, dan organik.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'recommend_recycling_method',
    description: 'Menyusun rekomendasi pemanfaatan kontekstual beserta alasannya.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'check_special_handling',
    description: 'Mendeteksi baterai, bahan kimia, kaca pecah, e-waste, limbah medis, dan risiko khusus.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'sort_materials',
    description: 'Menentukan kelas pemilahan (REUSABLE, REPAIRABLE, UPCYCLABLE, RECYCLABLE, ORGANIC, SPECIAL, VERIFY).',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'check_material_compatibility',
    description: 'Memeriksa kompatibilitas dua material agar polimer berbeda atau basah/kering tidak tercampur.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'search_material_needs',
    description: 'Mencari kebutuhan pengguna nyata di basis data (fokus MVP Samarinda; referensi wilayah 38 provinsi Indonesia).',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'search_available_materials',
    description: 'Mencari penawaran barang/material aktif (bukan draft) di database.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'calculate_quantity_match',
    description: 'Menghitung kecukupan jumlah tanpa mengalokasikan atau menjanjikan stok otomatis.',
    mutating: false,
    requiresApproval: false,
  },
  {
    name: 'create_material_request',
    description: 'Menyiapkan permintaan material di antrean persetujuan HITL sebelum dikirim.',
    mutating: true,
    requiresApproval: true,
  },
  {
    name: 'save_material_analysis',
    description: 'Menyimpan hasil analisis material beserta riwayat koreksi ke PostgreSQL.',
    mutating: true,
    requiresApproval: false,
  },
];

export async function match_materials(params: {
  keyword: string;
  location: string;
  quantity?: number;
  unit?: string;
}) {
  const rows = await db
    .select({
      id: materials.id,
      ownerId: materials.ownerId,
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
    })
    .from(materials)
    .where(and(eq(materials.isDemo, false), eq(materials.isDraft, false), ne(materials.availabilityStatus, 'archived')));

  const rawLoc = (params.location || 'semua').trim().toLowerCase();
  const candidates: MaterialCandidate[] = rows
    .filter((r) => {
      if (!rawLoc || rawLoc === 'semua' || rawLoc === 'indonesia' || rawLoc === 'all_indonesia' || rawLoc === 'all_kalimantan') {
        return true;
      }
      if (/^\d{2}$/.test(rawLoc)) return r.provinceId === rawLoc;
      if (/^\d{2}\.\d{2}$/.test(rawLoc)) return r.regencyId === rawLoc;
      return normalizeLocation(r.location) === normalizeLocation(rawLoc);
    })
    .map((r) => ({
      ...r,
      ownerName: 'Pemilik SECOND LIFE',
      ownerOrg: '',
    }));

  return calculateMicroAggregation(
    {
      id: 0,
      requiredMaterial: params.keyword || 'material',
      category: params.keyword || 'Lainnya',
      materialType: params.keyword || 'Campuran',
      requiredQuantity: params.quantity && params.quantity > 0 ? params.quantity : 1,
      unit: params.unit || 'unit',
      preferredColor: 'Bebas',
      requiredCondition: 'Baik',
      minimumQuality: 'C',
      locationPreference: rawLoc === 'semua' ? 'all_indonesia' : params.location,
    },
    candidates,
  );
}

export async function update_listing_safe(params: {
  user: AppUser;
  materialId: number;
  availabilityStatus?: 'available' | 'unavailable' | 'matched' | 'pending_approval';
  isDraft?: boolean;
  quantity?: number;
}): Promise<{ ok: boolean; message: string; updatedId?: number }> {
  const [existing] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.id, params.materialId), eq(materials.isDemo, Boolean(params.user.isDemo))))
    .limit(1);

  if (!existing) {
    return { ok: false, message: 'Listing tidak ditemukan di database.' };
  }
  if (existing.ownerId !== params.user.id) {
    return { ok: false, message: 'Hanya pemilik listing yang bisa mengubah barang tersebut.' };
  }

  const [updated] = await db
    .update(materials)
    .set({
      ...(params.availabilityStatus ? { availabilityStatus: params.availabilityStatus } : {}),
      ...(typeof params.isDraft === 'boolean'
        ? {
            isDraft: params.isDraft,
            publishedAt: params.isDraft ? existing.publishedAt : existing.publishedAt ?? new Date(),
          }
        : {}),
      ...(typeof params.quantity === 'number' && params.quantity > 0 ? { quantity: params.quantity } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(materials.id, existing.id), eq(materials.ownerId, params.user.id)))
    .returning();

  return {
    ok: true,
    message: `Listing "${updated.name}" berhasil diperbarui.`,
    updatedId: updated.id,
  };
}

export async function create_direct_request_safe(params: {
  user: AppUser;
  materialId: number;
  quantity: number;
  message: string;
}): Promise<{ ok: boolean; message: string; createdId?: number }> {
  const [mat] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.id, params.materialId), eq(materials.isDemo, false), eq(materials.isDraft, false)))
    .limit(1);
  if (!mat) return { ok: false, message: 'Barang yang diminta tidak ditemukan.' };
  if (mat.ownerId === params.user.id) {
    return { ok: false, message: 'Kamu tidak bisa meminta barang milik sendiri.' };
  }
  if (mat.availabilityStatus !== 'available') {
    return { ok: false, message: 'Barang sedang tidak tersedia untuk diminta.' };
  }
  if (params.quantity > mat.quantity) {
    return {
      ok: false,
      message: `Stok tersedia hanya ${mat.quantity} ${mat.unit}, belum mencukupi permintaan ${params.quantity}.`,
    };
  }

  const [created] = await db
    .insert(itemRequests)
    .values({
      materialId: mat.id,
      requesterId: params.user.id,
      ownerId: mat.ownerId,
      requestedQuantity: params.quantity,
      unit: mat.unit,
      message: params.message.slice(0, 1000),
      status: 'pending',
      stockDeducted: false,
    })
    .returning();

  return {
    ok: true,
    message: `Permintaan untuk "${mat.name}" (${params.quantity} ${mat.unit}) berhasil dikirim ke pemilik.`,
    createdId: created.id,
  };
}

export async function recordAgentToolCall(input: {
  userId: number;
  sessionId: string;
  stepNumber: number;
  providerMode: AgentProviderMode;
  toolName: string;
  inputSummary?: Record<string, unknown>;
  outputSummary?: Record<string, unknown>;
  status?: 'done' | 'warning' | 'error' | 'blocked';
  durationMs?: number;
}): Promise<void> {
  try {
    await db.insert(agentToolCalls).values({
      userId: input.userId,
      sessionId: input.sessionId.slice(0, 120),
      stepNumber: input.stepNumber,
      providerMode: input.providerMode,
      toolName: input.toolName.slice(0, 80),
      inputSummary: input.inputSummary ?? {},
      outputSummary: input.outputSummary ?? {},
      status: input.status ?? 'done',
      durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
    });
  } catch (err) {
    console.error('Gagal menyimpan log tool call agen:', err);
  }
}

export async function create_activity_log(input: {
  userId: number;
  sessionId: string;
  stepOrder: number;
  toolName: string;
  action: string;
  argsSummary?: Record<string, unknown>;
  resultSummary?: Record<string, unknown>;
  status?: string;
}): Promise<void> {
  try {
    await db.insert(agentActivityLogs).values({
      userId: input.userId,
      sessionId: input.sessionId.slice(0, 120),
      stepOrder: input.stepOrder,
      toolName: input.toolName.slice(0, 80),
      action: input.action.slice(0, 160),
      argsSummary: input.argsSummary ?? {},
      resultSummary: input.resultSummary ?? {},
      status: input.status ?? 'completed',
    });
  } catch (err) {
    console.error('Gagal mencatat aktivitas agen:', err);
  }
}

export {
  check_availability,
  filter_by_location,
  find_alternatives,
  get_listing_details,
  get_request_status,
  get_reuse_recommendations,
  search_by_category,
  search_items,
};
