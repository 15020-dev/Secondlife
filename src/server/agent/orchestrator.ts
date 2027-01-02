import crypto from 'node:crypto';
import { and, desc, eq, inArray, ne, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { approvalRequests, materialRequests, materials, serviceLocations, users } from '../../db/schema.ts';
import type { AppUser } from '../../middleware/auth.ts';
import { getRegionDirectoryCache, parseIndonesianLocationsFromText } from '../locationService.ts';
import { formatLocationLabel, normalizeLocation } from '../../shared/constants.ts';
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
  buildFallbackProviderStatus,
  formatPlainAgentReply,
  getAgentProviderStatus,
  getDeepSeekConfig,
  getLastLlmFailure,
  isTextApprovalAttempt,
  type AgentProviderStatus,
} from './adapter.ts';
import {
  executeApprovedRescueProposal,
  isSimpleGreeting,
  runRescueAgentLoop,
  type AgentStreamEvent,
} from '../agentTools.ts';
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
  createdProposalId?: number;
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

export const AGENT_TOTAL_TIMEOUT_MS = 75_000;

export class AgentTimeoutError extends Error {
  constructor(
    message = 'Agen melewati batas waktu total 75 detik sebelum selesai memproses permintaan. Silakan coba lagi atau persingkat pesanmu.',
  ) {
    super(message);
    this.name = 'AgentTimeoutError';
  }
}

export async function runOrchestratedAgent(params: {
  user: AppUser;
  message: string;
  sessionId?: string;
  clientState?: Partial<AgentConversationState> | null;
  requestId?: number;
  onEvent?: (event: AgentStreamEvent) => void;
}): Promise<OrchestratedAgentResponse> {
  const emit = params.onEvent ?? (() => undefined);
  const initialStatus = getAgentProviderStatus();
  const deadlineAt = Date.now() + AGENT_TOTAL_TIMEOUT_MS;
  const abortController = new AbortController();
  const totalTimer = setTimeout(() => abortController.abort(), AGENT_TOTAL_TIMEOUT_MS);

  let fallbackReason: 'no_api_key' | 'llm_error' = 'no_api_key';
  let fallbackError: string | null = null;

  try {
    // 1. Jalur Utama: LLM Tool Calling via runRescueAgentLoop
    if (getDeepSeekConfig() && initialStatus.isLlmActive) {
      try {
        emit({
          type: 'provider_status',
          data: { ...initialStatus },
        });

        const loopResult = await runRescueAgentLoop({
          user: params.user,
          isDemo: Boolean(params.user.isDemo),
          goal: params.message,
          sessionId: params.sessionId,
          providerMode: initialStatus.mode,
          requestId: params.requestId,
          deadlineAt,
          signal: abortController.signal,
          emit,
        });

        const userLocNorm = normalizeLocation(params.user.regencyId || params.user.location || '');
        const userLocLabel = formatLocationLabel(params.user.regencyId || params.user.location || 'indonesia');
        let finalLlmReply = formatPlainAgentReply(loopResult.finalText, 4);
        if (
          loopResult.items.length > 0 &&
          userLocNorm &&
          userLocNorm !== 'indonesia' &&
          userLocNorm !== 'semua'
        ) {
          const diffLabels = Array.from(
            new Set(
              loopResult.items
                .filter((it) => {
                  const norm = normalizeLocation(it.location || '');
                  return Boolean(norm && norm !== userLocNorm);
                })
                .map((it) => it.locationLabel || formatLocationLabel(it.location)),
            ),
          );
          if (diffLabels.length > 0) {
            const lowerReply = finalLlmReply.toLowerCase();
            const mentionsDiff = diffLabels.some((lbl) =>
              lowerReply.includes(lbl.split(',')[0].trim().toLowerCase()),
            ) || lowerReply.includes('beda lokasi') || lowerReply.includes('berbeda');
            if (!mentionsDiff) {
              const locSentence = `Lokasi stok di ${diffLabels[0]} berbeda dengan lokasimu di ${userLocLabel}.`;
              const trimmedBase = formatPlainAgentReply(finalLlmReply, 3);
              finalLlmReply = formatPlainAgentReply(`${trimmedBase} ${locSentence}`, 4);
            }
          }
        }

        const hasApproval = Boolean(loopResult.pendingConfirmation || loopResult.createdProposalId);
        const intent: AgentChatResponse['intent'] = loopResult.pendingConfirmation
          ? 'create_request'
          : loopResult.createdProposalId
            ? 'create_request'
            : 'search_item';
        const plan = buildPlanFromResponse(intent, loopResult.executedSteps, hasApproval);

        emit({ type: 'plan', data: { plan } });
        emit({
          type: 'message',
          data: {
            text: finalLlmReply,
            createdProposalId: loopResult.createdProposalId,
            pendingConfirmation: loopResult.pendingConfirmation,
            providerStatus: initialStatus,
            usedLlm: true,
          },
        });
        emit({
          type: 'done',
          data: {
            sessionId: loopResult.sessionId,
            createdProposalId: loopResult.createdProposalId,
            approvalActionId: loopResult.pendingConfirmation?.actionId ?? null,
            mode: initialStatus.mode,
            usedLlm: true,
          },
        });

        return {
          sessionId: loopResult.sessionId,
          intent,
          reply: finalLlmReply,
          state: {
            sessionId: loopResult.sessionId,
            ...(params.clientState ?? {}),
            pendingConfirmation: loopResult.pendingConfirmation,
          },
          executedSteps: loopResult.executedSteps,
          items: loopResult.items,
          alternatives: [],
          recommendations: [],
          requestStatuses: [],
          pendingConfirmation: loopResult.pendingConfirmation,
          followUpSuggestions: [],
          providerStatus: initialStatus,
          plan,
          toolCallCount: loopResult.executedSteps.length,
          approvalActionId: loopResult.pendingConfirmation?.actionId ?? null,
          usedLlm: true,
          createdProposalId: loopResult.createdProposalId,
        };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (
          abortController.signal.aborted ||
          Date.now() >= deadlineAt - 2_500 ||
          /Batas total waktu agen/i.test(errMsg)
        ) {
          throw new AgentTimeoutError();
        }
        fallbackReason = 'llm_error';
        const lastFail = getLastLlmFailure();
        fallbackError = lastFail
          ? `${lastFail.category}${lastFail.httpStatus ? ` HTTP ${lastFail.httpStatus}` : ''}: ${lastFail.reason}`
          : errMsg;
        console.warn(
          '[AGENT_FALLBACK]',
          JSON.stringify({
            mode: 'fallback',
            category: lastFail?.category || 'unknown',
            httpStatus: lastFail?.httpStatus ?? null,
            retried: lastFail?.retried ?? false,
            reason: (lastFail?.reason || errMsg).slice(0, 220),
          }),
        );
      }
    }

    if (abortController.signal.aborted || Date.now() >= deadlineAt - 2_000) {
      throw new AgentTimeoutError();
    }

    // 2. Fallback Terbuka: Mode Aturan Lokal (tanpa API key atau saat LLM gagal)
    const providerStatus = buildFallbackProviderStatus(fallbackReason, fallbackError);
    emit({
      type: 'provider_status',
      data: { ...providerStatus },
    });

    const baseResult = await runRuleBasedAgent(params);
    const loggedSteps = new Set<AgentExecutedStep>();

    // Untuk sapaan sederhana, jangan menjalankan lookup DB/regional/kompatibilitas yang tidak perlu
    if (!params.requestId && isSimpleGreeting(params.message)) {
      const plan = buildPlanFromResponse(baseResult.intent, baseResult.executedSteps, false);
      emit({ type: 'plan', data: { plan } });
      emit({
        type: 'message',
        data: {
          text: baseResult.reply,
          pendingConfirmation: null,
          providerStatus,
          usedLlm: false,
        },
      });
      emit({
        type: 'done',
        data: {
          sessionId: baseResult.sessionId,
          approvalActionId: null,
          mode: providerStatus.mode,
          fallbackReason,
          usedLlm: false,
        },
      });
      return {
        ...baseResult,
        notice: providerStatus.disclaimer,
        providerStatus,
        plan,
        toolCallCount: baseResult.executedSteps.length,
        approvalActionId: null,
        usedLlm: false,
        compatibilityMatches: [],
        multiSupplierSuggestion: null,
      };
    }

    let usedMatchTool = false;
    if (
      ['search_item', 'search_items', 'check_availability', 'create_request'].includes(baseResult.intent) &&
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
      const stepNum = baseResult.executedSteps.length + 1;
      const stepObj: AgentExecutedStep = {
        stepNumber: stepNum,
        label: 'Menghitung skor kecocokan material dari basis data',
        toolName: 'match_materials',
        status: 'done',
        detail: `${matchRes.compatibleResults.length + matchRes.rejectedResults.length} listing dievaluasi secara deterministik (${matchRes.compatibleResults.length} cocok).`,
        durationMs: Date.now() - start,
      };
      await recordAgentToolCall({
        userId: params.user.id,
        sessionId: baseResult.sessionId,
        stepNumber: stepNum,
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
        durationMs: stepObj.durationMs,
      });
      baseResult.executedSteps.push(stepObj);
      loggedSteps.add(stepObj);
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
          const name = rObj?.name || formatLocationLabel(rid);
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
          const name = pObj?.name || formatLocationLabel(pid);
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
          .map((m) => `${m.name} (${m.quantity} ${m.unit}, ${regMap.get(m.regencyId || '')?.name || formatLocationLabel(m.regencyId || m.location)})`)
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
      const locStep: AgentExecutedStep = {
        stepNumber: stepNo,
        label: `Memeriksa data wilayah ${idIntent.matchedLabels.join(', ')}`,
        toolName: 'filter_by_location',
        status: 'done',
        detail: `${kwMats.length} material, ${matchedReqs.length} kebutuhan terbuka, ${matchedSvcs.length} fasilitas terverifikasi.`,
        durationMs: Date.now() - regStart,
      };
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
        durationMs: locStep.durationMs,
      });
      baseResult.executedSteps.push(locStep);
      loggedSteps.add(locStep);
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
        const smartStep: AgentExecutedStep = {
          stepNumber: nextNum,
          label: st.label,
          toolName: st.toolName,
          status: st.status === 'warning' ? 'warning' : 'done',
          detail: st.detail,
          durationMs: st.durationMs,
        };
        baseResult.executedSteps.push(smartStep);
        loggedSteps.add(smartStep);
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
          ? `\n• Kebutuhan cocok di database: ${matchRes.compatibleNeeds.length} permintaan (${formatLocationLabel(smartResult.location)}). Tidak dialokasikan otomatis tanpa persetujuanmu.`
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

  // Persist only steps that have NOT already been logged to agent_tool_calls (no duplicates)
  await Promise.all(
    baseResult.executedSteps
      .filter((s) => s.toolName && !loggedSteps.has(s))
      .map((step) => {
        loggedSteps.add(step);
        return recordAgentToolCall({
          userId: params.user.id,
          sessionId: baseResult.sessionId,
          stepNumber: step.stepNumber,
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
        });
      }),
  );

  // Persist pending human-in-the-loop approval request in DB
  let approvalActionId: string | null = null;
  if (baseResult.pendingConfirmation) {
    const pending = baseResult.pendingConfirmation;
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
      approvalActionId = pending.actionId;
    } catch (err) {
      console.error('Gagal menyimpan permintaan persetujuan agen:', err);
      baseResult.pendingConfirmation = null;
      baseResult.reply += '\n\n(Catatan: Antrean persetujuan gagal disimpan ke database, jadi belum ada tombol persetujuan aktif.)';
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
            ne(materials.availabilityStatus, 'archived'),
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
      const compatStep: AgentExecutedStep = {
        stepNumber: stepNo,
        label: 'Menjalankan AI Compatibility Score (Material 30%, Warna 25%, Kondisi 20%, Kuantitas 25%)',
        toolName: 'evaluate_compatibility',
        status: 'done',
        detail:
          evalRes.totalEvaluated > 0
            ? `${evalRes.totalEvaluated} material dinilai secara deterministik. Skor tertinggi: ${evalRes.matches[0].compatibilityScore}%.`
            : '0 listing aktif ditemukan di database PostgreSQL.',
        durationMs: Date.now() - cStart,
      };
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
        durationMs: compatStep.durationMs,
      });
      baseResult.executedSteps.push(compatStep);
      loggedSteps.add(compatStep);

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
    .join(' ');

  // Guard jika fallback menerima kata persetujuan teks ("setuju", "ya", "ok")
  if (isTextApprovalAttempt(params.message)) {
    const [pendingRow] = await db
      .select({ actionId: approvalRequests.actionId })
      .from(approvalRequests)
      .where(and(eq(approvalRequests.userId, params.user.id), eq(approvalRequests.status, 'pending')))
      .orderBy(desc(approvalRequests.createdAt))
      .limit(1);
    if (pendingRow || params.clientState?.pendingConfirmation) {
      baseResult.reply =
        'Persetujuan lewat teks di chat tidak dijalankan demi keamanan data. Silakan tekan tombol Setuju, Ubah, atau Tolak langsung pada kartu usulan.';
      baseResult.pendingConfirmation = null;
    }
  }

  // Fallback juga wajib Bahasa Indonesia polos, maks 4 kalimat pendek, tanpa Markdown atau emoji
  const finalReply = formatPlainAgentReply(
    isTextApprovalAttempt(params.message) && baseResult.reply.includes('tombol Setuju')
      ? baseResult.reply
      : combinedBaseReply,
    4,
  );

  // Record summary activity log
  await create_activity_log({
    userId: params.user.id,
    sessionId: baseResult.sessionId,
    stepOrder: baseResult.executedSteps.length + 1,
    toolName: 'create_activity_log',
    action: `Agen (mode aturan lokal) memproses niat "${baseResult.intent}"`,
    argsSummary: {
      location: baseResult.state.location ?? 'semua',
      keyword: baseResult.state.keyword ?? null,
      providerMode: providerStatus.mode,
      fallbackReason,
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

  for (const step of baseResult.executedSteps) {
    emit({
      type: 'stage',
      data: { stage: step.label, tool: step.toolName || '' },
    });
    emit({
      type: 'tool_result',
      data: {
        stepOrder: step.stepNumber,
        toolName: step.toolName || 'rule_engine',
        status: step.status === 'warning' ? 'warning' : 'completed',
        detail: step.detail,
        durationMs: step.durationMs,
      },
    });
  }
  if (baseResult.pendingConfirmation) {
    emit({
      type: 'approval_required',
      data: { action: baseResult.pendingConfirmation },
    });
  }
  emit({ type: 'plan', data: { plan } });
  emit({
    type: 'message',
    data: {
      text: finalReply,
      pendingConfirmation: baseResult.pendingConfirmation,
      providerStatus,
      usedLlm: false,
    },
  });
  emit({
    type: 'done',
    data: {
      sessionId: baseResult.sessionId,
      approvalActionId,
      mode: providerStatus.mode,
      fallbackReason,
      usedLlm: false,
    },
  });

  const explicitNotice = baseResult.notice
    ? `${providerStatus.disclaimer} ${baseResult.notice}`
    : providerStatus.disclaimer;

    return {
      ...baseResult,
      reply: finalReply,
      notice: explicitNotice,
      providerStatus,
      plan,
      toolCallCount: baseResult.executedSteps.length,
      approvalActionId,
      usedLlm: false,
      compatibilityMatches: compatMatchesOut,
      multiSupplierSuggestion: compatMultiOut,
    };
  } finally {
    clearTimeout(totalTimer);
  }
}

export async function queuePendingApprovalAction(params: {
  user: AppUser;
  sessionId: string;
  action: Omit<AgentPendingConfirmation, 'actionId'>;
}): Promise<AgentPendingConfirmation> {
  const actionId = `${params.action.actionType === 'create_inquiry' ? 'inq' : 'req'}-${crypto.randomUUID()}`;
  const pending: AgentPendingConfirmation = {
    ...params.action,
    actionId,
  };

  await db.insert(approvalRequests).values({
    actionId,
    userId: params.user.id,
    sessionId: params.sessionId,
    actionType: pending.actionType,
    title: pending.title.slice(0, 200),
    summary: pending.summary.slice(0, 500),
    payload: pending as unknown as Record<string, unknown>,
    status: 'pending',
  });

  return pending;
}

export async function decideAgentApproval(params: {
  user: AppUser;
  actionId: string;
  confirmed: boolean;
  decisionNote?: string;
  overrides?: {
    quantity?: number;
    location?: AgentPendingConfirmation['location'];
    notes?: string;
  };
}): Promise<{
  ok: boolean;
  cancelled?: boolean;
  statusCode?: number;
  reply: string;
  executedSteps: AgentExecutedStep[];
  createdId?: number;
}> {
  if (!params.confirmed) {
    const [cancelledRow] = await db
      .update(approvalRequests)
      .set({
        status: 'cancelled',
        decisionNote: (params.decisionNote || 'Dibatalkan oleh pengguna').slice(0, 400),
        decidedAt: new Date(),
      })
      .where(
        and(
          eq(approvalRequests.actionId, params.actionId),
          eq(approvalRequests.userId, params.user.id),
          eq(approvalRequests.status, 'pending'),
        ),
      )
      .returning();

    if (!cancelledRow) {
      const [existing] = await db
        .select({ status: approvalRequests.status })
        .from(approvalRequests)
        .where(
          and(
            eq(approvalRequests.actionId, params.actionId),
            eq(approvalRequests.userId, params.user.id),
          ),
        )
        .limit(1);

      if (!existing) {
        return {
          ok: false,
          statusCode: 404,
          reply: 'Permintaan persetujuan tidak ditemukan atau sudah tidak berlaku.',
          executedSteps: [],
        };
      }
      return {
        ok: false,
        statusCode: 409,
        reply: `Permintaan persetujuan ini sudah diproses sebelumnya (status: ${existing.status}).`,
        executedSteps: [],
      };
    }

    return {
      ok: true,
      cancelled: true,
      reply: 'Ditolak. Tidak ada data yang diubah atau dikirim.',
      executedSteps: [],
    };
  }

  // Atomically claim the pending approval so concurrent requests cannot execute it twice
  const [claimed] = await db
    .update(approvalRequests)
    .set({
      status: 'processing',
      decisionNote: 'Sedang memproses tindakan yang disetujui...',
      decidedAt: new Date(),
    })
    .where(
      and(
        eq(approvalRequests.actionId, params.actionId),
        eq(approvalRequests.userId, params.user.id),
        eq(approvalRequests.status, 'pending'),
      ),
    )
    .returning();

  if (!claimed) {
    const [existing] = await db
      .select({ status: approvalRequests.status })
      .from(approvalRequests)
      .where(
        and(
          eq(approvalRequests.actionId, params.actionId),
          eq(approvalRequests.userId, params.user.id),
        ),
      )
      .limit(1);

    if (!existing) {
      return {
        ok: false,
        statusCode: 404,
        reply: 'Permintaan persetujuan tidak ditemukan atau sudah tidak berlaku.',
        executedSteps: [],
      };
    }
    return {
      ok: false,
      statusCode: 409,
      reply: `Permintaan persetujuan ini sudah diproses sebelumnya (status: ${existing.status}).`,
      executedSteps: [],
    };
  }

  const start = Date.now();
  const basePayload = claimed.payload as unknown as AgentPendingConfirmation & {
    availabilityStatus?: 'available' | 'unavailable' | 'matched' | 'pending_approval';
    isDraft?: boolean;
  };
  const payload = {
    ...basePayload,
    actionId: claimed.actionId,
    ...(claimed.actionType !== 'update_listing' && params.overrides?.quantity !== undefined
      ? { quantity: params.overrides.quantity }
      : {}),
    ...(claimed.actionType !== 'update_listing' && params.overrides?.location !== undefined
      ? { location: params.overrides.location }
      : {}),
    ...(claimed.actionType !== 'update_listing' && params.overrides?.notes !== undefined
      ? { notes: params.overrides.notes }
      : {}),
  };

  let result: {
    ok: boolean;
    reply: string;
    executedSteps: AgentExecutedStep[];
    createdId?: number;
  };

  try {
    if (claimed.actionType === 'update_listing' && payload.materialId) {
      const targetStatus = (payload.proposedStatus || payload.availabilityStatus) as
        | 'available'
        | 'unavailable'
        | 'matched'
        | 'pending_approval'
        | undefined;
      const upd = await update_listing_safe({
        user: params.user,
        materialId: payload.materialId,
        availabilityStatus: targetStatus,
        isDraft: payload.isDraft,
      });
      const updReply = upd.ok
        ? formatPlainAgentReply(
            `${upd.message} Langkah berikutnya, cek status terbaru listing kamu di menu Barang Saya.`,
            4,
          )
        : formatPlainAgentReply(upd.message, 4);
      result = {
        ok: upd.ok,
        reply: updReply,
        executedSteps: [
          {
            stepNumber: 1,
            label: 'Memperbarui status material setelah persetujuan pengguna',
            toolName: 'update_listing',
            status: upd.ok ? 'done' : 'warning',
            detail: updReply,
            durationMs: Date.now() - start,
          },
        ],
        createdId: upd.updatedId,
      };
    } else if (claimed.actionType === 'create_rescue_proposal') {
      result = await executeApprovedRescueProposal({
        user: params.user,
        sessionId: claimed.sessionId,
        action: payload,
      });
      result.reply = formatPlainAgentReply(result.reply, 4);
    } else {
      result = await executeApprovedAgentAction({
        user: params.user,
        sessionId: claimed.sessionId,
        action: payload,
      });
      result.reply = formatPlainAgentReply(result.reply, 4);
    }
  } catch (err) {
    // Roll back to pending so the user can safely retry after an unexpected execution error
    await db
      .update(approvalRequests)
      .set({
        status: 'pending',
        decisionNote: 'Eksekusi gagal; dikembalikan ke status menunggu persetujuan.',
        decidedAt: null,
      })
      .where(and(eq(approvalRequests.id, claimed.id), eq(approvalRequests.status, 'processing')));

    await recordAgentToolCall({
      userId: params.user.id,
      sessionId: claimed.sessionId,
      stepNumber: 1,
      providerMode: getAgentProviderStatus().mode,
      toolName: claimed.actionType,
      inputSummary: { actionId: params.actionId, approved: true },
      outputSummary: { ok: false, error: err instanceof Error ? err.message.slice(0, 200) : 'Execution error' },
      status: 'error',
      durationMs: Date.now() - start,
    });

    await writeAuditLog({
      actorId: params.user.id,
      action: 'agent_approval_failed',
      targetType: 'approval_request',
      targetId: claimed.id,
      summary: `Eksekusi persetujuan agen (${claimed.actionType}) gagal dan dikembalikan ke pending.`,
    });

    throw err;
  }

  if (!result.ok) {
    // Roll back to pending when execution returned a non-ok result so the request stays actionable
    await db
      .update(approvalRequests)
      .set({
        status: 'pending',
        decisionNote: (params.decisionNote || result.reply).slice(0, 400),
        decidedAt: null,
      })
      .where(and(eq(approvalRequests.id, claimed.id), eq(approvalRequests.status, 'processing')));
  } else {
    await db
      .update(approvalRequests)
      .set({
        status: 'approved',
        decisionNote: (params.decisionNote || 'Disetujui pengguna').slice(0, 400),
        resultRecordId: result.createdId ?? null,
        decidedAt: new Date(),
      })
      .where(and(eq(approvalRequests.id, claimed.id), eq(approvalRequests.status, 'processing')));
  }

  await recordAgentToolCall({
    userId: params.user.id,
    sessionId: claimed.sessionId,
    stepNumber: 1,
    providerMode: getAgentProviderStatus().mode,
    toolName: claimed.actionType,
    inputSummary: { actionId: params.actionId, approved: true },
    outputSummary: { ok: result.ok, createdId: result.createdId ?? null },
    status: result.ok ? 'done' : 'error',
    durationMs: Date.now() - start,
  });

  await writeAuditLog({
    actorId: params.user.id,
    action: `agent_approval_${result.ok ? 'approved' : 'failed'}`,
    targetType: 'approval_request',
    targetId: claimed.id,
    summary: `Keputusan persetujuan agen (${claimed.actionType}): ${result.ok ? 'berhasil' : 'gagal (dikembalikan ke pending)'}.`,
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
