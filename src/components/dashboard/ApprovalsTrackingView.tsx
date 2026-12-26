import { useCallback, useEffect, useRef, useState } from 'react';
import { ContextualSkeleton, SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';
import {
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  Lock,
  MessageSquareWarning,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Truck,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  apiRequest,
  confirmItemUtilization,
  type ApiUser,
  type ItemRequestRecord,
  type ProposalRecord,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  formatDateTimeId,
  formatWeight,
  PROPOSAL_STATUS_LABELS,
  TRACKING_STAGES,
} from '../../shared/constants.ts';

interface ApprovalsTrackingViewProps {
  session: SessionConfig;
  user: ApiUser;
  refreshTick: number;
  onDataChanged: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const STAGE_KEY_TO_INDEX: Record<string, number> = {
  pending_approval: 2,
  revision_requested: 2,
  rejected: 2,
  approved: 3,
  preparing_distribution: 4,
  in_transit: 5,
  received: 6,
  utilization_confirmed: 7,
  completed: 8,
};

const REQUEST_STATUS_BG: Record<string, string> = {
  pending: 'bg-[#FAF8F2] text-[#172B25] dark:bg-[#2A2312] dark:text-[#FDE68A]',
  accepted: 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]',
  processing: 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]',
  ready_for_pickup: 'bg-[#A7F3D0] text-[#064E3B] dark:bg-[#047857] dark:text-white',
  completed: 'bg-[#064E3B] text-white dark:bg-[#047857] dark:text-white',
  rejected: 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]',
  cancelled: 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]',
};

type ViewTab = 'incoming' | 'outgoing' | 'proposals';

export function ApprovalsTrackingView({
  session,
  user,
  refreshTick,
  onDataChanged,
  onNotify,
}: ApprovalsTrackingViewProps) {
  const [activeTab, setActiveTab] = useState<ViewTab>('incoming');
  const [incomingRequests, setIncomingRequests] = useState<ItemRequestRecord[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<ItemRequestRecord[]>([]);
  const [proposals, setProposals] = useState<ProposalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);

  // Human Approval confirmation for direct item requests
  const [confirmAction, setConfirmAction] = useState<{
    req: ItemRequestRecord;
    status: string;
    label: string;
  } | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [pickupNote, setPickupNote] = useState('');

  // Proposal modals
  const [reasonModal, setReasonModal] = useState<{
    proposalId: number;
    decision: 'rejected' | 'revision_requested';
    title: string;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');

  const [utilModal, setUtilModal] = useState<number | null>(null);
  const [utilForm, setUtilForm] = useState({
    utilizationType: 'Tas Patchwork & Pouch UMKM',
    description: '',
    evidenceUrl: '',
  });

  // Separate utilization confirmation for direct item requests
  const [directUtilModal, setDirectUtilModal] = useState<ItemRequestRecord | null>(null);
  const [directUtilNote, setDirectUtilNote] = useState('');
  const [expandedHistoryId, setExpandedHistoryId] = useState<number | null>(null);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const [reqRes, propRes] = await Promise.all([
        apiRequest<{ incoming: ItemRequestRecord[]; outgoing: ItemRequestRecord[] }>(
          session,
          '/api/item-requests',
          { signal: controller.signal },
        ),
        apiRequest<{ proposals: ProposalRecord[] }>(session, '/api/proposals', {
          signal: controller.signal,
        }),
      ]);
      if (controller.signal.aborted) return;
      setIncomingRequests(reqRes.incoming || []);
      setOutgoingRequests(reqRes.outgoing || []);
      setProposals(propRes.proposals || []);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Gagal memuat permintaan.';
      setLoadError(msg);
      onNotify(msg, 'error');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [session, onNotify]);

  useEffect(() => {
    load();
    return () => {
      loadAbortRef.current?.abort();
    };
  }, [load, refreshTick]);

  useEffect(() => {
    if (!confirmAction && !reasonModal && !utilModal && !directUtilModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busyId !== null) return;
      setConfirmAction(null);
      setReasonModal(null);
      setUtilModal(null);
      setDirectUtilModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmAction, reasonModal, utilModal, directUtilModal, busyId]);

  const handleConfirmDirectAction = async () => {
    if (!confirmAction) return;
    setBusyId(confirmAction.req.id);
    try {
      await apiRequest(session, `/api/item-requests/${confirmAction.req.id}/status`, {
        method: 'PATCH',
        body: {
          status: confirmAction.status,
          note: actionNote.trim(),
          pickupNote: pickupNote.trim(),
        },
      });
      onNotify(`Status permintaan diubah menjadi "${confirmAction.label}".`, 'success');
      setConfirmAction(null);
      setActionNote('');
      setPickupNote('');
      await load();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status permintaan.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (
    proposalId: number,
    decision: 'approved' | 'rejected' | 'revision_requested',
    reason = '',
  ) => {
    setBusyId(proposalId);
    try {
      await apiRequest(session, `/api/proposals/${proposalId}/approve`, {
        method: 'POST',
        body: { decision, reason },
      });
      onNotify(
        decision === 'approved'
          ? 'Persetujuanmu sudah tercatat!'
          : decision === 'rejected'
            ? 'Proposal ditolak dan alasan sudah disimpan.'
            : 'Permintaan revisi sudah dicatat.',
        'success',
      );
      setReasonModal(null);
      setReasonText('');
      await load();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan keputusan.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleTrackingStep = async (
    proposalId: number,
    nextStatus: 'preparing_distribution' | 'in_transit' | 'received' | 'completed',
    notes: string,
  ) => {
    setBusyId(proposalId);
    try {
      await apiRequest(session, `/api/proposals/${proposalId}/tracking`, {
        method: 'POST',
        body: { nextStatus, notes },
      });
      onNotify('Status pengiriman sudah diperbarui.', 'success');
      await load();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitUtilization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!utilModal) return;
    setBusyId(utilModal);
    try {
      await apiRequest(session, `/api/proposals/${utilModal}/utilization`, {
        method: 'POST',
        body: utilForm,
      });
      onNotify('Laporan pemanfaatan terkirim. Terima kasih!', 'success');
      setUtilModal(null);
      setUtilForm({
        utilizationType: 'Tas Patchwork & Pouch UMKM',
        description: '',
        evidenceUrl: '',
      });
      await load();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim laporan.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDirectUtilization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUtilModal) return;
    setBusyId(directUtilModal.id);
    try {
      const res = await confirmItemUtilization(session, directUtilModal.id, directUtilNote.trim());
      onNotify(res.message || 'Konfirmasi pemanfaatan berhasil disimpan!', 'success');
      setDirectUtilModal(null);
      setDirectUtilNote('');
      await load();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan konfirmasi pemanfaatan.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const renderDirectRequestCard = (req: ItemRequestRecord, isIncoming: boolean) => {
    const statusCls = REQUEST_STATUS_BG[req.status] || 'bg-white';
    const nextActions: Array<{ status: string; label: string; bg: string }> = [];

    if (isIncoming) {
      if (req.status === 'pending') {
        nextActions.push({ status: 'accepted', label: 'Diterima', bg: 'bg-[#064E3B] text-white hover:bg-[#047857]' });
        nextActions.push({ status: 'rejected', label: 'Ditolak', bg: 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]' });
      } else if (req.status === 'accepted') {
        nextActions.push({ status: 'processing', label: 'Diproses', bg: 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]' });
        nextActions.push({ status: 'cancelled', label: 'Batalkan', bg: 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]' });
      } else if (req.status === 'processing') {
        nextActions.push({ status: 'ready_for_pickup', label: 'Siap Diserahkan', bg: 'bg-[#FAF8F2] text-[#064E3B] border border-[#064E3B]/15 dark:bg-[#123128] dark:text-[#ECFDF5]' });
        nextActions.push({ status: 'cancelled', label: 'Batalkan', bg: 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]' });
      } else if (req.status === 'ready_for_pickup') {
        nextActions.push({ status: 'completed', label: 'Selesai', bg: 'bg-[#064E3B] text-white hover:bg-[#047857]' });
      }
    } else {
      if (req.status === 'pending' || req.status === 'accepted') {
        nextActions.push({ status: 'cancelled', label: 'Batalkan Permintaan', bg: 'bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]' });
      } else if (req.status === 'ready_for_pickup') {
        nextActions.push({ status: 'completed', label: 'Konfirmasi Selesai', bg: 'bg-[#064E3B] text-white hover:bg-[#047857]' });
      }
    }

    return (
      <div key={req.id} className="sl-bento-card space-y-3 rounded-3xl border border-[#064E3B]/12 bg-white p-5 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className={`inline-block rounded-md border border-[#064E3B]/12 px-2.5 py-0.5 text-xs font-bold ${statusCls}`}>
              {req.statusLabel}
            </span>
            <h3 className="font-heading mt-1.5 text-lg font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
              {req.materialName}
            </h3>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Jumlah diminta: <strong className="text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">{formatWeight(req.requestedQuantity, req.materialUnit)}</strong> · {formatDateTimeId(req.createdAt)}
            </p>
          </div>
          <div className="text-xs font-medium text-[#3F5951] sm:text-right dark:text-[#A7D3C5]">
            <p>{isIncoming ? 'Pemohon:' : 'Pemilik:'}</p>
            <p className="font-bold text-[#172B25] dark:text-[#ECFDF5]">
              {isIncoming ? req.requesterName : req.ownerName}
            </p>
            {req.stockDeducted && (
              <p className="mt-1 text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                Stok sudah dialokasikan
              </p>
            )}
          </div>
        </div>

        {req.message && (
          <div className="rounded-xl border border-[#064E3B]/10 bg-[#ECFDF5]/50 p-3 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/12 dark:bg-[#123128]/70 dark:text-[#ECFDF5]">
            <strong>Pesan:</strong> {req.message}
          </div>
        )}
        {req.ownerNote && (
          <div className="rounded-xl border border-[#064E3B]/10 bg-[#FAF8F2] p-3 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/12 dark:bg-[#1B241E] dark:text-[#E8DFC0]">
            <strong>Catatan pemilik:</strong> {req.ownerNote}
          </div>
        )}
        {req.pickupNote && (
          <div className="rounded-xl border border-[#064E3B]/10 bg-[#ECFDF5]/70 p-3 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/12 dark:bg-[#123128] dark:text-[#A7F3D0]">
            <strong>Jadwal / titik ambil:</strong> {req.pickupNote}
          </div>
        )}
        {req.status === 'completed' && (
          <div
            className={`rounded-xl border border-[#064E3B]/12 p-3 text-xs font-medium dark:border-[#A7F3D0]/14 dark:text-[#ECFDF5] ${
              req.utilizationConfirmedAt
                ? 'bg-[#ECFDF5] dark:bg-[#123128]'
                : 'bg-[#FAF8F2] dark:bg-[#232016]'
            }`}
          >
            {req.utilizationConfirmedAt ? (
              <>
                <strong className="text-[#047857] dark:text-[#6EE7B7]">Pemanfaatan Dikonfirmasi</strong> ({formatDateTimeId(req.utilizationConfirmedAt)}): {req.utilizationNote}
              </>
            ) : (
              <span>
                <strong>Menunggu Konfirmasi Pemanfaatan:</strong> Barang sudah diterima, namun belum dilaporkan bagaimana pemanfaatannya.
              </span>
            )}
          </div>
        )}

        {req.statusHistory && req.statusHistory.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setExpandedHistoryId((prev) => (prev === req.id ? null : req.id))}
              className="text-[11px] font-bold text-[#047857] underline underline-offset-2 dark:text-[#6EE7B7]"
            >
              {expandedHistoryId === req.id ? 'Sembunyikan riwayat status' : `Lihat riwayat status (${req.statusHistory.length})`}
            </button>
            {expandedHistoryId === req.id && (
              <div className="space-y-1.5 rounded-xl border border-[#064E3B]/10 bg-[#F8FAF8] p-3 text-[11px] dark:border-[#A7F3D0]/12 dark:bg-[#092019]">
                {req.statusHistory.map((h) => (
                  <div key={h.id} className="flex flex-wrap justify-between gap-1 border-b border-[#064E3B]/10 pb-1 last:border-b-0 last:pb-0 dark:border-[#A7F3D0]/12">
                    <div>
                      <strong className="text-[#172B25] dark:text-[#ECFDF5]">{h.toStatusLabel}</strong>
                      {h.note && <span className="text-[#3F5951] dark:text-[#A7D3C5]"> — {h.note}</span>}
                    </div>
                    <span className="font-medium text-[#3F5951] tabular-nums dark:text-[#A7D3C5]">
                      {formatDateTimeId(h.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {(nextActions.length > 0 || (!isIncoming && req.status === 'completed' && !req.utilizationConfirmedAt)) && (
          <div className="flex flex-wrap gap-2 border-t border-[#064E3B]/10 pt-3 dark:border-[#A7F3D0]/12">
            {nextActions.map((act) => (
              <button
                key={act.status}
                type="button"
                disabled={busyId === req.id}
                onClick={() => {
                  setActionNote('');
                  setPickupNote(req.pickupNote || '');
                  setConfirmAction({ req, status: act.status, label: act.label });
                }}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${act.bg}`}
              >
                {act.label}
              </button>
            ))}
            {!isIncoming && req.status === 'completed' && !req.utilizationConfirmedAt && (
              <button
                type="button"
                disabled={busyId === req.id}
                onClick={() => {
                  setDirectUtilNote('');
                  setDirectUtilModal(req);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-[#FAF8F2] px-4 py-2 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60 dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]"
              >
                <FileCheck2 className="h-4 w-4" /> Konfirmasi Pemanfaatan
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 sl-page-enter">
      <div className="sl-bento-card rounded-3xl border border-[#064E3B]/12 bg-gradient-to-br from-[#ECFDF5] via-[#F8FAF8] to-[#D1FAE5]/40 p-5 sm:p-6 dark:border-[#A7F3D0]/14 dark:from-[#0E2720] dark:via-[#112C24] dark:to-[#123128]">
        <h1 className="font-heading text-xl font-bold tracking-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
          Permintaan &amp; Tracking
        </h1>
        <p className="mt-1 text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
          Kelola permintaan barang masuk, permintaan yang kamu ajukan, dan proposal gabungan. Stok dikurangi otomatis hanya saat pemilik menyetujui.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'incoming' as const, label: `Permintaan Masuk (${incomingRequests.length})` },
          { key: 'outgoing' as const, label: `Permintaan Keluar (${outgoingRequests.length})` },
          { key: 'proposals' as const, label: `Proposal Gabungan (${proposals.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === t.key
                ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                : 'border border-[#064E3B]/12 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <ContextualSkeleton variant="list" count={4} label="Memuat daftar persetujuan & pelacakan..." />
      ) : loadError ? (
        <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#D12C4A]/25 bg-white p-8 text-center dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]">
          <p className="text-sm font-semibold text-[#A11D38] dark:text-[#FECDD3]">{loadError}</p>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] dark:bg-[#047857]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </button>
        </div>
      ) : activeTab === 'incoming' ? (
        incomingRequests.length === 0 ? (
          <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#047857] dark:bg-[#123128] dark:text-[#6EE7B7]">
              <ClipboardList className="h-7 w-7" strokeWidth={1.7} />
            </div>
            <p className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Belum ada permintaan masuk.</p>
            <p className="text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Saat seseorang mengajukan permintaan untuk barangmu, daftarnya akan muncul di sini.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {incomingRequests.map((req) => renderDirectRequestCard(req, true))}
          </div>
        )
      ) : activeTab === 'outgoing' ? (
        outgoingRequests.length === 0 ? (
          <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#047857] dark:bg-[#123128] dark:text-[#6EE7B7]">
              <PackageCheck className="h-7 w-7" strokeWidth={1.7} />
            </div>
            <p className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Belum ada permintaan keluar.</p>
            <p className="text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Ajukan permintaan dari halaman detail barang untuk mulai mendapatkan barang yang kamu butuhkan.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {outgoingRequests.map((req) => renderDirectRequestCard(req, false))}
          </div>
        )
      ) : proposals.length === 0 ? (
        <div className="sl-bento-card rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
          <ShieldCheck className="mx-auto h-10 w-10 text-[#047857] dark:text-[#6EE7B7]" />
          <p className="font-heading mt-2 text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Belum ada proposal gabungan aktif</p>
          <p className="mt-1 text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
            Buat proposal dari halaman <strong>SECOND LIFE Agent</strong> atau <strong>Kebutuhan &amp; Cocok</strong>.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {busyId !== null && <SecondLifeInlineLoader variant="request" compact />}
          {proposals.map((prop) => {
            const stageIdx = STAGE_KEY_TO_INDEX[prop.status] ?? 2;
            const myOwnerItem = prop.items.find((i) => i.ownerId === user.id);
            const isSeeker = prop.seekerId === user.id;
            const canDecide =
              (prop.status === 'pending_approval' || prop.status === 'revision_requested') &&
              (Boolean(myOwnerItem && myOwnerItem.ownerApprovalStatus !== 'approved') ||
                Boolean(isSeeker && !prop.approvalSummary.seekerApproved));
            const statusLabel = PROPOSAL_STATUS_LABELS[prop.status] || prop.status;

            return (
              <div key={prop.id} className="sl-bento-card overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
                <div className="flex flex-col justify-between gap-3 border-b border-[#064E3B]/10 bg-[#ECFDF5] p-5 lg:flex-row lg:items-start dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span className="rounded border border-[#064E3B]/14 bg-white px-2 py-0.5 font-mono text-[#064E3B] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#A7F3D0]">
                        {prop.proposalCode}
                      </span>
                      <span className="rounded border border-[#064E3B]/14 bg-[#FAF8F2] px-2 py-0.5 text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]">
                        {statusLabel}
                      </span>
                      <span className="text-[#3F5951] tabular-nums dark:text-[#B4CDC6]">
                        Skor {Math.round(prop.compatibilityScore)}/100
                      </span>
                    </div>
                    <h2 className="font-heading text-lg font-bold leading-snug text-[#172B25] sm:text-xl dark:text-[#ECFDF5]">
                      {prop.requiredMaterial}
                    </h2>
                    <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">{prop.proposalSummary}</p>
                  </div>
                  <div className="shrink-0 lg:text-right">
                    <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Total / Target</p>
                    <p className="font-mono text-2xl font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                      {formatWeight(prop.totalQuantity, prop.unit)}
                      <span className="text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                        {' '}/ {formatWeight(prop.requiredQuantity, prop.unit)}
                      </span>
                    </p>
                    <p className="text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                      Penerima: {prop.seekerOrg || prop.seekerName}
                    </p>
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  <div
                    className={`flex items-center gap-2 rounded-xl border border-[#064E3B]/12 p-3 text-xs font-semibold dark:border-[#A7F3D0]/14 ${
                      prop.approvalSummary.allApproved
                        ? 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]'
                        : 'bg-[#FAF8F2] text-[#172B25] dark:bg-[#123128]/70 dark:text-[#EAF4F1]'
                    }`}
                  >
                    {prop.approvalSummary.allApproved ? (
                      <>
                        <Unlock className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                        <span>
                          Semua pihak sudah setuju! Kontak koordinasi dibuka ({prop.seekerPhone || 'Tersedia'}).
                        </span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4 shrink-0 text-[#064E3B] dark:text-[#A7F3D0]" />
                        <span>
                          Kontak pribadi disembunyikan sampai semua pemilik ({prop.approvalSummary.approvedOwners}/{prop.approvalSummary.totalOwners}) dan penerima ({prop.approvalSummary.seekerApproved ? '1/1' : '0/1'}) menekan Setujui.
                        </span>
                      </>
                    )}
                  </div>

                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {prop.items.map((item) => (
                      <div key={item.id} className="space-y-1 rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3.5 text-xs dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                            {item.ownerOrg || item.ownerName}
                          </span>
                          <span className="shrink-0 font-mono font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                            {formatWeight(item.allocatedQuantity, prop.unit)}
                          </span>
                        </div>
                        <p className="font-semibold text-[#172B25] dark:text-[#EAF4F1]">{item.materialName}</p>
                        {item.ownerPhone && (
                          <p className="font-mono text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                            Kontak: {item.ownerPhone}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {(prop.status === 'pending_approval' || prop.status === 'revision_requested') && (
                    <div className="space-y-3 rounded-2xl border border-[#064E3B]/12 bg-[#FAF8F2] p-4 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
                      <p className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                        Keputusan Akun: {user.name}
                      </p>
                      {canDecide ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyId === prop.id}
                            onClick={() => handleDecision(prop.id, 'approved')}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                          >
                            <CheckCircle2 className="h-4 w-4" /> Setujui Proposal
                          </button>
                          <button
                            type="button"
                            disabled={busyId === prop.id}
                            onClick={() =>
                              setReasonModal({
                                proposalId: prop.id,
                                decision: 'revision_requested',
                                title: 'Minta Revisi',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-white px-4 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
                          >
                            <MessageSquareWarning className="h-4 w-4" /> Minta Revisi
                          </button>
                          <button
                            type="button"
                            disabled={busyId === prop.id}
                            onClick={() =>
                              setReasonModal({
                                proposalId: prop.id,
                                decision: 'rejected',
                                title: 'Tolak Proposal',
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#D12C4A]/20 bg-[#FDE8EC] px-4 py-2 text-xs font-semibold text-[#A11D38] transition-colors dark:bg-[#3A161F] dark:text-[#FECDD3]"
                          >
                            <XCircle className="h-4 w-4" /> Tolak
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                          Akun ini sudah menyetujui atau sedang menunggu konfirmasi dari pihak lainnya.
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <p className="font-heading mb-2 text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                      Perjalanan Barang (9 Tahap)
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
                      {TRACKING_STAGES.map((label, idx) => {
                        const completed = idx <= stageIdx && prop.status !== 'rejected';
                        const active = idx === stageIdx && prop.status !== 'rejected';
                        return (
                          <div
                            key={label}
                            className={`rounded-xl border border-[#064E3B]/12 p-2 text-[11px] font-semibold leading-tight dark:border-[#A7F3D0]/14 ${
                              active
                                ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                                : completed
                                  ? 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]'
                                  : 'bg-white text-[#3F5951] dark:bg-[#0E2720] dark:text-[#B4CDC6]'
                            }`}
                          >
                            <span className="font-mono block opacity-75">{idx + 1}.</span>
                            {label}
                          </div>
                        );
                      })}
                    </div>

                    {prop.status !== 'rejected' &&
                      prop.status !== 'completed' &&
                      prop.approvalSummary.allApproved && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {prop.status === 'approved' && (
                            <button
                              type="button"
                              disabled={busyId === prop.id}
                              onClick={() =>
                                handleTrackingStep(prop.id, 'preparing_distribution', 'Barang sedang dikemas dan disiapkan.')
                              }
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                            >
                              <Truck className="h-4 w-4" /> Siapkan Distribusi
                            </button>
                          )}
                          {(prop.status === 'approved' || prop.status === 'preparing_distribution') && (
                            <button
                              type="button"
                              disabled={busyId === prop.id}
                              onClick={() =>
                                handleTrackingStep(prop.id, 'in_transit', 'Barang sudah diserahkan ke kurir atau penjemput.')
                              }
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                            >
                              <Truck className="h-4 w-4" /> Tandai Dikirim
                            </button>
                          )}
                          {prop.status === 'in_transit' && isSeeker && (
                            <button
                              type="button"
                              disabled={busyId === prop.id}
                              onClick={() =>
                                handleTrackingStep(prop.id, 'received', 'Barang sudah diterima dan dicek oleh penerima.')
                              }
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                            >
                              <PackageCheck className="h-4 w-4" /> Konfirmasi Diterima
                            </button>
                          )}
                          {prop.status === 'received' && isSeeker && (
                            <button
                              type="button"
                              disabled={busyId === prop.id}
                              onClick={() => setUtilModal(prop.id)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-[#FAF8F2] px-4 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#ECFDF5]"
                            >
                              <FileCheck2 className="h-4 w-4" /> Kirim Laporan Pemanfaatan
                            </button>
                          )}
                          {prop.status === 'utilization_confirmed' && (
                            <button
                              type="button"
                              disabled={busyId === prop.id}
                              onClick={() =>
                                handleTrackingStep(prop.id, 'completed', 'Proses penyelamatan selesai.')
                              }
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                            >
                              <CheckCircle2 className="h-4 w-4" /> Tandai Selesai
                            </button>
                          )}
                        </div>
                      )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Konfirmasi Human Approval untuk Permintaan Langsung */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (busyId === null) setConfirmAction(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sl-modal-surface max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]"
          >
            <h3 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
              Konfirmasi: {confirmAction.label}
            </h3>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Barang: <strong>{confirmAction.req.materialName}</strong> ({formatWeight(confirmAction.req.requestedQuantity, confirmAction.req.materialUnit)})
            </p>
            {confirmAction.status === 'accepted' && (
              <p className="rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] p-3 text-xs font-semibold text-[#064E3B] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#A7F3D0]">
                Saat kamu menekan Lanjutkan, stok barang akan otomatis dikurangi sesuai jumlah yang diminta.
              </p>
            )}
            {confirmAction.status === 'cancelled' && confirmAction.req.stockDeducted && (
              <p className="rounded-xl border border-[#064E3B]/12 bg-[#FAF8F2] p-3 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#232016] dark:text-[#E8DFC0]">
                Stok yang sebelumnya terpotong akan otomatis dikembalikan ke barangmu.
              </p>
            )}
            <div>
              <label className="mb-1 block text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">Catatan (opsional)</label>
              <textarea
                rows={2}
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder="Tulis catatan singkat untuk pihak lainnya..."
                className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] p-2.5 text-xs font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </div>
            {(confirmAction.status === 'accepted' || confirmAction.status === 'ready_for_pickup') && (
              <div>
                <label className="mb-1 block text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                  Jadwal / Titik Penyerahan (opsional)
                </label>
                <input
                  value={pickupNote}
                  onChange={(e) => setPickupNote(e.target.value)}
                  placeholder="Contoh: Besok sore di depan taman kota"
                  className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-xs font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === confirmAction.req.id}
                onClick={() => setConfirmAction(null)}
                className="sl-btn-secondary min-h-[38px] rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                Batalkan
              </button>
              <button
                type="button"
                disabled={busyId === confirmAction.req.id}
                onClick={handleConfirmDirectAction}
                className="min-h-[38px] rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
              >
                {busyId === confirmAction.req.id ? 'Menyimpan...' : 'Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alasan Proposal */}
      {reasonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (busyId === null) {
              setReasonModal(null);
              setReasonText('');
            }
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sl-modal-surface max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]"
          >
            <h3 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">{reasonModal.title}</h3>
            <textarea
              rows={3}
              required
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder="Tulis alasan singkat..."
              className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] p-3 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === reasonModal.proposalId}
                onClick={() => {
                  setReasonModal(null);
                  setReasonText('');
                }}
                className="sl-btn-secondary min-h-[38px] rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!reasonText.trim() || busyId === reasonModal.proposalId}
                onClick={() =>
                  handleDecision(reasonModal.proposalId, reasonModal.decision, reasonText.trim())
                }
                className="min-h-[38px] rounded-full bg-[#D12C4A] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {busyId === reasonModal.proposalId ? 'Mengirim...' : 'Kirim'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Laporan Pemanfaatan */}
      {utilModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (busyId === null) setUtilModal(null);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitUtilization}
            className="sl-modal-surface max-h-[92dvh] w-full max-w-lg space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]"
          >
            <h3 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Laporan Pemanfaatan</h3>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">Dipakai untuk apa?</label>
              <input
                required
                value={utilForm.utilizationType}
                onChange={(e) => setUtilForm({ ...utilForm, utilizationType: e.target.value })}
                className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">Cerita singkat hasilnya</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={utilForm.description}
                onChange={(e) => setUtilForm({ ...utilForm, description: e.target.value })}
                placeholder="Contoh: Sudah diolah jadi 25 tas patchwork siap jual (min. 10 karakter)."
                className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] p-3 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === utilModal}
                onClick={() => setUtilModal(null)}
                className="sl-btn-secondary min-h-[38px] rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === utilModal || utilForm.description.trim().length < 10}
                className="min-h-[38px] rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
              >
                {busyId === utilModal ? 'Menyimpan...' : 'Simpan Laporan'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Modal Konfirmasi Pemanfaatan Barang Langsung */}
      {directUtilModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (busyId === null) setDirectUtilModal(null);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmDirectUtilization}
            className="sl-modal-surface max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]"
          >
            <h3 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Konfirmasi Pemanfaatan</h3>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Barang: <strong>{directUtilModal.materialName}</strong> ({formatWeight(directUtilModal.requestedQuantity, directUtilModal.materialUnit)})
            </p>
            <p className="rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] p-3 text-xs font-medium text-[#064E3B] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#A7F3D0]">
              Langkah ini terpisah dari serah-terima agar pemilik barang tahu barangnya benar-benar dipakai kembali atau diolah.
            </p>
            <textarea
              required
              minLength={10}
              rows={3}
              value={directUtilNote}
              onChange={(e) => setDirectUtilNote(e.target.value)}
              placeholder="Contoh: Kardus sudah dipakai untuk kemasan kiriman komunitas UMKM minggu ini."
              className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] p-3 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === directUtilModal.id}
                onClick={() => setDirectUtilModal(null)}
                className="sl-btn-secondary min-h-[38px] rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === directUtilModal.id || directUtilNote.trim().length < 10}
                className="min-h-[38px] rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
              >
                {busyId === directUtilModal.id ? 'Menyimpan...' : 'Simpan Konfirmasi'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
