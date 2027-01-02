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
  queueAgentApproval,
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
  LOCATION_OPTIONS,
  normalizeLocation,
  toFriendlyErrorMessage,
  type SupportedLocation,
} from '../../shared/constants.ts';
import { BrandLogo } from '../BrandLogo.tsx';
import { CategoryPlaceholderArt } from '../SketchDoodles.tsx';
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
  providerStatus?: AgentProviderStatus;
  usedLlm?: boolean;
  quickActions?: Array<{
    label: string;
    action: 'send_message' | 'navigate';
    value: string;
  }>;
  followUpSuggestions?: string[];
  isError?: boolean;
}

const AGENT_PROCESSING_MESSAGES = [
  'Memahami kebutuhan Anda...',
  'Menganalisis informasi...',
  'Mencari kecocokan terbaik...',
  'Menyusun rekomendasi...',
  'Menyiapkan hasil analisis...',
];

const SUGGESTED_QUESTIONS = [
  'Cari kain di Surabaya atau seluruh Indonesia.',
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
  const cityLabel = formatLocationLabel(user.regencyId || user.location);
  return {
    id: 'welcome',
    role: 'agent',
    text: `Halo ${firstName}! Aku Second Life AI yang langsung terhubung ke data barang dan material komunitas di seluruh Indonesia (38 provinsi). Ceritakan saja barang yang kamu cari, ingin ditawarkan, perbandingan antar kota, ide pemanfaatan, atau status permintaanmu — lokasimu sekarang tercatat di ${cityLabel}.`,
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
      state.listingGroup,
  );
}

export function ConfirmationCard({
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
    normalizeLocation(confirmation.location) || 'indonesia',
  );
  const [notes, setNotes] = useState(confirmation.notes || '');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setQuantity(String(confirmation.quantity || 1));
    setLocation(normalizeLocation(confirmation.location) || 'indonesia');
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
    const approvedDesc =
      confirmation.actionType === 'create_rescue_proposal'
        ? 'Proposal sudah dibuat dan menunggu persetujuan pemilik. Cek di tab Permintaan & Tracking.'
        : confirmation.actionType === 'create_inquiry'
          ? 'Permintaan sudah dikirim ke pemilik barang. Tunggu balasan atau cek di Permintaan & Tracking.'
          : confirmation.actionType === 'update_listing'
            ? 'Status listing sudah diperbarui. Cek listing kamu di menu Barang Saya.'
            : 'Kebutuhan sudah disimpan. Langkah berikutnya, cek statusnya di tab Permintaan & Tracking.';
    return (
      <div className="rounded-xl border border-[#064E3B]/16 bg-[#ECFDF5] p-3.5 text-xs font-semibold text-[#064E3B] dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#A7F3D0]">
        <div className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
          <span>Disetujui. {approvedDesc}</span>
        </div>
      </div>
    );
  }

  if (status === 'cancelled') {
    return (
      <div className="rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] p-3.5 text-xs font-semibold text-[#3F5951] dark:border-[#A7F3D0]/14 dark:bg-[#092019] dark:text-[#A7D3C5]">
        <div className="flex items-center gap-2">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>Ditolak. Tidak ada data yang diubah.</span>
        </div>
      </div>
    );
  }

  const isStatusChange = confirmation.actionType === 'update_listing';
  const ownerDisplay =
    confirmation.owners && confirmation.owners.length > 0
      ? confirmation.owners
          .map((o) => `${o.ownerName} (${formatWeight(o.quantity, o.unit)}${o.location ? `, ${o.location}` : ''})`)
          .join(' · ')
      : confirmation.ownerName || 'Akun kamu sendiri';

  return (
    <div className="sl-bento-card space-y-3 rounded-2xl border border-[#064E3B]/14 bg-[#FAF8F2] p-4 text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#122921] dark:text-[#ECFDF5]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
          <div>
            <p className="font-heading text-base font-bold leading-snug text-[#064E3B] dark:text-[#6EE7B7]">
              {confirmation.title || 'Rencana Menunggu Persetujuan'}
            </p>
            <p className="mt-0.5 text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              {confirmation.summary}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#B45309]/25 bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E] dark:border-[#FDE68A]/25 dark:bg-[#2E2511] dark:text-[#FDE68A]">
          <Clock className="h-3 w-3" />
          Menunggu Persetujuan Manusia
        </span>
      </div>

      {!editing ? (
        <div className="grid gap-2.5 rounded-xl border border-[#064E3B]/12 bg-white p-3 text-xs font-semibold sm:grid-cols-2 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
          <div>
            <span className="block text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Bahan
            </span>
            <span>{confirmation.materialName || confirmation.requiredMaterial}</span>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Jumlah
            </span>
            <span className="font-mono tabular-nums">
              {formatWeight(Number(quantity) || confirmation.quantity, confirmation.unit)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Pemilik
            </span>
            <span className="break-words">{ownerDisplay}</span>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              {isStatusChange ? 'Status diusulkan' : 'Lokasi'}
            </span>
            <span>
              {isStatusChange
                ? confirmation.proposedStatus || '—'
                : formatLocationLabel(location)}
            </span>
          </div>
          <div className="sm:col-span-2">
            <span className="block text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Catatan
            </span>
            <span className="break-words">{notes.trim() || '—'}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 rounded-xl border border-[#064E3B]/12 bg-white p-3 text-xs font-semibold dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                Jumlah ({confirmation.unit})
              </label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#064E3B]/16 bg-[#F8FAF8] px-2.5 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Lokasi</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value as SupportedLocation)}
                className="w-full rounded-lg border border-[#064E3B]/16 bg-[#F8FAF8] px-2.5 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
            <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
              Catatan tambahan
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Bisa diambil akhir pekan atau butuh kondisi kering."
              className="w-full rounded-lg border border-[#064E3B]/16 bg-[#F8FAF8] px-2.5 py-1.5 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
            />
          </div>
          {formError && (
            <p className="text-xs font-semibold text-[#D12C4A] dark:text-[#FDA4AF]">{formError}</p>
          )}
        </div>
      )}

      <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
        Agen tidak dapat menyetujui atau menyimpan sendiri. Belum ada data yang berubah sebelum kamu menekan Setuju.
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const payload = buildPayload();
            if (payload) onConfirm(payload);
          }}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {busy ? 'Memproses...' : 'Setuju'}
        </button>

        {!isStatusChange && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-white px-4 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] disabled:opacity-60 dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            {editing ? 'Tutup Ubah' : 'Ubah'}
          </button>
        )}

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
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#D12C4A]/20 bg-[#FDE8EC] px-4 py-2 text-xs font-semibold text-[#A11D38] transition-colors hover:bg-[#FBD4DC] disabled:opacity-60 dark:border-[#FDA4AF]/20 dark:bg-[#3A1620] dark:text-[#FDA4AF]"
        >
          <XCircle className="h-3.5 w-3.5" />
          Tolak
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
  const badgeClass =
    item.listingGroup === 'FOOD'
      ? 'bg-[#FAF8F2] text-[#5D4E2E] dark:bg-[#192820] dark:text-[#E8DFC0]'
      : item.listingGroup === 'SERVICE'
        ? 'bg-[#EFE8D2] text-[#4C3F23] dark:bg-[#232016] dark:text-[#E8DFC0]'
        : 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]';
  const showImage =
    Boolean(item.imageUrl) &&
    !imgFailed &&
    (item.imageUrl.startsWith('/src/assets/images/') ||
      item.imageUrl.startsWith('data:image/') ||
      item.imageUrl.startsWith('http'));

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border border-[#064E3B]/14 bg-white dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] ${
        isAlternative ? 'border-dashed' : ''
      }`}
    >
      <div className="flex gap-3 p-3">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
          {showImage ? (
            <img
              src={item.imageUrl}
              alt={item.name}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full [&>div]:p-1.5 [&_span]:hidden [&_svg]:h-8 [&_svg]:w-8">
              <CategoryPlaceholderArt group={item.listingGroup} category={item.category} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-none ${badgeClass}`}
            >
              {item.listingGroup === 'FOOD' ? 'Organic' : item.listingGroup === 'SERVICE' ? 'Service' : 'Textile'}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              <MapPin className="h-3 w-3 text-[#047857] dark:text-[#6EE7B7]" />
              {item.locationLabel || formatLocationLabel(item.location)}
            </span>
          </div>

          <h4 className="line-clamp-2 text-sm font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
            {item.name}
          </h4>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
            <span className="font-mono tabular-nums">{formatWeight(item.quantity, item.unit)}</span>
            <span className="font-mono font-bold text-[#064E3B] dark:text-[#6EE7B7]">{item.priceText}</span>
            <span>{item.condition}</span>
          </div>
          <p className="truncate text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
            Dari: {item.ownerName}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[#064E3B]/10 bg-[#ECFDF5]/45 px-3 py-2 dark:border-[#A7F3D0]/12 dark:bg-[#092019]">
        {onOpenDetail && (
          <button
            type="button"
            onClick={() => onOpenDetail(item.id)}
            className="rounded-lg border border-[#064E3B]/14 bg-white px-2.5 py-1 text-[11px] font-bold text-[#172B25] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
          >
            Lihat Detail
          </button>
        )}
        <button
          type="button"
          onClick={() => onRequestItem(item)}
          className="inline-flex items-center gap-1 rounded-lg bg-[#064E3B] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#047857]"
        >
          <HeartHandshake className="h-3 w-3" />
          Minta Barang Ini
        </button>
      </div>
    </div>
  );
}

const FRIENDLY_TOOL_LABELS: Record<string, string> = {
  search_material_inventory: 'Cari stok tersedia',
  search_items: 'Cari stok tersedia',
  search_available_materials: 'Cari stok tersedia',
  search_public_catalog: 'Cari katalog publik',
  search_recipient_requirements: 'Baca daftar kebutuhan',
  check_material_compatibility: 'Cek kecocokan barang',
  evaluate_compatibility: 'Cek kecocokan barang',
  calculate_aggregation: 'Hitung gabungan stok',
  match_materials: 'Hitung gabungan stok',
  calculate_quantity_match: 'Hitung kecukupan jumlah',
  filter_by_location: 'Saring berdasarkan lokasi',
  queue_material_request_approval: 'Siapkan usulan kebutuhan',
  create_material_request: 'Siapkan usulan kebutuhan',
  queue_item_inquiry_approval: 'Siapkan usulan permintaan',
  create_rescue_proposal: 'Siapkan usulan proposal',
  update_material_status: 'Usulkan ubah status',
  update_listing: 'Usulkan ubah status',
  record_human_approval: 'Cek persetujuan manusia',
  approval_requests: 'Cek persetujuan manusia',
  execute_approved_rescue: 'Jalankan rencana disetujui',
  get_rescue_tracking: 'Cek status & pelacakan',
  get_request_status: 'Cek status & pelacakan',
  get_listing_details: 'Lihat rincian barang',
  check_availability: 'Cek ketersediaan stok',
  create_request: 'Catat permintaan disetujui',
  analyze_material: 'Analisis jenis material',
  detect_material_components: 'Kenali komponen bahan',
  classify_material: 'Kelompokkan material',
  assess_material_condition: 'Nilai kondisi material',
  check_special_handling: 'Cek penanganan khusus',
  sort_materials: 'Urutkan hasil pemilahan',
  create_activity_log: 'Catat riwayat proses',
};

function getFriendlyToolName(toolName?: string, fallbackLabel?: string): string {
  if (toolName && FRIENDLY_TOOL_LABELS[toolName]) {
    return FRIENDLY_TOOL_LABELS[toolName];
  }
  return fallbackLabel || 'Langkah proses';
}

export function ProcessStepsDrawer({ steps }: { steps: AgentExecutedStep[] }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#064E3B]/14 bg-[#F8FAF8] dark:border-[#A7F3D0]/16 dark:bg-[#092019]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-bold text-[#172B25] transition-colors hover:bg-[#ECFDF5]/70 dark:text-[#ECFDF5] dark:hover:bg-[#123128]/70"
      >
        <span>Lihat langkah AI ({steps.length})</span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        )}
      </button>
      {open && (
        <div className="space-y-2 border-t border-[#064E3B]/10 bg-white p-3 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]">
          {steps.map((step, idx) => (
            <div
              key={`${step.stepNumber || idx + 1}-${step.toolName || step.label}`}
              className="flex items-start justify-between gap-2 border-b border-dashed border-[#064E3B]/12 pb-2 last:border-b-0 last:pb-0 dark:border-[#A7F3D0]/14"
            >
              <div className="flex items-start gap-2 text-xs">
                {step.status === 'warning' ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309] dark:text-[#FCD34D]" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-bold text-[#172B25] dark:text-[#ECFDF5]">
                      {idx + 1}. {getFriendlyToolName(step.toolName, step.label)}
                    </p>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        step.status === 'warning'
                          ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2511] dark:text-[#FDE68A]'
                          : 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]'
                      }`}
                    >
                      {step.status === 'warning' ? 'Perlu perhatian' : 'Selesai'}
                    </span>
                  </div>
                  {step.detail && (
                    <p className="mt-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                      {step.detail}
                    </p>
                  )}
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold text-[#3F5951] tabular-nums dark:text-[#A7D3C5]">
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
  const [processingIdx, setProcessingIdx] = useState(0);

  const endOfChatRef = useRef<HTMLDivElement | null>(null);
  const sentInitialGoalRef = useRef<string | null>(null);
  const requestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      requestAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!sending) {
      setProcessingIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setProcessingIdx((prev) => (prev + 1) % AGENT_PROCESSING_MESSAGES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [sending]);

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
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setSending(false);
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

      requestAbortRef.current?.abort();
      const controller = new AbortController();
      requestAbortRef.current = controller;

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
        const res = await sendAgentMessage(
          session,
          {
            message: text,
            sessionId,
            state: conversationState,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;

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
          providerStatus: res.providerStatus,
          usedLlm: res.usedLlm,
          quickActions: res.quickActions,
          followUpSuggestions: res.followUpSuggestions,
        };

        setMessages((prev) => [...prev, agentMsg]);
      } catch (err) {
        if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
          return;
        }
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
        if (!controller.signal.aborted) {
          setSending(false);
        }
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
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setSending(false);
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

  const handleQueueItemRequest = async (item: AgentItemResult) => {
    const defaultLocation = normalizeLocation(item.location) || 'indonesia';
    try {
      const queued = await queueAgentApproval(session, {
        sessionId,
        action: {
          actionType: 'create_inquiry',
          materialId: item.id,
          quantity: item.quantity,
          location: defaultLocation,
          notes: `Halo, aku tertarik memanfaatkan ${item.name} di ${formatLocationLabel(defaultLocation)}.`,
        },
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `cf-${queued.action.actionId}`,
          role: 'agent',
          text: 'Sebelum permintaan dikirim ke pemilik barang, cek dulu rinciannya di bawah ini ya. Kamu bisa lanjutkan, ubah, atau batalkan.',
          timestamp: new Date().toISOString(),
          pendingConfirmation: queued.action,
          confirmationStatus: 'pending',
        },
      ]);
    } catch (err) {
      onNotify(
        toFriendlyErrorMessage(
          err instanceof Error ? err.message : undefined,
          'Belum bisa menyiapkan konfirmasi permintaan barang.',
        ),
        'error',
      );
    }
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
          id: `res-${Date.now()}`,
          role: 'agent',
          text: res.reply,
          timestamp: new Date().toISOString(),
          executedSteps: res.executedSteps,
          quickActions: wasApproved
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

      if (wasApproved) {
        onProposalCreated();
        onNotify('Disetujui. Lihat rincian dan langkah berikutnya di percakapan.', 'success');
      } else {
        onNotify('Ditolak. Tidak ada data yang diubah.', 'success');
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
      <div className="sl-dark-forest-panel flex flex-col justify-between gap-4 rounded-3xl p-5 text-white sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#99F6E4]/35 bg-white/95 shadow-sm">
            <BrandLogo variant="mark" sizeClass="h-8 w-8" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#99F6E4]">
              SECOND LIFE AI Agent · Seluruh Indonesia
            </p>
            <h1 className="sl-h2 text-white">
              Second Life AI Workspace
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#CCFBF1]/90">
              Intelligent analysis, material discovery, smart matching, dan penyusunan rekomendasi dengan persetujuanmu.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetConversation}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#064E3B] shadow-sm transition-colors hover:bg-[#D1FAE5] sm:self-center dark:bg-[#123128] dark:text-[#ECFDF5] dark:hover:bg-[#184034]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Mulai Percakapan Baru
        </button>
      </div>

      {/* Ringkasan konteks yang sedang diingat */}
      {hasMemoryContext(conversationState) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#064E3B]/14 bg-[#FAF8F2] px-3.5 py-2.5 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#122921] dark:text-[#ECFDF5]">
          <span className="font-bold">Sedang diingat:</span>
          {conversationState?.keyword && (
            <span className="rounded-lg border border-[#064E3B]/14 bg-white px-2.5 py-0.5 dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
              {conversationState.keyword}
            </span>
          )}
          {conversationState?.listingGroup && (
            <span className="rounded-lg border border-[#064E3B]/14 bg-white px-2.5 py-0.5 dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
              {conversationState.listingGroup}
            </span>
          )}
          {conversationState?.location && (
            <span className="rounded-lg border border-[#064E3B]/14 bg-white px-2.5 py-0.5 dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
              {conversationState.location === 'semua'
                ? 'Seluruh Indonesia'
                : formatLocationLabel(conversationState.location)}
            </span>
          )}
          {conversationState?.minQuantity && (
            <span className="rounded-lg border border-[#064E3B]/14 bg-white px-2.5 py-0.5 font-mono tabular-nums dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
              min. {formatWeight(conversationState.minQuantity, conversationState.unit || 'kg')}
            </span>
          )}
        </div>
      )}

      {/* Area Chat */}
      <div className="sl-bento-card flex flex-col overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-[#F8FAF8] dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
        <div className="max-h-[62vh] min-h-[380px] space-y-4 overflow-y-auto p-4 sm:p-5">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-gradient-to-br from-[#064E3B] to-[#047857] px-4 py-2.5 text-sm font-medium leading-relaxed text-white shadow-sm">
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                    <p className="mt-1 text-right text-[11px] font-medium text-white/80 tabular-nums">
                      {formatDateTimeId(msg.timestamp)}
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-2.5">
                <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0F3D3E]/12 bg-gradient-to-br from-[#ECFDF5] to-[#CCFBF1] dark:border-[#99F6E4]/20 dark:from-[#0F3D3E]/80 dark:to-[#064E3B]/60">
                  <BrandLogo variant="mark" sizeClass="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div
                    className={`rounded-2xl rounded-tl-sm border border-[#064E3B]/12 p-4 shadow-[0_6px_18px_rgba(6,78,59,0.06)] dark:border-[#A7F3D0]/14 ${
                      msg.isError ? 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A1620] dark:text-[#FDA4AF]' : 'bg-white text-[#172B25] dark:bg-[#0E2720] dark:text-[#ECFDF5]'
                    }`}
                  >
                    {msg.providerStatus && !msg.isError && (
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                            msg.usedLlm
                              ? 'border-[#047857]/20 bg-[#D1FAE5] text-[#064E3B] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#6EE7B7]'
                              : 'border-[#B45309]/20 bg-[#FEF3C7] text-[#92400E] dark:border-[#FDE68A]/20 dark:bg-[#2E2511] dark:text-[#FDE68A]'
                          }`}
                        >
                          {msg.usedLlm ? 'AI Agent' : 'Mode cadangan'}
                        </span>
                      </div>
                    )}

                    <p className="whitespace-pre-wrap text-sm font-medium leading-relaxed">
                      {msg.text}
                    </p>

                    {msg.notice && (
                      <div className="mt-3 rounded-lg border border-[#064E3B]/12 bg-[#FAF8F2] px-3 py-2 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#122921] dark:text-[#ECFDF5]">
                        {msg.notice}
                      </div>
                    )}

                    {/* Kartu Hasil Barang */}
                    {msg.items && msg.items.length > 0 && (
                      <div className="mt-3 space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#064E3B] dark:text-[#6EE7B7]">
                          <Package className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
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
                      <div className="mt-4 space-y-2 rounded-xl border border-dashed border-[#047857]/30 bg-[#ECFDF5]/40 p-3 dark:border-[#6EE7B7]/25 dark:bg-[#123128]/60">
                        <p className="text-xs font-bold text-[#064E3B] dark:text-[#6EE7B7]">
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
                            className="space-y-2 rounded-xl border border-[#064E3B]/12 bg-[#FAF8F2] p-3.5 dark:border-[#A7F3D0]/14 dark:bg-[#122921]"
                          >
                            <div className="flex items-center gap-2">
                              <Lightbulb className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                              <h4 className="font-heading text-base font-bold leading-snug text-[#064E3B] dark:text-[#6EE7B7]">
                                {rec.title}
                              </h4>
                            </div>
                            <ul className="space-y-1 pl-4 text-xs font-medium leading-relaxed text-[#172B25] list-disc dark:text-[#ECFDF5]">
                              {rec.ideas.map((idea, idx) => (
                                <li key={idx}>{idea}</li>
                              ))}
                            </ul>
                            <div className="space-y-1 border-t border-[#064E3B]/10 pt-2 text-[11px] font-medium text-[#3F5951] dark:border-[#A7F3D0]/12 dark:text-[#A7D3C5]">
                              <p>
                                <span className="font-bold text-[#172B25] dark:text-[#ECFDF5]">Catatan kondisi:</span>{' '}
                                {rec.conditionNote}
                              </p>
                              <p>
                                <span className="font-bold text-[#172B25] dark:text-[#ECFDF5]">Keamanan:</span>{' '}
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
                          const badgeClass =
                            st.kind === 'proposal'
                              ? 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]'
                              : st.kind === 'inquiry'
                                ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2511] dark:text-[#FDE68A]'
                                : 'bg-[#ECFDF5] text-[#047857] dark:bg-[#123128] dark:text-[#A7F3D0]';
                          const kindLabel =
                            st.kind === 'proposal'
                              ? 'Proposal'
                              : st.kind === 'inquiry'
                                ? 'Pesan Barang'
                                : 'Permintaan';
                          return (
                            <div
                              key={`${st.kind}-${st.id}`}
                              className="rounded-xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3 text-xs dark:border-[#A7F3D0]/14 dark:bg-[#092019]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="flex flex-wrap items-center gap-1.5 font-bold text-[#172B25] dark:text-[#ECFDF5]">
                                  <span
                                    className={`rounded-md border border-[#064E3B]/14 px-1.5 py-0.5 text-[11px] font-semibold dark:border-[#A7F3D0]/16 ${badgeClass}`}
                                  >
                                    {kindLabel}
                                  </span>
                                  {st.code && (
                                    <span className="font-mono text-[11px] text-[#3F5951] dark:text-[#A7D3C5]">
                                      {st.code}
                                    </span>
                                  )}
                                  <span>{st.title}</span>
                                </span>
                                <span className="rounded-md border border-[#064E3B]/14 bg-white px-2 py-0.5 text-[11px] font-bold text-[#064E3B] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#6EE7B7]">
                                  {st.statusLabel}
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                                {st.quantityText && <span>{st.quantityText}</span>}
                                {st.locationLabel && <span>{st.locationLabel}</span>}
                                <span>{formatDateTimeId(st.updatedAt)}</span>
                              </div>
                              {st.note && (
                                <p className="mt-1 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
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
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-[#ECFDF5] px-3 py-1.5 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#047857] dark:hover:text-white"
                          >
                            <span>{qa.label}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    )}

                    <p className="mt-2 text-[11px] font-medium text-[#3F5951] tabular-nums dark:text-[#A7D3C5]">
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
                          className="rounded-full border border-[#064E3B]/16 bg-[#ECFDF5] px-3 py-1 text-[11px] font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60 dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184034]"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Rencana Otonom Multi-Langkah */}
                  {msg.plan && msg.plan.length > 0 && (
                    <div className="rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5]/45 p-3 text-xs dark:border-[#A7F3D0]/14 dark:bg-[#123128]/60">
                      <p className="mb-1.5 text-[11px] font-bold text-[#064E3B] dark:text-[#6EE7B7]">
                        Rencana Agen ({msg.plan.length} langkah):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.plan.map((p) => (
                          <span
                            key={`${p.step}-${p.toolName}`}
                            className={`rounded-md border border-[#064E3B]/14 px-2 py-0.5 text-[11px] font-bold dark:border-[#A7F3D0]/16 ${
                              p.status === 'waiting_approval'
                                ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2511] dark:text-[#FDE68A]'
                                : 'bg-white text-[#172B25] dark:bg-[#0E2720] dark:text-[#ECFDF5]'
                            }`}
                          >
                            {p.step}. {p.label}
                            {p.status === 'waiting_approval' ? ' · Menunggu Persetujuan' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Lihat langkah AI (hanya tool yang benar-benar dipanggil) */}
                  {msg.executedSteps && msg.executedSteps.length > 0 && (
                    <ProcessStepsDrawer steps={msg.executedSteps} />
                  )}
                </div>
              </div>
            );
          })}

          {showInitialSuggestions && (
            <div className="rounded-2xl border border-[#064E3B]/12 bg-white/90 p-4 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
              <p className="font-heading mb-2.5 text-sm font-bold text-[#064E3B] dark:text-[#6EE7B7]">
                Pertanyaan yang bisa langsung dicoba:
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSendMessage(q)}
                    className="rounded-full border border-[#064E3B]/14 bg-[#ECFDF5]/70 px-3.5 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184034]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {sending && (
            <div className="flex items-start gap-2.5">
              <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0F3D3E]/12 bg-gradient-to-br from-[#ECFDF5] to-[#CCFBF1] dark:border-[#99F6E4]/20 dark:from-[#0F3D3E]/80 dark:to-[#064E3B]/60">
                <BrandLogo variant="mark" sizeClass="h-5 w-5" loadingSpin />
              </div>
              <div className="rounded-2xl rounded-tl-sm border border-[#0F3D3E]/12 bg-white px-4 py-2 dark:border-[#99F6E4]/14 dark:bg-[#0D2B28]">
                <SecondLifeInlineLoader
                  variant="search"
                  compact
                  messageOverride={AGENT_PROCESSING_MESSAGES[processingIdx]}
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
          className="border-t border-[#064E3B]/10 bg-white p-3 sm:p-4 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]"
        >
          <div className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              disabled={sending}
              enterKeyHint="send"
              placeholder='Tulis kebutuhanmu, contoh: "Aku butuh kardus di Surabaya" atau "Cara memanfaatkan botol plastik"'
              className="flex-1 resize-none rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3.5 py-2.5 text-base font-medium leading-relaxed text-[#172B25] placeholder:text-[#3F5951]/70 outline-none focus:border-[#047857] focus:ring-2 focus:ring-[#047857]/15 disabled:opacity-60 sm:text-sm dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#8FB0A6]"
            />
            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              className="inline-flex h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-4 text-sm font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-55 sm:px-5"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </div>
          <p className="mt-2 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
            SECOND LIFE AI menyusun rekomendasi berdasarkan data komunitas. Setiap permintaan tetap menunggu konfirmasimu sebelum dikirim.
          </p>
        </form>
      </div>
    </div>
  );
}
