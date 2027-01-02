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
const MAX_429_RETRIES = 2;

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

  const model = params.modelOverride?.trim() || cfg.model;
  const timeoutMs = params.timeoutMs ?? 25_000;
  const maxRetries =
    typeof params.maxRetries === 'number' && params.maxRetries >= 0
      ? params.maxRetries
      : MAX_429_RETRIES;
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

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (params.signal?.aborted) {
        throw new Error(
          `TIMEOUT: Batas total waktu agen tercapai sebelum menerima balasan AI.`,
        );
      }
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      if (params.signal) {
        params.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const timer = setTimeout(() => controller.abort(), timeoutMs);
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

        if (res.status === 429 && attempt < maxRetries && !params.signal?.aborted) {
          const retryAfterRaw = res.headers.get('retry-after');
          const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
          const waitMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(5_000, Math.round(retryAfterSec * 1000))
              : 1_200 * (attempt + 1);
          await res.text().catch(() => '');
          await sleep(waitMs);
          continue;
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          console.warn(`AI upstream error (${res.status}):`, errText.slice(0, 220));
          throw new Error(
            `Layanan analisis sedang mengalami kendala sementara (${res.status}). Silakan coba lagi sebentar.`,
          );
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
        if (params.signal?.aborted) {
          lastError = new Error(
            `TIMEOUT: Batas total waktu agen tercapai sebelum menerima balasan AI.`,
          );
          throw lastError;
        }
        if (rawErr.name === 'AbortError' || controller.signal.aborted) {
          lastError = new Error(
            `TIMEOUT: Layanan analisis melebihi batas waktu ${Math.round(timeoutMs / 1000)} detik.`,
          );
          throw lastError;
        }
        lastError = rawErr;
        if (attempt >= maxRetries || !lastError.message.includes('429')) {
          throw lastError;
        }
        await sleep(1_200 * (attempt + 1));
      } finally {
        clearTimeout(timer);
        if (params.signal) {
          params.signal.removeEventListener('abort', onExternalAbort);
        }
      }
    }

    throw lastError || new Error('Layanan SECOND LIFE AI sedang sibuk. Silakan coba lagi sebentar.');
  }, params.maxQueueWaitMs, params.signal);
}

function sanitizeLlmError(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
    .replace(/(sk-|AIza|key=)[A-Za-z0-9._\-]+/gi, '[REDACTED]')
    .trim();
  return cleaned ? cleaned.slice(0, 260) : null;
}

export function buildFallbackProviderStatus(
  reason: 'no_api_key' | 'llm_error',
  rawError?: string | null,
): AgentProviderStatus {
  if (reason === 'llm_error') {
    return {
      mode: 'rule-based-local',
      label: 'Mode Aturan Lokal (Fallback — LLM Gagal)',
      providerName: 'SECOND LIFE Rule Engine',
      modelName: null,
      isLlmActive: false,
      isVisionConfigured: false,
      fallbackReason: 'llm_error',
      fallbackError: sanitizeLlmError(rawError),
      disclaimer:
        'Panggilan ke LLM gagal atau sedang tidak tersedia, sehingga jawaban ini disusun oleh mode aturan lokal. Setiap perubahan data tetap menunggu persetujuanmu.',
    };
  }
  return {
    mode: 'rule-based-local',
    label: 'Mode Aturan Lokal (Tanpa API Key LLM)',
    providerName: 'SECOND LIFE Rule Engine',
    modelName: null,
    isLlmActive: false,
    isVisionConfigured: false,
    fallbackReason: 'no_api_key',
    fallbackError: null,
    disclaimer:
      'API key LLM belum dikonfigurasi pada server, sehingga jawaban ini disusun oleh mode aturan lokal (bukan tool calling LLM). Setiap perubahan data tetap menunggu persetujuanmu.',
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
        label: 'Mode LLM Tool Calling Aktif',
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
      label: 'Mode LLM Tool Calling Aktif',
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
    'Rapikan balasan menjadi Bahasa Indonesia yang natural, ramah, ringkas, dan tidak berlebihan. ' +
    'ATURAN KETAT: Jangan menambah barang, harga, stok, atau fakta baru di luar teks sumber. ' +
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
      if (result.content) return { reply: result.content, usedLlm: true };
    } else if (status.mode === 'openai-compatible') {
      const result = await callDeepSeekChat({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.3,
        timeoutMs: 20_000,
      });
      if (result.content) return { reply: result.content, usedLlm: true };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('429')) {
      console.warn('DeepSeek/LLM sedang sibuk (batas paralel paket gratis). Menggunakan balasan aturan lokal.');
    } else {
      console.warn('DeepSeek/LLM adapter fallback ke rule-based lokal:', msg);
    }
  }

  return { reply: input.baseReply, usedLlm: false };
}
