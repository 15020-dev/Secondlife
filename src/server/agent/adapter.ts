import { formatLocationLabel } from '../../shared/constants.ts';

export type AgentProviderMode = 'deepseek' | 'openai-compatible' | 'rule-based-local';
export type AgentFallbackReason = 'no_api_key' | 'llm_error' | null;

export interface AgentProviderStatus {
  mode: AgentProviderMode;
  label: string;
  providerName: string;
  modelName: string | null;
  isLlmActive: boolean;
  isVisionConfigured: boolean;
  fallbackReason?: AgentFallbackReason;
  fallbackError?: string | null;
  disclaimer: string;
}

export interface DeepSeekConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';
export const DEFAULT_ENRAI_MODEL = 'DeepSeek V4.1 Flash';

function resolveSafeModel(envModelRaw: string | undefined, baseUrl: string): string {
  const envModel = envModelRaw?.trim();
  const isEnrai = baseUrl.toLowerCase().includes('enrai.web.id');
  if (!envModel || envModel.toLowerCase() === 'deepseek-chat') {
    return isEnrai ? DEFAULT_ENRAI_MODEL : DEFAULT_DEEPSEEK_MODEL;
  }
  return envModel;
}

export function getDeepSeekConfig(): DeepSeekConfig | null {
  const apiKey = process.env['DEEPSEEK_API_KEY']?.trim();
  if (apiKey && apiKey !== 'MY_DEEPSEEK_API_KEY') {
    const rawBase = process.env['DEEPSEEK_BASE_URL']?.trim() || DEFAULT_DEEPSEEK_BASE_URL;
    const baseUrl = rawBase.replace(/\/+$/, '');
    const model = resolveSafeModel(process.env['DEEPSEEK_MODEL'], baseUrl);
    return { apiKey, baseUrl, model };
  }

  const llmKey = process.env['LLM_API_KEY']?.trim();
  const llmBase = process.env['LLM_BASE_URL']?.trim();
  if (llmKey && llmBase) {
    const baseUrl = llmBase.replace(/\/+$/, '');
    return {
      apiKey: llmKey,
      baseUrl,
      model: resolveSafeModel(process.env['LLM_MODEL'], baseUrl),
    };
  }
  return null;
}

export interface DeepSeekToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface DeepSeekChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: DeepSeekToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface DeepSeekChatResult {
  content: string;
  reasoningContent: string;
  toolCalls: DeepSeekToolCall[];
  model: string;
}

let deepSeekQueue: Promise<void> = Promise.resolve();
let lastDeepSeekFinishedAt = 0;
const MIN_GAP_MS = 300;
const DEFAULT_LLM_RETRIES = 1;
const MODEL_CACHE_TTL_MS = 30 * 60_000;
const discoveredModelCache = new Map<string, { model: string; expiresAt: number }>();

export type LlmFailureCategory = 'http' | 'timeout' | 'quota' | 'network' | 'unknown';

export interface LlmFailureRecord {
  category: LlmFailureCategory;
  httpStatus: number | null;
  reason: string;
  attempts: number;
  retried: boolean;
  at: string;
}

let lastLlmFailure: LlmFailureRecord | null = null;

export function getLastLlmFailure(): LlmFailureRecord | null {
  return lastLlmFailure ? { ...lastLlmFailure } : null;
}

function classifyLlmFailure(
  httpStatus: number | null,
  rawMessage: string,
): LlmFailureCategory {
  const lower = rawMessage.toLowerCase();
  if (
    httpStatus === 429 ||
    /insufficient_quota|quota|rate[_\s-]?limit|too many requests|credit|kuota|habis/i.test(lower)
  ) {
    return 'quota';
  }
  if (
    httpStatus === 408 ||
    httpStatus === 504 ||
    /timeout|aborterror|batas waktu|melebihi batas|timed out/i.test(lower)
  ) {
    return 'timeout';
  }
  if (httpStatus !== null) {
    return 'http';
  }
  if (/fetch failed|econnrefused|econnreset|enotfound|etimedout|network|socket/i.test(lower)) {
    return 'network';
  }
  return 'unknown';
}

function formatFailureSummary(record: LlmFailureRecord): string {
  const catLabel =
    record.category === 'quota'
      ? record.httpStatus !== null
        ? `Kuota/Rate limit HTTP ${record.httpStatus}`
        : 'Kuota/Rate limit'
      : record.category === 'timeout'
        ? record.httpStatus !== null
          ? `Timeout HTTP ${record.httpStatus}`
          : 'Timeout'
        : record.category === 'http'
          ? record.httpStatus !== null
            ? `Error HTTP ${record.httpStatus}`
            : 'Error HTTP'
          : record.category === 'network'
            ? 'Gangguan jaringan'
            : 'Kendala AI';
  return `${catLabel}: ${record.reason}`.slice(0, 260);
}

function recordLlmFailure(params: {
  httpStatus: number | null;
  rawMessage: string;
  attempts: number;
  activeApiKey?: string;
}): LlmFailureRecord {
  const cleanMsg =
    sanitizeLlmError(params.rawMessage, params.activeApiKey) || 'Penyebab tidak diketahui';
  const category = classifyLlmFailure(params.httpStatus, cleanMsg);
  const record: LlmFailureRecord = {
    category,
    httpStatus: params.httpStatus,
    reason: cleanMsg,
    attempts: Math.max(1, params.attempts),
    retried: params.attempts > 1,
    at: new Date().toISOString(),
  };
  lastLlmFailure = record;
  console.warn('[LLM_FALLBACK]', JSON.stringify(record));
  return record;
}

function getCachedModel(baseUrl: string): string | null {
  const entry = discoveredModelCache.get(baseUrl);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    discoveredModelCache.delete(baseUrl);
    return null;
  }
  return entry.model;
}

function pickBestChatModel(ids: string[], rejectedModel: string): string | null {
  const rejectedLower = rejectedModel.trim().toLowerCase();
  const excludedRe = /(embed|whisper|tts|audio|speech|image|flux|dall-e|moderation|rerank|bge|clip|ocr)/i;
  const candidates = ids
    .map((id) => id.trim())
    .filter((id) => id.length > 0 && id.toLowerCase() !== rejectedLower && !excludedRe.test(id));
  if (candidates.length === 0) return null;

  const score = (id: string): number => {
    const lower = id.toLowerCase();
    let s = 0;
    if (lower.includes('deepseek') && lower.includes('flash')) s += 100;
    else if (lower.includes('deepseek')) s += 80;
    else if (lower.includes('flash')) s += 60;
    else if (/(gpt-4o-mini|gpt-4\.1-mini|qwen|gemini)/i.test(lower)) s += 40;
    else if (/(mini|lite|turbo)/i.test(lower)) s += 20;
    if (/(reasoner|r1|thinking)/i.test(lower)) s -= 15;
    return s;
  };

  candidates.sort((a, b) => score(b) - score(a));
  return candidates[0] ?? null;
}

async function discoverAvailableModel(
  cfg: DeepSeekConfig,
  rejectedModel: string,
  externalSignal?: AbortSignal,
): Promise<string | null> {
  if (externalSignal?.aborted) return null;
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(`${cfg.baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      data?: Array<{ id?: unknown }>;
      models?: Array<{ id?: unknown; name?: unknown }>;
    };
    const rawIds: string[] = [];
    if (Array.isArray(payload.data)) {
      for (const item of payload.data) {
        if (typeof item?.id === 'string') rawIds.push(item.id);
      }
    }
    if (rawIds.length === 0 && Array.isArray(payload.models)) {
      for (const item of payload.models) {
        if (typeof item?.id === 'string') rawIds.push(item.id);
        else if (typeof item?.name === 'string') rawIds.push(item.name);
      }
    }
    const chosen = pickBestChatModel(rawIds, rejectedModel);
    if (chosen) {
      discoveredModelCache.set(cfg.baseUrl, {
        model: chosen,
        expiresAt: Date.now() + MODEL_CACHE_TTL_MS,
      });
    }
    return chosen;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSerialized<T>(
  fn: () => Promise<T>,
  maxQueueWaitMs?: number,
  externalSignal?: AbortSignal,
): Promise<T> {
  if (externalSignal?.aborted) {
    throw new Error('TIMEOUT: Batas total waktu agen tercapai sebelum permintaan dikirim ke LLM.');
  }
  const enqueuedAt = Date.now();
  const prev = deepSeekQueue;
  let release!: () => void;
  deepSeekQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  if (externalSignal?.aborted) {
    release();
    throw new Error('TIMEOUT: Batas total waktu agen tercapai saat menunggu antrean layanan AI.');
  }
  const waitedMs = Date.now() - enqueuedAt;
  if (typeof maxQueueWaitMs === 'number' && maxQueueWaitMs > 0 && waitedMs >= maxQueueWaitMs) {
    release();
    throw new Error(
      `TIMEOUT: Antrean layanan AI sedang padat (${waitedMs} ms). Menggunakan hasil aturan lokal.`,
    );
  }
  const elapsed = Date.now() - lastDeepSeekFinishedAt;
  if (lastDeepSeekFinishedAt > 0 && elapsed < MIN_GAP_MS) {
    await sleep(MIN_GAP_MS - elapsed);
  }
  if (externalSignal?.aborted) {
    release();
    throw new Error('TIMEOUT: Batas total waktu agen tercapai sebelum permintaan dikirim ke LLM.');
  }
  try {
    return await fn();
  } finally {
    lastDeepSeekFinishedAt = Date.now();
    release();
  }
}

export function extractJsonObject<T = Record<string, unknown>>(raw: string): T {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1)) as T;
    }
    throw new Error('Format JSON dari layanan AI tidak dapat dibaca.');
  }
}

export async function callDeepSeekChat(params: {
  messages: DeepSeekChatMessage[];
  tools?: Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }>;
  temperature?: number;
  responseFormatJson?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  maxQueueWaitMs?: number;
  modelOverride?: string;
  signal?: AbortSignal;
}): Promise<DeepSeekChatResult> {
  const cfg = getDeepSeekConfig();
  if (!cfg) {
    throw new Error(
      'API key LLM belum dikonfigurasi. Sistem menggunakan mode aturan lokal.',
    );
  }

  let model =
    params.modelOverride?.trim() || getCachedModel(cfg.baseUrl) || cfg.model;
  const timeoutMs = params.timeoutMs ?? 25_000;
  const maxRetries =
    typeof params.maxRetries === 'number' && params.maxRetries >= 0
      ? Math.min(1, params.maxRetries)
      : DEFAULT_LLM_RETRIES;
  const body: Record<string, unknown> = {
    model,
    messages: params.messages,
  };

  // deepseek-reasoner does not support custom temperature alongside reasoning
  if (!model.toLowerCase().includes('reasoner') && typeof params.temperature === 'number') {
    body['temperature'] = params.temperature;
  }
  if (typeof params.maxTokens === 'number' && params.maxTokens > 0) {
    body['max_tokens'] = Math.round(params.maxTokens);
  }
  if (params.tools && params.tools.length > 0) {
    body['tools'] = params.tools;
  }
  if (params.responseFormatJson) {
    body['response_format'] = { type: 'json_object' };
  }

  return runSerialized(async () => {
    let lastError: Error | null = null;
    let lastHttpStatus: number | null = null;
    let hasTriedModelFallback = false;
    let totalAttempts = 0;

    for (let attempt = 0; attempt <= maxRetries; ) {
      if (params.signal?.aborted) {
        const msg = 'TIMEOUT: Batas total waktu agen tercapai sebelum menerima balasan AI.';
        recordLlmFailure({
          httpStatus: null,
          rawMessage: msg,
          attempts: Math.max(1, totalAttempts),
          activeApiKey: cfg.apiKey,
        });
        throw new Error(msg);
      }
      totalAttempts += 1;
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      if (params.signal) {
        params.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let shouldCountRetry = false;
      try {
        const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cfg.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          lastHttpStatus = res.status;
          const errText = await res.text().catch(() => '');
          const cleanErr = sanitizeLlmError(errText, cfg.apiKey) || `HTTP ${res.status}`;

          if (
            res.status === 404 &&
            !hasTriedModelFallback &&
            /(model_not_found|tidak tersedia|model)/i.test(errText) &&
            !params.signal?.aborted
          ) {
            discoveredModelCache.delete(cfg.baseUrl);
            const fallbackModel = await discoverAvailableModel(cfg, model, params.signal);
            if (fallbackModel) {
              console.warn(
                '[LLM_MODEL_FALLBACK]',
                JSON.stringify({ from: model, to: fallbackModel, httpStatus: 404 }),
              );
              model = fallbackModel;
              body['model'] = fallbackModel;
              if (fallbackModel.toLowerCase().includes('reasoner')) {
                delete body['temperature'];
              } else if (typeof params.temperature === 'number') {
                body['temperature'] = params.temperature;
              }
              hasTriedModelFallback = true;
              continue;
            }
          }

          lastError = new Error(
            res.status === 429
              ? `Kuota atau batas permintaan AI tercapai (HTTP 429).`
              : `Layanan analisis mengalami kendala sementara (HTTP ${res.status}).`,
          );

          if (attempt < maxRetries && !params.signal?.aborted) {
            const retryAfterRaw = res.headers.get('retry-after');
            const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
            const waitMs =
              res.status === 429
                ? Number.isFinite(retryAfterSec) && retryAfterSec > 0
                  ? Math.min(3_500, Math.round(retryAfterSec * 1000))
                  : 1_000
                : 700;
            console.warn(
              '[LLM_RETRY]',
              JSON.stringify({
                category: classifyLlmFailure(res.status, cleanErr),
                httpStatus: res.status,
                attempt: attempt + 1,
                reason: cleanErr,
              }),
            );
            shouldCountRetry = true;
            await sleep(waitMs);
            continue;
          }

          const failure = recordLlmFailure({
            httpStatus: res.status,
            rawMessage: cleanErr,
            attempts: totalAttempts,
            activeApiKey: cfg.apiKey,
          });
          throw new Error(formatFailureSummary(failure));
        }

        const data = (await res.json()) as {
          model?: string;
          choices?: Array<{
            message?: {
              content?: string | null;
              reasoning_content?: string | null;
              tool_calls?: DeepSeekToolCall[];
            };
          }>;
        };

        const msg = data.choices?.[0]?.message;
        return {
          content: (msg?.content ?? '').trim(),
          reasoningContent: (msg?.reasoning_content ?? '').trim(),
          toolCalls: Array.isArray(msg?.tool_calls) ? msg!.tool_calls! : [],
          model: data.model || model,
        };
      } catch (err) {
        const rawErr = err instanceof Error ? err : new Error(String(err));
        const isAlreadyRecorded =
          rawErr.message.startsWith('Kuota/Rate limit') ||
          rawErr.message.startsWith('Timeout:') ||
          rawErr.message.startsWith('Error HTTP') ||
          rawErr.message.startsWith('Gangguan jaringan') ||
          rawErr.message.startsWith('Kendala AI:');

        if (isAlreadyRecorded) {
          throw rawErr;
        }

        if (params.signal?.aborted) {
          const failure = recordLlmFailure({
            httpStatus: null,
            rawMessage: 'Batas total waktu agen tercapai sebelum menerima balasan AI.',
            attempts: totalAttempts,
            activeApiKey: cfg.apiKey,
          });
          throw new Error(`TIMEOUT: ${formatFailureSummary(failure)}`);
        }

        const isTimeout = rawErr.name === 'AbortError' || controller.signal.aborted;
        const cleanErr = isTimeout
          ? timeoutMs < 1000
            ? `Timeout melebihi ${timeoutMs} ms.`
            : `Timeout melebihi ${Math.round(timeoutMs / 1000)} detik.`
          : sanitizeLlmError(rawErr.message, cfg.apiKey) || 'Kendala jaringan saat menghubungi layanan AI.';
        const errStatus = isTimeout ? null : lastHttpStatus;
        lastError = new Error(cleanErr);

        if (attempt < maxRetries && !params.signal?.aborted) {
          console.warn(
            '[LLM_RETRY]',
            JSON.stringify({
              category: classifyLlmFailure(errStatus, cleanErr),
              httpStatus: errStatus,
              attempt: attempt + 1,
              reason: cleanErr,
            }),
          );
          shouldCountRetry = true;
          await sleep(700);
          continue;
        }

        const failure = recordLlmFailure({
          httpStatus: errStatus,
          rawMessage: cleanErr,
          attempts: totalAttempts,
          activeApiKey: cfg.apiKey,
        });
        throw new Error(formatFailureSummary(failure));
      } finally {
        clearTimeout(timer);
        if (params.signal) {
          params.signal.removeEventListener('abort', onExternalAbort);
        }
        if (shouldCountRetry) {
          attempt += 1;
        } else {
          lastHttpStatus = null;
        }
      }
    }

    const fallbackFailure = recordLlmFailure({
      httpStatus: lastHttpStatus,
      rawMessage: lastError?.message || 'Layanan AI sedang sibuk.',
      attempts: Math.max(1, totalAttempts),
      activeApiKey: cfg.apiKey,
    });
    throw new Error(formatFailureSummary(fallbackFailure));
  }, params.maxQueueWaitMs, params.signal);
}

function sanitizeLlmError(raw?: string | null, activeApiKey?: string): string | null {
  if (!raw) return null;
  let cleaned = raw;
  if (activeApiKey && activeApiKey.length >= 6) {
    cleaned = cleaned.split(activeApiKey).join('[REDACTED]');
  }
  cleaned = cleaned
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/(sk-|bwr_live_|bwr_test_|AIza|key=)[A-Za-z0-9._\-]+/gi, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 260) : null;
}

/**
 * Strip Markdown syntax, tables, bullet markers, and Unicode emojis,
 * then limit output to at most maxSentences short plain-text sentences.
 */
export function formatPlainAgentReply(raw: string, maxSentences = 4): string {
  if (!raw) return '';
  let text = raw
    // Remove fenced code blocks
    .replace(/```[\s\S]*?```/g, ' ')
    // Remove markdown tables (rows containing | ... |)
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    // Remove inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Remove markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Remove heading markers
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Remove bold/italic markers
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/[*_~`#]+/g, '')
    // Remove bullet / numbered list prefixes
    .replace(/^\s*(?:[-•·▪▸–—]|\d+[.)])\s+/gm, '')
    // Remove Unicode emojis & pictographs & variation selectors
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, '')
    // Replace newlines with spaces and normalize whitespace
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!text) return '';

  // Split into sentences while preserving abbreviations like Rp., No., Jl., dst.
  const protectedText = text.replace(/\b(Rp|No|Jl|dkk|dsb|dll|s\.d)\./gi, '$1__DOT__');
  const rawSentences = protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter(Boolean);

  if (rawSentences.length <= maxSentences) {
    return rawSentences.join(' ').trim();
  }
  return rawSentences.slice(0, maxSentences).join(' ').trim();
}

export function isTextApprovalAttempt(message: string): boolean {
  const normalized = message
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:"'()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || normalized.length > 40) return false;
  return /^(setuju|setujui|ya|iya|ok|oke|okay|acc|approve|approved|lanjut|lanjutkan|gas|eksekusi|kirim|simpan|konfirmasi|ya setuju|oke setuju|ok setuju|saya setuju|aku setuju|ya kirim|ya simpan|lanjut aja|ya lanjut|tolak|batal|tidak setuju|cancel)$/.test(
    normalized,
  );
}

export function buildFallbackProviderStatus(
  reason: 'no_api_key' | 'llm_error',
  rawError?: string | null,
): AgentProviderStatus {
  if (reason === 'llm_error') {
    const resolvedError =
      sanitizeLlmError(rawError) ||
      (lastLlmFailure ? formatFailureSummary(lastLlmFailure) : null);
    return {
      mode: 'rule-based-local',
      label: 'Mode cadangan',
      providerName: 'SECOND LIFE Rule Engine',
      modelName: null,
      isLlmActive: false,
      isVisionConfigured: false,
      fallbackReason: 'llm_error',
      fallbackError: resolvedError,
      disclaimer:
        'Panggilan ke LLM gagal atau sedang tidak tersedia, sehingga jawaban ini disusun oleh mode cadangan. Setiap perubahan data tetap menunggu persetujuanmu.',
    };
  }
  return {
    mode: 'rule-based-local',
    label: 'Mode cadangan',
    providerName: 'SECOND LIFE Rule Engine',
    modelName: null,
    isLlmActive: false,
    isVisionConfigured: false,
    fallbackReason: 'no_api_key',
    fallbackError: null,
    disclaimer:
      'Layanan AI belum aktif pada server, sehingga jawaban ini disusun oleh mode cadangan. Setiap perubahan data tetap menunggu persetujuanmu.',
  };
}

export function getAgentProviderStatus(): AgentProviderStatus {
  const cfg = getDeepSeekConfig();
  if (cfg) {
    const isExplicitDeepSeekKey = Boolean(
      process.env['DEEPSEEK_API_KEY']?.trim() &&
        process.env['DEEPSEEK_API_KEY']?.trim() !== 'MY_DEEPSEEK_API_KEY',
    );
    const isDeepSeek =
      isExplicitDeepSeekKey ||
      cfg.model.toLowerCase().includes('deepseek') ||
      cfg.baseUrl.toLowerCase().includes('deepseek');

    if (isDeepSeek) {
      return {
        mode: 'deepseek',
        label: 'AI Agent',
        providerName: 'SECOND LIFE AI',
        modelName: null,
        isLlmActive: true,
        isVisionConfigured: false,
        fallbackReason: null,
        disclaimer:
          'Agen menggunakan tool calling LLM untuk memilih alat dan menyusun rencana berdasarkan data nyata. Setiap perubahan data penting tetap menunggu persetujuanmu.',
      };
    }

    return {
      mode: 'openai-compatible',
      label: 'AI Agent',
      providerName: 'SECOND LIFE AI',
      modelName: null,
      isLlmActive: true,
      isVisionConfigured: false,
      fallbackReason: null,
      disclaimer:
        'Agen menggunakan tool calling LLM untuk memilih alat dan menyusun rencana berdasarkan data nyata. Setiap perubahan data penting tetap menunggu persetujuanmu.',
    };
  }

  return buildFallbackProviderStatus('no_api_key');
}

export async function generateNaturalAgentReply(input: {
  userMessage: string;
  baseReply: string;
  intent: string;
  itemNames: string[];
  location: string;
}): Promise<{ reply: string; usedLlm: boolean }> {
  const status = getAgentProviderStatus();
  if (!status.isLlmActive) {
    return { reply: input.baseReply, usedLlm: false };
  }

  const systemPrompt =
    'Kamu adalah SECOND LIFE AI, asisten platform sirkular dengan fokus MVP sisa kain di Kota Samarinda yang dibangun di atas referensi wilayah 38 provinsi Indonesia (siap diperluas). ' +
    'Rapikan balasan menjadi Bahasa Indonesia santai dan sopan, maksimal 4 kalimat pendek. ' +
    'ATURAN KETAT: Jangan gunakan Markdown (tanpa #, **, daftar bullet, atau tabel) dan jangan gunakan emoji. ' +
    'Jangan menambah barang, harga, stok, atau fakta baru di luar teks sumber. ' +
    'Rincian stok ditampilkan lewat kartu produk, bukan ditulis panjang di teks. ' +
    'Jangan mengklaim seluruh wilayah Indonesia sudah aktif digunakan. ' +
    'Jangan pernah menyebutkan nama model AI, provider, atau API eksternal apa pun. ' +
    'Pertahankan angka, lokasi, jarak garis lurus, dan nama barang persis seperti sumber.';

  const userPrompt = [
    `Pesan pengguna: "${input.userMessage}"`,
    `Niat terdeteksi: ${input.intent}`,
    `Lokasi: ${formatLocationLabel(input.location)}`,
    `Barang ditemukan: ${input.itemNames.join(', ') || 'tidak ada'}`,
    `Teks sumber fakta (WAJIB dipatuhi):`,
    input.baseReply,
  ].join('\n');

  try {
    if (status.mode === 'deepseek') {
      const result = await callDeepSeekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.3,
        timeoutMs: 20_000,
      });
      if (result.content) return { reply: formatPlainAgentReply(result.content, 4), usedLlm: true };
    } else if (status.mode === 'openai-compatible') {
      const result = await callDeepSeekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.3,
        timeoutMs: 20_000,
      });
      if (result.content) return { reply: formatPlainAgentReply(result.content, 4), usedLlm: true };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429')) {
      console.warn('DeepSeek/LLM sedang sibuk (batas paralel paket gratis). Menggunakan balasan aturan lokal.');
    } else {
      console.warn('DeepSeek/LLM adapter fallback ke rule-based lokal:', msg);
    }
  }

  return { reply: formatPlainAgentReply(input.baseReply, 4), usedLlm: false };
}
