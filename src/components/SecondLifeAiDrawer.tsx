import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  ExternalLink,
  Handshake,
  Leaf,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react';
import {
  confirmAgentAction,
  fetchPublic,
  sendAgentMessage,
  type AgentExecutedStep,
  type AgentItemResult,
  type AgentPendingConfirmation,
  type ApiUser,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import { ConfirmationCard, ProcessStepsDrawer } from './dashboard/RescueAgentView.tsx';
import {
  formatLocationLabel,
  formatPrice,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { ImageWithFallback } from './ImageWithFallback.tsx';
import type {
  CompatibilityMatchResult,
  MultiSupplierSuggestion,
} from '../shared/compatibilityEngine.ts';

interface PublicAgentItem {
  id: number;
  name: string;
  category: string;
  materialType: string;
  listingGroup: string;
  quantity: number;
  unit: string;
  condition: string;
  location: string;
  isFree: boolean;
  priceAmount: number | null;
  imageUrl: string | null;
  description: string;
  ownerName: string;
  availabilityStatus: string;
}

interface AgentActionLink {
  label: string;
  target: 'category' | 'map' | 'materials' | 'compatibility' | 'agent_full';
  group?: ListingGroup;
}

interface DrawerMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  detectedCategory?: 'TEXTILE' | 'ORGANIC' | 'SERVICE' | 'ALL';
  detectedLocation?: string;
  providerLabel?: string;
  usedLlm?: boolean;
  items?: Array<PublicAgentItem | AgentItemResult>;
  executedSteps?: AgentExecutedStep[];
  compatibilityMatches?: CompatibilityMatchResult[];
  multiSupplierSuggestion?: MultiSupplierSuggestion | null;
  pendingConfirmation?: AgentPendingConfirmation | null;
  confirmationStatus?: 'pending' | 'approved' | 'cancelled';
  actions?: AgentActionLink[];
  followUps?: string[];
  isError?: boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const PROCESSING_MESSAGES = [
  'Memahami kebutuhan Anda...',
  'Menganalisis informasi...',
  'Mencari kecocokan terbaik...',
  'Menyusun rekomendasi...',
  'Menyiapkan hasil analisis...',
];

const SUGGESTED_PROMPTS = [
  {
    text: 'Saya membutuhkan 5 meter kain katun berwarna biru dengan kondisi baik.',
    icon: Sparkles,
  },
  {
    text: 'Carikan produk tekstil lokal.',
    icon: Shirt,
  },
  {
    text: 'Temukan produk organik.',
    icon: Leaf,
  },
  {
    text: 'Rekomendasikan layanan penjahit terdekat.',
    icon: Handshake,
  },
];

interface SecondLifeAiDrawerProps {
  open: boolean;
  onClose: () => void;
  session: SessionConfig | null;
  user: ApiUser | null;
  activeLocation: SupportedLocation | 'semua';
  presetPrompt?: string | null;
  onConsumePreset?: () => void;
  onOpenDetailById: (
    itemId: number,
    fallbackItem?: PublicAgentItem | AgentItemResult,
  ) => void;
  onNavigateGroup: (group: ListingGroup) => void;
  onNavigateTab: (tab: string) => void;
  onOpenScan: () => void;
  onOpenFullWorkspace: () => void;
  catalogItems?: MaterialRecord[];
}

export function SecondLifeAiDrawer({
  open,
  onClose,
  session,
  user,
  activeLocation,
  presetPrompt,
  onConsumePreset,
  onOpenDetailById,
  onNavigateGroup,
  onNavigateTab,
  onOpenScan,
  onOpenFullWorkspace,
}: SecondLifeAiDrawerProps) {
  const [messages, setMessages] = useState<DrawerMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingMsgId, setConfirmingMsgId] = useState<string | null>(null);
  const [processingIdx, setProcessingIdx] = useState(0);
  const [agentSessionId, setAgentSessionId] = useState(
    () => `sl-quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  );
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported] = useState(() => Boolean(getSpeechCtor()));

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const sentPresetRef = useRef<string | null>(null);
  const requestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sending) {
      setProcessingIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setProcessingIdx((prev) => (prev + 1) % PROCESSING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [sending]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 180);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(focusTimer);
      recRef.current?.stop();
      requestAbortRef.current?.abort();
    };
  }, [open, onClose]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const content = (textOverride ?? input).trim();
      if (!content || sending) return;

      requestAbortRef.current?.abort();
      const controller = new AbortController();
      requestAbortRef.current = controller;

      const userMsg: DrawerMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: content,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      if (!textOverride) setInput('');
      setSending(true);

      try {
        if (session && user) {
          const res = await sendAgentMessage(
            session,
            {
              message: content,
              sessionId: agentSessionId,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          const categoryTag: DrawerMessage['detectedCategory'] =
            /(kain|textile|tekstil|tenun|katun|fashion)/i.test(content)
              ? 'TEXTILE'
              : /(organik|organic|pangan|sayur|kompos|food)/i.test(content)
                ? 'ORGANIC'
                : /(jasa|service|layanan|jahit|perbaikan|angkut)/i.test(content)
                  ? 'SERVICE'
                  : 'ALL';
          const assistantMsg: DrawerMessage = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: res.reply,
            timestamp: new Date().toISOString(),
            detectedCategory: categoryTag,
            detectedLocation:
              activeLocation === 'semua'
                ? 'Seluruh Indonesia'
                : formatLocationLabel(activeLocation),
            providerLabel: res.usedLlm ? 'AI Agent' : 'Mode cadangan',
            usedLlm: res.usedLlm,
            items: res.items ?? [],
            executedSteps: Array.isArray(res.executedSteps) ? res.executedSteps : [],
            compatibilityMatches: res.compatibilityMatches ?? [],
            multiSupplierSuggestion: res.multiSupplierSuggestion ?? null,
            pendingConfirmation: res.pendingConfirmation ?? null,
            confirmationStatus: res.pendingConfirmation ? 'pending' : undefined,
            actions: res.pendingConfirmation
              ? [{ label: 'Buka Ruang Kerja Agen', target: 'agent_full' }]
              : [
                  ...(res.compatibilityMatches && res.compatibilityMatches.length > 0
                    ? [{ label: 'Buka Find Your Material Match', target: 'compatibility' as const }]
                    : []),
                  { label: 'Jelajahi Textile', target: 'category', group: 'ITEMS' },
                  { label: 'Jelajahi Organic', target: 'category', group: 'FOOD' },
                  { label: 'Jelajahi Service', target: 'category', group: 'SERVICE' },
                ],
            followUps: res.followUpSuggestions?.slice(0, 2) ?? [],
          };
          setMessages((prev) => [...prev, assistantMsg]);
        } else {
          const res = await fetchPublic('/api/public/agent/chat', {
            method: 'POST',
            signal: controller.signal,
            body: JSON.stringify({
              message: content,
              location: activeLocation,
            }),
          });
          const data = await res.json();
          if (controller.signal.aborted) return;
          if (!res.ok) {
            throw new Error(
              data?.error || 'Asisten sedang tidak tersedia sementara waktu.',
            );
          }
          const assistantMsg: DrawerMessage = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.reply,
            timestamp: new Date().toISOString(),
            detectedCategory: data.detectedCategory,
            detectedLocation: data.detectedLocation,
            providerLabel: data.usedLlm ? 'AI Agent' : 'Mode cadangan',
            usedLlm: Boolean(data.usedLlm),
            items: Array.isArray(data.items) ? data.items : [],
            executedSteps: Array.isArray(data.executedSteps) ? data.executedSteps : [],
            compatibilityMatches: Array.isArray(data.compatibilityMatches)
              ? data.compatibilityMatches
              : [],
            multiSupplierSuggestion: data.multiSupplierSuggestion ?? null,
            actions: Array.isArray(data.actions) ? data.actions : [],
            followUps: Array.isArray(data.followUpSuggestions)
              ? data.followUpSuggestions
              : [],
          };
          setMessages((prev) => [...prev, assistantMsg]);
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        const errText =
          err instanceof Error
            ? err.message
            : 'Belum dapat terhubung ke Second Life AI saat ini. Silakan coba lagi sebentar ya.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: errText,
            timestamp: new Date().toISOString(),
            isError: true,
          },
        ]);
      } finally {
        if (!controller.signal.aborted) {
          setSending(false);
        }
      }
    },
    [activeLocation, agentSessionId, input, sending, session, user],
  );

  useEffect(() => {
    if (!open || !presetPrompt?.trim()) return;
    if (sentPresetRef.current === presetPrompt) return;
    sentPresetRef.current = presetPrompt;
    sendMessage(presetPrompt);
    onConsumePreset?.();
  }, [open, presetPrompt, onConsumePreset, sendMessage]);

  const handleDrawerConfirmDecision = useCallback(
    async (msgId: string, action: AgentPendingConfirmation, confirmed: boolean) => {
      if (!session || confirmingMsgId) return;
      setConfirmingMsgId(msgId);
      try {
        const res = await confirmAgentAction(session, {
          sessionId: agentSessionId,
          confirmed,
          actionId: action.actionId,
          overrides: {
            quantity: action.quantity,
            location: action.location,
            notes: action.notes,
          },
        });
        const wasApproved = confirmed && res.ok && !res.cancelled;
        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  confirmationStatus: wasApproved
                    ? ('approved' as const)
                    : ('cancelled' as const),
                }
              : m,
          ),
          {
            id: `a-dec-${Date.now()}`,
            role: 'assistant',
            text: res.reply,
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-dec-${Date.now()}`,
            role: 'assistant',
            text:
              err instanceof Error
                ? err.message
                : 'Belum bisa memproses keputusan persetujuan saat ini.',
            timestamp: new Date().toISOString(),
            isError: true,
          },
        ]);
      } finally {
        setConfirmingMsgId(null);
      }
    },
    [agentSessionId, confirmingMsgId, session],
  );

  const handleReset = () => {
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setSending(false);
    setConfirmingMsgId(null);
    setMessages([]);
    setInput('');
    sentPresetRef.current = null;
    setAgentSessionId(
      `sl-quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
  };

  const handleVoiceToggle = () => {
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    if (isListening) {
      recRef.current?.stop();
      setIsListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'id-ID';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput(transcript);
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleAction = (action: AgentActionLink) => {
    onClose();
    if (action.target === 'category') {
      onNavigateGroup(action.group || 'ITEMS');
    } else if (action.target === 'map') {
      onNavigateTab('map');
    } else if (action.target === 'materials') {
      onNavigateTab('materials');
    } else if (action.target === 'compatibility') {
      onNavigateTab('compatibility');
    } else if (action.target === 'agent_full') {
      onOpenFullWorkspace();
    }
  };

  if (!open) return null;

  const statusLine = 'Intelligent Assistant · Siap membantu';

  const locationDisplay =
    activeLocation === 'semua'
      ? 'Seluruh Indonesia'
      : formatLocationLabel(activeLocation);

  return (
    <div
      className="sl-ai-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 backdrop-blur-sm sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Second Life AI Agent"
      onClick={onClose}
    >
      <div
        className="sl-ai-drawer-enter relative flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-[#064E3B]/15 bg-gradient-to-b from-[#F8FAF8] via-white to-[#ECFDF5]/60 shadow-[0_28px_80px_rgba(2,44,34,0.32)] sm:h-[min(740px,88vh)] sm:rounded-[30px] dark:border-[#A7F3D0]/16 dark:from-[#071914] dark:via-[#0B201A] dark:to-[#0E2720]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div
          className="flex justify-center pt-2.5 pb-1 sm:hidden"
          aria-hidden="true"
        >
          <span className="h-1 w-10 rounded-full bg-[#064E3B]/20 dark:bg-[#A7F3D0]/25" />
        </div>

        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#064E3B]/10 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6 sm:py-4 dark:border-[#A7F3D0]/12 dark:bg-[#0B201A]/90">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo variant="mark" sizeClass="h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-heading text-base font-bold text-[#064E3B] sm:text-lg dark:text-[#ECFDF5]">
                  Second Life AI
                </h2>
                <Sparkles
                  className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]"
                  aria-hidden="true"
                />
              </div>
              <p className="truncate text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                {statusLine}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                aria-label="Percakapan baru"
                title="Percakapan baru"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#3F5951] transition-colors hover:bg-[#D1FAE5] hover:text-[#064E3B] dark:hover:bg-[#123128]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup AI Agent"
              title="Tutup AI Agent"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D1FAE5]/75 text-[#064E3B] transition-colors hover:bg-[#A7F3D0] dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184034]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-lg flex-col items-center space-y-6 py-4 text-center sm:py-6">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#D1FAE5] to-[#6EE7B7]/60 shadow-[0_12px_28px_rgba(6,78,59,0.16)] ring-1 ring-white dark:from-[#123128] dark:to-[#047857]/55 dark:ring-[#A7F3D0]/20">
                <Sparkles className="h-8 w-8 text-[#064E3B] dark:text-[#A7F3D0]" strokeWidth={1.7} />
              </div>

              <div className="space-y-2">
                <h3 className="font-heading text-xl font-bold tracking-tight text-[#064E3B] sm:text-2xl [text-wrap:balance] dark:text-[#ECFDF5]">
                  Halo! Saya Second Life AI.
                </h3>
                <p className="text-sm leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                  Ada yang bisa saya bantu? Temukan produk, layanan, dan peluang yang sesuai dengan kebutuhanmu.
                </p>
                <p className="pt-1 text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
                  Wilayah aktif: {locationDisplay}
                </p>
              </div>

              {/* Suggested Prompts */}
              <div className="w-full space-y-2 text-left">
                <p className="px-1 text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                  Coba tanyakan
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((prompt) => {
                    const Icon = prompt.icon;
                    return (
                      <button
                        key={prompt.text}
                        type="button"
                        onClick={() => sendMessage(prompt.text)}
                        className="group flex min-h-[50px] items-center gap-3 rounded-2xl border border-[#064E3B]/12 bg-white px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[#047857]/35 hover:bg-[#ECFDF5]/60 hover:shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:hover:bg-[#123128]"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#D1FAE5] text-[#064E3B] transition-colors group-hover:bg-[#064E3B] group-hover:text-white dark:bg-[#123128] dark:text-[#6EE7B7]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-semibold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
                          {prompt.text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullWorkspace();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-[#047857] transition-colors hover:text-[#064E3B] dark:text-[#6EE7B7] dark:hover:text-[#A7F3D0]"
                >
                  Buka ruang kerja matching &amp; persetujuan lengkap
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[84%] ${
                        isUser
                          ? 'rounded-br-md bg-gradient-to-br from-[#064E3B] to-[#047857] font-medium text-white shadow-sm'
                          : msg.isError
                            ? 'rounded-bl-md border border-[#D12C4A]/25 bg-[#FDE8EC] text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A161F] dark:text-[#FECDD3]'
                            : 'rounded-bl-md border border-[#064E3B]/10 bg-white text-[#172B25] shadow-[0_6px_20px_rgba(6,78,59,0.06)] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                      }`}
                    >
                      {!isUser &&
                        !msg.isError &&
                        (msg.providerLabel ||
                          (msg.detectedCategory && msg.detectedCategory !== 'ALL') ||
                          msg.detectedLocation) && (
                          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#047857] dark:text-[#6EE7B7]">
                            {msg.providerLabel && (
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                                  msg.usedLlm
                                    ? 'border-[#047857]/20 bg-[#D1FAE5] text-[#064E3B] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#6EE7B7]'
                                    : 'border-[#B45309]/20 bg-[#FEF3C7] text-[#92400E] dark:border-[#FDE68A]/20 dark:bg-[#2E2511] dark:text-[#FDE68A]'
                                }`}
                              >
                                {msg.usedLlm ? 'AI Agent' : 'Mode cadangan'}
                              </span>
                            )}
                            {msg.detectedCategory && msg.detectedCategory !== 'ALL' && (
                              <span className="font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                                {msg.detectedCategory === 'TEXTILE'
                                  ? 'Textile'
                                  : msg.detectedCategory === 'ORGANIC'
                                    ? 'Organic'
                                    : 'Service'}
                              </span>
                            )}
                            {msg.detectedCategory &&
                              msg.detectedCategory !== 'ALL' &&
                              msg.detectedLocation && <span aria-hidden="true">·</span>}
                            {msg.detectedLocation && <span>{msg.detectedLocation}</span>}
                          </div>
                        )}
                      <p className="whitespace-pre-line">{msg.text}</p>
                    </div>

                    {/* Deterministic AI Compatibility Score Cards */}
                    {msg.compatibilityMatches && msg.compatibilityMatches.length > 0 && (
                      <div className="w-full max-w-[96%] space-y-2">
                        <div className="grid gap-2 sm:grid-cols-2">
                          {msg.compatibilityMatches.slice(0, 4).map((cm) => {
                            const r = 18;
                            const circ = 2 * Math.PI * r;
                            const dash = circ - (cm.compatibilityScore / 100) * circ;
                            return (
                              <button
                                key={`cm-${cm.materialId}`}
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenDetailById(cm.materialId);
                                }}
                                className="flex items-center gap-3 rounded-2xl border border-[#064E3B]/14 bg-white p-3 text-left shadow-sm transition-all hover:border-[#047857]/40 hover:shadow-md dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]"
                              >
                                <div className="relative h-12 w-12 shrink-0">
                                  <svg viewBox="0 0 44 44" className="h-12 w-12 -rotate-90">
                                    <circle
                                      cx="22"
                                      cy="22"
                                      r={r}
                                      fill="none"
                                      stroke="#D1FAE5"
                                      strokeWidth="4"
                                    />
                                    <circle
                                      cx="22"
                                      cy="22"
                                      r={r}
                                      fill="none"
                                      stroke={cm.tier.color}
                                      strokeWidth="4"
                                      strokeLinecap="round"
                                      strokeDasharray={circ}
                                      strokeDashoffset={dash}
                                    />
                                  </svg>
                                  <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-bold text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">
                                    {cm.compatibilityScore}%
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                                    {cm.materialName}
                                  </p>
                                  <p
                                    className="truncate text-[11px] font-semibold"
                                    style={{ color: cm.tier.color }}
                                  >
                                    {cm.tier.label}
                                  </p>
                                  <p className="truncate text-[11px] text-[#3F5951] dark:text-[#B4CDC6]">
                                    {cm.supplierName} · {cm.availableQuantity} {cm.unit}
                                    {cm.shortfallMeters ? ` (kurang ${cm.shortfallMeters} m)` : ''}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        {msg.multiSupplierSuggestion?.canSuggest && (
                          <p className="rounded-xl border border-[#D8C99A]/60 bg-[#FAF6EA] px-3 py-2 text-[11px] leading-relaxed text-[#5D4E2E] dark:border-[#E8DFC0]/25 dark:bg-[#232016] dark:text-[#E8DFC0]">
                            {msg.multiSupplierSuggestion.explanation}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Real Database Cards */}
                    {(!msg.compatibilityMatches || msg.compatibilityMatches.length === 0) &&
                      msg.items &&
                      msg.items.length > 0 && (
                      <div className="grid w-full max-w-[96%] gap-2.5 sm:grid-cols-2">
                        {msg.items.map((item) => {
                          const priceLabel = formatPrice(
                            Boolean(item.isFree),
                            item.priceAmount ?? null,
                          );
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenDetailById(item.id, item);
                              }}
                              className="group flex items-center gap-3 rounded-2xl border border-[#064E3B]/12 bg-white p-2.5 text-left shadow-sm transition-all hover:border-[#047857]/35 hover:shadow-md dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
                            >
                              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#D1FAE5] dark:bg-[#123128]">
                                <ImageWithFallback
                                  src={item.imageUrl || undefined}
                                  alt={item.name}
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
                                  {item.name}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] text-[#3F5951] dark:text-[#B4CDC6]">
                                  {item.category} · {'locationLabel' in item && item.locationLabel ? item.locationLabel : formatLocationLabel(item.location)}
                                </p>
                                <p className="mt-0.5 text-[11px] font-semibold text-[#047857] tabular-nums dark:text-[#6EE7B7]">
                                  {priceLabel} · {item.quantity} {item.unit}
                                </p>
                              </div>
                              <ArrowRight
                                className="h-4 w-4 shrink-0 text-[#047857] transition-transform group-hover:translate-x-0.5 dark:text-[#6EE7B7]"
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Human-in-the-loop Approval Card */}
                    {msg.pendingConfirmation && session && (
                      <div className="w-full max-w-[96%]">
                        <ConfirmationCard
                          confirmation={msg.pendingConfirmation}
                          status={msg.confirmationStatus || 'pending'}
                          busy={confirmingMsgId === msg.id}
                          onConfirm={(edited) =>
                            handleDrawerConfirmDecision(msg.id, edited, true)
                          }
                          onCancel={(edited) =>
                            handleDrawerConfirmDecision(msg.id, edited, false)
                          }
                        />
                      </div>
                    )}

                    {/* Lihat langkah AI (hanya tool yang benar-benar dipanggil) */}
                    {!isUser && msg.executedSteps && msg.executedSteps.length > 0 && (
                      <div className="w-full max-w-[96%]">
                        <ProcessStepsDrawer steps={msg.executedSteps} />
                      </div>
                    )}

                    {/* Action Links */}
                    {msg.actions && msg.actions.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {msg.actions.map((act) => (
                          <button
                            key={act.label}
                            type="button"
                            onClick={() => handleAction(act)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-[#ECFDF5] px-3.5 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white"
                          >
                            {act.label}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Follow-up Prompts */}
                    {msg.followUps && msg.followUps.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {msg.followUps.map((fup) => (
                          <button
                            key={fup}
                            type="button"
                            onClick={() => sendMessage(fup)}
                            className="text-left text-xs font-medium text-[#047857] underline decoration-[#6EE7B7] underline-offset-4 transition-colors hover:text-[#064E3B]"
                          >
                            {fup}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-start gap-2.5" role="status" aria-live="polite">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#064E3B]/12 bg-gradient-to-br from-[#ECFDF5] to-[#CCFBF1] dark:border-[#99F6E4]/20 dark:from-[#0F3D3E]/70 dark:to-[#064E3B]/60">
                    <BrandLogo variant="mark" sizeClass="h-5 w-5" loadingSpin />
                  </div>
                  <div className="inline-flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-[#0F3D3E]/12 bg-white/95 px-4 py-3 text-xs font-medium text-[#173B37] shadow-[0_6px_18px_rgba(15,61,62,0.06)] backdrop-blur-md dark:border-[#99F6E4]/16 dark:bg-[#0D2B28]/90 dark:text-[#CCFBF1]">
                    <span className="flex items-center gap-1" aria-hidden="true">
                      <span className="sl-dot-1 h-1.5 w-1.5 rounded-full bg-[#0F3D3E] dark:bg-[#5EEAD4]" />
                      <span className="sl-dot-2 h-1.5 w-1.5 rounded-full bg-[#047857] dark:bg-[#6EE7B7]" />
                      <span className="sl-dot-3 h-1.5 w-1.5 rounded-full bg-[#5EEAD4] dark:bg-[#A7F3D0]" />
                    </span>
                    <span>{PROCESSING_MESSAGES[processingIdx]}</span>
                  </div>
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Input Composer */}
        <footer className="shrink-0 border-t border-[#064E3B]/10 bg-white/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:px-5 sm:py-3.5 dark:border-[#A7F3D0]/12 dark:bg-[#0B201A]/95">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 rounded-full border border-[#064E3B]/18 bg-[#F8FAF8] p-1.5 pl-4 transition-all focus-within:border-[#047857] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#6EE7B7]/60 dark:border-[#A7F3D0]/16 dark:bg-[#102B23] dark:focus-within:bg-[#123128]"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Apa yang sedang kamu cari hari ini?"
              aria-label="Apa yang sedang kamu cari hari ini?"
              disabled={sending}
              enterKeyHint="send"
              className="min-w-0 flex-1 bg-transparent text-base text-[#172B25] placeholder:text-[#3F5951]/70 outline-none disabled:opacity-60 sm:text-sm dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/65"
            />

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScan();
              }}
              aria-label="Unggah foto untuk analisis material"
              title="Unggah foto untuk analisis material"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#047857] transition-colors hover:bg-[#D1FAE5] hover:text-[#064E3B] dark:text-[#6EE7B7] dark:hover:bg-[#123128]"
            >
              <Camera className="h-4.5 w-4.5" />
            </button>

            {voiceSupported && (
              <button
                type="button"
                onClick={handleVoiceToggle}
                aria-label={
                  isListening ? 'Hentikan input suara' : 'Mulai input suara'
                }
                title={isListening ? 'Mendengarkan...' : 'Input suara'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                  isListening
                    ? 'bg-[#D12C4A] text-white'
                    : 'text-[#047857] hover:bg-[#D1FAE5] hover:text-[#064E3B] dark:text-[#6EE7B7] dark:hover:bg-[#123128]'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-4.5 w-4.5" />
                ) : (
                  <Mic className="h-4.5 w-4.5" />
                )}
              </button>
            )}

            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Kirim pesan"
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </form>
        </footer>
      </div>
    </div>
  );
}
