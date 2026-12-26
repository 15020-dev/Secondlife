import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { approvalRequests, materialRequests, materials, serviceLocations, users } from '../../db/schema.ts';
import type { AppUser } from '../../middleware/auth.ts';
import { getRegionDirectoryCache, parseIndonesianLocationsFromText } from '../locationService.ts';
import { computeStraightLineDistanceKm, formatStraightLineDistanceNote } from '../../shared/locationUtils.ts';
import { writeAuditLog } from '../productionHelpers.ts';
import {
  clearAgentSessionState,
  executeApprovedAgentAction,
  runRuleBasedAgent,
  type AgentChatResponse,
  type AgentConversationState,
  type AgentExecutedStep,
  type AgentPendingConfirmation,
} from '../ruleBasedAgent.ts';
import {
  generateNaturalAgentReply,
  getAgentProviderStatus,
  type AgentProviderStatus,
} from './adapter.ts';
import {
  create_activity_log,
  match_materials,
  recordAgentToolCall,
  update_listing_safe,
} from './tools.ts';
import {
  analyze_material,
  smart_match_materials,
} from '../smartMaterialEngine.ts';
import {
  DEFAULT_COMPATIBILITY_WEIGHTS,
  evaluateMaterialCompatibilityBatch,
  parseCompatibilityPrompt,
  type CompatibilityMatchResult,
  type MultiSupplierSuggestion,
  type ScoringMaterialInput,
} from '../../shared/compatibilityEngine.ts';

export interface AgentPlanStep {
  step: number;
  label: string;
  toolName: string;
  status: 'done' | 'waiting_approval' | 'skipped';
}

export interface OrchestratedAgentResponse extends AgentChatResponse {
  providerStatus: AgentProviderStatus;
  plan: AgentPlanStep[];
  toolCallCount: number;
  approvalActionId: string | null;
  usedLlm: boolean;
  compatibilityMatches?: CompatibilityMatchResult[];
  multiSupplierSuggestion?: MultiSupplierSuggestion | null;
}

function buildPlanFromResponse(
  intent: string,
  executedSteps: AgentExecutedStep[],
  hasPendingConfirmation: boolean,
): AgentPlanStep[] {
  const plan: AgentPlanStep[] = executedSteps.map((s, idx) => ({
    step: idx + 1,
    label: s.label,
    toolName: s.toolName || 'orchestrator',
    status: s.status === 'skipped' ? 'skipped' : 'done',
  }));

  if (hasPendingConfirmation) {
    plan.push({
      step: plan.length + 1,
      label:
        intent === 'create_request'
          ? 'Menunggu persetujuanmu sebelum menyimpan permintaan'
          : 'Menunggu persetujuanmu sebelum menjalankan perubahan data',
      toolName: 'approval_requests',
      status: 'waiting_approval',
    });
  }

  return plan;
}

export async function runOrchestratedAgent(params: {
  user: AppUser;
  message: string;
  sessionId?: string;
  clientState?: Partial<AgentConversationState> | null;
}): Promise<OrchestratedAgentResponse> {
  const providerStatus = getAgentProviderStatus();
  const baseResult = await runRuleBasedAgent(params);

  let usedMatchTool = false;
  if (
    ['search_items', 'check_availability', 'create_request'].includes(baseResult.intent) &&
    baseResult.state.keyword
  ) {
    const start = Date.now();
    try {
      const matchRes = await match_materials({
        keyword: baseResult.state.keyword,
        location: baseResult.state.location || 'semua',
        quantity: baseResult.state.minQuantity,
        unit: baseResult.state.unit,
      });
      usedMatchTool = true;
      await recordAgentToolCall({
        userId: params.user.id,
        sessionId: baseResult.sessionId,
        stepNumber: baseResult.executedSteps.length + 1,
        providerMode: providerStatus.mode,
        toolName: 'match_materials',
        inputSummary: {
          keyword: baseResult.state.keyword,
          location: baseResult.state.location || 'semua',
          quantity: baseResult.state.minQuantity ?? null,
        },
        outputSummary: {
          evaluated: matchRes.compatibleResults.length + matchRes.rejectedResults.length,
          compatible: matchRes.compatibleResults.length,
          hasOptions: matchRes.options.length > 0,
        },
        status: 'done',
        durationMs: Date.now() - start,
      });
      baseResult.executedSteps.push({
        stepNumber: baseResult.executedSteps.length + 1,
        label: 'Menghitung skor kecocokan material di seluruh Indonesia',
        toolName: 'match_materials',
        status: 'done',
        detail: `${matchRes.compatibleResults.length + matchRes.rejectedResults.length} listing dievaluasi secara deterministik (${matchRes.compatibleResults.length} cocok).`,
        durationMs: Date.now() - start,
      });
    } catch (err) {
      console.warn('match_materials skipped:', err);
    }
  }

  // Real DB-backed Indonesia 38-province regional query & comparison handler
  try {
    const idIntent = await parseIndonesianLocationsFromText(params.message);
    if (idIntent.scope !== 'unspecified') {
      const regStart = Date.now();
      const cache = await getRegionDirectoryCache();
      const provMap = new Map(cache.provinces.map((p) => [p.id, p]));
      const regMap = new Map(cache.regencies.map((r) => [r.id, r]));

      const matConds = [eq(materials.isDemo, false), eq(materials.isDraft, false), eq(materials.availabilityStatus, 'available')];
      const reqConds = [eq(materialRequests.isDemo, false), eq(materialRequests.status, 'open')];
      const svcConds = [eq(serviceLocations.verificationStatus, 'verified'), eq(serviceLocations.isActive, true)];

      const coveredProvIds = new Set(
        idIntent.regencyIds.map((rid) => regMap.get(rid)?.provinceId).filter((x): x is string => Boolean(x)),
      );
      const extraProvIds = idIntent.provinceIds.filter((pid) => !coveredProvIds.has(pid));

      if (idIntent.regencyIds.length > 0 && extraProvIds.length > 0) {
        matConds.push(or(inArray(materials.regencyId, idIntent.regencyIds), inArray(materials.provinceId, extraProvIds))!);
        reqConds.push(or(inArray(materialRequests.regencyId, idIntent.regencyIds), inArray(materialRequests.provinceId, extraProvIds))!);
        svcConds.push(or(inArray(serviceLocations.regencyId, idIntent.regencyIds), inArray(serviceLocations.provinceId, extraProvIds))!);
      } else if (idIntent.regencyIds.length > 0) {
        matConds.push(inArray(materials.regencyId, idIntent.regencyIds));
        reqConds.push(inArray(materialRequests.regencyId, idIntent.regencyIds));
        svcConds.push(inArray(serviceLocations.regencyId, idIntent.regencyIds));
      } else if ((idIntent.scope === 'province' || idIntent.scope === 'all_kalimantan') && idIntent.provinceIds.length > 0) {
        matConds.push(inArray(materials.provinceId, idIntent.provinceIds));
        reqConds.push(inArray(materialRequests.provinceId, idIntent.provinceIds));
        svcConds.push(inArray(serviceLocations.provinceId, idIntent.provinceIds));
      }

      const [matchedMats, matchedReqs, matchedSvcs] = await Promise.all([
        db.select().from(materials).where(and(...matConds)),
        db.select().from(materialRequests).where(and(...reqConds)),
        db.select().from(serviceLocations).where(and(...svcConds)),
      ]);

      const kwLower = (baseResult.state.keyword || '').trim().toLowerCase();
      const kwMats = kwLower
        ? matchedMats.filter((m) =>
            `${m.name} ${m.category} ${m.materialType} ${m.description}`.toLowerCase().includes(kwLower),
          )
        : matchedMats;

      let regionalNote = '';
      if (idIntent.scope === 'multi_regency' && (idIntent.isComparisonQuery || idIntent.regencyIds.length + extraProvIds.length >= 2)) {
        const regLines = idIntent.regencyIds.map((rid) => {
          const rObj = regMap.get(rid);
          const name = rObj?.name || rid;
          const mats = kwMats.filter((m) => m.regencyId === rid);
          const reqs = matchedReqs.filter((r) => r.regencyId === rid);
          const svcs = matchedSvcs.filter((s) => s.regencyId === rid);
          const topList = mats.slice(0, 3).map((m) => `${m.name} (${m.quantity} ${m.unit})`).join(', ');
          return {
            name,
            coord: rObj ? { latitude: rObj.latitude, longitude: rObj.longitude } : null,
            line: `• **${name}**: ${mats.length} material tersedia${topList ? ` [${topList}]` : ''}, ${reqs.length} kebutuhan terbuka, ${svcs.length} fasilitas terverifikasi.`,
          };
        });
        const provLines = extraProvIds.map((pid) => {
          const pObj = provMap.get(pid);
          const name = pObj?.name || pid;
          const mats = kwMats.filter((m) => m.provinceId === pid);
          const reqs = matchedReqs.filter((r) => r.provinceId === pid);
          const svcs = matchedSvcs.filter((s) => s.provinceId === pid);
          const topList = mats.slice(0, 3).map((m) => `${m.name} (${m.quantity} ${m.unit})`).join(', ');
          return {
            name,
            coord: pObj ? { latitude: pObj.latitude, longitude: pObj.longitude } : null,
            line: `• **${name}**: ${mats.length} material tersedia${topList ? ` [${topList}]` : ''}, ${reqs.length} kebutuhan terbuka, ${svcs.length} fasilitas terverifikasi.`,
          };
        });
        const allRegionPoints = [...regLines, ...provLines];
        let distNote = '';
        if (allRegionPoints.length >= 2) {
          const km = computeStraightLineDistanceKm(allRegionPoints[0].coord, allRegionPoints[1].coord);
          if (km !== null) {
            distNote = `\n• Estimasi jarak antar pusat wilayah (${allRegionPoints[0].name} ↔ ${allRegionPoints[1].name}): **${formatStraightLineDistanceNote(km)}**.`;
          }
        }
        regionalNote = `\n\n**Perbandingan Wilayah Indonesia (Data Asli Database):**\n${allRegionPoints.map((x) => x.line).join('\n')}${distNote}`;
      } else if (
        idIntent.scope === 'province' ||
        idIntent.scope === 'regency' ||
        idIntent.scope === 'all_kalimantan' ||
        idIntent.scope === 'all_indonesia'
      ) {
        const areaLabel = idIntent.matchedLabels.join(', ');
        const sample = kwMats
          .slice(0, 4)
          .map((m) => `${m.name} (${m.quantity} ${m.unit}, ${regMap.get(m.regencyId || '')?.name || m.location})`)
          .join('; ');
        const provLabel =
          idIntent.scope === 'regency' && idIntent.provinceIds[0]
            ? ` (${provMap.get(idIntent.provinceIds[0])?.name || ''})`
            : '';
        regionalNote = `\n\n**Ringkasan Wilayah ${areaLabel}${provLabel} (Data Asli Database):**\n• Material tersedia: **${kwMats.length}**${sample ? ` — ${sample}` : ' (belum ada listing aktif di wilayah ini)'}.\n• Kebutuhan komunitas terbuka: **${matchedReqs.length}**.\n• Fasilitas pengolahan/jasa terverifikasi: **${matchedSvcs.length}**.`;
        if (kwMats.length === 0 && idIntent.scope !== 'all_indonesia') {
          regionalNote += `\n• Saran: Kamu dapat memperluas pencarian ke **Seluruh Indonesia** atau menambahkan listing/kebutuhan pertama di ${areaLabel}.`;
        }
      }

      if (regionalNote) {
        baseResult.reply = `${baseResult.reply}${regionalNote}`;
      }

      const stepNo = baseResult.executedSteps.length + 1;
      await recordAgentToolCall({
        userId: params.user.id,
        sessionId: baseResult.sessionId,
        stepNumber: stepNo,
        providerMode: providerStatus.mode,
        toolName: 'filter_by_location',
        inputSummary: {
          scope: idIntent.scope,
          regions: idIntent.matchedLabels,
          isComparisonQuery: idIntent.isComparisonQuery,
        },
        outputSummary: {
          materialsFound: kwMats.length,
          openNeedsFound: matchedReqs.length,
          verifiedServicesFound: matchedSvcs.length,
        },
        status: 'done',
        durationMs: Date.now() - regStart,
      });
      baseResult.executedSteps.push({
        stepNumber: stepNo,
        label: `Memeriksa data wilayah ${idIntent.matchedLabels.join(', ')}`,
        toolName: 'filter_by_location',
        status: 'done',
        detail: `${kwMats.length} material, ${matchedReqs.length} kebutuhan terbuka, ${matchedSvcs.length} fasilitas terverifikasi.`,
        durationMs: Date.now() - regStart,
      });
    }
  } catch (err) {
    console.warn('Indonesian regional agent lookup skipped:', err);
  }

  // Smart Material Sorting multi-step plan when user describes material(s) to classify/repurpose
  const lowerMsg = params.message.toLowerCase();
  const isSmartMaterialPrompt =
    /(punya|ada|pilah|klasifikasi|daur ulang|manfaatkan|pemanfaatan|sortir|cocokkan|kardus|botol|plastik|kain|perca|kayu|logam|kaleng|kaca|baterai|elektronik|ampas kopi|organik)/.test(
      lowerMsg,
    ) && /(pemanfaatan|manfaat|pilah|sortir|klasifikasi|daur ulang|bagaimana|apa yang bisa|carikan cara|aku punya|saya punya)/.test(lowerMsg);

  let smartSummaryAppend = '';
  if (isSmartMaterialPrompt) {
    try {
      const smartResult = await analyze_material({
        method: 'text',
        text: params.message,
        location: params.user.regencyId || params.user.location || 'semua',
      });
      const matchRes = smartResult.specialHandlingFlag
        ? null
        : await smart_match_materials({
            source: {
              materialGroup: smartResult.materialGroup,
              subcategory: smartResult.subcategory,
              condition: smartResult.condition,
              cleanliness: smartResult.cleanliness,
              contaminationLevel: smartResult.contaminationLevel,
              specialHandlingFlag: smartResult.specialHandlingFlag,
              quantity: smartResult.quantity,
              unit: smartResult.unit,
              location: smartResult.location,
            },
            excludeUserId: params.user.id,
          }).catch(() => null);

      for (const st of smartResult.trace) {
        const nextNum = baseResult.executedSteps.length + 1;
        baseResult.executedSteps.push({
          stepNumber: nextNum,
          label: st.label,
          toolName: st.toolName,
          status: st.status === 'warning' ? 'warning' : 'done',
          detail: st.detail,
          durationMs: st.durationMs,
        });
        await recordAgentToolCall({
          userId: params.user.id,
          sessionId: baseResult.sessionId,
          stepNumber: nextNum,
          providerMode: smartResult.providerUsed,
          toolName: st.toolName,
          inputSummary: { source: 'agent_chat', location: smartResult.location },
          outputSummary: { detail: st.detail.slice(0, 180), sortingClass: smartResult.sortingClass },
          status: st.status === 'warning' ? 'warning' : 'done',
          durationMs: st.durationMs,
        });
      }

      const compLine =
        smartResult.detectedComponents.length > 1
          ? `\n• Komponen terdeteksi: ${smartResult.detectedComponents.map((c) => `${c.subcategory} (${c.materialGroup})`).join(', ')} — harap pisahkan per jenis sebelum disalurkan.`
          : `\n• Material utama: ${smartResult.materialGroupLabel} — ${smartResult.subcategory}`;
      const safetyLine = smartResult.specialHandlingFlag
        ? `\n• ⚠️ Penanganan Khusus: ${smartResult.safetyWarnings.map((w) => w.label).join(', ')}. Jangan masuk ke distribusi normal.`
        : '';
      const recLines = smartResult.recommendations
        .slice(0, 3)
        .map((r) => `  - ${r.title}: ${r.description} (${r.reason})`)
        .join('\n');
      const needsLine =
        matchRes && matchRes.compatibleNeeds.length > 0
          ? `\n• Kebutuhan cocok di database: ${matchRes.compatibleNeeds.length} permintaan (${smartResult.location}). Tidak dialokasikan otomatis tanpa persetujuanmu.`
          : '';
      const missingLine =
        smartResult.missingInfo.length > 0
          ? `\n• Info yang sebaiknya dilengkapi: ${smartResult.missingInfo.slice(0, 2).join(' ')}`
          : '';

      smartSummaryAppend = `\n\nHasil Pemilahan Awal (${smartResult.sortingClass}):${compLine}${safetyLine}\n• Alasan: ${smartResult.sortingReason}\n• Rekomendasi:\n${recLines}${needsLine}${missingLine}`;
    } catch (err) {
      console.warn('Smart material orchestration skipped:', err);
    }
  }

  // Persist every executed tool call to agent_tool_calls
  await Promise.all(
    baseResult.executedSteps
      .filter((s) => s.toolName && s.toolName !== 'match_materials')
      .map((step, i) =>
        recordAgentToolCall({
          userId: params.user.id,
          sessionId: baseResult.sessionId,
          stepNumber: i + 1,
          providerMode: providerStatus.mode,
          toolName: step.toolName || 'agent_step',
          inputSummary: {
            intent: baseResult.intent,
            keyword: baseResult.state.keyword ?? null,
            location: baseResult.state.location ?? 'semua',
          },
          outputSummary: {
            detail: step.detail.slice(0, 200),
            itemCount: baseResult.items.length,
          },
          status: step.status === 'warning' ? 'warning' : 'done',
          durationMs: step.durationMs,
        }),
      ),
  );

  // Persist pending human-in-the-loop approval request in DB
  let approvalActionId: string | null = null;
  if (baseResult.pendingConfirmation) {
    const pending = baseResult.pendingConfirmation;
    approvalActionId = pending.actionId;
    try {
      await db
        .insert(approvalRequests)
        .values({
          actionId: pending.actionId,
          userId: params.user.id,
          sessionId: baseResult.sessionId,
          actionType: pending.actionType,
          title: pending.title.slice(0, 200),
          summary: pending.summary.slice(0, 500),
          payload: pending as unknown as Record<string, unknown>,
          status: 'pending',
        })
        .onConflictDoNothing({ target: approvalRequests.actionId });
    } catch (err) {
      console.error('Gagal menyimpan permintaan persetujuan agen:', err);
    }
  }

  // Deterministic AI Compatibility Score integration for authenticated agent workspace
  let compatAppend = '';
  let compatMatchesOut: CompatibilityMatchResult[] = [];
  let compatMultiOut: MultiSupplierSuggestion | null = null;
  try {
    const parsedCompat = parseCompatibilityPrompt(params.message);
    if (parsedCompat.isMatchQuery && parsedCompat.requirement) {
      const cStart = Date.now();
      const matRows = await db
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
          availabilityStatus: materials.availabilityStatus,
          isFree: materials.isFree,
          priceAmount: materials.priceAmount,
          imageUrl: materials.imageUrl,
          description: materials.description,
          listingGroup: materials.listingGroup,
          createdAt: materials.createdAt,
        })
        .from(materials)
        .innerJoin(users, eq(materials.ownerId, users.id))
        .where(
          and(
            eq(materials.isDemo, false),
            eq(materials.isDraft, false),
            eq(users.isDemo, false),
            eq(users.isActive, true),
          ),
        )
        .orderBy(desc(materials.createdAt))
        .limit(120);

      const pool: ScoringMaterialInput[] = matRows.map((r) => ({
        ...r,
        ownerOrg: r.ownerOrg || '',
      }));
      const evalRes = evaluateMaterialCompatibilityBatch(
        parsedCompat.requirement,
        pool,
        { sortBy: 'compatibility', weights: DEFAULT_COMPATIBILITY_WEIGHTS },
      );
      compatMatchesOut = evalRes.matches.slice(0, 4);
      compatMultiOut = evalRes.multiSupplierSuggestion;

      const stepNo = baseResult.executedSteps.length + 1;
      await recordAgentToolCall({
        userId: params.user.id,
        sessionId: baseResult.sessionId,
        stepNumber: stepNo,
        providerMode: providerStatus.mode,
        toolName: 'evaluate_compatibility',
        inputSummary: {
          materialType: parsedCompat.requirement.materialType,
          color: parsedCompat.requirement.colorQuery || parsedCompat.requirement.preferredColor,
          condition: parsedCompat.requirement.condition,
          requiredQuantity: parsedCompat.requirement.requiredQuantity,
        },
        outputSummary: {
          totalEvaluated: evalRes.totalEvaluated,
          topScore: evalRes.matches[0]?.compatibilityScore ?? null,
          hasMultiSupplier: Boolean(evalRes.multiSupplierSuggestion?.canSuggest),
        },
        status: 'done',
        durationMs: Date.now() - cStart,
      });
      baseResult.executedSteps.push({
        stepNumber: stepNo,
        label: 'Menjalankan AI Compatibility Score (Material 30%, Warna 25%, Kondisi 20%, Kuantitas 25%)',
        toolName: 'evaluate_compatibility',
        status: 'done',
        detail:
          evalRes.totalEvaluated > 0
            ? `${evalRes.totalEvaluated} material dinilai secara deterministik. Skor tertinggi: ${evalRes.matches[0].compatibilityScore}%.`
            : '0 listing aktif ditemukan di database PostgreSQL.',
        durationMs: Date.now() - cStart,
      });

      if (evalRes.totalEvaluated === 0) {
        compatAppend = `\n\n**AI Compatibility Score (Data Asli Database):**\nSaat ini belum ada material aktif untuk dibandingkan dengan kebutuhan ${parsedCompat.requirement.requiredQuantity} meter ${parsedCompat.requirement.materialType} (${parsedCompat.requirement.colorQuery || parsedCompat.requirement.preferredColor}, kondisi ${parsedCompat.requirement.condition}). Saya tidak membuat skor atau material fiktif.`;
      } else {
        const lines = compatMatchesOut.map(
          (m, idx) =>
            `${idx + 1}. **${m.materialName}** (${m.supplierName}) — **${m.compatibilityScore}% · ${m.tier.label}**\n   • Jenis: ${m.breakdown.materialType.score ?? 'Data belum tersedia'} | Warna: ${m.breakdown.color.score ?? 'Data belum tersedia'} | Kondisi: ${m.breakdown.condition.score ?? 'Data belum tersedia'} | Kuantitas: ${m.breakdown.quantity.score ?? 'Data belum tersedia'} (${m.availableQuantity} ${m.unit}${m.shortfallMeters ? `, kurang ${m.shortfallMeters} meter` : ''})`,
        );
        const multiNote = compatMultiOut?.canSuggest
          ? `\n• Saran Multi-Supplier (read-only): ${compatMultiOut.explanation}`
          : '';
        compatAppend = `\n\n**Hasil AI Compatibility Score (Deterministik Database):**\n${lines.join('\n')}${multiNote}`;
      }
    }
  } catch (err) {
    console.warn('Compatibility scoring in agent orchestrator skipped:', err);
  }

  const combinedBaseReply = [baseResult.reply, smartSummaryAppend, compatAppend]
    .filter(Boolean)
    .join('');

  // Optional natural phrasing polish via configured LLM (strictly grounded in combinedBaseReply)
  const natural = await generateNaturalAgentReply({
    userMessage: params.message,
    baseReply: combinedBaseReply,
    intent: baseResult.intent,
    itemNames: baseResult.items.map((x) => x.name).slice(0, 8),
    location: baseResult.state.location || 'semua',
  });

  // Record summary activity log
  await create_activity_log({
    userId: params.user.id,
    sessionId: baseResult.sessionId,
    stepOrder: baseResult.executedSteps.length + 1,
    toolName: 'create_activity_log',
    action: `Agen memproses niat "${baseResult.intent}"`,
    argsSummary: {
      location: baseResult.state.location ?? 'semua',
      keyword: baseResult.state.keyword ?? null,
      providerMode: providerStatus.mode,
    },
    resultSummary: {
      itemsFound: baseResult.items.length,
      alternativesFound: baseResult.alternatives.length,
      requiresApproval: Boolean(baseResult.pendingConfirmation),
      usedMatchTool,
      usedSmartSorting: Boolean(smartSummaryAppend),
    },
    status: baseResult.pendingConfirmation ? 'waiting_approval' : 'completed',
  });

  const plan = buildPlanFromResponse(
    baseResult.intent,
    baseResult.executedSteps,
    Boolean(baseResult.pendingConfirmation),
  );

  return {
    ...baseResult,
    reply: natural.reply,
    providerStatus,
    plan,
    toolCallCount: baseResult.executedSteps.length,
    approvalActionId,
    usedLlm: natural.usedLlm,
    compatibilityMatches: compatMatchesOut,
    multiSupplierSuggestion: compatMultiOut,
  };
}

export async function decideAgentApproval(params: {
  user: AppUser;
  actionId: string;
  confirmed: boolean;
  decisionNote?: string;
  fallbackAction?: AgentPendingConfirmation;
}): Promise<{
  ok: boolean;
  cancelled?: boolean;
  reply: string;
  executedSteps: AgentExecutedStep[];
  createdId?: number;
}> {
  const [stored] = await db
    .select()
    .from(approvalRequests)
    .where(
      and(eq(approvalRequests.actionId, params.actionId), eq(approvalRequests.userId, params.user.id)),
    )
    .limit(1);

  if (!stored && !params.fallbackAction) {
    return {
      ok: false,
      reply: 'Permintaan persetujuan tidak ditemukan atau sudah tidak berlaku.',
      executedSteps: [],
    };
  }

  if (stored && stored.status !== 'pending') {
    return {
      ok: false,
      reply: `Permintaan persetujuan ini sudah diproses sebelumnya (status: ${stored.status}).`,
      executedSteps: [],
    };
  }

  if (!params.confirmed) {
    if (stored) {
      await db
        .update(approvalRequests)
        .set({
          status: 'cancelled',
          decisionNote: (params.decisionNote || 'Dibatalkan oleh pengguna').slice(0, 400),
          decidedAt: new Date(),
        })
        .where(eq(approvalRequests.id, stored.id));
    }
    return {
      ok: true,
      cancelled: true,
      reply: 'Oke, tindakan dibatalkan. Tidak ada data yang diubah atau dikirim.',
      executedSteps: [],
    };
  }

  const start = Date.now();
  const payload = (stored?.payload as unknown as AgentPendingConfirmation & {
    availabilityStatus?: 'available' | 'unavailable';
    isDraft?: boolean;
  }) || params.fallbackAction!;

  let result: {
    ok: boolean;
    reply: string;
    executedSteps: AgentExecutedStep[];
    createdId?: number;
  };

  if (stored?.actionType === 'update_listing' && payload.materialId) {
    const upd = await update_listing_safe({
      user: params.user,
      materialId: payload.materialId,
      availabilityStatus: payload.availabilityStatus,
      isDraft: payload.isDraft,
      quantity: payload.quantity,
    });
    result = {
      ok: upd.ok,
      reply: upd.message,
      executedSteps: [
        {
          stepNumber: 1,
          label: 'Memperbarui listing setelah persetujuan pengguna',
          toolName: 'update_listing',
          status: upd.ok ? 'done' : 'warning',
          detail: upd.message,
          durationMs: Date.now() - start,
        },
      ],
      createdId: upd.updatedId,
    };
  } else {
    result = await executeApprovedAgentAction({
      user: params.user,
      sessionId: stored?.sessionId || 'approval-session',
      action: payload,
    });
  }

  if (stored) {
    await db
      .update(approvalRequests)
      .set({
        status: result.ok ? 'approved' : 'cancelled',
        decisionNote: (params.decisionNote || (result.ok ? 'Disetujui pengguna' : result.reply)).slice(0, 400),
        resultRecordId: result.createdId ?? null,
        decidedAt: new Date(),
      })
      .where(eq(approvalRequests.id, stored.id));
  }

  await recordAgentToolCall({
    userId: params.user.id,
    sessionId: stored?.sessionId || 'approval-session',
    stepNumber: 1,
    providerMode: getAgentProviderStatus().mode,
    toolName: stored?.actionType || payload.actionType,
    inputSummary: { actionId: params.actionId, approved: true },
    outputSummary: { ok: result.ok, createdId: result.createdId ?? null },
    status: result.ok ? 'done' : 'error',
    durationMs: Date.now() - start,
  });

  await writeAuditLog({
    actorId: params.user.id,
    action: `agent_approval_${result.ok ? 'approved' : 'failed'}`,
    targetType: 'approval_request',
    targetId: stored?.id ?? null,
    summary: `Keputusan persetujuan agen (${stored?.actionType || payload.actionType}): ${result.ok ? 'berhasil' : 'gagal'}.`,
  });

  return result;
}

export async function listUserAgentApprovals(userId: number) {
  return db
    .select()
    .from(approvalRequests)
    .where(eq(approvalRequests.userId, userId))
    .orderBy(desc(approvalRequests.createdAt))
    .limit(30);
}

export { clearAgentSessionState };
