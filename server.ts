import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

import { db } from './src/db/index.ts';
import {
  users,
  materials,
  materialLocations,
  materialAnalyses,
  materialRequests,
  materialMatches,
  rescueProposals,
  rescueProposalItems,
  approvals,
  rescueTracking,
  utilizationReports,
  agentActivityLogs,
  contactMessages,
  savedItems,
  itemInquiries,
} from './src/db/schema.ts';
import {
  requireVerifiedEmail,
  resolveUserContext,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { productionRouter } from './src/server/productionRoutes.ts';
import { smartMaterialRouter } from './src/server/smartMaterialRoutes.ts';
import { intelligenceRouter } from './src/server/intelligenceRoutes.ts';
import { createLocationRouter } from './src/server/locationRoutes.ts';
import {
  ensureOfficialRegionsSeededInBackground,
  getRegionDirectoryCache,
  parseIndonesianLocationsFromText,
  resolveAndValidateHierarchy,
  upsertMaterialLocationRecord,
  upsertUserLocationRecord,
} from './src/server/locationService.ts';
import { haversineDistanceKm, normalizeRegionSearchTerm } from './src/shared/locationUtils.ts';
import {
  createRateLimiter,
  sanitizeImageUrlInput,
  writeAuditLog,
} from './src/server/productionHelpers.ts';
import {
  evaluateCompatibility,
  calculateMicroAggregation,
  type MaterialCandidate,
} from './src/server/matching.ts';
import { analyzeMaterialWithAI } from './src/server/aiService.ts';
import {
  AgentTimeoutError,
  clearAgentSessionState,
  decideAgentApproval,
  listUserAgentApprovals,
  queuePendingApprovalAction,
  runOrchestratedAgent,
} from './src/server/agent/orchestrator.ts';
import {
  callDeepSeekChat,
  formatPlainAgentReply,
  getAgentProviderStatus,
  getDeepSeekConfig,
  getLastLlmFailure,
} from './src/server/agent/adapter.ts';
import { AGENT_TOOL_REGISTRY } from './src/server/agent/tools.ts';
import type { AgentConversationState } from './src/server/ruleBasedAgent.ts';
import {
  MANDATORY_PRICE_ERROR,
  TRACKING_STAGES,
  formatLocationLabel,
  formatPrice,
  normalizeLocation,
  parseRupiahInput,
} from './src/shared/constants.ts';
import {
  DEFAULT_COMPATIBILITY_WEIGHTS,
  SCORE_TIERS,
  evaluateMaterialCompatibilityBatch,
  parseCompatibilityPrompt,
  type CompatibilitySortMode,
  type ScoringMaterialInput,
} from './src/shared/compatibilityEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
// Header keamanan dasar yang kompatibel dengan embed iframe (tanpa X-Frame-Options)
const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.secondlife.web.id',
  'https://secondlife.web.id',
  'https://secondlife-liard.vercel.app',
];

function getAllowedOrigins(): Set<string> {
  const fromEnv = (process.env['CORS_ALLOWED_ORIGINS'] || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...fromEnv]);
}

function parsePositiveIntId(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const contactLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 8,
  keyPrefix: 'contact',
  message: 'Terlalu banyak pesan kontak dalam waktu singkat. Coba tunggu beberapa menit ya.',
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');

  // CORS allowlist ketat (tanpa wildcard '*') untuk mendukung frontend Vercel -> backend API
  const origin = req.headers.origin;
  if (origin && req.path.startsWith('/api')) {
    const cleanOrigin = origin.replace(/\/+$/, '');
    const allowed = getAllowedOrigins();
    if (allowed.has(cleanOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', cleanOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(allowed.has(cleanOrigin) ? 204 : 403).end();
      return;
    }
  }
  next();
});
app.use(express.json({ limit: '10mb' }));
const READ_ONLY_LOCATION_PATHS = new Set([
  '/locations/status',
  '/locations/provinces',
  '/locations/regencies',
  '/locations/districts',
  '/locations/villages',
  '/locations/search',
]);
const globalApiLimiter = createRateLimiter({ windowMs: 60_000, max: 180, keyPrefix: 'global' });
const locationLookupLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 900,
  keyPrefix: 'loc-lookup',
});
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' && READ_ONLY_LOCATION_PATHS.has(req.path)) {
    locationLookupLimiter(req, res, next);
    return;
  }
  globalApiLimiter(req, res, next);
});
app.use(productionRouter);
app.use(smartMaterialRouter);
app.use(intelligenceRouter);

async function resolveOptionalAuthUser(req: Request) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    const token = header.slice('Bearer '.length).trim();
    if (!token) return null;
    const decoded = await adminAuth.verifyIdToken(token);
    const signInProvider =
      decoded.firebase && typeof decoded.firebase === 'object'
        ? String((decoded.firebase as { sign_in_provider?: unknown }).sign_in_provider || '')
        : '';
    if (signInProvider === 'password' && !decoded.email_verified) {
      return null;
    }
    const [row] = await db
      .select({ id: users.id, isAdmin: users.isAdmin, name: users.name, isActive: users.isActive })
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);
    if (!row || !row.isActive) return null;
    return { id: row.id, isAdmin: false, name: row.name };
  } catch {
    return null;
  }
}

app.use('/api', createLocationRouter(resolveOptionalAuthUser));

// Validasi skema input (Zod)
const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  organization: z.string().trim().max(160).optional().default(''),
  message: z.string().trim().min(10).max(2000),
});

const SUPPORTED_LOCATION_ERROR =
  'Pilih wilayah resmi di Indonesia (provinsi atau kabupaten/kota).';

function parseStrictSupportedLocation(raw: string): string | null {
  const clean = normalizeRegionSearchTerm(raw);
  if (!clean) return null;
  if (clean.includes('samarinda')) return 'samarinda';
  if (clean.includes('balikpapan')) return 'balikpapan';
  return clean.replace(/^(kota|kabupaten)\s+/i, '').trim() || raw.trim();
}

const supportedLocationSchema = z
  .string()
  .trim()
  .min(1, SUPPORTED_LOCATION_ERROR)
  .max(120, SUPPORTED_LOCATION_ERROR)
  .transform((val) => parseStrictSupportedLocation(val) || val.trim());

const materialBaseSchema = z.object({
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  materialType: z.string().trim().min(2).max(80),
  quantity: z.coerce.number().positive().max(10000),
  unit: z.string().trim().min(1).max(20).default('kg'),
  color: z.string().trim().max(100).default('Campuran'),
  condition: z.string().trim().min(2).max(60),
  cleanliness: z.string().trim().min(2).max(60),
  qualityGrade: z.enum(['A', 'B', 'C']).default('A'),
  location: supportedLocationSchema.optional().default('indonesia'),
  provinceId: z.string().trim().max(4).optional().nullable(),
  regencyId: z.string().trim().max(12).optional().nullable(),
  districtId: z.string().trim().max(16).optional().nullable(),
  villageId: z.string().trim().max(24).optional().nullable(),
  pickupAddressPrivate: z.string().trim().max(300).optional(),
  imageUrl: z.string().max(4_500_000).optional().default(''),
  description: z.string().trim().max(1500).optional().default(''),
  verificationStatus: z.string().trim().max(60).optional(),
  listingGroup: z.enum(['ITEMS', 'FOOD', 'SERVICE']).optional().default('ITEMS'),
  itemStatus: z.enum(['belum_tahu', 'barang_bekas', 'bahan_daur_ulang']).optional().default('barang_bekas'),
  isFree: z.boolean().optional().default(false),
  priceAmount: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((val) => {
      if (val === null || val === undefined || val === '') return null;
      return parseRupiahInput(val);
    })
    .refine((val): val is number => typeof val === 'number' && Number.isSafeInteger(val) && val > 0, {
      message: MANDATORY_PRICE_ERROR,
    }),
  distanceLabel: z.string().trim().max(40).optional().default('Sekitar lokasi'),
  pickupMethod: z.string().trim().max(240).optional().default('Ambil langsung di lokasi umum atau janji temu'),
  handlingRule: z.string().trim().max(400).optional().default(''),
  isDraft: z.boolean().optional().default(false),
});

const materialSchema = materialBaseSchema.superRefine((data, ctx) => {
  if (data.isFree === true) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['priceAmount'],
      message: MANDATORY_PRICE_ERROR,
    });
  }
});

const requestSchema = z.object({
  requiredMaterial: z.string().trim().min(3).max(200),
  category: z.string().trim().min(2).max(80),
  materialType: z.string().trim().min(2).max(80),
  requiredQuantity: z.coerce.number().positive().max(10000),
  unit: z.string().trim().min(1).max(20).default('kg'),
  preferredColor: z.string().trim().max(120).optional().default('Bebas'),
  requiredCondition: z.string().trim().min(2).max(60).default('Baik'),
  minimumQuality: z.enum(['A', 'B', 'C']).default('B'),
  locationPreference: supportedLocationSchema.optional().default('indonesia'),
  locationScope: z.enum(['all_indonesia', 'all_kalimantan', 'province', 'regency', 'district']).optional().default('regency'),
  provinceId: z.string().trim().max(4).optional().nullable(),
  regencyId: z.string().trim().max(12).optional().nullable(),
  districtId: z.string().trim().max(16).optional().nullable(),
  villageId: z.string().trim().max(24).optional().nullable(),
  deadline: z.string().trim().max(40).optional().default(''),
  additionalRequirements: z.string().trim().max(1500).optional().default(''),
});

// ========================
// RUTE PUBLIK (Tanpa Login)
// ========================

app.get('/api/health', (_req: Request, res: Response) => {
  const providerStatus = getAgentProviderStatus();
  res.json({ status: 'ok', agentMode: providerStatus.mode, providerStatus });
});

app.get('/api/public/impact', async (_req: Request, res: Response) => {
  try {
    const [matAgg] = await db
      .select({
        count: sql<number>`count(*)::int`,
        availableCount: sql<number>`count(*) filter (where ${materials.availabilityStatus} = 'available')::int`,
        totalWeight: sql<number>`coalesce(sum(${materials.quantity}), 0)::float`,
        rescuedWeight: sql<number>`coalesce(sum(case when ${materials.availabilityStatus} in ('allocated', 'in_transit', 'rescued') then ${materials.quantity} else 0 end), 0)::float`,
      })
      .from(materials)
      .where(and(eq(materials.isDemo, false), eq(materials.isDraft, false), ne(materials.availabilityStatus, 'archived')));

    const [ownerCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.isDemo, false), eq(users.isActive, true)));

    const [openNeedsAgg] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(materialRequests)
      .where(and(eq(materialRequests.isDemo, false), inArray(materialRequests.status, ['open', 'matched', 'pending_approval'])));

    const [proposalAgg] = await db
      .select({
        successfulMatches: sql<number>`count(*) filter (where ${rescueProposals.status} != 'rejected')::int`,
        completedHandover: sql<number>`count(*) filter (where ${rescueProposals.status} in ('received', 'utilization_confirmed', 'completed'))::int`,
        confirmedReuse: sql<number>`count(*) filter (where ${rescueProposals.status} in ('utilization_confirmed', 'completed'))::int`,
      })
      .from(rescueProposals)
      .where(eq(rescueProposals.isDemo, false));

    res.json({
      totalMaterialsRegistered: matAgg?.count ?? 0,
      availableMaterials: matAgg?.availableCount ?? 0,
      openNeeds: openNeedsAgg?.count ?? 0,
      successfulMatches: proposalAgg?.successfulMatches ?? 0,
      completedHandover: proposalAgg?.completedHandover ?? 0,
      confirmedReuse: proposalAgg?.confirmedReuse ?? 0,
      totalWeightRegisteredKg: Number((matAgg?.totalWeight ?? 0).toFixed(1)),
      totalWeightRescuedKg: Number((matAgg?.rescuedWeight ?? 0).toFixed(1)),
      activeOwners: ownerCount?.count ?? 0,
      activeSeekers: ownerCount?.count ?? 0,
      completedRescues: proposalAgg?.confirmedReuse ?? 0,
      dataMode: 'LIVE',
      isSimulatedOnly: false,
    });
  } catch (error) {
    console.error('Gagal memuat statistik dampak publik:', error);
    res.status(500).json({ error: 'Tidak dapat memuat statistik saat ini.' });
  }
});

app.post('/api/public/contact', contactLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mohon lengkapi nama, email valid, dan pesan minimal 10 karakter.' });
      return;
    }
    const [saved] = await db
      .insert(contactMessages)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        organization: parsed.data.organization,
        message: parsed.data.message,
      })
      .returning();
    res.status(201).json({
      ok: true,
      id: saved.id,
      message: 'Pesan Anda telah disimpan. Terima kasih telah menghubungi SECOND LIFE.',
    });
  } catch (error) {
    console.error('Gagal menyimpan pesan kontak:', error);
    res.status(500).json({ error: 'Gagal mengirim pesan. Silakan coba lagi.' });
  }
});

// Status AI Assistant publik (jujur: DeepSeek aktif atau discovery lokal)
app.get('/api/public/agent/status', (_req: Request, res: Response) => {
  res.json({
    providerStatus: getAgentProviderStatus(),
  });
});

// Helper aman untuk memuat material nyata publik bagi mesin Compatibility Score (tanpa demo/draft/PII)
async function loadPublicScoringMaterials(locationFilter?: string): Promise<ScoringMaterialInput[]> {
  const locRaw = (locationFilter || '').trim().toLowerCase();
  const whereClauses = [
    eq(materials.isDemo, false),
    eq(materials.isDraft, false),
    ne(materials.availabilityStatus, 'archived'),
    eq(users.isDemo, false),
    eq(users.isActive, true),
    sql`${materials.quantity} >= 0`,
  ];
  if (locRaw === 'all_kalimantan' || locRaw === 'kalimantan') {
    whereClauses.push(inArray(materials.provinceId, ['61', '62', '63', '64', '65']));
  } else if (/^\d{2}$/.test(locRaw)) {
    whereClauses.push(eq(materials.provinceId, locRaw));
  } else if (/^\d{2}\.\d{2}$/.test(locRaw)) {
    whereClauses.push(eq(materials.regencyId, locRaw));
  }

  const rows = await db
    .select({
      id: materials.id,
      ownerId: materials.ownerId,
      ownerName: users.name,
      ownerOrg: users.organization,
      name: materials.name,
      category: materials.category,
      materialType: materials.materialType,
      color: materials.color,
      condition: materials.condition,
      quantity: materials.quantity,
      unit: materials.unit,
      location: materials.location,
      provinceId: materials.provinceId,
      regencyId: materials.regencyId,
      availabilityStatus: materials.availabilityStatus,
      isFree: materials.isFree,
      priceAmount: materials.priceAmount,
      imageUrl: materials.imageUrl,
      description: materials.description,
      cleanliness: materials.cleanliness,
      qualityGrade: materials.qualityGrade,
      listingGroup: materials.listingGroup,
      createdAt: materials.createdAt,
    })
    .from(materials)
    .innerJoin(users, eq(materials.ownerId, users.id))
    .where(and(...whereClauses))
    .orderBy(desc(materials.createdAt))
    .limit(150);

  const regionCache = await getRegionDirectoryCache();
  const provNameMap = new Map(regionCache.provinces.map((p) => [p.id, p.name]));
  const regInfoMap = new Map(regionCache.regencies.map((r) => [r.id, r]));

  const filterByLoc =
    locRaw &&
    locRaw !== 'semua' &&
    locRaw !== 'semua lokasi' &&
    locRaw !== 'all_indonesia' &&
    locRaw !== 'indonesia';

  return rows
    .filter((r) => {
      if (!filterByLoc) return true;
      if (locRaw === 'all_kalimantan' || locRaw === 'kalimantan') {
        return Boolean(r.provinceId && ['61', '62', '63', '64', '65'].includes(r.provinceId));
      }
      if (/^\d{2}$/.test(locRaw)) return r.provinceId === locRaw;
      if (/^\d{2}\.\d{2}$/.test(locRaw)) return r.regencyId === locRaw;
      const regName = r.regencyId ? regInfoMap.get(r.regencyId)?.name.toLowerCase() || '' : '';
      const provName = r.provinceId ? provNameMap.get(r.provinceId)?.toLowerCase() || '' : '';
      const normReq = normalizeLocation(locRaw) || locRaw;
      const normItem = normalizeLocation(r.location) || r.location.toLowerCase();
      return normItem === normReq || regName.includes(locRaw) || provName.includes(locRaw);
    })
    .map((r) => {
      const reg = r.regencyId ? regInfoMap.get(r.regencyId) : undefined;
      const provName = r.provinceId ? provNameMap.get(r.provinceId) || '' : '';
      return {
        id: r.id,
        ownerId: r.ownerId,
        ownerName: r.ownerName,
        ownerOrg: r.ownerOrg || '',
        name: r.name,
        category: r.category,
        materialType: r.materialType,
        color: r.color,
        condition: r.condition,
        quantity: r.quantity,
        unit: r.unit,
        location: r.location,
        publicAreaLabel: reg ? `${reg.name}${provName ? `, ${provName}` : ''}` : formatLocationLabel(r.regencyId || r.location, true),
        availabilityStatus: r.availabilityStatus,
        isFree: r.isFree,
        priceAmount: r.priceAmount,
        imageUrl: r.imageUrl,
        description: r.description,
        cleanliness: r.cleanliness,
        qualityGrade: r.qualityGrade,
        listingGroup: r.listingGroup,
        createdAt: r.createdAt,
      };
    });
}

// Endpoint publik AI Compatibility Score — 100% deterministik dari PostgreSQL nyata
const compatibilityLimiter = createRateLimiter({ windowMs: 60_000, max: 40, keyPrefix: 'compat' });
const compatibilityMatchSchema = z.object({
  materialType: z.string().trim().min(1).max(80),
  customMaterialType: z.string().trim().max(80).optional().default(''),
  preferredColor: z.string().trim().min(1).max(60),
  colorQuery: z.string().trim().max(60).optional().default(''),
  condition: z.string().trim().min(1).max(60),
  requiredQuantity: z.coerce.number().positive('Jumlah kebutuhan harus lebih dari 0.').max(10000),
  unit: z.string().trim().max(20).optional().default('meter'),
  additionalRequirements: z.string().trim().max(1000).optional().default(''),
  location: z.string().trim().max(80).optional().default('semua'),
  sortBy: z.enum(['compatibility', 'quantity', 'condition', 'color', 'recent']).optional().default('compatibility'),
});

app.post('/api/public/compatibility/match', compatibilityLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = compatibilityMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Mohon lengkapi spesifikasi kebutuhan material dengan benar.',
      });
      return;
    }

    const reqStartMs = Date.now();
    const input = parsed.data;
    const candidates = await loadPublicScoringMaterials(input.location);
    const dbMs = Date.now() - reqStartMs;
    const evaluation = evaluateMaterialCompatibilityBatch(
      {
        materialType: input.materialType,
        customMaterialType: input.customMaterialType || undefined,
        preferredColor: input.preferredColor,
        colorQuery: input.colorQuery || undefined,
        condition: input.condition,
        requiredQuantity: input.requiredQuantity,
        unit: input.unit || 'meter',
        additionalRequirements: input.additionalRequirements || undefined,
        location: input.location || 'semua',
      },
      candidates,
      {
        sortBy: input.sortBy as CompatibilitySortMode,
        weights: DEFAULT_COMPATIBILITY_WEIGHTS,
      },
    );

    const effectiveType =
      input.materialType === 'Other' && input.customMaterialType
        ? input.customMaterialType
        : input.materialType;
    const effectiveColor = input.colorQuery || input.preferredColor;

    const deterministicOverview = (() => {
      if (evaluation.totalEvaluated === 0) {
        return `Saat ini belum ada material aktif di database publik Second Life untuk wilayah ${
          input.location && !['semua', 'all_indonesia', 'indonesia'].includes(input.location.toLowerCase())
            ? formatLocationLabel(input.location)
            : 'Indonesia'
        }. Kami tidak membuat rekomendasi palsu — tambahkan listing material pertama atau simpan kebutuhan "${effectiveType}" (${input.requiredQuantity} ${input.unit || 'meter'}) agar langsung terhubung saat supplier tersedia.`;
      }
      const top = evaluation.matches[0];
      const base = `Dievaluasi ${evaluation.totalEvaluated} material nyata menggunakan bobot Material Type 30%, Color 25%, Condition 20%, dan Quantity 25%. Hasil tertinggi adalah "${top.materialName}" (${top.compatibilityScore}% · ${top.tier.label}).`;
      const missingNote = evaluation.hasMissingDataResults
        ? ' Beberapa material memiliki atribut "Data belum tersedia" sehingga skornya disesuaikan dan tidak dianggap cocok 100%.'
        : '';
      const multiNote = evaluation.multiSupplierSuggestion?.canSuggest
        ? ` ${evaluation.multiSupplierSuggestion.explanation}`
        : '';
      return `${base}${missingNote}${multiNote}`;
    })();

    let aiOverview = deterministicOverview;
    let usedLlm = false;
    let fallbackReason: 'no_api_key' | 'timeout' | 'llm_error' | null = null;
    const llmCfg = getDeepSeekConfig();
    if (!llmCfg) {
      fallbackReason = 'no_api_key';
    } else if (evaluation.totalEvaluated > 0) {
      // Hanya panggil LLM untuk narasi saat ada hasil material; batasi fail-fast agar tidak menahan skor deterministik.
      try {
        const snapshot = evaluation.matches
          .slice(0, 5)
          .map(
            (m, i) =>
              `${i + 1}. ${m.materialName} (${m.supplierName}) | Skor: ${m.compatibilityScore}% (${m.tier.label}) | Jenis: ${m.breakdown.materialType.score ?? 'Data belum tersedia'} | Warna: ${m.breakdown.color.score ?? 'Data belum tersedia'} | Kondisi: ${m.breakdown.condition.score ?? 'Data belum tersedia'} | Kuantitas: ${m.breakdown.quantity.score ?? 'Data belum tersedia'} (tersedia ${m.availableQuantity} ${m.unit}${m.shortfallMeters ? `, kurang ${m.shortfallMeters} m` : ''})`,
          )
          .join('\n');

        const llmRes = await callDeepSeekChat({
          messages: [
            {
              role: 'system',
              content:
                'Kamu adalah Second Life AI Analyst. Tugasmu HANYA menjelaskan hasil perhitungan AI Compatibility Score yang SUDAH dihitung secara deterministik dari database nyata. JANGAN PERNAH mengubah skor, mengarang material baru, atau menyebut stok fiktif. Tulis ringkas (2-3 kalimat), hangat, jujur, dan transparan dalam Bahasa Indonesia.',
            },
            {
              role: 'user',
              content: `Kebutuhan UMKM: ${effectiveType}, warna ${effectiveColor}, kondisi ${input.condition}, jumlah ${input.requiredQuantity} ${input.unit || 'meter'}${input.additionalRequirements ? `, catatan: "${input.additionalRequirements}"` : ''}.\nData skor aktual:\n${snapshot}${evaluation.multiSupplierSuggestion?.canSuggest ? `\nSaran multi-supplier (read-only): ${evaluation.multiSupplierSuggestion.explanation}` : ''}`,
            },
          ],
          temperature: 0.25,
          timeoutMs: 4_500,
          maxRetries: 0,
          maxQueueWaitMs: 1_000,
        });
        if (llmRes.content?.trim()) {
          aiOverview = llmRes.content.trim();
          usedLlm = true;
        } else {
          fallbackReason = 'llm_error';
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        fallbackReason = /timeout|timed out|abort/i.test(msg) ? 'timeout' : 'llm_error';
        console.warn(`[compatibility/match] fallback=${fallbackReason} (${Date.now() - reqStartMs}ms): ${msg}`);
      }
    }

    const totalMs = Date.now() - reqStartMs;
    if (totalMs > 2_000 || fallbackReason === 'timeout') {
      console.warn(`[compatibility/match] total=${totalMs}ms db=${dbMs}ms evaluated=${evaluation.totalEvaluated} usedLlm=${usedLlm} fallback=${fallbackReason ?? 'none'}`);
    }

    res.json({
      requirement: evaluation.requirement,
      weights: evaluation.weights,
      tiers: SCORE_TIERS,
      totalEvaluated: evaluation.totalEvaluated,
      matches: evaluation.matches,
      multiSupplierSuggestion: evaluation.multiSupplierSuggestion,
      hasMissingDataResults: evaluation.hasMissingDataResults,
      aiOverview,
      usedLlm,
      fallbackReason,
      timingMs: totalMs,
      providerLabel: usedLlm
        ? 'SECOND LIFE AI · Compatibility Analysis'
        : fallbackReason === 'timeout'
          ? 'SECOND LIFE Deterministic Analysis (Fallback — AI lambat)'
          : 'SECOND LIFE Deterministic Analysis',
      isLiveDb: true,
    });
  } catch (error) {
    console.error('Gagal menghitung AI Compatibility Score:', error);
    res.status(500).json({ error: 'Terjadi kesalahan saat menghitung kecocokan material.' });
  }
});

// Chat AI Assistant publik read-only (hanya membaca katalog nyata non-demo, tanpa PII/telepon, tanpa tulis DB)
const publicAgentLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });
app.post('/api/public/agent/chat', publicAgentLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      message: z.string().trim().min(1, 'Tulis pertanyaanmu terlebih dahulu.').max(600),
      location: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pertanyaan masih kosong atau terlalu panjang.' });
      return;
    }

    const rawMsg = parsed.data.message;
    const msgLower = rawMsg.toLowerCase();

    // Deteksi kategori utama Second Life (TEXTILE / ORGANIC / SERVICE)
    let detectedCategory: 'TEXTILE' | 'ORGANIC' | 'SERVICE' | 'ALL' = 'ALL';
    if (/(kain|textile|tekstil|tenun|katun|linen|baju|pakaian|fashion|perca|busana|sarung|tas kain)/i.test(msgLower)) {
      detectedCategory = 'TEXTILE';
    } else if (/(organik|organic|pangan|makanan|sayur|buah|kompos|alami|food|herbal|eco food)/i.test(msgLower)) {
      detectedCategory = 'ORGANIC';
    } else if (/(jasa|service|layanan|jahit|penjahit|perbaikan|reparasi|angkut|kirim|upcycl|pengolah|tailor|craft)/i.test(msgLower)) {
      detectedCategory = 'SERVICE';
    }

    const categoryGroupMap: Record<'TEXTILE' | 'ORGANIC' | 'SERVICE', string> = {
      TEXTILE: 'ITEMS',
      ORGANIC: 'FOOD',
      SERVICE: 'SERVICE',
    };

    // Deteksi lokasi Indonesia dari pesan dan parameter (38 provinsi & 514 kab/kota)
    const idIntent = await parseIndonesianLocationsFromText(rawMsg);
    const rawLoc = (parsed.data.location || '').trim().toLowerCase();
    let detectedLocationLabel = 'Seluruh Indonesia';
    let locNeedle = '';
    const filterRegSet = new Set<string>();
    const filterProvSet = new Set<string>();

    if (idIntent.scope !== 'unspecified' && idIntent.scope !== 'all_indonesia') {
      detectedLocationLabel = idIntent.matchedLabels.join(', ');
      idIntent.regencyIds.forEach((id: string) => filterRegSet.add(id));
      if (idIntent.regencyIds.length === 0) {
        idIntent.provinceIds.forEach((id: string) => filterProvSet.add(id));
      }
      if (idIntent.regencyIds[0]) locNeedle = idIntent.regencyIds[0];
      else if (idIntent.provinceIds[0]) locNeedle = idIntent.provinceIds[0];
    } else if (rawLoc && !['semua', 'semua lokasi', 'indonesia', 'all_indonesia'].includes(rawLoc)) {
      if (rawLoc === 'all_kalimantan' || rawLoc === 'kalimantan') {
        detectedLocationLabel = 'Pulau Kalimantan';
        ['61', '62', '63', '64', '65'].forEach((id: string) => filterProvSet.add(id));
      } else if (/^\d{2}\.\d{2}$/.test(rawLoc)) {
        filterRegSet.add(rawLoc);
        detectedLocationLabel = formatLocationLabel(rawLoc);
        locNeedle = rawLoc;
      } else if (/^\d{2}$/.test(rawLoc)) {
        filterProvSet.add(rawLoc);
        detectedLocationLabel = formatLocationLabel(rawLoc);
        locNeedle = rawLoc;
      } else {
        detectedLocationLabel = formatLocationLabel(rawLoc);
        locNeedle = normalizeLocation(rawLoc) || rawLoc;
      }
    }

    // Ambil data NYATA publik (non-demo, non-draft, user aktif, tanpa nomor telepon)
    const liveRows = await db
      .select({
        id: materials.id,
        name: materials.name,
        category: materials.category,
        materialType: materials.materialType,
        listingGroup: materials.listingGroup,
        quantity: materials.quantity,
        unit: materials.unit,
        condition: materials.condition,
        location: materials.location,
        provinceId: materials.provinceId,
        regencyId: materials.regencyId,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        imageUrl: materials.imageUrl,
        description: materials.description,
        ownerName: users.name,
        availabilityStatus: materials.availabilityStatus,
      })
      .from(materials)
      .innerJoin(users, eq(materials.ownerId, users.id))
      .where(
        and(
          eq(materials.isDemo, false),
          eq(materials.isDraft, false),
          ne(materials.availabilityStatus, 'archived'),
          eq(users.isDemo, false),
          eq(users.isActive, true),
        ),
      )
      .orderBy(desc(materials.createdAt))
      .limit(120);

    const stopWords = new Set([
      'find', 'show', 'help', 'best', 'near', 'me', 'the', 'for', 'and', 'with',
      'carikan', 'cari', 'saya', 'aku', 'butuh', 'mau', 'ingin', 'tolong', 'yang',
      'di', 'dan', 'untuk', 'sekitar', 'produk', 'products', 'items', 'yang', 'ada',
      'discover', 'recommend', 'alternatives', 'sustainable', 'eco', 'friendly',
      'trusted', 'local', 'textile', 'tekstil', 'organic', 'organik', 'service', 'services', 'layanan', 'jasa',
    ]);
    const tokens = msgLower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t));

    const scored = liveRows
      .filter((row) => {
        if (detectedCategory !== 'ALL' && row.listingGroup !== categoryGroupMap[detectedCategory]) {
          return false;
        }
        if (filterRegSet.size > 0 || filterProvSet.size > 0) {
          const hitReg = Boolean(row.regencyId && filterRegSet.has(row.regencyId));
          const hitProv = Boolean(row.provinceId && filterProvSet.has(row.provinceId));
          if (!hitReg && !hitProv) return false;
        } else if (locNeedle && !row.location.toLowerCase().includes(locNeedle)) {
          return false;
        }
        return true;
      })
      .map((row) => {
        const hay = `${row.name} ${row.category} ${row.materialType} ${row.description} ${row.location}`.toLowerCase();
        const score = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { row, score };
      });

    const filtered = tokens.length > 0 && scored.some((s) => s.score > 0)
      ? scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).map((s) => s.row)
      : scored.map((s) => s.row);

    const matchedItems = filtered.slice(0, 6);

    // Hitung kebutuhan terbuka nyata sebagai konteks
    const openNeedsCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(materialRequests)
      .where(and(eq(materialRequests.isDemo, false), eq(materialRequests.status, 'open')));
    const openNeedsCount = openNeedsCountRows[0]?.count ?? 0;

    const categoryLabel =
      detectedCategory === 'TEXTILE'
        ? 'Textile'
        : detectedCategory === 'ORGANIC'
          ? 'Organic'
          : detectedCategory === 'SERVICE'
            ? 'Service'
            : 'Textile, Organic & Service';

    const tCatalogStart = Date.now();
    // Deteksi pertanyaan spesifikasi material untuk menjalankan mesin AI Compatibility Score secara deterministik
    const parsedCompat = parseCompatibilityPrompt(rawMsg);
    let compatEval: ReturnType<typeof evaluateMaterialCompatibilityBatch> | null = null;
    if (parsedCompat.isMatchQuery && parsedCompat.requirement) {
      const scoringPool = await loadPublicScoringMaterials(locNeedle || 'semua');
      compatEval = evaluateMaterialCompatibilityBatch(
        parsedCompat.requirement,
        scoringPool,
        { sortBy: 'compatibility', weights: DEFAULT_COMPATIBILITY_WEIGHTS },
      );
      detectedCategory = 'TEXTILE';
    }
    const compatDurationMs = Date.now() - tCatalogStart;

    const publicExecutedSteps: Array<{
      stepNumber: number;
      label: string;
      toolName: string;
      status: 'done' | 'warning';
      detail: string;
      durationMs: number;
    }> = [
      {
        stepNumber: 1,
        label: 'Cari katalog publik',
        toolName: 'search_public_catalog',
        status: 'done',
        detail:
          matchedItems.length > 0
            ? `Ditemukan ${matchedItems.length} stok cocok di ${detectedLocationLabel}.`
            : `Belum ada stok cocok di ${detectedLocationLabel} dari ${liveRows.length} listing aktif.`,
        durationMs: Math.max(1, compatEval ? Math.round(compatDurationMs / 2) : compatDurationMs),
      },
    ];
    if (compatEval && parsedCompat.requirement) {
      publicExecutedSteps.push({
        stepNumber: 2,
        label: 'Cek kecocokan barang',
        toolName: 'evaluate_compatibility',
        status: 'done',
        detail: `Mengevaluasi ${compatEval.totalEvaluated} listing terhadap kebutuhan ${parsedCompat.requirement.requiredQuantity} meter ${parsedCompat.requirement.materialType}.`,
        durationMs: Math.max(1, Math.round(compatDurationMs / 2)),
      });
    }

    const providerStatus = getAgentProviderStatus();
    let reply = '';
    let usedLlm = false;

    const deterministicSummary = (() => {
      if (compatEval && parsedCompat.requirement) {
        const req = parsedCompat.requirement;
        if (compatEval.totalEvaluated === 0) {
          return `Saya sudah menjalankan perhitungan AI Compatibility Score untuk kebutuhan ${req.requiredQuantity} meter ${req.materialType}${req.colorQuery ? ` warna ${req.colorQuery}` : ''} (kondisi ${req.condition}) di ${detectedLocationLabel}. Saat ini belum ada material aktif di database publik Second Life sehingga belum ada skor yang dapat dihitung. Kamu bisa membuka "Find Your Material Match", mendaftarkan material, atau menyimpan kebutuhanmu setelah masuk.`;
        }
        const top = compatEval.matches[0];
        const multiText = compatEval.multiSupplierSuggestion?.canSuggest
          ? ` ${compatEval.multiSupplierSuggestion.explanation}`
          : '';
        return `Berdasarkan AI Compatibility Score dari ${compatEval.totalEvaluated} material nyata, rekomendasi terbaik adalah "${top.materialName}" (${top.compatibilityScore}% · ${top.tier.label}). ${top.summaryExplanation}${multiText}`;
      }
      if (matchedItems.length > 0) {
        const names = matchedItems.slice(0, 3).map((m) => `"${m.name}"`).join(', ');
        return `Saya menemukan ${matchedItems.length} listing nyata di kategori ${categoryLabel} (${detectedLocationLabel}), termasuk ${names}. Kamu bisa membuka detailnya langsung di bawah atau menyaring lebih lanjut di halaman Explore.`;
      }
      if (liveRows.length === 0) {
        if (detectedCategory === 'TEXTILE') {
          return `Saat ini katalog publik Second Life di ${detectedLocationLabel} belum memiliki listing Textile aktif yang diunggah pengguna (total ${openNeedsCount} kebutuhan terbuka tercatat). Kamu bisa menjelajahi halaman Explore, mendaftarkan sisa kain pertamamu agar langsung terhubung dengan pengrajin, atau masuk ke akun untuk memakai fitur analisis & pencocokan lengkap.`;
        }
        if (detectedCategory === 'ORGANIC') {
          return `Saat ini belum ada listing Organic aktif di database publik Second Life untuk wilayah ${detectedLocationLabel}. Kamu dapat membantu memulai ekosistem dengan menambahkan produk pangan/bahan organik terpisah atau memantau kategori Organic di halaman Explore.`;
        }
        if (detectedCategory === 'SERVICE') {
          return `Saat ini belum ada mitra Service aktif yang terpublikasi di database Second Life untuk wilayah ${detectedLocationLabel}. Kamu bisa mendaftarkan layanan jahit, upcycling, atau pengiriman agar mudah ditemukan pengguna lain di seluruh Indonesia.`;
        }
        return `Saat ini belum ada listing aktif yang dipublikasikan di database komunitas Second Life (${detectedLocationLabel}). Saya tetap jujur hanya menampilkan data nyata — tidak membuat produk fiktif. Kamu dapat mulai menjelajahi ekosistem di halaman Explore, mendaftarkan material/layanan pertama, atau masuk untuk menggunakan AI Material Analysis.`;
      }
      return `Belum ada listing ${categoryLabel} yang cocok dengan pencarianmu di ${detectedLocationLabel}. Saat ini tersedia ${liveRows.length} listing nyata di kategori atau wilayah lain Indonesia — coba perluas wilayah ke Seluruh Indonesia atau telusuri halaman Explore.`;
    })();

    const llmCfg = getDeepSeekConfig();
    if (llmCfg) {
      try {
        const compatSnapshot =
          compatEval && parsedCompat.requirement
            ? compatEval.matches.length > 0
              ? `HASIL AI COMPATIBILITY SCORE AKTUAL (Dihitung Deterministik — JANGAN ubah angkanya!):\nKebutuhan: ${parsedCompat.requirement.requiredQuantity} meter ${parsedCompat.requirement.materialType}, warna ${parsedCompat.requirement.colorQuery || parsedCompat.requirement.preferredColor}, kondisi ${parsedCompat.requirement.condition}\n${compatEval.matches
                  .slice(0, 4)
                  .map(
                    (m, i) =>
                      `${i + 1}. ${m.materialName} (${m.supplierName}) — ${m.compatibilityScore}% (${m.tier.label}) | Jenis: ${m.breakdown.materialType.score ?? 'Data belum tersedia'} | Warna: ${m.breakdown.color.score ?? 'Data belum tersedia'} | Kondisi: ${m.breakdown.condition.score ?? 'Data belum tersedia'} | Kuantitas: ${m.breakdown.quantity.score ?? 'Data belum tersedia'} (tersedia ${m.availableQuantity} ${m.unit}${m.shortfallMeters ? `, kurang ${m.shortfallMeters} m` : ''})`,
                  )
                  .join('\n')}${compatEval.multiSupplierSuggestion?.canSuggest ? `\nSaran multi-supplier: ${compatEval.multiSupplierSuggestion.explanation}` : ''}`
              : `HASIL AI COMPATIBILITY SCORE AKTUAL: 0 listing aktif ditemukan di PostgreSQL untuk kebutuhan ${parsedCompat.requirement.requiredQuantity} meter ${parsedCompat.requirement.materialType} (${parsedCompat.requirement.colorQuery || parsedCompat.requirement.preferredColor}, kondisi ${parsedCompat.requirement.condition}). Jelaskan jujur tanpa membuat skor atau produk fiktif.`
            : '';

        const dbSnapshot = compatSnapshot
          ? compatSnapshot
          : matchedItems.length > 0
            ? matchedItems.map((m) => `- ${m.name} | ${m.listingGroup} | ${m.category} | ${m.quantity} ${m.unit} | ${m.location} | ${formatPrice(m.isFree, m.priceAmount)}`).join('\n')
            : `(Tidak ada listing publik cocok di wilayah ${detectedLocationLabel}. Total listing aktif di DB nasional: ${liveRows.length}. Kebutuhan terbuka: ${openNeedsCount}.)`;

        const llmRes = await callDeepSeekChat({
          messages: [
            {
              role: 'system',
              content:
                'Kamu adalah Second Life AI Agent, asisten ekosistem keberlanjutan Indonesia (Textile, Organic, Service). Jawab santai dan sopan dalam Bahasa Indonesia, maksimal 4 kalimat pendek. Jangan gunakan Markdown (tanpa #, **, daftar bullet, atau tabel) dan jangan gunakan emoji. Rincian stok sudah tampil di kartu produk, jadi jangan menulis ulang daftar stok panjang atau harga satu per satu di teks. Wajib hanya merujuk data database yang diberikan dan jangan mengarang produk, skor, harga, atau jarak.',
            },
            {
              role: 'user',
              content: `Pertanyaan: "${rawMsg}"\nKategori terdeteksi: ${categoryLabel}\nLokasi: ${detectedLocationLabel}\nData database nyata:\n${dbSnapshot}`,
            },
          ],
          temperature: 0.35,
        });
        if (llmRes.content?.trim()) {
          reply = formatPlainAgentReply(llmRes.content.trim(), 4);
          usedLlm = true;
        }
      } catch (err) {
        const lastFail = getLastLlmFailure();
        console.warn(
          '[PUBLIC_AGENT_FALLBACK]',
          JSON.stringify({
            category: lastFail?.category || 'unknown',
            httpStatus: lastFail?.httpStatus ?? null,
            retried: lastFail?.retried ?? false,
            reason: (lastFail?.reason || (err instanceof Error ? err.message : String(err))).slice(0, 220),
          }),
        );
      }
    }

    if (!reply) reply = formatPlainAgentReply(deterministicSummary, 4);

    const actions: Array<{ label: string; target: 'category' | 'map' | 'materials' | 'compatibility' | 'agent_full'; group?: 'ITEMS' | 'FOOD' | 'SERVICE' }> = [];
    if (compatEval) {
      actions.push({ label: 'Buka Find Your Material Match', target: 'compatibility' });
    }
    if (detectedCategory === 'TEXTILE') {
      actions.push({ label: 'Jelajahi Textile', target: 'category', group: 'ITEMS' });
    } else if (detectedCategory === 'ORGANIC') {
      actions.push({ label: 'Jelajahi Organic', target: 'category', group: 'FOOD' });
    } else if (detectedCategory === 'SERVICE') {
      actions.push({ label: 'Jelajahi Service', target: 'category', group: 'SERVICE' });
    } else {
      actions.push({ label: 'Jelajahi Textile', target: 'category', group: 'ITEMS' });
      actions.push({ label: 'Jelajahi Organic', target: 'category', group: 'FOOD' });
      actions.push({ label: 'Jelajahi Service', target: 'category', group: 'SERVICE' });
    }
    if (matchedItems.length === 0) {
      actions.push({ label: 'Tambah Listing', target: 'materials' });
    }

    const rawFollowUps =
      detectedCategory === 'TEXTILE'
        ? ['Saya membutuhkan 5 meter kain katun berwarna biru dengan kondisi baik.', 'Temukan produk organik.', 'Rekomendasikan layanan penjahit terdekat.']
        : detectedCategory === 'ORGANIC'
          ? ['Carikan produk tekstil lokal.', 'Rekomendasikan layanan pengolahan terdekat.']
          : ['Carikan produk tekstil lokal.', 'Saya membutuhkan 5 meter kain katun berwarna biru dengan kondisi baik.', 'Bantu saya menemukan peluang usaha.'];
    const normalizedUserMsg = rawMsg.trim().toLowerCase();
    const followUpSuggestions = rawFollowUps
      .filter((s) => s.trim().toLowerCase() !== normalizedUserMsg)
      .slice(0, 2);

    res.json({
      reply,
      usedLlm,
      providerMode: usedLlm ? 'ai-agent' : 'fallback',
      providerLabel: usedLlm ? 'AI Agent' : 'Mode cadangan',
      detectedCategory,
      detectedLocation: detectedLocationLabel,
      totalLiveListings: liveRows.length,
      openNeedsCount,
      items: matchedItems,
      executedSteps: publicExecutedSteps,
      compatibilityRequirement: compatEval ? parsedCompat.requirement : null,
      compatibilityMatches: compatEval ? compatEval.matches.slice(0, 4) : [],
      multiSupplierSuggestion: compatEval?.multiSupplierSuggestion ?? null,
      actions,
      followUpSuggestions,
    });
  } catch (error) {
    console.error('Gagal memproses public AI agent chat:', error);
    res.status(500).json({ error: 'Maaf, asisten belum dapat memproses pertanyaanmu saat ini.' });
  }
});

// Katalog publik komunitas (hanya data nyata pengguna aktif, tanpa nomor telepon)
app.get('/api/public/catalog', async (req: Request, res: Response) => {
  try {
    const group = String(req.query['group'] || '').trim().toUpperCase();
    const category = String(req.query['category'] || '').trim();
    const status = String(req.query['status'] || '').trim().toLowerCase();
    const condition = String(req.query['condition'] || '').trim().toLowerCase();
    const priceFilter = String(req.query['price'] || '').trim().toLowerCase();
    const availability = String(req.query['availability'] || '').trim().toLowerCase();
    const search = String(req.query['search'] || '').trim().toLowerCase();
    const sort = String(req.query['sort'] || 'newest');
    const page = Math.max(1, Number(req.query['page']) || 1);
    const limit = Math.min(60, Math.max(1, Number(req.query['limit']) || 30));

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
        districtId: materials.districtId,
        imageUrl: materials.imageUrl,
        verificationStatus: materials.verificationStatus,
        availabilityStatus: materials.availabilityStatus,
        description: materials.description,
        listingGroup: materials.listingGroup,
        itemStatus: materials.itemStatus,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        distanceLabel: materials.distanceLabel,
        pickupMethod: materials.pickupMethod,
        handlingRule: materials.handlingRule,
        isDraft: materials.isDraft,
        publishedAt: materials.publishedAt,
        isDemo: materials.isDemo,
        createdAt: materials.createdAt,
        updatedAt: materials.updatedAt,
      })
      .from(materials)
      .innerJoin(users, eq(materials.ownerId, users.id))
      .where(
        and(
          eq(materials.isDemo, false),
          eq(materials.isDraft, false),
          ne(materials.availabilityStatus, 'archived'),
          eq(users.isDemo, false),
          eq(users.isActive, true),
        ),
      )
      .orderBy(desc(materials.createdAt));

    const regionCache = await getRegionDirectoryCache();
    const provNameMap = new Map(regionCache.provinces.map((p) => [p.id, p.name]));
    const regInfoMap = new Map(regionCache.regencies.map((r) => [r.id, r]));

    const rawLocation = String(req.query['location'] || '').trim().toLowerCase();
    const provinceFilter = String(req.query['provinceId'] || '').trim();
    const regencyFilter = String(req.query['regencyId'] || '').trim();
    const districtFilter = String(req.query['districtId'] || '').trim();
    const materialTypeFilter = String(req.query['materialType'] || '').trim().toLowerCase();
    const colorFilter = String(req.query['color'] || '').trim().toLowerCase();
    const unitFilter = String(req.query['unit'] || '').trim().toLowerCase();
    const minQty = Number(req.query['minQty']) || 0;
    const userLat = req.query['lat'] !== undefined ? Number(req.query['lat']) : NaN;
    const userLng = req.query['lng'] !== undefined ? Number(req.query['lng']) : NaN;
    const maxDistanceKm = Number(req.query['maxDistanceKm']) || 0;
    const hasOrigin = Number.isFinite(userLat) && Number.isFinite(userLng);

    const isAllLocations =
      !provinceFilter &&
      !regencyFilter &&
      !districtFilter &&
      (!rawLocation ||
        rawLocation === 'semua' ||
        rawLocation === 'semua lokasi' ||
        rawLocation === 'all_indonesia' ||
        rawLocation === 'indonesia');

    const enriched = rows.map((r) => {
      const reg = r.regencyId ? regInfoMap.get(r.regencyId) : undefined;
      const provName = r.provinceId ? provNameMap.get(r.provinceId) || '' : '';
      const distKm =
        hasOrigin && reg?.latitude != null && reg?.longitude != null
          ? haversineDistanceKm(userLat, userLng, reg.latitude, reg.longitude)
          : null;
      return {
        ...r,
        provinceName: provName,
        regencyName: reg?.name || formatLocationLabel(r.regencyId || r.location),
        publicAreaLabel: reg ? `${reg.name}${provName ? `, ${provName}` : ''}` : formatLocationLabel(r.regencyId || r.location, true),
        distanceLabel: /^\d{2}(?:\.\d{2}){1,3}$/.test((r.distanceLabel || '').trim())
          ? formatLocationLabel(r.distanceLabel)
          : r.distanceLabel,
        distanceKm: distKm,
      };
    });

    let filtered = enriched.filter((r) => {
      if (group && group !== 'ALL' && group !== 'SEMUA' && r.listingGroup.toUpperCase() !== group) return false;
      if (category && category !== 'Semua' && r.category !== category) return false;
      if (materialTypeFilter && materialTypeFilter !== 'semua') {
        const hayMat = `${r.materialType} ${r.name} ${r.category} ${r.description}`.toLowerCase();
        if (!hayMat.includes(materialTypeFilter)) return false;
      }
      if (colorFilter && colorFilter !== 'semua') {
        const hayColor = `${r.color} ${r.name} ${r.description}`.toLowerCase();
        if (!hayColor.includes(colorFilter)) return false;
      }
      if (unitFilter && unitFilter !== 'semua') {
        const normUnit = r.unit.trim().toLowerCase();
        if (unitFilter === 'meter' || unitFilter === 'm') {
          if (normUnit !== 'meter' && normUnit !== 'm') return false;
        } else if (normUnit !== unitFilter) {
          return false;
        }
      }
      if (minQty > 0 && r.quantity < minQty) return false;
      if (status && status !== 'semua' && r.itemStatus.toLowerCase() !== status) return false;
      if (condition && condition !== 'semua' && !r.condition.toLowerCase().includes(condition)) return false;
      if (priceFilter === 'paid' && (r.priceAmount === null || r.priceAmount <= 0)) return false;
      if (availability && availability !== 'semua' && r.availabilityStatus.toLowerCase() !== availability) return false;
      if (districtFilter && r.districtId !== districtFilter) return false;
      if (regencyFilter && r.regencyId !== regencyFilter) return false;
      if (provinceFilter && r.provinceId !== provinceFilter) return false;
      if (!isAllLocations && !provinceFilter && !regencyFilter && !districtFilter) {
        if (rawLocation === 'all_kalimantan' || rawLocation === 'kalimantan') {
          if (!r.provinceId || !['61', '62', '63', '64', '65'].includes(r.provinceId)) return false;
        } else if (/^\d{2}$/.test(rawLocation)) {
          if (r.provinceId !== rawLocation) return false;
        } else if (/^\d{2}\.\d{2}$/.test(rawLocation)) {
          if (r.regencyId !== rawLocation) return false;
        } else {
          const reqLoc = normalizeLocation(rawLocation) || rawLocation.trim().toLowerCase();
          if (reqLoc) {
            const itemLoc = (normalizeLocation(r.location) || r.location || '').toLowerCase();
            const regMatch = r.regencyName.toLowerCase().includes(reqLoc);
            const provMatch = r.provinceName.toLowerCase().includes(reqLoc);
            if (itemLoc !== reqLoc && !regMatch && !provMatch) return false;
          }
        }
      }
      if (hasOrigin && maxDistanceKm > 0 && (r.distanceKm === null || r.distanceKm > maxDistanceKm)) {
        return false;
      }
      if (search) {
        const hay = `${r.name} ${r.category} ${r.materialType} ${r.description} ${r.color} ${r.location} ${r.regencyName} ${r.provinceName} ${r.ownerName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (sort === 'nearest' && hasOrigin) {
      filtered = filtered.sort(
        (a, b) => (a.distanceKm ?? Number.MAX_SAFE_INTEGER) - (b.distanceKm ?? Number.MAX_SAFE_INTEGER),
      );
    }
    if (sort === 'qty_desc') filtered = filtered.sort((a, b) => b.quantity - a.quantity);
    if (sort === 'qty_asc') filtered = filtered.sort((a, b) => a.quantity - b.quantity);
    if (sort === 'name') filtered = filtered.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    if (sort === 'price_asc' || sort === 'free_first') {
      filtered = filtered.sort((a, b) => {
        const pa = a.priceAmount && a.priceAmount > 0 ? a.priceAmount : Number.MAX_SAFE_INTEGER;
        const pb = b.priceAmount && b.priceAmount > 0 ? b.priceAmount : Number.MAX_SAFE_INTEGER;
        return pa - pb;
      });
    }
    if (sort === 'price_desc') {
      filtered = filtered.sort((a, b) => {
        const pa = a.priceAmount && a.priceAmount > 0 ? a.priceAmount : -1;
        const pb = b.priceAmount && b.priceAmount > 0 ? b.priceAmount : -1;
        return pb - pa;
      });
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const paged = filtered.slice(offset, offset + limit);

    res.json({
      items: paged,
      total,
      page,
      limit,
      totalPages,
      isSimulatedOnly: false,
    });
  } catch (error) {
    console.error('Gagal memuat katalog publik:', error);
    res.status(500).json({ error: 'Tidak dapat memuat daftar barang saat ini.' });
  }
});

// ========================
// AUTENTIKASI PUBLIK AMAN (Cek Username & Login Username Terverifikasi)
// ========================

const authStrictLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 20,
  keyPrefix: 'auth_strict',
});

const usernameFormatSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, 'Username hanya boleh huruf kecil, angka, titik, strip, atau garis bawah (3–30 karakter).');

app.post('/api/auth/check-username', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = z.object({ username: usernameFormatSchema }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        available: false,
        error: parsed.error.issues[0]?.message || 'Format username belum sesuai.',
      });
      return;
    }
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.username}) = ${parsed.data.username}`)
      .limit(1);

    res.json({
      available: !existing,
      ...(existing
        ? { error: 'Username ini sudah dipakai. Coba pilih username lain ya.' }
        : {}),
    });
  } catch (error) {
    console.error('Gagal memeriksa username:', error);
    res.status(500).json({ available: false, error: 'Belum bisa memeriksa username saat ini.' });
  }
});

app.post('/api/auth/login-username', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      username: usernameFormatSchema,
      password: z.string().min(1, 'Kata sandi wajib diisi.').max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Masukkan username dan kata sandi dengan benar.' });
      return;
    }

    const [found] = await db
      .select({
        email: users.email,
        isActive: users.isActive,
      })
      .from(users)
      .where(sql`lower(${users.username}) = ${parsed.data.username}`)
      .limit(1);

    const genericError = 'Username atau kata sandi belum cocok. Coba periksa kembali ya.';
    if (!found || !found.email) {
      res.status(401).json({ error: genericError });
      return;
    }

    if (!found.isActive) {
      res.status(403).json({
        error: 'Akun ini sedang dinonaktifkan oleh admin. Hubungi pengelola SECOND LIFE untuk bantuan.',
      });
      return;
    }

    // Verifikasi kata sandi langsung ke Firebase Auth agar email tidak bocor sebelum sandi terbukti benar
    const firebaseWebApiKey =
      (process.env['FIREBASE_WEB_API_KEY'] || process.env['VITE_FIREBASE_API_KEY'] || firebaseConfig.apiKey || '').trim();
    if (!firebaseWebApiKey) {
      res.status(503).json({
        error: 'Konfigurasi Firebase belum lengkap di server. Hubungi administrator.',
      });
      return;
    }

    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          email: found.email,
          password: parsed.data.password,
          returnSecureToken: false,
        }),
      },
    );

    if (!verifyRes.ok) {
      const errBody = await verifyRes.json().catch(() => null) as { error?: { message?: string } } | null;
      const msg = String(errBody?.error?.message || '');
      if (msg.includes('PASSWORD_LOGIN_DISABLED') || msg.includes('OPERATION_NOT_ALLOWED')) {
        res.status(503).json({
          error: 'Login Email/Password belum diaktifkan pada Firebase Console (Sign-in method).',
        });
        return;
      }
      if (msg.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) {
        res.status(429).json({
          error: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi ya.',
        });
        return;
      }
      if (msg.includes('USER_DISABLED')) {
        res.status(403).json({
          error: 'Akun ini sedang dinonaktifkan oleh admin. Hubungi pengelola SECOND LIFE untuk bantuan.',
        });
        return;
      }
      res.status(401).json({ error: genericError });
      return;
    }

    res.json({ email: found.email });
  } catch (error) {
    console.error('Gagal memproses login username:', error);
    res.status(500).json({ error: 'Belum berhasil memproses login saat ini. Coba lagi sebentar ya.' });
  }
});

// ========================
// RUTE TERPROTEKSI (Firebase Auth atau Sandbox Demo Terisolasi)
// ========================

app.get('/api/me', resolveUserContext, (req: AuthRequest, res: Response) => {
  res.json({ user: req.appUser, scope: 'live' });
});

app.patch('/api/me/profile', resolveUserContext, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const schema = z.object({
      name: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(120).optional(),
      username: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9._-]{3,30}$/, 'Username hanya boleh huruf kecil, angka, titik, strip, atau garis bawah (3–30 karakter).')
        .nullable()
        .optional(),
      avatarUrl: z.string().max(4_000_000).optional(),
      bio: z.string().trim().max(300, 'Bio maksimal 300 karakter.').optional(),
      role: z.enum(['owner', 'seeker', 'both']).optional(),
      organization: z.string().trim().max(160).optional(),
      location: supportedLocationSchema.optional(),
      provinceId: z.string().trim().max(4).optional().nullable(),
      regencyId: z.string().trim().max(12).optional().nullable(),
      districtId: z.string().trim().max(16).optional().nullable(),
      villageId: z.string().trim().max(24).optional().nullable(),
      privateAddressNote: z.string().trim().max(300).optional(),
      shareDistrictPublicly: z.boolean().optional(),
      contactPhone: z.string().trim().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data profil tidak valid.' });
      return;
    }

    if (parsed.data.username) {
      const [dup] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            sql`lower(${users.username}) = ${parsed.data.username.toLowerCase()}`,
            sql`${users.id} <> ${u.id}`,
          ),
        )
        .limit(1);
      if (dup) {
        res.status(409).json({ error: 'Username tersebut sudah dipakai pengguna lain. Coba pilih yang berbeda ya.' });
        return;
      }
    }

    let safeAvatar: string | undefined;
    if (parsed.data.avatarUrl !== undefined) {
      const validated = sanitizeImageUrlInput(parsed.data.avatarUrl);
      if (validated === null) {
        res.status(400).json({ error: 'Format foto profil tidak didukung. Gunakan JPG, PNG, atau WebP.' });
        return;
      }
      safeAvatar = validated;
    }

    let resolvedChain = null;
    if (parsed.data.regencyId || parsed.data.districtId || parsed.data.villageId || parsed.data.location) {
      try {
        resolvedChain = await resolveAndValidateHierarchy({
          provinceId: parsed.data.provinceId,
          regencyId: parsed.data.regencyId,
          districtId: parsed.data.districtId,
          villageId: parsed.data.villageId,
          legacyLocation: parsed.data.location,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Hierarki wilayah Indonesia tidak valid.',
        });
        return;
      }
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.username !== undefined ? { username: parsed.data.username } : {}),
        ...(safeAvatar !== undefined ? { avatarUrl: safeAvatar } : {}),
        ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio } : {}),
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
        ...(parsed.data.organization !== undefined ? { organization: parsed.data.organization } : {}),
        ...(resolvedChain
          ? {
              location: resolvedChain.legacyLocationKey,
              provinceId: resolvedChain.provinceId,
              regencyId: resolvedChain.regencyId,
              districtId: resolvedChain.districtId,
              villageId: resolvedChain.villageId,
            }
          : parsed.data.location
            ? { location: parsed.data.location }
            : {}),
        ...(parsed.data.contactPhone !== undefined ? { contactPhone: parsed.data.contactPhone } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, u.id))
      .returning();

    if (resolvedChain) {
      await upsertUserLocationRecord(u.id, resolvedChain, {
        privateAddressNote: parsed.data.privateAddressNote,
        shareDistrictPublicly: parsed.data.shareDistrictPublicly,
      });
    }

    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        name: updated.name,
        email: updated.email,
        username: updated.username ?? null,
        avatarUrl: updated.avatarUrl ?? '',
        bio: updated.bio ?? '',
        role: updated.role,
        organization: updated.organization,
        location: updated.location,
        provinceId: updated.provinceId ?? null,
        regencyId: updated.regencyId ?? null,
        districtId: updated.districtId ?? null,
        villageId: updated.villageId ?? null,
        contactPhone: updated.contactPhone,
        notificationPrefs: updated.notificationPrefs ?? u.notificationPrefs,
        appPrefs: updated.appPrefs ?? u.appPrefs,
        lastLoginAt: updated.lastLoginAt ? new Date(updated.lastLoginAt).toISOString() : null,
        isActive: updated.isActive,
        isAdmin: false,
        emailVerified: Boolean(updated.emailVerified),
        isDemo: false,
        demoPersona: null,
      },
    });
  } catch (error) {
    console.error('Gagal memperbarui profil:', error);
    res.status(500).json({ error: 'Gagal menyimpan pembaruan profil.' });
  }
});

app.get('/api/overview', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const isDemo = u.isDemo;

    const allMatsRaw = await db.select().from(materials).where(eq(materials.isDemo, isDemo));
    const allMats = allMatsRaw.filter((m) => m.availabilityStatus !== 'archived');
    const myMats = u.role === 'owner' ? allMats.filter((m) => m.ownerId === u.id) : allMats;
    const allReqs = await db.select().from(materialRequests).where(eq(materialRequests.isDemo, isDemo));
    const allProps = await db.select().from(rescueProposals).where(eq(rescueProposals.isDemo, isDemo));
    const allMatches = await db.select().from(materialMatches);
    const recentLogs = await db
      .select()
      .from(agentActivityLogs)
      .where(eq(agentActivityLogs.userId, u.id))
      .orderBy(desc(agentActivityLogs.createdAt))
      .limit(8);

    const scopedReqIds = new Set(allReqs.map((r) => r.id));
    const scopedMatches = allMatches.filter((m) => scopedReqIds.has(m.requestId) && m.status !== 'incompatible');

    const pendingProps = allProps.filter((p) => p.status === 'pending_approval' || p.status === 'revision_requested');
    const approvedProps = allProps.filter((p) => ['approved', 'preparing_distribution', 'in_transit', 'received'].includes(p.status));
    const completedProps = allProps.filter((p) => ['utilization_confirmed', 'completed'].includes(p.status));

    res.json({
      role: u.role,
      isDemo,
      metrics: {
        totalMaterials: myMats.length,
        availableMaterials: myMats.filter((m) => m.availabilityStatus === 'available').length,
        totalWeightKg: Number(myMats.reduce((s, m) => s + Number(m.quantity), 0).toFixed(1)),
        activeRequests: allReqs.filter((r) => r.status !== 'completed' && r.status !== 'cancelled').length,
        matchedMaterials: scopedMatches.length,
        pendingProposals: pendingProps.length,
        approvedProposals: approvedProps.length,
        completedRescues: completedProps.length,
      },
      recentActivity: recentLogs,
      agentMode: getAgentProviderStatus().mode,
      providerStatus: getAgentProviderStatus(),
    });
  } catch (error) {
    console.error('Gagal memuat ringkasan dasbor:', error);
    res.status(500).json({ error: 'Gagal memuat data ringkasan dasbor.' });
  }
});

// ========================
// MATERIAL INVENTORY CRUD
// ========================

app.get('/api/materials', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const scope = String(req.query['scope'] || 'all'); // 'mine' | 'all'
    const search = String(req.query['search'] || '').trim().toLowerCase();
    const category = String(req.query['category'] || '').trim();
    const status = String(req.query['status'] || '').trim();
    const sort = String(req.query['sort'] || 'newest');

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
        districtId: materials.districtId,
        villageId: materials.villageId,
        pickupAddressPrivate: materialLocations.pickupAddressPrivate,
        imageUrl: materials.imageUrl,
        verificationStatus: materials.verificationStatus,
        availabilityStatus: materials.availabilityStatus,
        description: materials.description,
        listingGroup: materials.listingGroup,
        itemStatus: materials.itemStatus,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        distanceLabel: materials.distanceLabel,
        pickupMethod: materials.pickupMethod,
        handlingRule: materials.handlingRule,
        isDraft: materials.isDraft,
        publishedAt: materials.publishedAt,
        isDemo: materials.isDemo,
        createdAt: materials.createdAt,
        updatedAt: materials.updatedAt,
      })
      .from(materials)
      .innerJoin(users, eq(materials.ownerId, users.id))
      .leftJoin(materialLocations, eq(materialLocations.materialId, materials.id))
      .where(
        scope === 'mine'
          ? and(eq(materials.isDemo, u.isDemo), eq(materials.ownerId, u.id))
          : and(eq(materials.isDemo, u.isDemo), eq(materials.isDraft, false)),
      )
      .orderBy(desc(materials.createdAt));

    const groupFilter = String(req.query['group'] || '').trim().toUpperCase();
    const itemStatusFilter = String(req.query['itemStatus'] || '').trim().toLowerCase();

    let filtered = rows.filter((r) => {
      if (search) {
        const hay = `${r.name} ${r.category} ${r.materialType} ${r.color} ${r.location} ${r.ownerOrg} ${r.description}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (groupFilter && groupFilter !== 'ALL' && r.listingGroup.toUpperCase() !== groupFilter) return false;
      if (itemStatusFilter && itemStatusFilter !== 'semua' && r.itemStatus.toLowerCase() !== itemStatusFilter) return false;
      if (category && category !== 'Semua' && r.category !== category) return false;
      if (scope === 'mine' && status === 'archived') {
        if (r.availabilityStatus !== 'archived') return false;
      } else {
        if (r.availabilityStatus === 'archived') return false;
        if (status && status !== 'Semua' && r.availabilityStatus !== status) return false;
      }
      return true;
    });

    if (sort === 'qty_desc') filtered = filtered.sort((a, b) => b.quantity - a.quantity);
    if (sort === 'qty_asc') filtered = filtered.sort((a, b) => a.quantity - b.quantity);
    if (sort === 'name') filtered = filtered.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    if (sort === 'price_asc' || sort === 'free_first') {
      filtered = filtered.sort((a, b) => {
        const pa = a.priceAmount && a.priceAmount > 0 ? a.priceAmount : Number.MAX_SAFE_INTEGER;
        const pb = b.priceAmount && b.priceAmount > 0 ? b.priceAmount : Number.MAX_SAFE_INTEGER;
        return pa - pb;
      });
    }
    if (sort === 'price_desc') {
      filtered = filtered.sort((a, b) => {
        const pa = a.priceAmount && a.priceAmount > 0 ? a.priceAmount : -1;
        const pb = b.priceAmount && b.priceAmount > 0 ? b.priceAmount : -1;
        return pb - pa;
      });
    }

    // Lampirkan status simpan & analisis terbaru
    const mySavedRows = await db
      .select({ materialId: savedItems.materialId })
      .from(savedItems)
      .where(eq(savedItems.userId, u.id));
    const savedSet = new Set(mySavedRows.map((x) => x.materialId));

    const matIds = filtered.map((m) => m.id);
    const analyses = matIds.length
      ? await db
          .select()
          .from(materialAnalyses)
          .where(inArray(materialAnalyses.materialId, matIds))
          .orderBy(desc(materialAnalyses.createdAt))
      : [];

    const latestAnalysisByMat = new Map<number, typeof materialAnalyses.$inferSelect>();
    for (const a of analyses) {
      if (!latestAnalysisByMat.has(a.materialId)) {
        latestAnalysisByMat.set(a.materialId, a);
      }
    }

    const regionCache = await getRegionDirectoryCache();
    const provNameMap = new Map(regionCache.provinces.map((p) => [p.id, p.name]));
    const regInfoMap = new Map(regionCache.regencies.map((r) => [r.id, r]));

    res.json({
      materials: filtered.map((m) => {
        const latest = latestAnalysisByMat.get(m.id);
        const reg = m.regencyId ? regInfoMap.get(m.regencyId) : undefined;
        const provName = m.provinceId ? provNameMap.get(m.provinceId) || '' : '';
        return {
          ...m,
          provinceName: provName,
          regencyName: reg?.name || formatLocationLabel(m.regencyId || m.location),
          publicAreaLabel: reg ? `${reg.name}${provName ? `, ${provName}` : ''}` : formatLocationLabel(m.regencyId || m.location, true),
          distanceLabel: /^\d{2}(?:\.\d{2}){1,3}$/.test((m.distanceLabel || '').trim())
            ? formatLocationLabel(m.distanceLabel)
            : m.distanceLabel,
          // Never expose private pickup notes to non-owners
          pickupAddressPrivate: m.ownerId === u.id ? m.pickupAddressPrivate || '' : '',
          isSaved: savedSet.has(m.id),
          latestAnalysis: latest ? { ...latest, modelUsed: 'SECOND LIFE AI' } : null,
        };
      }),
    });
  } catch (error) {
    console.error('Gagal memuat inventaris material:', error);
    res.status(500).json({ error: 'Gagal memuat daftar material.' });
  }
});

// Safe read-only audit of legacy listings missing mandatory positive pricing
app.get('/api/materials/pricing-audit', resolveUserContext, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const rows = await db
      .select({
        id: materials.id,
        name: materials.name,
        ownerId: materials.ownerId,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        isDraft: materials.isDraft,
        isDemo: materials.isDemo,
        updatedAt: materials.updatedAt,
      })
      .from(materials)
      .where(
        and(
          u.isAdmin ? sql`true` : eq(materials.ownerId, u.id),
          or(
            eq(materials.isFree, true),
            sql`${materials.priceAmount} IS NULL`,
            sql`${materials.priceAmount} <= 0`,
          ),
        ),
      )
      .orderBy(desc(materials.updatedAt));

    res.json({
      count: rows.length,
      message:
        rows.length > 0
          ? 'Ditemukan penawaran lama yang belum memiliki harga valid (> Rp0). Harga tidak diubah otomatis — silakan perbarui manual.'
          : 'Seluruh penawaran sudah memiliki harga valid lebih dari Rp0.',
      items: rows,
    });
  } catch (error) {
    console.error('Gagal mengaudit harga material:', error);
    res.status(500).json({ error: 'Gagal memeriksa data harga material.' });
  }
});

app.post('/api/materials', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    if (req.body?.isFree === true) {
      res.status(400).json({ error: MANDATORY_PRICE_ERROR });
      return;
    }
    const parsed = materialSchema.safeParse(req.body);
    if (!parsed.success) {
      const priceIssue = parsed.error.issues.find((i) => i.path.includes('priceAmount') || i.path.includes('isFree'));
      const locIssue = parsed.error.issues.find((i) => i.path.includes('location'));
      res.status(400).json({
        error: priceIssue
          ? MANDATORY_PRICE_ERROR
          : locIssue
            ? locIssue.message
            : 'Data barang belum lengkap atau tidak valid.',
        issues: parsed.error.issues,
      });
      return;
    }

    const img = sanitizeImageUrlInput(parsed.data.imageUrl);
    if (img === null) {
      res.status(400).json({ error: 'Format foto tidak didukung. Gunakan JPG, PNG, atau WebP (maks 2,5 MB).' });
      return;
    }

    let resolvedMatLoc = null;
    try {
      resolvedMatLoc = await resolveAndValidateHierarchy({
        provinceId: parsed.data.provinceId,
        regencyId: parsed.data.regencyId,
        districtId: parsed.data.districtId,
        villageId: parsed.data.villageId,
        legacyLocation: parsed.data.location || u.regencyId || u.location,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Lokasi barang tidak valid.',
      });
      return;
    }

    const [created] = await db
      .insert(materials)
      .values({
        ownerId: u.id,
        name: parsed.data.name,
        category: parsed.data.category,
        materialType: parsed.data.materialType,
        quantity: parsed.data.quantity,
        unit: parsed.data.unit,
        color: parsed.data.color,
        condition: parsed.data.condition,
        cleanliness: parsed.data.cleanliness,
        qualityGrade: parsed.data.qualityGrade,
        location: resolvedMatLoc?.legacyLocationKey || parsed.data.location,
        provinceId: resolvedMatLoc?.provinceId || null,
        regencyId: resolvedMatLoc?.regencyId || null,
        districtId: resolvedMatLoc?.districtId || null,
        villageId: resolvedMatLoc?.villageId || null,
        imageUrl: img,
        verificationStatus: parsed.data.verificationStatus || 'Belum Diverifikasi',
        availabilityStatus: 'available',
        description: parsed.data.description,
        listingGroup: parsed.data.listingGroup,
        itemStatus: parsed.data.itemStatus,
        isFree: false,
        priceAmount: parsed.data.priceAmount,
        distanceLabel: resolvedMatLoc?.regencyName || parsed.data.distanceLabel,
        pickupMethod: parsed.data.pickupMethod,
        handlingRule: parsed.data.handlingRule,
        isDraft: Boolean(parsed.data.isDraft),
        publishedAt: parsed.data.isDraft ? null : new Date(),
        isDemo: false,
      })
      .returning();

    if (resolvedMatLoc) {
      await upsertMaterialLocationRecord(created.id, resolvedMatLoc, {
        pickupAddressPrivate: parsed.data.pickupAddressPrivate,
      });
    }

    await writeAuditLog({
      actorId: u.id,
      action: parsed.data.isDraft ? 'listing_draft_saved' : 'listing_created',
      targetType: 'listing',
      targetId: created.id,
      summary: `${u.name} ${parsed.data.isDraft ? 'menyimpan draft' : 'menambahkan barang'} "${created.name}" (${created.quantity} ${created.unit}).`,
    });

    res.status(201).json({ material: created });
  } catch (error) {
    console.error('Gagal menambahkan material:', error);
    res.status(500).json({ error: 'Gagal menyimpan material baru.' });
  }
});

app.patch('/api/materials/:id', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const matId = parsePositiveIntId(req.params['id']);
    if (!matId) {
      res.status(400).json({ error: 'ID material tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(materials)
      .where(and(eq(materials.id, matId), eq(materials.isDemo, u.isDemo)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Material tidak ditemukan.' });
      return;
    }
    if (existing.ownerId !== u.id) {
      res.status(403).json({ error: 'Anda hanya dapat mengubah material milik Anda sendiri.' });
      return;
    }

    if (req.body?.isFree === true) {
      res.status(400).json({ error: MANDATORY_PRICE_ERROR });
      return;
    }

    const updateSchema = z.object({
      name: z.string().trim().min(2).max(160).optional(),
      category: z.string().trim().min(2).max(80).optional(),
      materialType: z.string().trim().min(2).max(80).optional(),
      quantity: z.coerce.number().positive().max(10000).optional(),
      unit: z.string().trim().min(1).max(20).optional(),
      color: z.string().trim().max(100).optional(),
      condition: z.string().trim().min(2).max(60).optional(),
      cleanliness: z.string().trim().min(2).max(60).optional(),
      qualityGrade: z.enum(['A', 'B', 'C']).optional(),
      location: supportedLocationSchema.optional(),
      provinceId: z.string().trim().max(4).optional().nullable(),
      regencyId: z.string().trim().max(12).optional().nullable(),
      districtId: z.string().trim().max(16).optional().nullable(),
      villageId: z.string().trim().max(24).optional().nullable(),
      pickupAddressPrivate: z.string().trim().max(300).optional(),
      imageUrl: z.string().max(4_500_000).optional(),
      description: z.string().trim().max(1500).optional(),
      verificationStatus: z.string().trim().max(60).optional(),
      listingGroup: z.enum(['ITEMS', 'FOOD', 'SERVICE']).optional(),
      itemStatus: z.enum(['belum_tahu', 'barang_bekas', 'bahan_daur_ulang']).optional(),
      isFree: z.boolean().optional(),
      distanceLabel: z.string().trim().max(40).optional(),
      pickupMethod: z.string().trim().max(240).optional(),
      handlingRule: z.string().trim().max(400).optional(),
      isDraft: z.boolean().optional(),
      availabilityStatus: z.enum(['available', 'unavailable']).optional(),
      priceAmount: z
        .union([z.number(), z.string(), z.null(), z.undefined()])
        .optional()
        .transform((val) => {
          if (val === undefined) return undefined;
          if (val === null || val === '') return null;
          return parseRupiahInput(val);
        }),
    });
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      const priceIssue = parsed.error.issues.find((i) => i.path.includes('priceAmount') || i.path.includes('isFree'));
      const locIssue = parsed.error.issues.find((i) => i.path.includes('location'));
      res.status(400).json({
        error: priceIssue
          ? MANDATORY_PRICE_ERROR
          : locIssue
            ? locIssue.message
            : 'Data pembaruan barang tidak valid.',
      });
      return;
    }

    // Explicitly block null / 0 / negative price updates
    if ('priceAmount' in req.body && (parsed.data.priceAmount === null || parsed.data.priceAmount === undefined || parsed.data.priceAmount <= 0)) {
      res.status(400).json({ error: MANDATORY_PRICE_ERROR });
      return;
    }

    // Guard legacy unpriced rows: require owner to set a valid price > Rp0 before modifying
    const existingPriceInvalid =
      Boolean(existing.isFree) ||
      existing.priceAmount === null ||
      existing.priceAmount <= 0;
    const effectivePriceAmount =
      parsed.data.priceAmount !== undefined ? parsed.data.priceAmount : existing.priceAmount;
    if (existingPriceInvalid && (!effectivePriceAmount || effectivePriceAmount <= 0)) {
      res.status(400).json({ error: MANDATORY_PRICE_ERROR });
      return;
    }

    let safeImageUpdate: string | undefined;
    if (parsed.data.imageUrl !== undefined) {
      const validatedImg = sanitizeImageUrlInput(parsed.data.imageUrl);
      if (validatedImg === null) {
        res.status(400).json({ error: 'Format foto tidak didukung. Gunakan JPG, PNG, atau WebP.' });
        return;
      }
      safeImageUpdate = validatedImg;
    }

    let updatedMatLoc = null;
    if (
      parsed.data.regencyId ||
      parsed.data.districtId ||
      parsed.data.villageId ||
      parsed.data.location
    ) {
      try {
        updatedMatLoc = await resolveAndValidateHierarchy({
          provinceId: parsed.data.provinceId,
          regencyId: parsed.data.regencyId,
          districtId: parsed.data.districtId,
          villageId: parsed.data.villageId,
          legacyLocation: parsed.data.location,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Lokasi barang tidak valid.',
        });
        return;
      }
    }

    const { pickupAddressPrivate, ...matUpdateRest } = parsed.data;
    const [updated] = await db
      .update(materials)
      .set({
        ...matUpdateRest,
        ...(updatedMatLoc
          ? {
              location: updatedMatLoc.legacyLocationKey,
              provinceId: updatedMatLoc.provinceId,
              regencyId: updatedMatLoc.regencyId,
              districtId: updatedMatLoc.districtId,
              villageId: updatedMatLoc.villageId,
              distanceLabel: updatedMatLoc.regencyName,
            }
          : {}),
        ...(safeImageUpdate !== undefined ? { imageUrl: safeImageUpdate } : {}),
        isFree: false,
        ...(parsed.data.priceAmount !== undefined ? { priceAmount: parsed.data.priceAmount } : {}),
        ...(parsed.data.isDraft === false && existing.isDraft ? { publishedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(materials.id, matId))
      .returning();

    if (updatedMatLoc) {
      await upsertMaterialLocationRecord(matId, updatedMatLoc, {
        pickupAddressPrivate,
      });
    }

    res.json({ material: updated });
  } catch (error) {
    console.error('Gagal memperbarui material:', error);
    res.status(500).json({ error: 'Gagal menyimpan perubahan material.' });
  }
});

app.delete('/api/materials/:id', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const matId = parsePositiveIntId(req.params['id']);
    if (!matId) {
      res.status(400).json({ error: 'ID material tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(materials)
      .where(and(eq(materials.id, matId), eq(materials.isDemo, u.isDemo)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Material tidak ditemukan.' });
      return;
    }
    if (existing.ownerId !== u.id) {
      res.status(403).json({ error: 'Anda hanya dapat mengarsipkan material milik Anda sendiri.' });
      return;
    }
    if (existing.availabilityStatus === 'allocated' || existing.availabilityStatus === 'in_transit') {
      res.status(409).json({ error: 'Material yang sedang dialokasikan atau dikirim tidak dapat diarsipkan.' });
      return;
    }

    const [archived] = await db
      .update(materials)
      .set({
        availabilityStatus: 'archived',
        updatedAt: new Date(),
      })
      .where(and(eq(materials.id, matId), eq(materials.ownerId, u.id)))
      .returning();

    res.json({ ok: true, archived: true, material: archived });
  } catch (error) {
    console.error('Gagal mengarsipkan material:', error);
    res.status(500).json({ error: 'Gagal mengarsipkan material.' });
  }
});

app.post('/api/materials/:id/restore', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const matId = parsePositiveIntId(req.params['id']);
    if (!matId) {
      res.status(400).json({ error: 'ID material tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(materials)
      .where(and(eq(materials.id, matId), eq(materials.isDemo, u.isDemo)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Material tidak ditemukan.' });
      return;
    }
    if (existing.ownerId !== u.id) {
      res.status(403).json({ error: 'Anda hanya dapat memulihkan material milik Anda sendiri.' });
      return;
    }
    if (existing.availabilityStatus !== 'archived') {
      res.status(400).json({ error: 'Material ini tidak sedang berada di Arsip.' });
      return;
    }

    const [restored] = await db
      .update(materials)
      .set({
        availabilityStatus: 'available',
        updatedAt: new Date(),
      })
      .where(and(eq(materials.id, matId), eq(materials.ownerId, u.id)))
      .returning();

    res.json({ ok: true, material: restored });
  } catch (error) {
    console.error('Gagal memulihkan material:', error);
    res.status(500).json({ error: 'Gagal memulihkan material dari arsip.' });
  }
});

// ========================
// BARANG DISIMPAN, HUBUNGI PEMILIK, PERMINTAAN, & NOTIFIKASI
// ========================

app.get('/api/saved', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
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
        imageUrl: materials.imageUrl,
        verificationStatus: materials.verificationStatus,
        availabilityStatus: materials.availabilityStatus,
        description: materials.description,
        listingGroup: materials.listingGroup,
        itemStatus: materials.itemStatus,
        isFree: materials.isFree,
        priceAmount: materials.priceAmount,
        distanceLabel: materials.distanceLabel,
        pickupMethod: materials.pickupMethod,
        handlingRule: materials.handlingRule,
        isDemo: materials.isDemo,
        createdAt: materials.createdAt,
        updatedAt: materials.updatedAt,
      })
      .from(savedItems)
      .innerJoin(materials, eq(savedItems.materialId, materials.id))
      .innerJoin(users, eq(materials.ownerId, users.id))
      .where(eq(savedItems.userId, u.id))
      .orderBy(desc(savedItems.createdAt));

    res.json({ items: rows.map((r) => ({ ...r, isSaved: true })) });
  } catch (error) {
    console.error('Gagal memuat barang tersimpan:', error);
    res.status(500).json({ error: 'Gagal memuat barang yang disimpan.' });
  }
});

app.post('/api/saved/:materialId', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const materialId = parsePositiveIntId(req.params['materialId']);
    if (!materialId) {
      res.status(400).json({ error: 'ID barang tidak valid.' });
      return;
    }

    const [existingMat] = await db
      .select({ id: materials.id })
      .from(materials)
      .where(eq(materials.id, materialId))
      .limit(1);
    if (!existingMat) {
      res.status(404).json({ error: 'Barang tidak ditemukan.' });
      return;
    }

    const [existingSaved] = await db
      .select()
      .from(savedItems)
      .where(and(eq(savedItems.userId, u.id), eq(savedItems.materialId, materialId)))
      .limit(1);

    if (existingSaved) {
      await db.delete(savedItems).where(eq(savedItems.id, existingSaved.id));
      res.json({ saved: false });
      return;
    }

    await db.insert(savedItems).values({ userId: u.id, materialId });
    res.json({ saved: true });
  } catch (error) {
    console.error('Gagal menyimpan barang:', error);
    res.status(500).json({ error: 'Gagal memperbarui status simpan barang.' });
  }
});

app.get('/api/inquiries', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const all = await db
      .select({
        id: itemInquiries.id,
        materialId: itemInquiries.materialId,
        materialName: materials.name,
        listingGroup: materials.listingGroup,
        materialLocation: materials.location,
        ownerId: materials.ownerId,
        senderId: itemInquiries.senderId,
        inquiryType: itemInquiries.inquiryType,
        message: itemInquiries.message,
        requestedQuantity: itemInquiries.requestedQuantity,
        status: itemInquiries.status,
        createdAt: itemInquiries.createdAt,
      })
      .from(itemInquiries)
      .innerJoin(materials, eq(itemInquiries.materialId, materials.id))
      .where(or(eq(itemInquiries.senderId, u.id), eq(materials.ownerId, u.id)))
      .orderBy(desc(itemInquiries.createdAt))
      .limit(120);

    const userIds = Array.from(new Set(all.flatMap((x) => [x.ownerId, x.senderId])));
    const userRows = userIds.length
      ? await db
          .select({ id: users.id, name: users.name, org: users.organization })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const uMap = new Map(userRows.map((x) => [x.id, x]));

    const relevant = all.map((x) => ({
      ...x,
      ownerName: uMap.get(x.ownerId)?.name ?? 'Pemilik',
      ownerOrg: uMap.get(x.ownerId)?.org ?? '',
      senderName: uMap.get(x.senderId)?.name ?? 'Warga',
      senderOrg: uMap.get(x.senderId)?.org ?? '',
    }));

    res.json({ inquiries: relevant });
  } catch (error) {
    console.error('Gagal memuat daftar permintaan barang:', error);
    res.status(500).json({ error: 'Gagal memuat daftar pesan & permintaan.' });
  }
});

app.post('/api/materials/:id/inquire', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const materialId = parsePositiveIntId(req.params['id']);
    if (!materialId) {
      res.status(400).json({ error: 'ID material tidak valid.' });
      return;
    }
    const schema = z.object({
      inquiryType: z.enum(['contact', 'request']).default('request'),
      message: z.string().trim().min(5).max(1000),
      requestedQuantity: z.coerce.number().positive().max(10000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Tulis pesan singkat minimal 5 karakter dulu ya.' });
      return;
    }

    const [mat] = await db
      .select({ id: materials.id, ownerId: materials.ownerId, name: materials.name })
      .from(materials)
      .where(eq(materials.id, materialId))
      .limit(1);
    if (!mat) {
      res.status(404).json({ error: 'Barang tidak ditemukan.' });
      return;
    }

    const [created] = await db
      .insert(itemInquiries)
      .values({
        materialId: mat.id,
        senderId: u.id,
        inquiryType: parsed.data.inquiryType,
        message: parsed.data.message,
        requestedQuantity: parsed.data.requestedQuantity ?? null,
        status: 'sent',
      })
      .returning();

    res.status(201).json({
      inquiry: created,
      message:
        parsed.data.inquiryType === 'contact'
          ? 'Pesan untuk pemilik sudah terkirim. Kontak pribadi tetap disembunyikan sampai disetujui.'
          : 'Permintaanmu sudah tercatat dan dikirim ke pemilik barang.',
    });
  } catch (error) {
    console.error('Gagal mengirim permintaan barang:', error);
    res.status(500).json({ error: 'Gagal mengirim pesan atau permintaan.' });
  }
});

app.get('/api/notifications', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const items: Array<{
      id: string;
      type: 'approval' | 'inquiry' | 'tracking';
      title: string;
      description: string;
      timestamp: string;
      targetTab: string;
    }> = [];

    const [seekerPropRows, ownerItemRows] = await Promise.all([
      db
        .select({ id: rescueProposals.id })
        .from(rescueProposals)
        .innerJoin(materialRequests, eq(rescueProposals.requestId, materialRequests.id))
        .where(and(eq(rescueProposals.isDemo, u.isDemo), eq(materialRequests.seekerId, u.id))),
      db
        .select({ proposalId: rescueProposalItems.proposalId })
        .from(rescueProposalItems)
        .where(eq(rescueProposalItems.ownerId, u.id)),
    ]);

    const participatingPropIds = Array.from(
      new Set([
        ...seekerPropRows.map((p) => p.id),
        ...ownerItemRows.map((p) => p.proposalId),
      ]),
    );

    const props = participatingPropIds.length
      ? await db
          .select()
          .from(rescueProposals)
          .where(and(eq(rescueProposals.isDemo, u.isDemo), inArray(rescueProposals.id, participatingPropIds)))
          .orderBy(desc(rescueProposals.updatedAt))
          .limit(6)
      : [];

    for (const p of props) {
      if (p.status === 'pending_approval') {
        items.push({
          id: `prop-${p.id}`,
          type: 'approval',
          title: `Proposal ${p.proposalCode} menunggu persetujuan`,
          description: `${p.totalQuantity} ${p.unit} siap dicek bersama sebelum dialokasikan.`,
          timestamp: p.updatedAt.toISOString(),
          targetTab: 'approvals',
        });
      } else {
        items.push({
          id: `track-${p.id}`,
          type: 'tracking',
          title: `Update ${p.proposalCode}`,
          description: `Status sekarang: ${p.status.replace(/_/g, ' ')}.`,
          timestamp: p.updatedAt.toISOString(),
          targetTab: 'approvals',
        });
      }
    }

    const inquiries = await db
      .select({
        id: itemInquiries.id,
        materialName: materials.name,
        ownerId: materials.ownerId,
        senderId: itemInquiries.senderId,
        inquiryType: itemInquiries.inquiryType,
        message: itemInquiries.message,
        createdAt: itemInquiries.createdAt,
      })
      .from(itemInquiries)
      .innerJoin(materials, eq(itemInquiries.materialId, materials.id))
      .where(or(eq(itemInquiries.senderId, u.id), eq(materials.ownerId, u.id)))
      .orderBy(desc(itemInquiries.createdAt))
      .limit(10);

    for (const inq of inquiries) {
      items.push({
        id: `inq-${inq.id}`,
        type: 'inquiry',
        title:
          inq.ownerId === u.id
            ? `Ada pesan baru untuk "${inq.materialName}"`
            : `Pesanmu untuk "${inq.materialName}" terkirim`,
        description: inq.message.slice(0, 90),
        timestamp: inq.createdAt.toISOString(),
        targetTab: 'saved',
      });
    }

    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    res.json({ notifications: items });
  } catch (error) {
    console.error('Gagal memuat notifikasi:', error);
    res.status(500).json({ error: 'Gagal memuat notifikasi.' });
  }
});

// ========================
// AI MATERIAL ANALYSIS (Multimodal High Thinking)
// ========================

app.post('/api/ai/analyze-material', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const schema = z.object({
      materialId: z.coerce.number().optional(),
      name: z.string().trim().min(1),
      category: z.string().trim().min(1),
      quantity: z.coerce.number().positive(),
      unit: z.string().trim().default('kg'),
      color: z.string().trim().default('Campuran'),
      condition: z.string().trim().default('Baik'),
      cleanliness: z.string().trim().default('Bersih & Siap Pakai'),
      description: z.string().trim().optional().default(''),
      hasImage: z.boolean().optional().default(false),
      imageDataUrl: z.string().optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Lengkapi informasi dasar material sebelum menjalankan analisis AI.' });
      return;
    }

    const reqStartMs = Date.now();
    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;

    if (parsed.data.imageDataUrl.startsWith('data:image/')) {
      const match = parsed.data.imageDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
      if (!match) {
        res.status(400).json({ error: 'Format foto tidak didukung. Gunakan JPG, PNG, atau WebP.' });
        return;
      }
      imageMimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      imageBase64 = match[2];
    } else if (parsed.data.imageDataUrl.startsWith('/src/assets/images/')) {
      const rel = parsed.data.imageDataUrl.replace(/^\/+/, '');
      const abs = path.resolve(__dirname, rel);
      const allowedBase = path.resolve(__dirname, 'src/assets/images');
      if (abs.startsWith(allowedBase + path.sep) && fs.existsSync(abs)) {
        imageBase64 = fs.readFileSync(abs).toString('base64');
        imageMimeType = abs.endsWith('.png') ? 'image/png' : 'image/jpeg';
      }
    }

    const analysis = await analyzeMaterialWithAI({
      name: parsed.data.name,
      category: parsed.data.category,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      color: parsed.data.color,
      condition: parsed.data.condition,
      cleanliness: parsed.data.cleanliness,
      description: parsed.data.description,
      hasImage: parsed.data.hasImage || Boolean(parsed.data.imageDataUrl),
      imageBase64,
      imageMimeType,
    });

    let savedRecord = null;
    if (parsed.data.materialId) {
      const [mat] = await db
        .select()
        .from(materials)
        .where(and(eq(materials.id, parsed.data.materialId), eq(materials.isDemo, u.isDemo)))
        .limit(1);
      if (mat && mat.ownerId === u.id) {
        const [inserted] = await db
          .insert(materialAnalyses)
          .values({
            materialId: mat.id,
            predictedCategory: analysis.predictedCategory,
            predictedType: analysis.predictedType,
            visualCharacteristics: analysis.visualCharacteristics,
            estimatedCondition: analysis.estimatedCondition,
            recommendations: analysis.recommendations,
            confidence: analysis.confidence,
            missingInfo: analysis.missingInfo,
            verificationNotes: analysis.verificationNotes,
            thinkingSummary: analysis.thinkingSummary,
            accepted: false,
            modelUsed: analysis.modelUsed,
          })
          .returning();
        savedRecord = inserted;
      }
    }

    const totalMs = Date.now() - reqStartMs;
    if (totalMs > 2_000 || analysis.fallbackReason) {
      console.warn(`[ai/analyze-material] total=${totalMs}ms usedLlm=${Boolean(analysis.usedLlm)} fallback=${analysis.fallbackReason ?? 'none'}`);
    }

    res.json({
      analysis: {
        ...analysis,
        modelUsed: analysis.usedLlm ? 'SECOND LIFE AI' : 'SECOND LIFE Rule Engine (Fallback)',
      },
      savedRecord: savedRecord
        ? {
            ...savedRecord,
            modelUsed: analysis.usedLlm ? 'SECOND LIFE AI' : 'SECOND LIFE Rule Engine (Fallback)',
          }
        : null,
      timingMs: totalMs,
    });
  } catch (error) {
    console.error('Gagal menjalankan analisis AI material:', error);
    const raw = error instanceof Error ? error.message : '';
    const lower = raw.toLowerCase();
    const friendlyMessage =
      lower.includes('abort') || lower.includes('timeout') || lower.includes('timed out')
        ? 'Layanan analisis SECOND LIFE AI membutuhkan waktu terlalu lama. Coba ulangi beberapa saat lagi.'
        : lower.includes('deepseek') ||
            lower.includes('openai') ||
            lower.includes('gemini') ||
            lower.includes('anthropic') ||
            lower.includes('claude') ||
            lower.includes('fetch') ||
            !raw
          ? 'Layanan analisis AI sedang tidak tersedia. Coba ulangi beberapa saat lagi.'
          : raw;
    res.status(502).json({ error: friendlyMessage });
  }
});

app.post('/api/analyses/:id/decision', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const analysisId = parsePositiveIntId(req.params['id']);
    if (!analysisId) {
      res.status(400).json({ error: 'ID analisis tidak valid.' });
      return;
    }
    const schema = z.object({
      accepted: z.boolean(),
      userCorrection: z.string().trim().max(1000).optional().default(''),
      applyType: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Keputusan analisis tidak valid.' });
      return;
    }

    const [analysis] = await db
      .select()
      .from(materialAnalyses)
      .where(eq(materialAnalyses.id, analysisId))
      .limit(1);
    if (!analysis) {
      res.status(404).json({ error: 'Riwayat analisis tidak ditemukan.' });
      return;
    }

    const [mat] = await db
      .select()
      .from(materials)
      .where(and(eq(materials.id, analysis.materialId), eq(materials.isDemo, u.isDemo)))
      .limit(1);
    if (!mat || mat.ownerId !== u.id) {
      res.status(403).json({ error: 'Anda tidak memiliki hak untuk mengubah analisis ini.' });
      return;
    }

    const [updated] = await db
      .update(materialAnalyses)
      .set({
        accepted: parsed.data.accepted,
        userCorrection: parsed.data.userCorrection,
      })
      .where(eq(materialAnalyses.id, analysisId))
      .returning();

    await db
      .update(materials)
      .set({
        verificationStatus: parsed.data.accepted ? 'Terverifikasi' : 'Dikoreksi Pemilik',
        ...(parsed.data.applyType ? { materialType: parsed.data.applyType } : {}),
        updatedAt: new Date(),
      })
      .where(eq(materials.id, mat.id));

    res.json({ analysis: updated });
  } catch (error) {
    console.error('Gagal menyimpan keputusan analisis:', error);
    res.status(500).json({ error: 'Gagal menyimpan konfirmasi analisis.' });
  }
});

// ========================
// KEBUTUHAN MATERIAL & PENCOCOKAN DETERMINISTIK
// ========================

app.get('/api/requests', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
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
        preferredColor: materialRequests.preferredColor,
        requiredCondition: materialRequests.requiredCondition,
        minimumQuality: materialRequests.minimumQuality,
        locationScope: materialRequests.locationScope,
        locationPreference: materialRequests.locationPreference,
        provinceId: materialRequests.provinceId,
        regencyId: materialRequests.regencyId,
        districtId: materialRequests.districtId,
        villageId: materialRequests.villageId,
        deadline: materialRequests.deadline,
        additionalRequirements: materialRequests.additionalRequirements,
        status: materialRequests.status,
        isDemo: materialRequests.isDemo,
        createdAt: materialRequests.createdAt,
      })
      .from(materialRequests)
      .innerJoin(users, eq(materialRequests.seekerId, users.id))
      .where(eq(materialRequests.isDemo, u.isDemo))
      .orderBy(desc(materialRequests.createdAt));

    res.json({ requests: rows });
  } catch (error) {
    console.error('Gagal memuat kebutuhan material:', error);
    res.status(500).json({ error: 'Gagal memuat daftar kebutuhan material.' });
  }
});

app.post('/api/requests', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      const locIssue = parsed.error.issues.find((i) => i.path.includes('locationPreference'));
      res.status(400).json({ error: locIssue ? locIssue.message : 'Data kebutuhan barang belum lengkap.' });
      return;
    }

    const isBroadScope =
      parsed.data.locationScope === 'all_indonesia' || parsed.data.locationScope === 'all_kalimantan';
    let reqLoc = null;
    if (!isBroadScope) {
      try {
        reqLoc = await resolveAndValidateHierarchy({
          provinceId: parsed.data.provinceId,
          regencyId: parsed.data.regencyId,
          districtId: parsed.data.districtId,
          villageId: parsed.data.villageId,
          legacyLocation: parsed.data.locationPreference || u.regencyId || u.location,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Lokasi kebutuhan tidak valid.',
        });
        return;
      }
    }

    const [created] = await db
      .insert(materialRequests)
      .values({
        seekerId: u.id,
        ...parsed.data,
        locationPreference: isBroadScope
          ? parsed.data.locationScope
          : reqLoc?.legacyLocationKey || parsed.data.locationPreference,
        provinceId: isBroadScope ? null : reqLoc?.provinceId || parsed.data.provinceId || null,
        regencyId: isBroadScope ? null : reqLoc?.regencyId || parsed.data.regencyId || null,
        districtId: isBroadScope ? null : reqLoc?.districtId || parsed.data.districtId || null,
        villageId: isBroadScope ? null : reqLoc?.villageId || parsed.data.villageId || null,
        status: 'open',
        isDemo: u.isDemo,
      })
      .returning();

    res.status(201).json({ request: created });
  } catch (error) {
    console.error('Gagal membuat kebutuhan material:', error);
    res.status(500).json({ error: 'Gagal menyimpan kebutuhan material.' });
  }
});

app.patch('/api/requests/:id', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const id = parsePositiveIntId(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'ID kebutuhan material tidak valid.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(materialRequests)
      .where(and(eq(materialRequests.id, id), eq(materialRequests.isDemo, u.isDemo)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Kebutuhan material tidak ditemukan.' });
      return;
    }
    if (existing.seekerId !== u.id) {
      res.status(403).json({ error: 'Hanya pembuat kebutuhan yang dapat mengubah permintaan ini.' });
      return;
    }

    const patchSchema = requestSchema.partial();
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      const locIssue = parsed.error.issues.find((i) => i.path.includes('locationPreference'));
      res.status(400).json({
        error: locIssue ? locIssue.message : 'Perubahan data kebutuhan belum valid.',
      });
      return;
    }

    const nextScope = parsed.data.locationScope ?? existing.locationScope;
    const isNextBroadScope = nextScope === 'all_indonesia' || nextScope === 'all_kalimantan';
    const hasLocationUpdate =
      parsed.data.locationScope !== undefined ||
      parsed.data.locationPreference !== undefined ||
      parsed.data.provinceId !== undefined ||
      parsed.data.regencyId !== undefined ||
      parsed.data.districtId !== undefined ||
      parsed.data.villageId !== undefined;

    let reqLoc: Awaited<ReturnType<typeof resolveAndValidateHierarchy>> | null = null;
    if (hasLocationUpdate && !isNextBroadScope) {
      try {
        reqLoc = await resolveAndValidateHierarchy({
          provinceId: parsed.data.provinceId ?? existing.provinceId,
          regencyId: parsed.data.regencyId ?? existing.regencyId,
          districtId: parsed.data.districtId ?? existing.districtId,
          villageId: parsed.data.villageId ?? existing.villageId,
          legacyLocation:
            parsed.data.locationPreference ??
            existing.regencyId ??
            existing.locationPreference ??
            u.location,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Lokasi kebutuhan tidak valid.',
        });
        return;
      }
    }

    const updateValues: Partial<typeof materialRequests.$inferInsert> = {
      ...parsed.data,
      updatedAt: new Date(),
    };
    if (hasLocationUpdate) {
      if (isNextBroadScope) {
        updateValues.locationPreference = nextScope;
        updateValues.provinceId = null;
        updateValues.regencyId = null;
        updateValues.districtId = null;
        updateValues.villageId = null;
      } else if (reqLoc) {
        updateValues.locationPreference =
          reqLoc.legacyLocationKey || parsed.data.locationPreference || existing.locationPreference;
        updateValues.provinceId = reqLoc.provinceId;
        updateValues.regencyId = reqLoc.regencyId;
        updateValues.districtId = reqLoc.districtId;
        updateValues.villageId = reqLoc.villageId;
      }
    }

    const [updated] = await db
      .update(materialRequests)
      .set(updateValues)
      .where(and(eq(materialRequests.id, id), eq(materialRequests.seekerId, u.id)))
      .returning();

    res.json({ request: updated });
  } catch (error) {
    console.error('Gagal memperbarui kebutuhan material:', error);
    res.status(500).json({ error: 'Gagal memperbarui kebutuhan material.' });
  }
});

app.delete('/api/requests/:id', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const id = parsePositiveIntId(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'ID kebutuhan material tidak valid.' });
      return;
    }
    const [existing] = await db
      .select()
      .from(materialRequests)
      .where(and(eq(materialRequests.id, id), eq(materialRequests.isDemo, u.isDemo)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Kebutuhan material tidak ditemukan.' });
      return;
    }
    if (existing.seekerId !== u.id) {
      res.status(403).json({ error: 'Hanya pembuat kebutuhan yang dapat menghapus permintaan ini.' });
      return;
    }
    await db.delete(materialRequests).where(eq(materialRequests.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Gagal menghapus kebutuhan:', error);
    res.status(500).json({ error: 'Gagal menghapus kebutuhan material.' });
  }
});

app.post('/api/requests/:id/match', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const requestId = parsePositiveIntId(req.params['id']);
    if (!requestId) {
      res.status(400).json({ error: 'ID kebutuhan material tidak valid.' });
      return;
    }
    const [reqRow] = await db
      .select()
      .from(materialRequests)
      .where(and(eq(materialRequests.id, requestId), eq(materialRequests.isDemo, u.isDemo)))
      .limit(1);
    if (!reqRow) {
      res.status(404).json({ error: 'Kebutuhan material tidak ditemukan.' });
      return;
    }

    const candidates: MaterialCandidate[] = await db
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
        imageUrl: materials.imageUrl,
      })
      .from(materials)
      .innerJoin(users, eq(materials.ownerId, users.id))
      .where(eq(materials.isDemo, u.isDemo));

    const agg = calculateMicroAggregation(
      {
        id: reqRow.id,
        requiredMaterial: reqRow.requiredMaterial,
        category: reqRow.category,
        materialType: reqRow.materialType,
        requiredQuantity: reqRow.requiredQuantity,
        unit: reqRow.unit,
        preferredColor: reqRow.preferredColor,
        requiredCondition: reqRow.requiredCondition,
        minimumQuality: reqRow.minimumQuality,
        locationPreference: reqRow.locationPreference,
        additionalRequirements: reqRow.additionalRequirements,
      },
      candidates,
    );

    await db.delete(materialMatches).where(eq(materialMatches.requestId, reqRow.id));
    const matchRowsToInsert = [...agg.compatibleResults, ...agg.rejectedResults].map((item) => ({
      requestId: reqRow.id,
      materialId: item.materialId,
      compatibilityScore: item.compatibilityScore,
      scoreBreakdown: item.scoreBreakdown,
      matchingReason: item.matchingReason,
      potentialIssues: item.potentialIssues,
      status: item.status,
    }));
    if (matchRowsToInsert.length > 0) {
      await db.insert(materialMatches).values(matchRowsToInsert);
    }

    if (agg.compatibleResults.length > 0 && reqRow.status === 'open') {
      await db
        .update(materialRequests)
        .set({ status: 'matched', updatedAt: new Date() })
        .where(eq(materialRequests.id, reqRow.id));
    }

    res.json({
      request: reqRow,
      compatibleResults: agg.compatibleResults,
      rejectedResults: agg.rejectedResults,
      aggregationOptions: agg.options,
      scoringNote:
        'Skor dihitung secara deterministik oleh backend (Kategori 20 · Jenis Kain 25 · Kondisi 15 · Kebersihan 15 · Kualitas 10 · Lokasi 10 · Kuantitas 5).',
    });
  } catch (error) {
    console.error('Gagal menjalankan pencocokan material:', error);
    res.status(500).json({ error: 'Gagal menjalankan mesin pencocokan material.' });
  }
});

// ========================
// PROPOSAL, HUMAN APPROVAL & EKSEKUSI
// ========================

async function hydrateProposals(
  isDemo: boolean,
  viewer: { id: number; role: string; isAdmin?: boolean },
) {
  const props = await db
    .select({
      id: rescueProposals.id,
      proposalCode: rescueProposals.proposalCode,
      requestId: rescueProposals.requestId,
      proposalSummary: rescueProposals.proposalSummary,
      totalQuantity: rescueProposals.totalQuantity,
      unit: rescueProposals.unit,
      distributionPlan: rescueProposals.distributionPlan,
      potentialIssues: rescueProposals.potentialIssues,
      compatibilityScore: rescueProposals.compatibilityScore,
      status: rescueProposals.status,
      createdBy: rescueProposals.createdBy,
      thinkingSummary: rescueProposals.thinkingSummary,
      isDemo: rescueProposals.isDemo,
      createdAt: rescueProposals.createdAt,
      updatedAt: rescueProposals.updatedAt,
      requiredMaterial: materialRequests.requiredMaterial,
      requiredQuantity: materialRequests.requiredQuantity,
      seekerId: materialRequests.seekerId,
      seekerName: users.name,
      seekerOrg: users.organization,
      seekerLocation: users.location,
      seekerPhone: users.contactPhone,
    })
    .from(rescueProposals)
    .innerJoin(materialRequests, eq(rescueProposals.requestId, materialRequests.id))
    .innerJoin(users, eq(materialRequests.seekerId, users.id))
    .where(eq(rescueProposals.isDemo, isDemo))
    .orderBy(desc(rescueProposals.createdAt));

  if (props.length === 0) return [];
  const propIds = props.map((p) => p.id);

  const allItems = await db
    .select({
      id: rescueProposalItems.id,
      proposalId: rescueProposalItems.proposalId,
      materialId: rescueProposalItems.materialId,
      ownerId: rescueProposalItems.ownerId,
      allocatedQuantity: rescueProposalItems.allocatedQuantity,
      ownerApprovalStatus: rescueProposalItems.ownerApprovalStatus,
      ownerDecisionReason: rescueProposalItems.ownerDecisionReason,
      decidedAt: rescueProposalItems.decidedAt,
      materialName: materials.name,
      materialType: materials.materialType,
      category: materials.category,
      condition: materials.condition,
      cleanliness: materials.cleanliness,
      qualityGrade: materials.qualityGrade,
      location: materials.location,
      imageUrl: materials.imageUrl,
      ownerName: users.name,
      ownerOrg: users.organization,
      ownerPhone: users.contactPhone,
    })
    .from(rescueProposalItems)
    .innerJoin(materials, eq(rescueProposalItems.materialId, materials.id))
    .innerJoin(users, eq(rescueProposalItems.ownerId, users.id))
    .where(inArray(rescueProposalItems.proposalId, propIds));

  const visibleProps = viewer.isAdmin
    ? props
    : props.filter(
        (p) =>
          p.seekerId === viewer.id ||
          allItems.some((i) => i.proposalId === p.id && i.ownerId === viewer.id),
      );

  if (visibleProps.length === 0) return [];
  const visiblePropIds = visibleProps.map((p) => p.id);

  const allApprovals = await db
    .select({
      id: approvals.id,
      proposalId: approvals.proposalId,
      userId: approvals.userId,
      actorRole: approvals.actorRole,
      decision: approvals.decision,
      reason: approvals.reason,
      approvedAt: approvals.approvedAt,
      userName: users.name,
      userOrg: users.organization,
    })
    .from(approvals)
    .innerJoin(users, eq(approvals.userId, users.id))
    .where(inArray(approvals.proposalId, visiblePropIds))
    .orderBy(desc(approvals.approvedAt));

  const allTracking = await db
    .select({
      id: rescueTracking.id,
      proposalId: rescueTracking.proposalId,
      status: rescueTracking.status,
      notes: rescueTracking.notes,
      updatedAt: rescueTracking.updatedAt,
      updatedByName: users.name,
    })
    .from(rescueTracking)
    .leftJoin(users, eq(rescueTracking.updatedBy, users.id))
    .where(inArray(rescueTracking.proposalId, visiblePropIds))
    .orderBy(desc(rescueTracking.updatedAt));

  const allReports = await db
    .select()
    .from(utilizationReports)
    .where(inArray(utilizationReports.proposalId, visiblePropIds))
    .orderBy(desc(utilizationReports.createdAt));

  return visibleProps.map((p) => {
    const items = allItems.filter((i) => i.proposalId === p.id);
    const propApprovals = allApprovals.filter((a) => a.proposalId === p.id);
    const tracking = allTracking.filter((t) => t.proposalId === p.id);
    const report = allReports.find((r) => r.proposalId === p.id) ?? null;

    const allOwnersApproved = items.length > 0 && items.every((i) => i.ownerApprovalStatus === 'approved');
    const seekerApproved = propApprovals.some((a) => a.actorRole === 'seeker' && a.decision === 'approved');
    const canRevealContacts = allOwnersApproved && seekerApproved;

    return {
      ...p,
      // Privasi: nomor kontak tidak pernah dibuka sebelum seluruh persetujuan terpenuhi
      seekerPhone: canRevealContacts || viewer.id === p.seekerId ? p.seekerPhone : undefined,
      items: items.map((i) => ({
        ...i,
        ownerPhone: canRevealContacts || viewer.id === i.ownerId ? i.ownerPhone : undefined,
      })),
      approvals: propApprovals,
      tracking,
      utilizationReport: report,
      approvalSummary: {
        totalOwners: items.length,
        approvedOwners: items.filter((i) => i.ownerApprovalStatus === 'approved').length,
        rejectedOwners: items.filter((i) => i.ownerApprovalStatus === 'rejected').length,
        seekerApproved,
        allApproved: allOwnersApproved && seekerApproved,
      },
    };
  });
}

app.get('/api/proposals', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const list = await hydrateProposals(u.isDemo, { id: u.id, role: u.role, isAdmin: u.isAdmin });
    res.json({ proposals: list });
  } catch (error) {
    console.error('Gagal memuat proposal:', error);
    res.status(500).json({ error: 'Gagal memuat daftar proposal penyelamatan.' });
  }
});

app.post('/api/proposals', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const schema = z.object({
      requestId: z.coerce.number().int().positive(),
      materialIds: z.array(z.coerce.number().int().positive()).min(1).max(30),
      distributionPlan: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pilih kebutuhan dan minimal satu material kompatibel.' });
      return;
    }

    const uniqueMaterialIds = Array.from(new Set(parsed.data.materialIds));

    const [reqRow] = await db
      .select()
      .from(materialRequests)
      .where(and(eq(materialRequests.id, parsed.data.requestId), eq(materialRequests.isDemo, u.isDemo)))
      .limit(1);
    if (!reqRow) {
      res.status(404).json({ error: 'Kebutuhan material tidak ditemukan.' });
      return;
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
      .where(and(inArray(materials.id, uniqueMaterialIds), eq(materials.isDemo, u.isDemo), eq(materials.isDraft, false)));

    if (selectedMats.length !== uniqueMaterialIds.length) {
      res.status(404).json({ error: 'Sebagian material yang dipilih tidak ditemukan atau masih berupa draf.' });
      return;
    }

    const isParticipantCreator =
      reqRow.seekerId === u.id ||
      selectedMats.some((m) => m.ownerId === u.id) ||
      u.isAdmin;
    if (!isParticipantCreator) {
      res.status(403).json({
        error: 'Hanya pembuat kebutuhan atau pemilik salah satu material yang dapat membuat proposal ini.',
      });
      return;
    }

    const unavailableMat = selectedMats.find((m) => m.availabilityStatus !== 'available');
    if (unavailableMat) {
      res.status(409).json({
        error: `Material "${unavailableMat.name}" sedang tidak berstatus tersedia.`,
      });
      return;
    }

    const evals = selectedMats.map((m) =>
      evaluateCompatibility(
        {
          id: reqRow.id,
          requiredMaterial: reqRow.requiredMaterial,
          category: reqRow.category,
          materialType: reqRow.materialType,
          requiredQuantity: reqRow.requiredQuantity,
          unit: reqRow.unit,
          preferredColor: reqRow.preferredColor,
          requiredCondition: reqRow.requiredCondition,
          minimumQuality: reqRow.minimumQuality,
          locationPreference: reqRow.locationPreference,
          additionalRequirements: reqRow.additionalRequirements,
        },
        m,
      ),
    );
    const bad = evals.filter((e) => !e.isCompatible);
    if (bad.length > 0) {
      res.status(400).json({
        error: `Tidak dapat menggabungkan material tidak kompatibel: ${bad.map((b) => b.materialName).join(', ')}.`,
      });
      return;
    }

    const totalQty = Number(selectedMats.reduce((s, m) => s + Number(m.quantity), 0).toFixed(2));
    const avgScore = Math.round(evals.reduce((s, e) => s + e.compatibilityScore, 0) / evals.length);
    const code = `SL-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const created = await db.transaction(async (tx) => {
      const [propRow] = await tx
        .insert(rescueProposals)
        .values({
          proposalCode: code,
          requestId: reqRow.id,
          proposalSummary: `Proposal agregasi manual (${selectedMats.length} sumber, total ${totalQty} ${reqRow.unit}) untuk ${reqRow.requiredMaterial}.`,
          totalQuantity: totalQty,
          unit: reqRow.unit,
          distributionPlan:
            parsed.data.distributionPlan ||
            'Setelah seluruh pemilik dan penerima menyetujui, penjadwalan penjemputan/pengiriman dikonfirmasi bersama.',
          potentialIssues: Array.from(new Set(evals.flatMap((e) => e.potentialIssues))),
          compatibilityScore: avgScore,
          status: 'pending_approval',
          createdBy: 'manual',
          isDemo: u.isDemo,
        })
        .returning();

      for (const mat of selectedMats) {
        await tx.insert(rescueProposalItems).values({
          proposalId: propRow.id,
          materialId: mat.id,
          ownerId: mat.ownerId,
          allocatedQuantity: mat.quantity,
          ownerApprovalStatus: 'pending',
        });
      }

      await tx.insert(rescueTracking).values({
        proposalId: propRow.id,
        status: 'Menunggu Persetujuan',
        notes: `Proposal ${code} dibuat dari hasil pencocokan deterministik. Menunggu persetujuan seluruh pihak.`,
        updatedBy: u.id,
      });

      await tx
        .update(materialRequests)
        .set({ status: 'proposal_pending', updatedAt: new Date() })
        .where(eq(materialRequests.id, reqRow.id));

      return propRow;
    });

    res.status(201).json({ proposal: created });
  } catch (error) {
    console.error('Gagal membuat proposal manual:', error);
    res.status(500).json({ error: 'Gagal membuat proposal penyelamatan.' });
  }
});

app.post('/api/proposals/:id/approve', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const propId = parsePositiveIntId(req.params['id']);
    if (!propId) {
      res.status(400).json({ error: 'ID proposal tidak valid.' });
      return;
    }
    const schema = z.object({
      decision: z.enum(['approved', 'rejected', 'revision_requested']),
      reason: z.string().trim().max(800).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Keputusan persetujuan tidak valid.' });
      return;
    }
    if ((parsed.data.decision === 'rejected' || parsed.data.decision === 'revision_requested') && !parsed.data.reason) {
      res.status(400).json({ error: 'Mohon cantumkan alasan penolakan atau permintaan revisi.' });
      return;
    }

    const [prop] = await db
      .select()
      .from(rescueProposals)
      .where(and(eq(rescueProposals.id, propId), eq(rescueProposals.isDemo, u.isDemo)))
      .limit(1);
    if (!prop) {
      res.status(404).json({ error: 'Proposal tidak ditemukan.' });
      return;
    }

    const [reqRow] = await db
      .select()
      .from(materialRequests)
      .where(eq(materialRequests.id, prop.requestId))
      .limit(1);
    const items = await db
      .select()
      .from(rescueProposalItems)
      .where(eq(rescueProposalItems.proposalId, prop.id));

    const isOwnerInProposal = items.some((i) => i.ownerId === u.id);
    const isSeekerInProposal = reqRow?.seekerId === u.id;

    if (!isOwnerInProposal && !isSeekerInProposal) {
      res.status(403).json({
        error: 'Anda tidak terlibat dalam proposal ini. Beralih ke akun pemilik terkait atau penerima untuk memberi keputusan.',
      });
      return;
    }

    const actorRole: 'seeker' | 'owner' =
      isSeekerInProposal && !isOwnerInProposal
        ? 'seeker'
        : isOwnerInProposal && !isSeekerInProposal
          ? 'owner'
          : u.role === 'owner'
            ? 'owner'
            : 'seeker';

    // Rekam keputusan audit trail
    await db.insert(approvals).values({
      proposalId: prop.id,
      userId: u.id,
      actorRole,
      decision: parsed.data.decision,
      reason: parsed.data.reason,
    });

    if (actorRole === 'owner') {
      await db
        .update(rescueProposalItems)
        .set({
          ownerApprovalStatus: parsed.data.decision,
          ownerDecisionReason: parsed.data.reason,
          decidedAt: new Date(),
        })
        .where(and(eq(rescueProposalItems.proposalId, prop.id), eq(rescueProposalItems.ownerId, u.id)));
    }

    // Cek agregat persetujuan terbaru
    const updatedItems = await db
      .select()
      .from(rescueProposalItems)
      .where(eq(rescueProposalItems.proposalId, prop.id));
    const updatedApprovals = await db
      .select()
      .from(approvals)
      .where(eq(approvals.proposalId, prop.id));

    if (parsed.data.decision === 'rejected') {
      await db
        .update(rescueProposals)
        .set({ status: 'rejected', updatedAt: new Date() })
        .where(eq(rescueProposals.id, prop.id));
      await db.insert(rescueTracking).values({
        proposalId: prop.id,
        status: 'Menunggu Persetujuan',
        notes: `Ditolak oleh ${u.name}. Alasan: ${parsed.data.reason}. Agen dapat menyusun alternatif proposal baru.`,
        updatedBy: u.id,
      });
    } else if (parsed.data.decision === 'revision_requested') {
      await db
        .update(rescueProposals)
        .set({ status: 'revision_requested', updatedAt: new Date() })
        .where(eq(rescueProposals.id, prop.id));
      await db.insert(rescueTracking).values({
        proposalId: prop.id,
        status: 'Menunggu Persetujuan',
        notes: `Revisi diminta oleh ${u.name}. Catatan: ${parsed.data.reason}.`,
        updatedBy: u.id,
      });
    } else {
      const allOwnersOk = updatedItems.every((i) => i.ownerApprovalStatus === 'approved');
      const seekerOk = updatedApprovals.some((a) => a.actorRole === 'seeker' && a.decision === 'approved');

      if (allOwnersOk && seekerOk) {
        await db
          .update(rescueProposals)
          .set({ status: 'approved', updatedAt: new Date() })
          .where(eq(rescueProposals.id, prop.id));
        for (const it of updatedItems) {
          await db
            .update(materials)
            .set({ availabilityStatus: 'allocated', updatedAt: new Date() })
            .where(eq(materials.id, it.materialId));
        }
        await db.insert(rescueTracking).values({
          proposalId: prop.id,
          status: 'Disetujui',
          notes: `Seluruh pemilik material dan penerima telah menyetujui. Stok resmi dialokasikan dan kontak koordinasi dibuka.`,
          updatedBy: u.id,
        });
      } else {
        await db.insert(rescueTracking).values({
          proposalId: prop.id,
          status: 'Menunggu Persetujuan',
          notes: `${u.name} telah menyetujui proposal. Menunggu konfirmasi dari pihak lainnya.`,
          updatedBy: u.id,
        });
      }
    }

    const hydrated = await hydrateProposals(u.isDemo, { id: u.id, role: u.role });
    res.json({ proposal: hydrated.find((p) => p.id === prop.id) });
  } catch (error) {
    console.error('Gagal menyimpan keputusan persetujuan:', error);
    res.status(500).json({ error: 'Gagal menyimpan keputusan persetujuan.' });
  }
});

// ========================
// PELACAKAN 9 TAHAP & LAPORAN PEMANFAATAN
// ========================

app.post('/api/proposals/:id/tracking', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const propId = parsePositiveIntId(req.params['id']);
    if (!propId) {
      res.status(400).json({ error: 'ID proposal tidak valid.' });
      return;
    }
    const schema = z.object({
      nextStatus: z.enum([
        'preparing_distribution',
        'in_transit',
        'received',
        'completed',
      ]),
      notes: z.string().trim().max(600).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status pelacakan tidak valid.' });
      return;
    }

    const [prop] = await db
      .select()
      .from(rescueProposals)
      .where(and(eq(rescueProposals.id, propId), eq(rescueProposals.isDemo, u.isDemo)))
      .limit(1);
    if (!prop) {
      res.status(404).json({ error: 'Proposal tidak ditemukan.' });
      return;
    }
    const [reqRow] = await db
      .select()
      .from(materialRequests)
      .where(eq(materialRequests.id, prop.requestId))
      .limit(1);
    const items = await db
      .select()
      .from(rescueProposalItems)
      .where(eq(rescueProposalItems.proposalId, prop.id));

    const isOwnerInProposal = items.some((i) => i.ownerId === u.id);
    const isSeekerInProposal = reqRow?.seekerId === u.id;
    if (!isOwnerInProposal && !isSeekerInProposal && !u.isAdmin) {
      res.status(403).json({ error: 'Anda tidak terlibat dalam proposal ini.' });
      return;
    }

    const next = parsed.data.nextStatus;
    const labelMap: Record<string, string> = {
      preparing_distribution: 'Menyiapkan Distribusi',
      in_transit: 'Dalam Pengiriman',
      received: 'Diterima',
      completed: 'Selesai',
    };

    // Validasi transisi ketat
    if (next === 'preparing_distribution' && prop.status !== 'approved') {
      res.status(400).json({ error: 'Distribusi hanya dapat disiapkan setelah proposal berstatus Disetujui.' });
      return;
    }
    if (next === 'in_transit' && !['approved', 'preparing_distribution'].includes(prop.status)) {
      res.status(400).json({ error: 'Pengiriman hanya dapat dimulai dari tahap Disetujui atau Menyiapkan Distribusi.' });
      return;
    }
    if (next === 'received') {
      if (prop.status !== 'in_transit') {
        res.status(400).json({ error: 'Penerimaan hanya dapat dikonfirmasi setelah material berstatus Dalam Pengiriman.' });
        return;
      }
      if (reqRow?.seekerId !== u.id) {
        res.status(403).json({ error: 'Hanya pihak penerima (UMKM) yang berhak mengonfirmasi material telah diterima.' });
        return;
      }
    }
    if (next === 'completed' && prop.status !== 'utilization_confirmed') {
      res.status(400).json({ error: 'Status Selesai hanya dapat diaktifkan setelah penerima mengisi Laporan Pemanfaatan.' });
      return;
    }

    await db
      .update(rescueProposals)
      .set({ status: next, updatedAt: new Date() })
      .where(eq(rescueProposals.id, prop.id));

    if (next === 'in_transit') {
      for (const it of items) {
        await db
          .update(materials)
          .set({ availabilityStatus: 'in_transit', updatedAt: new Date() })
          .where(eq(materials.id, it.materialId));
      }
    }
    if (next === 'completed') {
      await db
        .update(materialRequests)
        .set({ status: 'completed', updatedAt: new Date() })
        .where(eq(materialRequests.id, prop.requestId));
    }

    await db.insert(rescueTracking).values({
      proposalId: prop.id,
      status: labelMap[next],
      notes: parsed.data.notes || `Status diperbarui menjadi ${labelMap[next]} oleh ${u.name}.`,
      updatedBy: u.id,
    });

    const hydrated = await hydrateProposals(u.isDemo, { id: u.id, role: u.role, isAdmin: u.isAdmin });
    res.json({ proposal: hydrated.find((p) => p.id === prop.id), stages: TRACKING_STAGES });
  } catch (error) {
    console.error('Gagal memperbarui status tracking:', error);
    res.status(500).json({ error: 'Gagal memperbarui status pelacakan.' });
  }
});

app.post('/api/proposals/:id/utilization', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const propId = parsePositiveIntId(req.params['id']);
    if (!propId) {
      res.status(400).json({ error: 'ID proposal tidak valid.' });
      return;
    }
    const schema = z.object({
      utilizationType: z.string().trim().min(3).max(120),
      description: z.string().trim().min(10).max(1500),
      evidenceUrl: z.string().trim().max(2_000_000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mohon isi jenis pemanfaatan dan deskripsi hasil minimal 10 karakter.' });
      return;
    }

    const safeEvidenceUrl = sanitizeImageUrlInput(parsed.data.evidenceUrl);
    if (safeEvidenceUrl === null) {
      res.status(400).json({ error: 'Format tautan atau foto bukti tidak didukung. Gunakan URL http/https atau gambar JPG/PNG/WebP.' });
      return;
    }

    const [prop] = await db
      .select()
      .from(rescueProposals)
      .where(and(eq(rescueProposals.id, propId), eq(rescueProposals.isDemo, u.isDemo)))
      .limit(1);
    if (!prop) {
      res.status(404).json({ error: 'Proposal tidak ditemukan.' });
      return;
    }
    const [reqRow] = await db
      .select()
      .from(materialRequests)
      .where(eq(materialRequests.id, prop.requestId))
      .limit(1);
    if (reqRow?.seekerId !== u.id) {
      res.status(403).json({ error: 'Hanya pihak penerima yang berhak mengonfirmasi laporan pemanfaatan.' });
      return;
    }
    if (prop.status !== 'received') {
      res.status(400).json({ error: 'Konfirmasi penerimaan barang terlebih dahulu sebelum melaporkan pemanfaatan.' });
      return;
    }

    await db.insert(utilizationReports).values({
      proposalId: prop.id,
      recipientId: u.id,
      utilizationType: parsed.data.utilizationType,
      description: parsed.data.description,
      evidenceUrl: safeEvidenceUrl,
      confirmationStatus: 'confirmed',
    });

    await db
      .update(rescueProposals)
      .set({ status: 'utilization_confirmed', updatedAt: new Date() })
      .where(eq(rescueProposals.id, prop.id));

    const items = await db.select().from(rescueProposalItems).where(eq(rescueProposalItems.proposalId, prop.id));
    for (const it of items) {
      await db
        .update(materials)
        .set({ availabilityStatus: 'rescued', updatedAt: new Date() })
        .where(eq(materials.id, it.materialId));
    }

    await db.insert(rescueTracking).values({
      proposalId: prop.id,
      status: 'Pemanfaatan Dikonfirmasi',
      notes: `Laporan pemanfaatan dikirim oleh ${u.name}: ${parsed.data.utilizationType}.`,
      updatedBy: u.id,
    });

    const hydrated = await hydrateProposals(u.isDemo, { id: u.id, role: u.role, isAdmin: u.isAdmin });
    res.json({ proposal: hydrated.find((p) => p.id === prop.id) });
  } catch (error) {
    console.error('Gagal menyimpan laporan pemanfaatan:', error);
    res.status(500).json({ error: 'Gagal menyimpan laporan pemanfaatan.' });
  }
});

// ========================
// RIWAYAT AKTIVITAS & AGEN AI (SSE STREAM)
// ========================

app.get('/api/activity-logs', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const targetUserIds = u.isAdmin
      ? (
          await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.isDemo, u.isDemo))
        ).map((x) => x.id)
      : [u.id];

    const logs = targetUserIds.length
      ? await db
          .select({
            id: agentActivityLogs.id,
            sessionId: agentActivityLogs.sessionId,
            stepOrder: agentActivityLogs.stepOrder,
            toolName: agentActivityLogs.toolName,
            action: agentActivityLogs.action,
            argsSummary: agentActivityLogs.argsSummary,
            resultSummary: agentActivityLogs.resultSummary,
            status: agentActivityLogs.status,
            createdAt: agentActivityLogs.createdAt,
            actorName: users.name,
          })
          .from(agentActivityLogs)
          .innerJoin(users, eq(agentActivityLogs.userId, users.id))
          .where(inArray(agentActivityLogs.userId, targetUserIds))
          .orderBy(desc(agentActivityLogs.createdAt))
          .limit(60)
      : [];

    res.json({ logs });
  } catch (error) {
    console.error('Gagal memuat riwayat aktivitas:', error);
    res.status(500).json({ error: 'Gagal memuat log aktivitas agen.' });
  }
});

// ========================
// SECOND LIFE MODULAR AI RESCUE AGENT
// ========================

app.get('/api/agent/status', resolveUserContext, requireVerifiedEmail, (_req: AuthRequest, res: Response) => {
  res.json({
    providerStatus: getAgentProviderStatus(),
    lastFailure: getLastLlmFailure(),
    tools: AGENT_TOOL_REGISTRY,
  });
});

app.get('/api/agent/approvals', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const approvalsList = await listUserAgentApprovals(req.appUser!.id);
    res.json({ approvals: approvalsList });
  } catch (error) {
    console.error('Gagal memuat persetujuan agen:', error);
    res.status(500).json({ error: 'Belum bisa memuat daftar persetujuan agen.' });
  }
});

app.post('/api/agent/approvals/queue', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const schema = z.object({
      sessionId: z.string().trim().min(1).max(120),
      action: z.object({
        actionType: z.enum(['create_request', 'create_inquiry']),
        materialId: z.coerce.number().int().positive().optional(),
        requiredMaterial: z.string().trim().min(2).max(200).optional(),
        category: z.string().trim().min(2).max(100).optional(),
        materialType: z.string().trim().min(2).max(100).optional(),
        quantity: z.coerce.number().positive('Jumlah harus lebih dari 0.').max(10000),
        unit: z.string().trim().min(1).max(20).optional(),
        location: supportedLocationSchema,
        notes: z.string().trim().max(1000).optional().default(''),
      }),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const locIssue = parsed.error.issues.find((i) => i.path.includes('location'));
      res.status(400).json({
        error: locIssue
          ? locIssue.message
          : 'Data pengajuan persetujuan belum lengkap. Cek kembali jumlah dan lokasinya, ya.',
      });
      return;
    }

    const { sessionId, action } = parsed.data;

    if (action.actionType === 'create_inquiry') {
      if (!action.materialId) {
        res.status(400).json({ error: 'Material tujuan wajib dipilih untuk permintaan barang.' });
        return;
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
        .where(and(eq(materials.id, action.materialId), eq(materials.isDemo, u.isDemo)))
        .limit(1);

      if (!matRow || matRow.isDraft || matRow.availabilityStatus !== 'available') {
        res.status(404).json({ error: 'Material yang diminta tidak ditemukan atau sudah tidak tersedia.' });
        return;
      }
      if (matRow.ownerId === u.id) {
        res.status(400).json({ error: 'Kamu tidak bisa mengirim permintaan untuk listing milikmu sendiri.' });
        return;
      }

      const ownerLabel = matRow.ownerOrg || matRow.ownerName;
      const pending = await queuePendingApprovalAction({
        user: u,
        sessionId,
        action: {
          actionType: 'create_inquiry',
          title: 'Konfirmasi Permintaan Barang',
          summary: `Usulan kirim permintaan "${matRow.name}" kepada ${ownerLabel}. Belum dikirim sebelum kamu menekan Setuju.`,
          materialId: matRow.id,
          materialName: matRow.name,
          ownerName: ownerLabel,
          requiredMaterial: matRow.name,
          category: matRow.category,
          materialType: matRow.materialType,
          quantity: Math.min(action.quantity, matRow.quantity),
          unit: matRow.unit,
          location: action.location || matRow.location || 'indonesia',
          notes: action.notes,
        },
      });
      res.status(201).json({ ok: true, action: pending });
      return;
    }

    if (!action.requiredMaterial || !action.category || !action.materialType || !action.unit) {
      res.status(400).json({ error: 'Lengkapi nama material, kategori, jenis, dan satuan kebutuhan.' });
      return;
    }

    const pending = await queuePendingApprovalAction({
      user: u,
      sessionId,
      action: {
        actionType: 'create_request',
        title: 'Konfirmasi Permintaan Kebutuhan',
        summary: `Usulan catat kebutuhan "${action.requiredMaterial}" (${action.quantity} ${action.unit}). Belum disimpan sebelum kamu menekan Setuju.`,
        ownerName: u.name,
        requiredMaterial: action.requiredMaterial,
        category: action.category,
        materialType: action.materialType,
        quantity: action.quantity,
        unit: action.unit,
        location: action.location,
        notes: action.notes,
      },
    });
    res.status(201).json({ ok: true, action: pending });
  } catch (error) {
    console.error('Gagal membuat permintaan persetujuan agen:', error);
    res.status(500).json({ error: 'Belum bisa menyiapkan konfirmasi permintaan saat ini.' });
  }
});

app.post('/api/agent/approvals/:actionId/decide', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const actionId = String(req.params['actionId'] || '').trim();
    const schema = z.object({
      confirmed: z.boolean(),
      decisionNote: z.string().trim().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !actionId) {
      res.status(400).json({ error: 'Keputusan persetujuan tidak valid.' });
      return;
    }

    const result = await decideAgentApproval({
      user: u,
      actionId,
      confirmed: parsed.data.confirmed,
      decisionNote: parsed.data.decisionNote,
    });
    res.status(result.statusCode || (result.ok ? 200 : 400)).json(result);
  } catch (error) {
    console.error('Gagal memutuskan persetujuan agen:', error);
    res.status(500).json({ error: 'Belum bisa memproses keputusan persetujuan.' });
  }
});

app.post('/api/agent/chat', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const schema = z.object({
      message: z.string().trim().min(1, 'Tulis pesanmu dulu, ya.').max(1000),
      sessionId: z.string().trim().max(120).optional(),
      state: z.record(z.string(), z.unknown()).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Sepertinya pesanmu masih kosong. Coba tulis apa yang lagi kamu cari, ya.' });
      return;
    }

    const result = await runOrchestratedAgent({
      user: u,
      message: parsed.data.message,
      sessionId: parsed.data.sessionId,
      clientState: (parsed.data.state as Partial<AgentConversationState> | null | undefined) ?? null,
    });
    res.json(result);
  } catch (error) {
    if (error instanceof AgentTimeoutError) {
      console.warn('SECOND LIFE Agent timeout (75s):', error.message);
      res.status(504).json({
        error: error.message,
        code: 'AGENT_TIMEOUT',
      });
      return;
    }
    console.error('Gagal menjalankan SECOND LIFE Agent:', error);
    res.status(500).json({
      error: 'Maaf, pencariannya sedang bermasalah. Coba beberapa saat lagi, ya.',
    });
  }
});

app.post('/api/agent/confirm-action', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const u = req.appUser!;
    const overridesSchema = z.object({
      quantity: z.coerce.number().positive('Jumlah harus lebih dari 0.').max(10000).optional(),
      location: supportedLocationSchema.optional(),
      notes: z.string().trim().max(1000).optional(),
    });
    const schema = z.object({
      sessionId: z.string().trim().min(1).max(120),
      confirmed: z.boolean(),
      actionId: z.string().trim().min(1).max(120).optional(),
      overrides: overridesSchema.optional(),
      action: z
        .object({
          actionId: z.string().trim().min(1).max(120),
          quantity: z.coerce.number().positive('Jumlah harus lebih dari 0.').max(10000).optional(),
          location: supportedLocationSchema.optional(),
          notes: z.string().trim().max(1000).optional(),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const locIssue = parsed.error.issues.find((i) => i.path.includes('location'));
      res.status(400).json({
        error: locIssue
          ? locIssue.message
          : 'Sepertinya ada informasi yang belum lengkap. Cek kembali ID persetujuan, jumlah, dan lokasinya, ya.',
      });
      return;
    }

    const actionId = parsed.data.actionId || parsed.data.action?.actionId;
    if (!actionId) {
      res.status(400).json({
        error: 'ID permintaan persetujuan tidak ditemukan.',
      });
      return;
    }

    const overrides = {
      ...(parsed.data.action?.quantity !== undefined ? { quantity: parsed.data.action.quantity } : {}),
      ...(parsed.data.action?.location !== undefined ? { location: parsed.data.action.location } : {}),
      ...(parsed.data.action?.notes !== undefined ? { notes: parsed.data.action.notes } : {}),
      ...(parsed.data.overrides?.quantity !== undefined ? { quantity: parsed.data.overrides.quantity } : {}),
      ...(parsed.data.overrides?.location !== undefined ? { location: parsed.data.overrides.location } : {}),
      ...(parsed.data.overrides?.notes !== undefined ? { notes: parsed.data.overrides.notes } : {}),
    };

    const result = await decideAgentApproval({
      user: u,
      actionId,
      confirmed: parsed.data.confirmed,
      overrides: Object.keys(overrides).length > 0 ? overrides : undefined,
    });
    res.status(result.statusCode || (result.ok ? 200 : 400)).json(result);
  } catch (error) {
    console.error('Gagal memproses konfirmasi tindakan agent:', error);
    res.status(500).json({
      error: 'Maaf, permintaanmu belum berhasil disimpan. Coba beberapa saat lagi, ya.',
    });
  }
});

app.post('/api/agent/reset-session', resolveUserContext, requireVerifiedEmail, (req: AuthRequest, res: Response) => {
  const u = req.appUser!;
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
  if (sessionId) {
    clearAgentSessionState(u.id, sessionId);
  }
  res.json({ ok: true });
});

app.post('/api/agent/run', resolveUserContext, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  const u = req.appUser!;
  const schema = z.object({
    goal: z.string().trim().min(1).max(1000),
    sessionId: z.string().trim().max(120).optional(),
    requestId: z.coerce.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Coba tulis apa yang lagi kamu cari dulu, ya.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: { type: string; data: Record<string, unknown> }) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  try {
    await runOrchestratedAgent({
      user: u,
      message: parsed.data.goal,
      sessionId: parsed.data.sessionId,
      requestId: parsed.data.requestId,
      onEvent: sendEvent,
    });
  } catch (error) {
    if (error instanceof AgentTimeoutError) {
      console.warn('SECOND LIFE Agent SSE timeout (75s):', error.message);
      sendEvent({
        type: 'error',
        data: { error: error.message, code: 'AGENT_TIMEOUT' },
      });
      return;
    }
    console.error('Gagal menjalankan SECOND LIFE Agent:', error);
    sendEvent({
      type: 'error',
      data: { error: 'Maaf, pencariannya sedang bermasalah. Coba beberapa saat lagi, ya.' },
    });
  } finally {
    res.end();
  }
});

// ========================
// VITE MIDDLEWARE / PRODUCTION STATIC
// ========================

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as { type?: string; status?: number; statusCode?: number };
    const status = errObj?.statusCode || errObj?.status || 500;
    if (errObj?.type === 'entity.parse.failed' || (err instanceof SyntaxError && status === 400)) {
      res.status(400).json({ error: 'Format data JSON tidak valid.' });
      return;
    }
    if (errObj?.type === 'entity.too.large' || status === 413) {
      res.status(413).json({ error: 'Ukuran data yang dikirim melebihi batas maksimal.' });
      return;
    }
    if (req.path.startsWith('/api/')) {
      console.error('Unhandled API error:', err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'Terjadi kendala pada server. Silakan coba beberapa saat lagi.',
      });
      return;
    }
    next(err);
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SECOND LIFE server berjalan di http://0.0.0.0:${port}`);
    ensureOfficialRegionsSeededInBackground();
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
