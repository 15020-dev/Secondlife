import { Router, type Response } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  agentToolCalls,
  materialRequests,
  materials,
  smartMaterialAnalyses,
} from '../db/schema.ts';
import { requireVerifiedEmail, resolveUserContext, type AuthRequest } from '../middleware/auth.ts';
import {
  MANDATORY_PRICE_ERROR,
  normalizeLocation,
  parseRupiahInput,
  type SupportedLocation,
} from '../shared/constants.ts';
import {
  CONTAMINATION_LEVEL_LABELS,
  DAMAGE_LEVEL_LABELS,
  getMaterialGroupDefinition,
  getSortingClassDefinition,
  MATERIAL_TAXONOMY_GROUPS,
  SORTING_CLASSES,
  type AnalysisMethod,
  type ContaminationLevel,
  type DamageLevel,
  type MaterialGroupKey,
  type SortingClassKey,
} from '../shared/materialTaxonomy.ts';
import { getAgentProviderStatus } from './agent/adapter.ts';
import { recordAgentToolCall } from './agent/tools.ts';
import { sanitizeImageUrlInput } from './productionHelpers.ts';
import {
  analyze_material,
  check_material_compatibility,
  check_special_handling,
  create_material_request_approval,
  recommend_recycling_method,
  save_material_analysis,
  smart_match_materials,
} from './smartMaterialEngine.ts';

export const smartMaterialRouter = Router();

const validGroupKeys = MATERIAL_TAXONOMY_GROUPS.map((g) => g.key) as [
  MaterialGroupKey,
  ...MaterialGroupKey[],
];
const validSortingKeys = SORTING_CLASSES.map((s) => s.key) as [
  SortingClassKey,
  ...SortingClassKey[],
];

// Public extensible taxonomy metadata
smartMaterialRouter.get('/api/smart-material/taxonomy', (_req, res: Response) => {
  res.json({
    groups: MATERIAL_TAXONOMY_GROUPS,
    sortingClasses: SORTING_CLASSES,
    damageLevels: DAMAGE_LEVEL_LABELS,
    contaminationLevels: CONTAMINATION_LEVEL_LABELS,
    providerStatus: getAgentProviderStatus(),
  });
});

// Run multi-method material analysis (returns honest backend trace durations)
smartMaterialRouter.post(
  '/api/smart-material/analyze',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const schema = z.object({
        method: z.enum(['image', 'text', 'manual', 'mixed']).default('text'),
        title: z.string().trim().max(160).optional(),
        text: z.string().trim().max(2500).optional(),
        imageDataUrl: z.string().max(4_500_000).optional(),
        manualGroup: z.enum(validGroupKeys).optional(),
        manualSubcategory: z.string().trim().max(120).optional(),
        quantity: z.coerce.number().positive().max(100_000).optional(),
        unit: z.string().trim().max(30).optional(),
        condition: z.string().trim().max(120).optional(),
        cleanliness: z.string().trim().max(120).optional(),
        damageLevel: z
          .enum(['none', 'light', 'moderate', 'heavy', 'mixed', 'unknown'])
          .optional(),
        contaminationLevel: z
          .enum(['none', 'low', 'medium', 'high', 'unknown'])
          .optional(),
        sizeNote: z.string().trim().max(160).optional(),
        location: z.string().trim().min(1).max(80).optional(),
        saveImmediately: z.boolean().optional().default(true),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Data analisis material belum lengkap.',
        });
        return;
      }

      const d = parsed.data;
      if (!d.text && !d.title && !d.imageDataUrl && !d.manualGroup) {
        res.status(400).json({
          error: 'Isi deskripsi material, unggah foto, atau pilih kategori manual terlebih dahulu.',
        });
        return;
      }

      let safeImageUrl = '';
      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;
      if (d.imageDataUrl) {
        const sanitized = sanitizeImageUrlInput(d.imageDataUrl);
        if (sanitized === null) {
          res.status(400).json({
            error: 'Format foto tidak didukung. Gunakan JPG, PNG, atau WebP.',
          });
          return;
        }
        safeImageUrl = sanitized;
        const m = d.imageDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
        if (m) {
          imageMimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
          imageBase64 = m[2];
        }
      }

      const loc: SupportedLocation =
        d.location || user.regencyId || normalizeLocation(user.location) || 'semua';

      const reqStartMs = Date.now();
      const result = await analyze_material({
        method: d.method as AnalysisMethod,
        title: d.title,
        text: d.text,
        imageBase64,
        imageMimeType,
        imageUrl: safeImageUrl,
        manualGroup: d.manualGroup as MaterialGroupKey | undefined,
        manualSubcategory: d.manualSubcategory,
        quantity: d.quantity,
        unit: d.unit,
        condition: d.condition,
        cleanliness: d.cleanliness,
        damageLevel: d.damageLevel as DamageLevel | undefined,
        contaminationLevel: d.contaminationLevel as ContaminationLevel | undefined,
        sizeNote: d.sizeNote,
        location: loc,
      });

      const sessionId = `smart_sort_${user.id}_${Date.now()}`;
      void Promise.all(
        result.trace.map((step) =>
          recordAgentToolCall({
            userId: user.id,
            sessionId,
            stepNumber: step.step,
            providerMode: result.providerUsed,
            toolName: step.toolName,
            inputSummary: {
              method: d.method,
              location: loc,
            },
            outputSummary: {
              detail: step.detail.slice(0, 180),
              sortingClass: result.sortingClass,
            },
            status: step.status === 'warning' ? 'warning' : 'done',
            durationMs: step.durationMs,
          }),
        ),
      ).catch((logErr) => {
        console.warn('Gagal mencatat trace smart-material (non-blocking):', logErr);
      });

      let savedRecord = null;
      if (d.saveImmediately) {
        savedRecord = await save_material_analysis({
          userId: user.id,
          result,
        });
      }

      const totalMs = Date.now() - reqStartMs;
      if (totalMs > 2_000) {
        console.warn(`[smart-material/analyze] total=${totalMs}ms provider=${result.providerUsed} method=${d.method}`);
      }

      res.json({
        analysis: result,
        saved: savedRecord,
        timingMs: totalMs,
      });
    } catch (error) {
      console.error('Gagal menganalisis material:', error);
      res.status(500).json({ error: 'Belum bisa menganalisis material saat ini. Coba lagi sebentar ya.' });
    }
  },
);

// List saved smart material analyses for current user
smartMaterialRouter.get(
  '/api/smart-material/analyses',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const group = String(req.query['group'] || '').trim().toUpperCase();
      const sortingClass = String(req.query['sortingClass'] || '').trim().toUpperCase();
      const search = String(req.query['search'] || '').trim().toLowerCase();

      const rows = await db
        .select()
        .from(smartMaterialAnalyses)
        .where(eq(smartMaterialAnalyses.userId, user.id))
        .orderBy(desc(smartMaterialAnalyses.createdAt))
        .limit(100);

      const filtered = rows.filter((r) => {
        if (group && group !== 'SEMUA' && r.materialGroup !== group) return false;
        if (sortingClass && sortingClass !== 'SEMUA' && r.sortingClass !== sortingClass) return false;
        if (search) {
          const hay = `${r.title} ${r.inputText} ${r.subcategory} ${r.materialGroup}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      res.json({ items: filtered });
    } catch (error) {
      console.error('Gagal memuat riwayat analisis material:', error);
      res.status(500).json({ error: 'Belum bisa memuat riwayat analisis saat ini.' });
    }
  },
);

// Save human correction on an analysis (validated history; honest no fake ML claim)
smartMaterialRouter.patch(
  '/api/smart-material/analyses/:id',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID analisis tidak valid.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(smartMaterialAnalyses)
        .where(and(eq(smartMaterialAnalyses.id, id), eq(smartMaterialAnalyses.userId, user.id)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Data analisis tidak ditemukan.' });
        return;
      }

      const schema = z.object({
        materialGroup: z.enum(validGroupKeys),
        subcategory: z.string().trim().min(1).max(120),
        sortingClass: z.enum(validSortingKeys),
        condition: z.string().trim().min(2).max(120).optional(),
        cleanliness: z.string().trim().min(2).max(120).optional(),
        note: z.string().trim().max(400).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Koreksi belum valid.' });
        return;
      }

      const p = parsed.data;
      const groupDef = getMaterialGroupDefinition(p.materialGroup);
      const safetyCheck = check_special_handling({
        text: `${existing.inputText} ${p.subcategory} ${p.note}`,
        materialGroup: p.materialGroup as MaterialGroupKey,
        subcategory: p.subcategory,
        contaminationLevel: existing.contaminationLevel as ContaminationLevel,
      });

      const enforcedSortingClass: SortingClassKey = safetyCheck.required
        ? 'SPECIAL_HANDLING'
        : (p.sortingClass as SortingClassKey);

      const recommendations = recommend_recycling_method({
        materialGroup: p.materialGroup as MaterialGroupKey,
        subcategory: p.subcategory,
        sortingClass: enforcedSortingClass,
        condition: p.condition || existing.condition,
        cleanliness: p.cleanliness || existing.cleanliness,
        safetyWarnings: safetyCheck.warnings,
      });

      const historyEntry = {
        correctedAt: new Date().toISOString(),
        previousGroup: existing.materialGroup,
        previousSubcategory: existing.subcategory,
        previousSortingClass: existing.sortingClass,
        newGroup: p.materialGroup,
        newSubcategory: p.subcategory,
        newSortingClass: enforcedSortingClass,
        note: p.note,
      };

      const [updated] = await db
        .update(smartMaterialAnalyses)
        .set({
          materialGroup: p.materialGroup,
          subcategory: p.subcategory,
          listingGroup: groupDef.listingGroup,
          sortingClass: enforcedSortingClass,
          sortingReason: safetyCheck.required
            ? 'Ditandai penanganan khusus otomatis oleh aturan keamanan material.'
            : `Dikoreksi pengguna menjadi ${getSortingClassDefinition(enforcedSortingClass).shortLabel}${p.note ? ` — ${p.note}` : '.'}`,
          condition: p.condition || existing.condition,
          cleanliness: p.cleanliness || existing.cleanliness,
          specialHandlingFlag: safetyCheck.required,
          safetyWarnings: safetyCheck.warnings,
          recommendations,
          userCorrected: true,
          correctionHistory: [...(existing.correctionHistory || []), historyEntry],
          updatedAt: new Date(),
        })
        .where(eq(smartMaterialAnalyses.id, existing.id))
        .returning();

      res.json({
        item: updated,
        note: 'Koreksi tersimpan sebagai riwayat tervalidasi. Sistem tidak mengklaim pelatihan ulang otomatis model AI.',
      });
    } catch (error) {
      console.error('Gagal menyimpan koreksi analisis:', error);
      res.status(500).json({ error: 'Belum bisa menyimpan koreksi saat ini.' });
    }
  },
);

// Delete saved analysis (owner only)
smartMaterialRouter.delete(
  '/api/smart-material/analyses/:id',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID tidak valid.' });
        return;
      }
      const deleted = await db
        .delete(smartMaterialAnalyses)
        .where(and(eq(smartMaterialAnalyses.id, id), eq(smartMaterialAnalyses.userId, user.id)))
        .returning({ id: smartMaterialAnalyses.id });

      if (deleted.length === 0) {
        res.status(404).json({ error: 'Data analisis tidak ditemukan.' });
        return;
      }
      res.json({ ok: true, id });
    } catch (error) {
      console.error('Gagal menghapus analisis:', error);
      res.status(500).json({ error: 'Belum bisa menghapus data saat ini.' });
    }
  },
);

// Match a saved analysis against real DB needs & available offers
smartMaterialRouter.post(
  '/api/smart-material/analyses/:id/match',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID analisis tidak valid.' });
        return;
      }
      const [item] = await db
        .select()
        .from(smartMaterialAnalyses)
        .where(and(eq(smartMaterialAnalyses.id, id), eq(smartMaterialAnalyses.userId, user.id)))
        .limit(1);

      if (!item) {
        res.status(404).json({ error: 'Data analisis tidak ditemukan.' });
        return;
      }

      if (item.specialHandlingFlag || item.sortingClass === 'SPECIAL_HANDLING') {
        res.status(400).json({
          error:
            'Material ini memerlukan penanganan khusus dan diblokir dari pencocokan distribusi normal.',
        });
        return;
      }

      const t = Date.now();
      const matchResult = await smart_match_materials({
        source: {
          materialGroup: item.materialGroup as MaterialGroupKey,
          subcategory: item.subcategory,
          condition: item.condition,
          cleanliness: item.cleanliness,
          contaminationLevel: item.contaminationLevel as ContaminationLevel,
          specialHandlingFlag: item.specialHandlingFlag,
          sizeNote: item.sizeNote,
          quantity: item.quantity,
          unit: item.unit,
          location: (normalizeLocation(item.location) || 'semua') as SupportedLocation,
        },
        excludeUserId: user.id,
      });

      await recordAgentToolCall({
        userId: user.id,
        sessionId: `smart_match_${item.id}`,
        stepNumber: 1,
        providerMode: getAgentProviderStatus().mode,
        toolName: 'match_materials',
        inputSummary: {
          analysisId: item.id,
          group: item.materialGroup,
          location: item.location,
        },
        outputSummary: {
          compatibleNeeds: matchResult.compatibleNeeds.length,
          compatibleOffers: matchResult.compatibleOffers.length,
          rejectedNeeds: matchResult.rejectedNeeds.length,
        },
        status: 'done',
        durationMs: Date.now() - t,
      });

      res.json(matchResult);
    } catch (error) {
      console.error('Gagal mencocokkan material:', error);
      res.status(500).json({ error: 'Belum bisa mencocokkan material saat ini.' });
    }
  },
);

// Create HITL-gated request approval from a matched offer
smartMaterialRouter.post(
  '/api/smart-material/request-approval',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const schema = z.object({
        materialId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().positive().max(10_000),
        message: z.string().trim().max(800).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Rincian permintaan belum lengkap.' });
        return;
      }

      const [mat] = await db
        .select()
        .from(materials)
        .where(
          and(
            eq(materials.id, parsed.data.materialId),
            eq(materials.isDemo, false),
            eq(materials.isDraft, false),
          ),
        )
        .limit(1);

      if (!mat) {
        res.status(404).json({ error: 'Penawaran barang tidak ditemukan.' });
        return;
      }
      if (mat.ownerId === user.id) {
        res.status(400).json({ error: 'Kamu tidak bisa meminta barang milikmu sendiri.' });
        return;
      }

      const approval = await create_material_request_approval({
        user,
        materialId: mat.id,
        materialName: mat.name,
        quantity: parsed.data.quantity,
        unit: mat.unit,
        message:
          parsed.data.message ||
          `Permintaan melalui Smart Material Matching untuk ${mat.name}.`,
      });

      res.status(201).json({
        pendingConfirmation: approval,
        message: 'Draf permintaan disiapkan. Konfirmasi persetujuanmu sebelum dikirim ke pemilik.',
      });
    } catch (error) {
      console.error('Gagal membuat persetujuan permintaan:', error);
      res.status(500).json({ error: 'Belum bisa menyiapkan permintaan saat ini.' });
    }
  },
);

// Pairwise compatibility checker tool
smartMaterialRouter.post(
  '/api/smart-material/check-compatibility',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const candidateSchema = z.object({
        materialGroup: z.enum(validGroupKeys),
        subcategory: z.string().trim().min(1).max(120),
        condition: z.string().trim().max(120).optional().default('Baik'),
        cleanliness: z.string().trim().max(120).optional().default('Bersih'),
        contaminationLevel: z
          .enum(['none', 'low', 'medium', 'high', 'unknown'])
          .optional()
          .default('none'),
        specialHandlingFlag: z.boolean().optional().default(false),
      });

      const parsed = z
        .object({ itemA: candidateSchema, itemB: candidateSchema })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Lengkapi kedua material yang ingin dibandingkan.' });
        return;
      }

      const result = check_material_compatibility(
        {
          ...parsed.data.itemA,
          materialGroup: parsed.data.itemA.materialGroup as MaterialGroupKey,
          contaminationLevel: parsed.data.itemA.contaminationLevel as ContaminationLevel,
        },
        {
          ...parsed.data.itemB,
          materialGroup: parsed.data.itemB.materialGroup as MaterialGroupKey,
          contaminationLevel: parsed.data.itemB.contaminationLevel as ContaminationLevel,
        },
      );

      res.json(result);
    } catch (error) {
      console.error('Gagal memeriksa kompatibilitas:', error);
      res.status(500).json({ error: 'Belum bisa memeriksa kecocokan saat ini.' });
    }
  },
);

// Convert saved analysis into a Draft listing (blocks unsafe SPECIAL_HANDLING)
smartMaterialRouter.post(
  '/api/smart-material/analyses/:id/to-draft',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID analisis tidak valid.' });
        return;
      }
      const [item] = await db
        .select()
        .from(smartMaterialAnalyses)
        .where(and(eq(smartMaterialAnalyses.id, id), eq(smartMaterialAnalyses.userId, user.id)))
        .limit(1);

      if (!item) {
        res.status(404).json({ error: 'Data analisis tidak ditemukan.' });
        return;
      }
      if (item.specialHandlingFlag || item.sortingClass === 'SPECIAL_HANDLING') {
        res.status(400).json({
          error:
            'Material dengan status Penanganan Khusus tidak boleh dimasukkan ke daftar distribusi normal.',
        });
        return;
      }

      const parsedPrice = parseRupiahInput(req.body?.priceAmount);
      if (req.body?.isFree === true || parsedPrice === null) {
        res.status(400).json({ error: MANDATORY_PRICE_ERROR });
        return;
      }

      const groupDef = getMaterialGroupDefinition(item.materialGroup);
      const [draft] = await db
        .insert(materials)
        .values({
          ownerId: user.id,
          name: item.title || `${item.subcategory} (${item.quantity} ${item.unit})`,
          category: groupDef.label,
          materialType: item.subcategory,
          quantity: item.quantity > 0 ? item.quantity : 1,
          unit: item.unit || 'unit',
          color: 'Campuran',
          condition: item.condition || 'Baik',
          cleanliness: item.cleanliness || 'Belum dikonfirmasi',
          qualityGrade: item.sortingClass === 'REUSABLE' ? 'A' : item.sortingClass === 'REPAIRABLE' ? 'B' : 'C',
          location: normalizeLocation(item.location) || user.regencyId || normalizeLocation(user.location) || 'indonesia',
          provinceId: user.provinceId ?? null,
          regencyId: user.regencyId ?? null,
          imageUrl: item.imageUrl || '',
          verificationStatus:
            item.sortingClass === 'NEEDS_VERIFICATION' ? 'Belum Diverifikasi' : 'Identifikasi Awal AI',
          availabilityStatus: 'available',
          description: [
            item.inputText,
            `Kelas pemilahan awal: ${item.sortingClass}.`,
            item.sortingReason,
          ]
            .filter(Boolean)
            .join('\n')
            .slice(0, 1500),
          listingGroup: groupDef.listingGroup,
          itemStatus:
            item.sortingClass === 'RECYCLABLE' || item.sortingClass === 'ORGANIC_PROCESSING'
              ? 'bahan_daur_ulang'
              : item.sortingClass === 'NEEDS_VERIFICATION'
                ? 'belum_tahu'
                : 'barang_bekas',
          isFree: false,
          priceAmount: parsedPrice,
          isDraft: true,
          isDemo: false,
        })
        .returning();

      await db
        .update(smartMaterialAnalyses)
        .set({ linkedDraftMaterialId: draft.id, updatedAt: new Date() })
        .where(eq(smartMaterialAnalyses.id, item.id));

      res.status(201).json({
        draft,
        message: 'Tersimpan sebagai Draft di menu Tambah Barang. Tinjau ulang sebelum memublikasikan.',
      });
    } catch (error) {
      console.error('Gagal menyimpan analisis ke draft:', error);
      res.status(500).json({ error: 'Belum bisa menyimpan ke draft saat ini.' });
    }
  },
);

// Material Intelligence Dashboard — 100% real DB aggregations
smartMaterialRouter.get(
  '/api/smart-material/dashboard',
  resolveUserContext,
  requireVerifiedEmail,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const allAnalyses = await db
        .select()
        .from(smartMaterialAnalyses)
        .orderBy(desc(smartMaterialAnalyses.createdAt))
        .limit(500);

      const classCounts: Record<SortingClassKey, number> = {
        REUSABLE: 0,
        REPAIRABLE: 0,
        UPCYCLABLE: 0,
        RECYCLABLE: 0,
        ORGANIC_PROCESSING: 0,
        SPECIAL_HANDLING: 0,
        NEEDS_VERIFICATION: 0,
      };
      const groupCountsMap = new Map<string, number>();

      for (const a of allAnalyses) {
        const cls = (a.sortingClass as SortingClassKey) in classCounts
          ? (a.sortingClass as SortingClassKey)
          : 'NEEDS_VERIFICATION';
        classCounts[cls] += 1;
        groupCountsMap.set(a.materialGroup, (groupCountsMap.get(a.materialGroup) || 0) + 1);
      }

      const categoryDistribution = Array.from(groupCountsMap.entries())
        .map(([key, count]) => ({
          key,
          label: getMaterialGroupDefinition(key).label,
          count,
          colorBg: getMaterialGroupDefinition(key).colorBg,
        }))
        .sort((a, b) => b.count - a.count);

      // Real top needed materials from open material_requests
      const topNeedsRows = await db
        .select({
          category: materialRequests.category,
          count: sql<number>`count(*)::int`,
          totalQuantity: sql<number>`coalesce(sum(${materialRequests.requiredQuantity}), 0)::float`,
        })
        .from(materialRequests)
        .where(and(eq(materialRequests.isDemo, false), eq(materialRequests.status, 'open')))
        .groupBy(materialRequests.category)
        .orderBy(desc(sql`count(*)`))
        .limit(8);

      // Recent sorting activity logs from agent_tool_calls
      const recentActivity = await db
        .select({
          id: agentToolCalls.id,
          toolName: agentToolCalls.toolName,
          status: agentToolCalls.status,
          durationMs: agentToolCalls.durationMs,
          createdAt: agentToolCalls.createdAt,
          outputSummary: agentToolCalls.outputSummary,
        })
        .from(agentToolCalls)
        .where(eq(agentToolCalls.userId, user.id))
        .orderBy(desc(agentToolCalls.createdAt))
        .limit(12);

      // Recent user analyses & saved recommendations
      const myAnalyses = allAnalyses.filter((a) => a.userId === user.id);
      const recentRecommendations = myAnalyses
        .slice(0, 5)
        .flatMap((a) =>
          (a.recommendations || []).slice(0, 2).map((r) => ({
            analysisId: a.id,
            materialTitle: a.title || a.subcategory,
            sortingClass: a.sortingClass,
            ...r,
          })),
        )
        .slice(0, 6);

      res.json({
        summary: {
          totalAnalyzed: allAnalyses.length,
          myAnalyzed: myAnalyses.length,
          reusable: classCounts.REUSABLE,
          repairable: classCounts.REPAIRABLE,
          upcyclable: classCounts.UPCYCLABLE,
          recyclable: classCounts.RECYCLABLE,
          organicProcessing: classCounts.ORGANIC_PROCESSING,
          specialHandling: classCounts.SPECIAL_HANDLING,
          needsVerification: classCounts.NEEDS_VERIFICATION,
          correctedCount: allAnalyses.filter((a) => a.userCorrected).length,
        },
        categoryDistribution,
        topNeededMaterials: topNeedsRows,
        recentActivity,
        recentRecommendations,
        providerStatus: getAgentProviderStatus(),
      });
    } catch (error) {
      console.error('Gagal memuat dashboard Material Intelligence:', error);
      res.status(500).json({ error: 'Belum bisa memuat dashboard Material Intelligence saat ini.' });
    }
  },
);
