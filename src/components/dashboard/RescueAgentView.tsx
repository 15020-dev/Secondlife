import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  HeartHandshake,
  Lightbulb,
  MapPin,
  Package,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  confirmAgentAction,
  fetchAgentStatus,
  resetAgentSession,
  sendAgentMessage,
  type AgentConversationState,
  type AgentExecutedStep,
  type AgentItemResult,
  type AgentPendingConfirmation,
  type AgentPlanStep,
  type AgentProviderStatus,
  type AgentRequestStatusItem,
  type AgentReuseRecommendation,
  type ApiUser,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  formatDateTimeId,
  formatLocationLabel,
  formatWeight,
  getGroupColor,
  LOCATION_OPTIONS,
  normalizeLocation,
  toFriendlyErrorMessage,
  type SupportedLocation,
} from '../../shared/constants.ts';
import { CategoryPlaceholderArt, LeafMascot } from '../SketchDoodles.tsx';
import { SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';

interface RescueAgentViewProps {
  session: SessionConfig;
  user: ApiUser;
  initialGoal?: string;
  initialRequestId?: number;
  onProposalCreated: () => void;
  onGoToApprovals: () => void;
  onGoToManualMatching: () => void;
  onOpenItemById?: (itemId: number) => void;
  onNavigateTab?: (tab: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  timestamp: string;
  notice?: string;
  items?: AgentItemResult[];
  alternatives?: AgentItemResult[];
  alternativesHeading?: string;
  recommendations?: AgentReuseRecommendation[];
  requestStatuses?: AgentRequestStatusItem[];
  pendingConfirmation?: AgentPendingConfirmation | null;
  confirmationStatus?: 'pending' | 'approved' | 'cancelled';
  executedSteps?: AgentExecutedStep[];
  plan?: AgentPlanStep[];
  usedLlm?: boolean;
  quickActions?: Array<{
    label: string;
    action: 'send_message' | 'navigate';
    value: string;
  }>;
  followUpSuggestions?: string[];
  isError?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Cari barang di sekitarku.',
  'Aku butuh kardus.',
  'Ada botol plastik?',
  'Bagaimana cara memanfaatkan kayu bekas?',
  'Cek permintaanku.',
];

function createSessionId(): string {
  return `sl-agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildWelcomeMessage(user: ApiUser): ChatMessage {
  const firstName = user.name.split('—')[0].trim();
  const cityLabel = formatLocationLabel(user.location);
  return {
    id: 'welcome',
    role: 'agent',
    text: `Halo ${firstName}! Aku Second Life AI yang langsung terhubung ke data barang komunitas di Samarinda dan Balikpapan. Ceritakan saja barang yang kamu cari, ingin ditawarkan, ide pemanfaatan, atau status permintaanmu — lokasimu sekarang tercatat di ${cityLabel}.`,
    timestamp: new Date().toISOString(),
    followUpSuggestions: [],
  };
}

function hasMemoryContext(state: AgentConversationState | null): boolean {
  if (!state) return false;
  return Boolean(
    state.keyword ||
      state.location ||
      state.minQuantity ||
      state.listingGroup ||
      state.isFreeOnly,
  );
}

function ConfirmationCard({
  confirmation,
  status,
  busy,
  onConfirm,
  onCancel,
}: {
  confirmation: AgentPendingConfirmation;
  status: 'pending' | 'approved' | 'cancelled';
  busy: boolean;
  onConfirm: (edited: AgentPendingConfirmation) => void;
  onCancel: (edited: AgentPendingConfirmation) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [quantity, setQuantity] = useState(String(confirmation.quantity || 1));
  const [location, setLocation] = useState<SupportedLocation>(
    normalizeLocation(confirmation.location) || 'samarinda',
  );
  const [notes, setNotes] = useState(confirmation.notes || '');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setQuantity(String(confirmation.quantity || 1));
    setLocation(normalizeLocation(confirmation.location) || 'samarinda');
    setNotes(confirmation.notes || '');
    setEditing(false);
    setFormError('');
  }, [confirmation.actionId, confirmation.quantity, confirmation.location, confirmation.notes]);

  const buildPayload = (): AgentPendingConfirmation | null => {
    const parsedQty = Number(quantity);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setFormError('Jumlah harus lebih dari 0 ya.');
      return null;
    }
    setFormError('');
    return {
      ...confirmation,
      quantity: parsedQty,
      location,
      notes: notes.trim(),
    };
  };

  if (status === 'approved') {
    return (
      <div className="rounded-xl border border-[#287A70]/15 bg-[#E8F6F3] p-3.5 text-xs font-bold text-[#133A35]">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#17675F]" />
          <span>Sudah dikonfirmasi dan dikirim: {confirmation.title}</span>
        </div>
      </div>
    );
  }

  if (status === 'cancelled') {
    return (
      <div className="rounded-xl border border-[#287A70]/15/40 bg-[#F4F2EC] p-3.5 text-xs font-bold text-[#4D4D46]">
        <div className="flex items-center gap-2">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>Tindakan dibatalkan. Tidak ada data yang disimpan.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="sketch-card-sm space-y-3 rounded-xl bg-[#F6F3E9] p-4 text-[#133A35]">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#133A35]" />
          <div>
            <p className="font-heading text-2xl leading-none">
              {confirmation.title || 'Konfirmasi Sebelum Lanjut'}
            </p>
            <p className="mt-1 text-xs font-bold text-[#133A35]/85">
              {confirmation.summary}
            </p>
          </div>
        </div>
      </div>

      {!editing ? (
        <div className="grid gap-2 rounded-lg border border-[#287A70]/15 bg-white p-3 text-xs font-bold sm:grid-cols-2">
          <div>
            <span className="block text-[10px] uppercase tracking-wide text-[#4D4D46]">
              {confirmation.actionType === 'create_inquiry' ? 'Barang Dipilih' : 'Barang / Bahan'}
            </span>
            <span>{confirmation.materialName || confirmation.requiredMaterial}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase tracking-wide text-[#4D4D46]">
              Jumlah
            </span>
            <span>{formatWeight(Number(quantity) || confirmation.quantity, confirmation.unit)}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase tracking-wide text-[#4D4D46]">
              Lokasi
            </span>
            <span>{formatLocationLabel(location)}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase tracking-wide text-[#4D4D46]">
              Catatan
            </span>
            <span className="break-words">{notes.trim() || '—'}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 rounded-lg border border-[#287A70]/15 bg-white p-3 text-xs font-bold">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-extrabold">
                Jumlah ({confirmation.unit})
              </label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="sketch-input w-full rounded-lg bg-[#E8F6F3]/30 px-2.5 py-1.5 text-xs font-bold outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-extrabold">Lokasi</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value as SupportedLocation)}
                className="sketch-input w-full rounded-lg bg-[#E8F6F3]/30 px-2.5 py-1.5 text-xs font-bold outline-none"
              >
                {LOCATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-extrabold">
              Catatan tambahan
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Bisa diambil akhir pekan atau butuh kondisi kering."
              className="sketch-input w-full rounded-lg bg-[#E8F6F3]/30 px-2.5 py-1.5 text-xs font-bold outline-none"
            />
          </div>
          {formError && (
            <p className="text-[11px] font-extrabold text-[#B81D3B]">{formError}</p>
          )}
        </div>
      )}

      <p className="text-[11px] font-bold text-[#133A35]/80">
        Belum ada data yang dikirim sebelum kamu menekan Lanjutkan.
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const payload = buildPayload();
            if (payload) onConfirm(payload);
          }}
          className="sketch-btn inline-flex items-center gap-1.5 rounded-lg bg-[#17675F] px-3.5 py-2 text-xs font-extrabold text-white disabled:opacity-60"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {busy ? 'Menyimpan...' : 'Lanjutkan'}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => setEditing((v) => !v)}
          className="sketch-btn inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-extrabold text-[#133A35] disabled:opacity-60"
        >
          <Edit3 className="h-3.5 w-3.5" />
          {editing ? 'Tutup Ubah' : 'Ubah'}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onCancel({
              ...confirmation,
              quantity: Number(quantity) || confirmation.quantity,
              location,
              notes: notes.trim(),
            })
          }
          className="sketch-btn inline-flex items-center gap-1.5 rounded-lg bg-[#FDE8EC] px-3.5 py-2 text-xs font-extrabold text-[#B81D3B] disabled:opacity-60"
        >
          <XCircle className="h-3.5 w-3.5" />
          Batalkan
        </button>
      </div>
    </div>
  );
}

function AgentItemCard({
  item,
  isAlternative,
  onOpenDetail,
  onRequestItem,
}: {
  item: AgentItemResult;
  isAlternative?: boolean;
  onOpenDetail?: (itemId: number) => void;
  onRequestItem: (item: AgentItemResult) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const groupColors = getGroupColor(item.listingGroup);
  const showImage =
    Boolean(item.imageUrl) &&
    !imgFailed &&
    (item.imageUrl.startsWith('/src/assets/images/') ||
      item.imageUrl.startsWith('data:image/') ||
      item.imageUrl.startsWith('http'));

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border border-[#287A70]/15 bg-white ${
        isAlternative ? 'border-dashed' : ''
      }`}
    >
      <div className="flex gap-3 p-3">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[#287A70]/15 bg-[#E8F6F3]">
          {showImage ? (
            <img
              src={item.imageUrl}
              alt={item.name}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full [&>div]:p-1.5 [&_span]:hidden [&_svg]:h-10 [&_svg]:w-10">
              <CategoryPlaceholderArt group={item.listingGroup} category={item.category} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="rounded border border-[#287A70]/18 px-1.5 py-0.5 text-[10px] font-extrabold leading-none"
              style={{ backgroundColor: groupColors.bg, color: groupColors.text }}
            >
              {item.listingGroup === 'FOOD' ? 'FOOD' : item.listingGroup}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#4D4D46]">
              <MapPin className="h-3 w-3 text-[#17675F]" />
              {item.locationLabel || formatLocationLabel(item.location)}
            </span>
          </div>

          <h4 className="line-clamp-2 text-sm font-extrabold leading-snug text-[#133A35]">
            {item.name}
          </h4>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-bold text-[#4D4D46]">
            <span>{formatWeight(item.quantity, item.unit)}</span>
            <span className="font-extrabold text-[#133A35]">{item.priceText}</span>
            <span>{item.condition}</span>
          </div>
          <p className="truncate text-[11px] font-semibold text-[#4D4D46]">
            Dari: {item.ownerName}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[#287A70]/12/10 bg-[#E8F6F3]/35 px-3 py-2">
        {onOpenDetail && (
          <button
            type="button"
            onClick={() => onOpenDetail(item.id)}
            className="rounded-lg border border-[#287A70]/15 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#133A35] transition-colors hover:bg-[#E8F6F3]"
          >
            Lihat Detail
          </button>
        )}
        <button
          type="button"
          onClick={() => onRequestItem(item)}
          className="inline-flex items-center gap-1 rounded-lg border border-[#287A70]/15 bg-[#17675F] px-2.5 py-1 text-[11px] font-extrabold text-white transition-colors hover:bg-[#3e8171]"
        >
          <HeartHandshake className="h-3 w-3" />
          Minta Barang Ini
        </button>
      </div>
    </div>
  );
}

function ProcessStepsDrawer({ steps }: { steps: AgentExecutedStep[] }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#287A70]/15/80 bg-[#F7FAF9]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-extrabold text-[#133A35]"
      >
        <span>Lihat langkah yang dijalankan ({steps.length} langkah)</span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        )}
      </button>
      {open && (
        <div className="space-y-2 border-t border-[#287A70]/12/20 bg-white p-3">
          {steps.map((step) => (
            <div
              key={`${step.stepNumber}-${step.label}`}
              className="flex items-start justify-between gap-2 border-b border-dashed border-[#287A70]/14 pb-2 last:border-b-0 last:pb-0"
            >
              <div className="flex items-start gap-2 text-xs">
                {step.status === 'warning' ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A5B00]" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#17675F]" />
                )}
                <div>
                  <p className="font-extrabold text-[#133A35]">
                    {step.stepNumber}. {step.label}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[#4D4D46]">
                    {step.detail}
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-bold text-[#4D4D46] tabular-nums">
                <Clock className="h-3 w-3" />
                {Math.max(1, Math.round(step.durationMs))} ms
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function RescueAgentView({
  session,
  user,
  initialGoal,
  initialRequestId,
  onProposalCreated,
  onGoToApprovals,
  onGoToManualMatching,
  onOpenItemById,
  onNavigateTab,
  onNotify,
}: RescueAgentViewProps) {
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [conversationState, setConversationState] =
    useState<AgentConversationState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    buildWelcomeMessage(user),
  ]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingMsgId, setConfirmingMsgId] = useState<string | null>(null);
  const [providerStatus, setProviderStatus] = useState<AgentProviderStatus | null>(null);

  const endOfChatRef = useRef<HTMLDivElement | null>(null);
  const sentInitialGoalRef = useRef<string | null>(null);

  useEffect(() => {
    fetchAgentStatus(session)
      .then((res) => setProviderStatus(res.providerStatus))
      .catch(() => undefined);
  }, [session]);

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      endOfChatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, sending, scrollToBottom]);

  // Reset chat bila pengguna/persona demo berganti
  useEffect(() => {
    const newId = createSessionId();
    setSessionId(newId);
    setConversationState(null);
    setMessages([buildWelcomeMessage(user)]);
    sentInitialGoalRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, session.demoPersona, session.mode]);

  const handleSendMessage = useCallback(
    async (rawMessage?: string) => {
      const text = (rawMessage ?? inputText).trim();
      if (!text || sending) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text,
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, userMsg]);
      if (!rawMessage) setInputText('');
      setSending(true);

      try {
        const res = await sendAgentMessage(session, {
          message: text,
          sessionId,
          state: conversationState,
        });

        setSessionId(res.sessionId || sessionId);
        setConversationState(res.state);

        const agentMsg: ChatMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'agent',
          text: res.reply,
          timestamp: new Date().toISOString(),
          notice: res.notice,
          items: res.items,
          alternatives: res.alternatives,
          alternativesHeading: res.alternativesHeading,
          recommendations: res.recommendations,
          requestStatuses: res.requestStatuses,
          pendingConfirmation: res.pendingConfirmation,
          confirmationStatus: res.pendingConfirmation ? 'pending' : undefined,
          executedSteps: res.executedSteps,
          plan: res.plan,
          usedLlm: res.usedLlm,
          quickActions: res.quickActions,
          followUpSuggestions: res.followUpSuggestions,
        };
        if (res.providerStatus) {
          setProviderStatus(res.providerStatus);
        }

        setMessages((prev) => [...prev, agentMsg]);
      } catch (err) {
        const friendly = toFriendlyErrorMessage(
          err,
          'Maaf, asisten belum bisa memproses pesanmu sekarang. Coba kirim ulang sebentar lagi, ya.',
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'agent',
            text: friendly,
            timestamp: new Date().toISOString(),
            isError: true,
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [conversationState, inputText, sending, session, sessionId],
  );

  // Kirim otomatis jika dibuka dari tombol pintasan dengan initialGoal
  useEffect(() => {
    const trimmed = initialGoal?.trim();
    if (!trimmed) return;
    const key = `${user.id}:${initialRequestId ?? 'none'}:${trimmed}`;
    if (sentInitialGoalRef.current === key) return;
    sentInitialGoalRef.current = key;
    handleSendMessage(trimmed);
  }, [initialGoal, initialRequestId, user.id, handleSendMessage]);

  const handleResetConversation = async () => {
    const oldId = sessionId;
    const freshId = createSessionId();
    setSessionId(freshId);
    setConversationState(null);
    setInputText('');
    setMessages([buildWelcomeMessage(user)]);
    sentInitialGoalRef.current = null;
    await resetAgentSession(session, oldId);
    onNotify('Percakapan baru siap dimulai.', 'success');
  };

  const handleQueueItemRequest = (item: AgentItemResult) => {
    const defaultLocation = normalizeLocation(item.location) || 'samarinda';
    const action: AgentPendingConfirmation = {
      actionId: `inq-${item.id}-${Date.now()}`,
      actionType: 'create_inquiry',
      title: 'Konfirmasi Permintaan Barang',
      summary: `Kirim permintaan untuk "${item.name}" dari ${item.ownerName}?`,
      materialId: item.id,
      materialName: item.name,
      requiredMaterial: item.name,
      category: item.category,
      materialType: item.materialType,
      quantity: item.quantity,
      unit: item.unit,
      location: defaultLocation,
      notes: `Halo, aku tertarik memanfaatkan ${item.name} di ${formatLocationLabel(defaultLocation)}.`,
    };

    setMessages((prev) => [
      ...prev,
      {
        id: `cf-${Date.now()}`,
        role: 'agent',
        text: 'Sebelum permintaan dikirim ke pemilik barang, cek dulu rinciannya di bawah ini ya. Kamu bisa lanjutkan, ubah, atau batalkan.',
        timestamp: new Date().toISOString(),
        pendingConfirmation: action,
        confirmationStatus: 'pending',
      },
    ]);
  };

  const handleConfirmDecision = async (
    msgId: string,
    action: AgentPendingConfirmation,
    confirmed: boolean,
  ) => {
    if (confirmingMsgId) return;
    setConfirmingMsgId(msgId);

    try {
      const res = await confirmAgentAction(session, {
        sessionId,
        confirmed,
        action,
      });

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                confirmationStatus: confirmed
                  ? ('approved' as const)
                  : ('cancelled' as const),
              }
            : m,
        ),
        {
          id: `res-${Date.now()}`,
          role: 'agent',
          text: res.reply,
          timestamp: new Date().toISOString(),
          executedSteps: res.executedSteps,
          quickActions: confirmed
            ? [
                {
                  label: 'Lihat Permintaan & Tracking',
                  action: 'navigate',
                  value: 'approvals',
                },
              ]
            : undefined,
        },
      ]);

      setConversationState((prev) =>
        prev ? { ...prev, pendingConfirmation: null } : prev,
      );

      if (confirmed) {
        onProposalCreated();
        onNotify('Permintaanmu sudah tersimpan.', 'success');
      } else {
        onNotify('Tindakan dibatalkan.', 'success');
      }
    } catch (err) {
      const friendly = toFriendlyErrorMessage(
        err,
        'Belum bisa memproses konfirmasi ini. Coba ulangi sebentar, ya.',
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `ce-${Date.now()}`,
          role: 'agent',
          text: friendly,
          timestamp: new Date().toISOString(),
          isError: true,
        },
      ]);
      onNotify(friendly, 'error');
    } finally {
      setConfirmingMsgId(null);
    }
  };

  const handleNavigateAction = (target: string) => {
    if (target === 'approvals') {
      onGoToApprovals();
      return;
    }
    if (target === 'requests') {
      onGoToManualMatching();
      return;
    }
    if (onNavigateTab) {
      onNavigateTab(target);
      return;
    }
    onGoToManualMatching();
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const showInitialSuggestions = messages.length <= 1 && !sending;

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-12 animate-fade-up">
      {/* Header SECOND LIFE Agent */}
      <div className="sketch-card flex flex-col justify-between gap-4 rounded-2xl bg-[#17675F] p-5 text-white sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#287A70]/16 bg-[#E8F6F3]">
            <LeafMascot className="h-11 w-11" />
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/90">
              {providerStatus?.label || 'Asisten SECOND LIFE'} · Samarinda &amp; Balikpapan
            </p>
            <h1 className="font-heading text-4xl leading-none sm:text-[42px]">
              Second Life AI Workspace
            </h1>
            <p className="mt-1 text-xs font-bold leading-relaxed text-white/95">
              Membantu cari barang, cek ketersediaan, memberi ide pemanfaatan, dan menyiapkan permintaan dengan persetujuanmu.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetConversation}
          disabled={sending}
          className="sketch-btn inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-xl bg-[#F6F3E9] px-3.5 py-2 text-xs font-extrabold text-[#133A35] disabled:opacity-60 sm:self-center"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Mulai Percakapan Baru
        </button>
      </div>

      {/* Ringkasan konteks yang sedang diingat */}
      {hasMemoryContext(conversationState) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#287A70]/15 bg-[#F6F3E9]/75 px-3.5 py-2 text-xs font-bold text-[#133A35]">
          <span className="font-extrabold">Sedang diingat:</span>
          {conversationState?.keyword && (
            <span className="rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5">
              {conversationState.keyword}
            </span>
          )}
          {conversationState?.listingGroup && (
            <span className="rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5">
              {conversationState.listingGroup}
            </span>
          )}
          {conversationState?.location && (
            <span className="rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5">
              {conversationState.location === 'semua'
                ? 'Samarinda & Balikpapan'
                : formatLocationLabel(conversationState.location)}
            </span>
          )}
          {conversationState?.minQuantity && (
            <span className="rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5">
              min. {formatWeight(conversationState.minQuantity, conversationState.unit || 'kg')}
            </span>
          )}
          {conversationState?.isFreeOnly && (
            <span className="rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5">
              Gratis
            </span>
          )}
        </div>
      )}

      {/* Area Chat */}
      <div className="sketch-card flex flex-col overflow-hidden rounded-2xl bg-[#E8F6F3]/55">
        <div className="max-h-[62vh] min-h-[380px] space-y-4 overflow-y-auto p-4 sm:p-5">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-[#287A70]/16 bg-[#17675F] px-4 py-2.5 text-sm font-bold leading-relaxed text-white shadow-[0_6px_18px_rgba(23,103,95,0.08)]">
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                    <p className="mt-1 text-right text-[10px] font-semibold text-white/80 tabular-nums">
                      {formatDateTimeId(msg.timestamp)}
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-2.5">
                <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#287A70]/15 bg-white">
                  <LeafMascot className="h-7 w-7" />
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div
                    className={`rounded-2xl rounded-tl-sm border border-[#287A70]/16 p-4 shadow-[0_6px_18px_rgba(23,103,95,0.08)] ${
                      msg.isError ? 'bg-[#FDE8EC] text-[#B81D3B]' : 'bg-white text-[#133A35]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap text-sm font-bold leading-relaxed">
                      {msg.text}
                    </p>

                    {msg.notice && (
                      <div className="mt-3 rounded-lg border border-[#287A70]/15 bg-[#F6F3E9]/70 px-3 py-2 text-xs font-bold text-[#133A35]">
                        {msg.notice}
                      </div>
                    )}

                    {/* Kartu Hasil Barang */}
                    {msg.items && msg.items.length > 0 && (
                      <div className="mt-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#133A35]">
                          <Package className="h-3.5 w-3.5 text-[#17675F]" />
                          <span>Ditemukan ({msg.items.length})</span>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {msg.items.map((item) => (
                            <AgentItemCard
                              key={item.id}
                              item={item}
                              onOpenDetail={onOpenItemById}
                              onRequestItem={handleQueueItemRequest}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Alternatif */}
                    {msg.alternatives && msg.alternatives.length > 0 && (
                      <div className="mt-4 space-y-2 rounded-xl border-2 border-dashed border-[#287A70]/18/60 bg-[#F6F3E9]/35 p-3">
                        <p className="text-xs font-extrabold text-[#133A35]">
                          {msg.alternativesHeading || 'Pilihan lain yang bisa dipertimbangkan'}
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {msg.alternatives.map((item) => (
                            <AgentItemCard
                              key={`alt-${item.id}`}
                              item={item}
                              isAlternative
                              onOpenDetail={onOpenItemById}
                              onRequestItem={handleQueueItemRequest}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Rekomendasi Pemanfaatan */}
                    {msg.recommendations && msg.recommendations.length > 0 && (
                      <div className="mt-3 space-y-2.5">
                        {msg.recommendations.map((rec) => (
                          <div
                            key={rec.materialKey}
                            className="space-y-2 rounded-xl border border-[#287A70]/15 bg-[#F6F3E9]/55 p-3.5"
                          >
                            <div className="flex items-center gap-2">
                              <Lightbulb className="h-4 w-4 shrink-0 text-[#133A35]" />
                              <h4 className="font-heading text-2xl leading-none text-[#133A35]">
                                {rec.title}
                              </h4>
                            </div>
                            <ul className="space-y-1 pl-4 text-xs font-bold leading-relaxed text-[#133A35] list-disc">
                              {rec.ideas.map((idea, idx) => (
                                <li key={idx}>{idea}</li>
                              ))}
                            </ul>
                            <div className="space-y-1 border-t border-[#287A70]/14 pt-2 text-[11px] font-semibold text-[#133A35]/85">
                              <p>
                                <span className="font-extrabold">Catatan kondisi:</span>{' '}
                                {rec.conditionNote}
                              </p>
                              <p>
                                <span className="font-extrabold">Keamanan:</span>{' '}
                                {rec.safetyNote}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Status Permintaan */}
                    {msg.requestStatuses && msg.requestStatuses.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {msg.requestStatuses.map((st) => {
                          const badgeBg =
                            st.kind === 'proposal'
                              ? '#FDE5EE'
                              : st.kind === 'inquiry'
                                ? '#F6F3E9'
                                : '#E8F6F3';
                          const kindLabel =
                            st.kind === 'proposal'
                              ? 'Proposal'
                              : st.kind === 'inquiry'
                                ? 'Pesan Barang'
                                : 'Permintaan';
                          return (
                            <div
                              key={`${st.kind}-${st.id}`}
                              className="rounded-xl border border-[#287A70]/15 bg-[#E8F6F3]/30 p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="flex flex-wrap items-center gap-1.5 font-extrabold text-[#133A35]">
                                  <span
                                    className="rounded border border-[#287A70]/18 px-1.5 py-0.5 text-[10px]"
                                    style={{ backgroundColor: badgeBg }}
                                  >
                                    {kindLabel}
                                  </span>
                                  {st.code && (
                                    <span className="font-mono text-[10px] text-[#4D4D46]">
                                      {st.code}
                                    </span>
                                  )}
                                  <span>{st.title}</span>
                                </span>
                                <span className="rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#133A35]">
                                  {st.statusLabel}
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-bold text-[#4D4D46]">
                                {st.quantityText && <span>{st.quantityText}</span>}
                                {st.locationLabel && <span>{st.locationLabel}</span>}
                                <span>{formatDateTimeId(st.updatedAt)}</span>
                              </div>
                              {st.note && (
                                <p className="mt-1 text-[11px] font-semibold text-[#133A35]/85">
                                  {st.note}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Actions */}
                    {msg.quickActions && msg.quickActions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {msg.quickActions.map((qa, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              qa.action === 'navigate'
                                ? handleNavigateAction(qa.value)
                                : handleSendMessage(qa.value)
                            }
                            className="sketch-btn inline-flex items-center gap-1.5 rounded-lg bg-[#F6F3E9] px-3 py-1.5 text-xs font-extrabold text-[#133A35]"
                          >
                            <span>{qa.label}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    )}

                    <p className="mt-2 text-[10px] font-semibold text-[#4D4D46] tabular-nums">
                      {formatDateTimeId(msg.timestamp)}
                    </p>
                  </div>

                  {/* Persetujuan Manusia (Human Approval Gate) */}
                  {msg.pendingConfirmation && (
                    <ConfirmationCard
                      confirmation={msg.pendingConfirmation}
                      status={msg.confirmationStatus || 'pending'}
                      busy={confirmingMsgId === msg.id}
                      onConfirm={(edited) =>
                        handleConfirmDecision(msg.id, edited, true)
                      }
                      onCancel={(edited) =>
                        handleConfirmDecision(msg.id, edited, false)
                      }
                    />
                  )}

                  {/* Saran Lanjutan */}
                  {msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {msg.followUpSuggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={sending}
                          onClick={() => handleSendMessage(s)}
                          className="rounded-lg border border-[#287A70]/15 bg-[#FDE5EE]/65 px-2.5 py-1 text-[11px] font-extrabold text-[#133A35] transition-colors hover:bg-[#FDE5EE] disabled:opacity-60"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Rencana Otonom Multi-Langkah */}
                  {msg.plan && msg.plan.length > 0 && (
                    <div className="rounded-xl border border-[#287A70]/15/60 bg-[#E8F6F3]/35 p-3 text-xs">
                      <p className="mb-1.5 text-[11px] font-extrabold text-[#133A35]">
                        Rencana Agen ({msg.plan.length} langkah):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.plan.map((p) => (
                          <span
                            key={`${p.step}-${p.toolName}`}
                            className={`rounded-md border border-[#287A70]/18 px-2 py-0.5 text-[10px] font-extrabold ${
                              p.status === 'waiting_approval'
                                ? 'bg-[#F6F3E9] text-[#133A35]'
                                : 'bg-white text-[#133A35]'
                            }`}
                          >
                            {p.step}. {p.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Status Proses Asli (hanya langkah yang benar-benar dijalankan) */}
                  {msg.executedSteps && msg.executedSteps.length > 0 && (
                    <ProcessStepsDrawer steps={msg.executedSteps} />
                  )}
                </div>
              </div>
            );
          })}

          {showInitialSuggestions && (
            <div className="rounded-2xl border-2 border-dashed border-[#287A70]/18/45 bg-white/85 p-4">
              <p className="font-heading mb-2.5 text-2xl text-[#133A35]">
                Pertanyaan yang bisa langsung dicoba:
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSendMessage(q)}
                    className="sketch-btn rounded-xl bg-[#F6F3E9] px-3 py-2 text-xs font-extrabold text-[#133A35] transition-colors hover:bg-[#FDE5EE]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {sending && (
            <div className="flex items-start gap-2.5">
              <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#287A70]/15 bg-white">
                <LeafMascot className="h-7 w-7" />
              </div>
              <div className="rounded-2xl rounded-tl-sm border border-[#287A70]/16 bg-white px-4 py-2">
                <SecondLifeInlineLoader
                  variant="search"
                  compact
                  messageOverride="Lagi cek data barang di komunitas..."
                />
              </div>
            </div>
          )}

          <div ref={endOfChatRef} />
        </div>

        {/* Area Input Pesan */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="border-t-[2.5px] border-[#287A70]/18 bg-white p-3 sm:p-4"
        >
          <div className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              disabled={sending}
              placeholder='Tulis kebutuhanmu, contoh: "Aku butuh kardus di Samarinda" atau "Cara memanfaatkan botol plastik"'
              className="sketch-input flex-1 resize-none rounded-xl bg-[#E8F6F3]/35 px-3.5 py-2.5 text-sm font-bold leading-relaxed text-[#133A35] placeholder:text-[#4D4D46] outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              className="sketch-btn inline-flex h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#17675F] px-4 text-sm font-extrabold text-white disabled:opacity-60 sm:px-5"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </div>
          <p className="mt-2 text-[11px] font-semibold text-[#4D4D46]">
            Berjalan lokal menggunakan pencarian berbasis aturan langsung ke database komunitas. Setiap permintaan butuh konfirmasimu sebelum dikirim.
          </p>
        </form>
      </div>
    </div>
  );
}
