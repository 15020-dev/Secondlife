import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  ExternalLink,
  Handshake,
  Leaf,
  MapPin,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react';
import {
  sendAgentMessage,
  type AgentItemResult,
  type AgentProviderStatus,
  type ApiUser,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import {
  formatLocationLabel,
  formatPrice,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { ImageWithFallback } from './ImageWithFallback.tsx';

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
  target: 'category' | 'map' | 'materials' | 'agent_full';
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

const SUGGESTED_PROMPTS = [
  {
    text: 'Find sustainable textile products.',
    category: 'Textile',
    icon: Shirt,
  },
  {
    text: 'Discover organic products near me.',
    category: 'Organic',
    icon: Leaf,
  },
  {
    text: 'Find trusted local services.',
    category: 'Service',
    icon: Handshake,
  },
  {
    text: 'Recommend eco-friendly alternatives.',
    category: 'Eco Tips',
    icon: Sparkles,
  },
  {
    text: 'Help me find the best products.',
    category: 'Smart Search',
    icon: MapPin,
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
  onOpenDetailById: (itemId: number, fallbackItem?: PublicAgentItem | AgentItemResult) => void;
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
  const [providerStatus, setProviderStatus] = useState<AgentProviderStatus | null>(null);
  const [agentSessionId, setAgentSessionId] = useState(
    () => `sl-quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  );
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported] = useState(() => Boolean(getSpeechCtor()));

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const sentPresetRef = useRef<string | null>(null);

  // Fetch honest backend AI provider status whenever drawer opens
  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch('/api/public/agent/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.providerStatus) return;
        setProviderStatus(data.providerStatus as AgentProviderStatus);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);

  // Focus input & Escape key close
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
    };
  }, [open, onClose]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const content = (textOverride ?? input).trim();
      if (!content || sending) return;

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
          // Authenticated full orchestrated Second Life Agent (DeepSeek + tools + real DB)
          const res = await sendAgentMessage(session, {
            message: content,
            sessionId: agentSessionId,
          });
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
                ? 'Samarinda & Kalimantan'
                : formatLocationLabel(activeLocation),
            providerLabel: res.usedLlm
              ? 'DeepSeek AI · Live DB'
              : 'Local Discovery · Live DB',
            usedLlm: res.usedLlm,
            items: res.items ?? [],
            actions: res.pendingConfirmation
              ? [{ label: 'Review & Confirm in Workspace', target: 'agent_full' }]
              : [
                  { label: 'Explore Textile', target: 'category', group: 'ITEMS' },
                  { label: 'Explore Organic', target: 'category', group: 'FOOD' },
                  { label: 'Explore Service', target: 'category', group: 'SERVICE' },
                ],
            followUps: res.followUpSuggestions?.slice(0, 2) ?? [],
          };
          setMessages((prev) => [...prev, assistantMsg]);
        } else {
          // Public read-only AI Assistant backed strictly by real PostgreSQL catalog + optional DeepSeek
          const res = await fetch('/api/public/agent/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: content,
              location: activeLocation,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data?.error || 'Assistant is temporarily unavailable.');
          }
          const assistantMsg: DrawerMessage = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.reply,
            timestamp: new Date().toISOString(),
            detectedCategory: data.detectedCategory,
            detectedLocation: data.detectedLocation,
            providerLabel: data.providerLabel,
            usedLlm: Boolean(data.usedLlm),
            items: Array.isArray(data.items) ? data.items : [],
            actions: Array.isArray(data.actions) ? data.actions : [],
            followUps: Array.isArray(data.followUpSuggestions)
              ? data.followUpSuggestions
              : [],
          };
          setMessages((prev) => [...prev, assistantMsg]);
        }
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : 'Unable to reach Second Life AI right now. Please try again.';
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
        setSending(false);
      }
    },
    [activeLocation, agentSessionId, input, sending, session, user],
  );

  // Auto-send preset prompt if opened from a contextual trigger
  useEffect(() => {
    if (!open || !presetPrompt?.trim()) return;
    if (sentPresetRef.current === presetPrompt) return;
    sentPresetRef.current = presetPrompt;
    sendMessage(presetPrompt);
    onConsumePreset?.();
  }, [open, presetPrompt, onConsumePreset, sendMessage]);

  const handleReset = () => {
    setMessages([]);
    setInput('');
    sentPresetRef.current = null;
    setAgentSessionId(`sl-quick-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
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
      rec.lang = 'en-US';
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
    } else if (action.target === 'agent_full') {
      onOpenFullWorkspace();
    }
  };

  if (!open) return null;

  const statusLine = providerStatus?.isLlmActive
    ? `${providerStatus.providerName} · Ready`
    : 'Smart Assistant · Real-Time DB Discovery';

  const locationDisplay =
    activeLocation === 'semua'
      ? 'Samarinda & Kalimantan'
      : formatLocationLabel(activeLocation);

  return (
    <div
      className="sl-ai-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-[#133A35]/45 backdrop-blur-[6px] sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Second Life AI Agent"
      onClick={onClose}
    >
      <div
        className="sl-ai-drawer-enter relative flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-[#A5DCD0]/70 bg-gradient-to-b from-[#F4FAF8] via-white to-[#F6F3E9] shadow-[0_24px_80px_rgba(23,103,95,0.28)] sm:h-[min(740px,88vh)] sm:rounded-[30px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[#287A70]/25" />
        </div>

        {/* Header: Official Logo + Second Life AI + Honest Status + Controls */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#287A70]/12 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo variant="mark" sizeClass="h-9 w-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-heading text-base font-semibold text-[#17675F] sm:text-lg">
                  Second Life AI
                </h2>
                <Sparkles className="h-4 w-4 shrink-0 text-[#287A70]" aria-hidden="true" />
              </div>
              <p className="truncate text-[11px] font-medium text-[#4B635E]">
                {statusLine}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                aria-label="New conversation"
                title="New conversation"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#4B635E] transition-colors hover:bg-[#DDF1EA] hover:text-[#17675F]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Agent"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DDF1EA]/70 text-[#17675F] transition-colors hover:bg-[#A5DCD0]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
          {/* Welcome Empty State */}
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-lg flex-col items-center space-y-6 py-4 text-center sm:py-6">
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#DDF1EA] to-[#A5DCD0]/70 shadow-[0_12px_28px_rgba(40,122,112,0.16)] ring-1 ring-white">
                <Sparkles className="h-8 w-8 text-[#17675F]" strokeWidth={1.7} />
              </div>

              <div className="space-y-2">
                <h3 className="font-heading text-xl font-semibold tracking-tight text-[#17675F] sm:text-2xl [text-wrap:balance]">
                  Hello! I&apos;m your Second Life AI Agent.
                </h3>
                <p className="text-sm leading-relaxed text-[#4B635E]">
                  I&apos;m here to help you discover products, explore sustainable choices, and find the right services.
                </p>
                <p className="pt-1 text-xs font-medium text-[#287A70]">
                  Active area: {locationDisplay}
                  {!providerStatus?.isLlmActive && providerStatus && (
                    <span> · Connected to live database discovery</span>
                  )}
                </p>
              </div>

              {/* Suggested Prompts */}
              <div className="w-full space-y-2 text-left">
                <p className="px-1 text-xs font-semibold text-[#4B635E]">
                  Try asking
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((prompt) => {
                    const Icon = prompt.icon;
                    return (
                      <button
                        key={prompt.text}
                        type="button"
                        onClick={() => sendMessage(prompt.text)}
                        className="group flex min-h-[48px] items-center gap-3 rounded-2xl border border-[#287A70]/14 bg-white px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-[#287A70]/35 hover:bg-[#F3FBF8] hover:shadow-sm"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#DDF1EA] text-[#17675F] transition-colors group-hover:bg-[#17675F] group-hover:text-white">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-semibold leading-snug text-[#133A35]">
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
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F]"
                >
                  Open full matching &amp; approvals workspace
                  <ExternalLink className="h-3.5 w-3.5" />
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
                          ? 'rounded-br-md bg-gradient-to-br from-[#17675F] to-[#287A70] font-medium text-white shadow-sm'
                          : msg.isError
                            ? 'rounded-bl-md border border-[#D12C4A]/25 bg-[#FDE8EC] text-[#A11D38]'
                            : 'rounded-bl-md border border-[#287A70]/12 bg-white text-[#133A35] shadow-[0_6px_20px_rgba(23,103,95,0.06)]'
                      }`}
                    >
                      {!isUser && !msg.isError && (msg.detectedCategory || msg.providerLabel) && (
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#287A70]">
                          {msg.detectedCategory && msg.detectedCategory !== 'ALL' && (
                            <span className="font-semibold text-[#17675F]">
                              {msg.detectedCategory === 'TEXTILE'
                                ? 'Textile'
                                : msg.detectedCategory === 'ORGANIC'
                                  ? 'Organic'
                                  : 'Service'}
                            </span>
                          )}
                          {msg.detectedCategory && msg.detectedCategory !== 'ALL' && msg.detectedLocation && (
                            <span aria-hidden="true">·</span>
                          )}
                          {msg.detectedLocation && <span>{msg.detectedLocation}</span>}
                          {msg.providerLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#5B726D]">{msg.providerLabel}</span>
                            </>
                          )}
                        </div>
                      )}
                      <p className="whitespace-pre-line">{msg.text}</p>
                    </div>

                    {/* Real Database Product Cards */}
                    {msg.items && msg.items.length > 0 && (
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
                              className="group flex items-center gap-3 rounded-2xl border border-[#287A70]/14 bg-white p-2.5 text-left shadow-sm transition-all hover:border-[#287A70]/35 hover:shadow-md"
                            >
                              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#DDF1EA]">
                                <ImageWithFallback
                                  src={item.imageUrl || undefined}
                                  alt={item.name}
                                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-[#17675F]">
                                  {item.name}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] text-[#4B635E]">
                                  {item.category} · {item.location}
                                </p>
                                <p className="mt-0.5 text-[11px] font-semibold text-[#287A70] tabular-nums">
                                  {priceLabel} · {item.quantity} {item.unit}
                                </p>
                              </div>
                              <ArrowRight className="h-4 w-4 shrink-0 text-[#287A70] transition-transform group-hover:translate-x-0.5" />
                            </button>
                          );
                        })}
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
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#287A70]/20 bg-[#E8F6F3] px-3.5 py-1.5 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#17675F] hover:text-white"
                          >
                            {act.label}
                            <ArrowRight className="h-3 w-3" />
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
                            className="text-left text-xs font-medium text-[#287A70] underline decoration-[#A5DCD0] underline-offset-4 transition-colors hover:text-[#17675F]"
                          >
                            {fup}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Typing indicator while awaiting real response */}
              {sending && (
                <div className="flex items-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-[#287A70]/12 bg-white px-4 py-3 text-xs font-medium text-[#4B635E] shadow-sm">
                    <span className="flex items-center gap-1" aria-hidden="true">
                      <span className="sl-dot-1 h-1.5 w-1.5 rounded-full bg-[#17675F]" />
                      <span className="sl-dot-2 h-1.5 w-1.5 rounded-full bg-[#287A70]" />
                      <span className="sl-dot-3 h-1.5 w-1.5 rounded-full bg-[#A5DCD0]" />
                    </span>
                    Searching Second Life data...
                  </div>
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Input Composer */}
        <footer className="shrink-0 border-t border-[#287A70]/12 bg-white/92 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-md sm:px-5 sm:py-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 rounded-full border border-[#287A70]/22 bg-[#F4FAF8] p-1.5 pl-4 transition-all focus-within:border-[#287A70] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#A5DCD0]/60"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="What are you looking for today?"
              aria-label="What are you looking for today?"
              disabled={sending}
              className="min-w-0 flex-1 bg-transparent text-sm text-[#133A35] placeholder:text-[#5B726D] outline-none disabled:opacity-60"
            />

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScan();
              }}
              aria-label="Upload material image for AI analysis"
              title="Upload photo for material analysis"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#287A70] transition-colors hover:bg-[#DDF1EA] hover:text-[#17675F]"
            >
              <Camera className="h-4.5 w-4.5" />
            </button>

            {voiceSupported && (
              <button
                type="button"
                onClick={handleVoiceToggle}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                title={isListening ? 'Listening...' : 'Voice input'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                  isListening
                    ? 'bg-[#F20B63] text-white'
                    : 'text-[#287A70] hover:bg-[#DDF1EA] hover:text-[#17675F]'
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
              aria-label="Send message"
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>

          {!providerStatus?.isLlmActive && providerStatus && (
            <p className="mt-2 px-2 text-center text-[10px] leading-snug text-[#5B726D]">
              Showing live database discovery results. DeepSeek LLM summarization activates once <span className="font-mono">DEEPSEEK_API_KEY</span> is configured on the server.
            </p>
          )}
        </footer>
      </div>
    </div>
  );
}
