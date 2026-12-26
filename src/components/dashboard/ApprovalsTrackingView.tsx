import { useCallback, useEffect, useState } from 'react';
import { ContextualSkeleton, SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';
import {
  CheckCircle2,
  FileCheck2,
  Lock,
  MessageSquareWarning,
  PackageCheck,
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
import { EmptyBoxMascot } from '../SketchDoodles.tsx';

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
  pending: 'bg-[#FAF8F2] text-[#172B25]',
  accepted: 'bg-[#ECFDF5] text-[#064E3B]',
  processing: 'bg-[#D1FAE5] text-[#064E3B]',
  ready_for_pickup: 'bg-[#A7F3D0] text-[#064E3B]',
  completed: 'bg-[#064E3B] text-white',
  rejected: 'bg-[#FDE8EC] text-[#A11D38]',
  cancelled: 'bg-[#FDE8EC] text-[#A11D38]',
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
  const [busyId, setBusyId] = useState<number | null>(null);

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
    setLoading(true);
    try {
      const [reqRes, propRes] = await Promise.all([
        apiRequest<{ incoming: ItemRequestRecord[]; outgoing: ItemRequestRecord[] }>(
          session,
          '/api/item-requests',
        ),
        apiRequest<{ proposals: ProposalRecord[] }>(session, '/api/proposals'),
      ]);
      setIncomingRequests(reqRes.incoming || []);
      setOutgoingRequests(reqRes.outgoing || []);
      setProposals(propRes.proposals || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat permintaan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [session, onNotify]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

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
        nextActions.push({ status: 'accepted', label: 'Diterima', bg: 'bg-[#17675F] text-white' });
        nextActions.push({ status: 'rejected', label: 'Ditolak', bg: 'bg-[#FDE8EC] text-[#B81D3B]' });
      } else if (req.status === 'accepted') {
        nextActions.push({ status: 'processing', label: 'Diproses', bg: 'bg-[#A5DCD0] text-[#133A35]' });
        nextActions.push({ status: 'cancelled', label: 'Batalkan', bg: 'bg-[#FDE8EC] text-[#B81D3B]' });
      } else if (req.status === 'processing') {
        nextActions.push({ status: 'ready_for_pickup', label: 'Siap Diserahkan', bg: 'bg-[#F6F3E9] text-[#133A35]' });
        nextActions.push({ status: 'cancelled', label: 'Batalkan', bg: 'bg-[#FDE8EC] text-[#B81D3B]' });
      } else if (req.status === 'ready_for_pickup') {
        nextActions.push({ status: 'completed', label: 'Selesai', bg: 'bg-[#17675F] text-white' });
      }
    } else {
      if (req.status === 'pending' || req.status === 'accepted') {
        nextActions.push({ status: 'cancelled', label: 'Batalkan Permintaan', bg: 'bg-[#FDE8EC] text-[#B81D3B]' });
      } else if (req.status === 'ready_for_pickup') {
        nextActions.push({ status: 'completed', label: 'Konfirmasi Selesai', bg: 'bg-[#17675F] text-white' });
      }
    }

    return (
      <div key={req.id} className="sl-bento-card space-y-3 rounded-3xl border border-[#064E3B]/12 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className={`inline-block rounded-md border border-[#064E3B]/12 px-2.5 py-0.5 text-xs font-bold ${statusCls}`}>
              {req.statusLabel}
            </span>
            <h3 className="font-heading mt-1.5 text-lg font-bold leading-snug text-[#172B25]">
              {req.materialName}
            </h3>
            <p className="text-xs font-medium text-[#3F5951]">
              Jumlah diminta: <strong className="text-[#064E3B] tabular-nums">{formatWeight(req.requestedQuantity, req.materialUnit)}</strong> · {formatDateTimeId(req.createdAt)}
            </p>
          </div>
          <div className="text-xs font-medium text-[#3F5951] sm:text-right">
            <p>{isIncoming ? 'Pemohon:' : 'Pemilik:'}</p>
            <p className="font-bold text-[#172B25]">
              {isIncoming ? req.requesterName : req.ownerName}
            </p>
            {req.stockDeducted && (
              <p className="mt-1 text-[11px] font-bold text-[#047857]">
                Stok sudah dialokasikan
              </p>
            )}
          </div>
        </div>

        {req.message && (
          <div className="rounded-xl border border-[#064E3B]/10 bg-[#ECFDF5]/50 p-3 text-xs font-medium text-[#172B25]">
            <strong>Pesan:</strong> {req.message}
          </div>
        )}
        {req.ownerNote && (
          <div className="rounded-xl border border-[#064E3B]/10 bg-[#FAF8F2] p-3 text-xs font-medium text-[#172B25]">
            <strong>Catatan pemilik:</strong> {req.ownerNote}
          </div>
        )}
        {req.pickupNote && (
          <div className="rounded-xl border border-[#064E3B]/10 bg-[#ECFDF5]/70 p-3 text-xs font-medium text-[#172B25]">
            <strong>Jadwal / titik ambil:</strong> {req.pickupNote}
          </div>
        )}
        {req.status === 'completed' && (
          <div
            className={`rounded-xl border border-[#064E3B]/12 p-3 text-xs font-medium ${
              req.utilizationConfirmedAt ? 'bg-[#ECFDF5]' : 'bg-[#FAF8F2]'
            }`}
          >
            {req.utilizationConfirmedAt ? (
              <>
                <strong className="text-[#047857]">Pemanfaatan Dikonfirmasi</strong> ({formatDateTimeId(req.utilizationConfirmedAt)}): {req.utilizationNote}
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
              className="text-[11px] font-bold text-[#047857] underline underline-offset-2"
            >
              {expandedHistoryId === req.id ? 'Sembunyikan riwayat status' : `Lihat riwayat status (${req.statusHistory.length})`}
            </button>
            {expandedHistoryId === req.id && (
              <div className="space-y-1.5 rounded-xl border border-[#064E3B]/10 bg-[#F8FAF8] p-3 text-[11px]">
                {req.statusHistory.map((h) => (
                  <div key={h.id} className="flex flex-wrap justify-between gap-1 border-b border-[#064E3B]/10 pb-1 last:border-b-0 last:pb-0">
                    <div>
                      <strong className="text-[#172B25]">{h.toStatusLabel}</strong>
                      {h.note && <span className="text-[#3F5951]"> — {h.note}</span>}
                    </div>
                    <span className="font-medium text-[#3F5951] tabular-nums">
                      {formatDateTimeId(h.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {(nextActions.length > 0 || (!isIncoming && req.status === 'completed' && !req.utilizationConfirmedAt)) && (
          <div className="flex flex-wrap gap-2 border-t border-[#064E3B]/10 pt-3">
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
                className="inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-[#FAF8F2] px-4 py-2 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60"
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
      <div className="sl-bento-card rounded-3xl border border-[#064E3B]/12 bg-gradient-to-br from-[#ECFDF5] via-[#F8FAF8] to-[#D1FAE5]/40 p-5 sm:p-6">
        <h1 className="font-heading text-xl font-bold tracking-tight text-[#064E3B] sm:text-2xl">
          Permintaan &amp; Tracking
        </h1>
        <p className="mt-1 text-xs font-medium text-[#3F5951] sm:text-sm">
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
            className={`rounded-full px-4 py-2 text-xs font-bold transition-colors sm:text-sm ${
              activeTab === t.key ? 'bg-[#064E3B] text-white' : 'border border-[#064E3B]/12 bg-white text-[#172B25] hover:bg-[#ECFDF5]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <ContextualSkeleton variant="list" count={4} label="Memuat daftar persetujuan & pelacakan..." />
      ) : activeTab === 'incoming' ? (
        incomingRequests.length === 0 ? (
          <div className="sl-bento-card flex flex-col items-center gap-2 rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center">
            <EmptyBoxMascot className="h-20 w-20" />
            <p className="font-heading text-lg font-bold text-[#064E3B]">Belum ada permintaan masuk.</p>
            <p className="text-sm font-medium text-[#3F5951]">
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
          <div className="sl-bento-card flex flex-col items-center gap-2 rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center">
            <EmptyBoxMascot className="h-20 w-20" />
            <p className="font-heading text-lg font-bold text-[#064E3B]">Belum ada permintaan keluar.</p>
            <p className="text-sm font-medium text-[#3F5951]">
              Ajukan permintaan dari halaman detail barang untuk mulai mendapatkan barang yang kamu butuhkan.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {outgoingRequests.map((req) => renderDirectRequestCard(req, false))}
          </div>
        )
      ) : proposals.length === 0 ? (
        <div className="sl-bento-card rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-[#047857]" />
          <p className="font-heading mt-2 text-lg font-bold text-[#064E3B]">Belum ada proposal gabungan aktif</p>
          <p className="mt-1 text-sm font-medium text-[#3F5951]">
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
              <div key={prop.id} className="sl-bento-card overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white">
                <div className="flex flex-col justify-between gap-3 border-b border-[#064E3B]/10 bg-[#ECFDF5] p-5 lg:flex-row lg:items-start">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="rounded border border-[#064E3B]/14 bg-white px-2 py-0.5 font-mono text-[#064E3B]">
                        {prop.proposalCode}
                      </span>
                      <span className="rounded border border-[#064E3B]/14 bg-[#FAF8F2] px-2 py-0.5 text-[#172B25]">
                        {statusLabel}
                      </span>
                      <span className="text-[#3F5951] tabular-nums">
                        Skor {Math.round(prop.compatibilityScore)}/100
                      </span>
                    </div>
                    <h2 className="font-heading text-lg font-bold leading-snug text-[#172B25] sm:text-xl">
                      {prop.requiredMaterial}
                    </h2>
                    <p className="text-xs font-medium text-[#3F5951]">{prop.proposalSummary}</p>
                  </div>
                  <div className="shrink-0 lg:text-right">
                    <p className="text-[11px] font-bold text-[#4D4D46]">Total / Target</p>
                    <p className="font-mono text-2xl font-black text-[#133A35] tabular-nums">
                      {formatWeight(prop.totalQuantity, prop.unit)}
                      <span className="text-xs font-bold text-[#4D4D46]">
                        {' '}/ {formatWeight(prop.requiredQuantity, prop.unit)}
                      </span>
                    </p>
                    <p className="text-xs font-bold text-[#4D4D46]">
                      Penerima: {prop.seekerOrg || prop.seekerName}
                    </p>
                  </div>
                </div>

                <div className="space-y-5 p-5">
                  <div
                    className={`flex items-center gap-2 rounded-xl border border-[#287A70]/15 p-3 text-xs font-bold ${
                      prop.approvalSummary.allApproved ? 'bg-[#E8F6F3]' : 'bg-[#F6F3E9]/50'
                    }`}
                  >
                    {prop.approvalSummary.allApproved ? (
                      <>
                        <Unlock className="h-4 w-4 shrink-0 text-[#007365]" />
                        <span>
                          Semua pihak sudah setuju! Kontak koordinasi dibuka ({prop.seekerPhone || 'Tersedia'}).
                        </span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-4 w-4 shrink-0" />
                        <span>
                          Kontak pribadi disembunyikan sampai semua pemilik ({prop.approvalSummary.approvedOwners}/{prop.approvalSummary.totalOwners}) dan penerima ({prop.approvalSummary.seekerApproved ? '1/1' : '0/1'}) menekan Setujui.
                        </span>
                      </>
                    )}
                  </div>

                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {prop.items.map((item) => (
                      <div key={item.id} className="sketch-card-sm space-y-1 rounded-xl bg-white p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-extrabold text-[#133A35]">
                            {item.ownerOrg || item.ownerName}
                          </span>
                          <span className="shrink-0 font-mono font-black text-[#17675F] tabular-nums">
                            {formatWeight(item.allocatedQuantity, prop.unit)}
                          </span>
                        </div>
                        <p className="font-bold text-[#133A35]">{item.materialName}</p>
                        {item.ownerPhone && (
                          <p className="font-mono text-[11px] font-bold text-[#007365]">
                            Kontak: {item.ownerPhone}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {(prop.status === 'pending_approval' || prop.status === 'revision_requested') && (
                    <div className="sketch-card-sm space-y-3 rounded-xl bg-[#F6F3E9] p-4">
                      <p className="text-xs font-extrabold text-[#133A35]">
                        Keputusan Akun: {user.name}
                      </p>
                      {canDecide ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyId === prop.id}
                            onClick={() => handleDecision(prop.id, 'approved')}
                            className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#17675F] px-4 py-2 text-xs font-extrabold text-white"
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
                            className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#133A35]"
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
                            className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FDE8EC] px-4 py-2 text-xs font-extrabold text-[#B81D3B]"
                          >
                            <XCircle className="h-4 w-4" /> Tolak
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs font-bold text-[#133A35]/80">
                          Akun ini sudah menyetujui atau sedang menunggu konfirmasi dari pihak lainnya.
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <p className="font-heading mb-2 text-base font-bold text-[#064E3B]">
                      Perjalanan Barang (9 Tahap)
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
                      {TRACKING_STAGES.map((label, idx) => {
                        const completed = idx <= stageIdx && prop.status !== 'rejected';
                        const active = idx === stageIdx && prop.status !== 'rejected';
                        return (
                          <div
                            key={label}
                            className={`rounded-xl border border-[#064E3B]/12 p-2 text-[10px] font-bold leading-tight ${
                              active
                                ? 'bg-[#064E3B] text-white'
                                : completed
                                  ? 'bg-[#ECFDF5] text-[#064E3B]'
                                  : 'bg-white text-[#3F5951]'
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
                              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#17675F] px-4 py-2 text-xs font-extrabold text-white"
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
                              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#17675F] px-4 py-2 text-xs font-extrabold text-white"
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
                              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#17675F] px-4 py-2 text-xs font-extrabold text-white"
                            >
                              <PackageCheck className="h-4 w-4" /> Konfirmasi Diterima
                            </button>
                          )}
                          {prop.status === 'received' && isSeeker && (
                            <button
                              type="button"
                              disabled={busyId === prop.id}
                              onClick={() => setUtilModal(prop.id)}
                              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#F6F3E9] px-4 py-2 text-xs font-extrabold text-[#133A35]"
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
                              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#17675F] px-4 py-2 text-xs font-extrabold text-white"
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
        >
          <div className="sl-bento-card w-full max-w-md space-y-4 rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6">
            <h3 className="font-heading text-lg font-bold text-[#064E3B]">
              Konfirmasi: {confirmAction.label}
            </h3>
            <p className="text-xs font-medium text-[#3F5951]">
              Barang: <strong>{confirmAction.req.materialName}</strong> ({formatWeight(confirmAction.req.requestedQuantity, confirmAction.req.materialUnit)})
            </p>
            {confirmAction.status === 'accepted' && (
              <p className="rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] p-3 text-xs font-semibold text-[#064E3B]">
                Saat kamu menekan Lanjutkan, stok barang akan otomatis dikurangi sesuai jumlah yang diminta.
              </p>
            )}
            {confirmAction.status === 'cancelled' && confirmAction.req.stockDeducted && (
              <p className="rounded-xl border border-[#064E3B]/12 bg-[#FAF8F2] p-3 text-xs font-semibold text-[#172B25]">
                Stok yang sebelumnya terpotong akan otomatis dikembalikan ke barangmu.
              </p>
            )}
            <div>
              <label className="mb-1 block text-xs font-bold text-[#172B25]">Catatan (opsional)</label>
              <textarea
                rows={2}
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder="Tulis catatan singkat untuk pihak lainnya..."
                className="sketch-input w-full rounded-xl p-2.5 text-xs font-medium outline-none"
              />
            </div>
            {(confirmAction.status === 'accepted' || confirmAction.status === 'ready_for_pickup') && (
              <div>
                <label className="mb-1 block text-xs font-bold text-[#172B25]">
                  Jadwal / Titik Penyerahan (opsional)
                </label>
                <input
                  value={pickupNote}
                  onChange={(e) => setPickupNote(e.target.value)}
                  placeholder="Contoh: Besok sore di depan taman kota"
                  className="sketch-input w-full rounded-xl px-3 py-2 text-xs font-medium outline-none"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-full border border-[#064E3B]/14 bg-white px-4 py-2 text-xs font-bold text-[#172B25]"
              >
                Batalkan
              </button>
              <button
                type="button"
                disabled={busyId === confirmAction.req.id}
                onClick={handleConfirmDirectAction}
                className="rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60"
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
        >
          <div className="sl-bento-card w-full max-w-md space-y-4 rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6">
            <h3 className="font-heading text-lg font-bold text-[#064E3B]">{reasonModal.title}</h3>
            <textarea
              rows={3}
              required
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder="Tulis alasan singkat..."
              className="sketch-input w-full rounded-xl p-3 text-sm font-medium outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setReasonModal(null);
                  setReasonText('');
                }}
                className="rounded-full border border-[#064E3B]/14 bg-white px-4 py-2 text-xs font-bold text-[#172B25]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!reasonText.trim()}
                onClick={() =>
                  handleDecision(reasonModal.proposalId, reasonModal.decision, reasonText.trim())
                }
                className="rounded-full bg-[#D12C4A] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Kirim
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
        >
          <form
            onSubmit={handleSubmitUtilization}
            className="sl-bento-card w-full max-w-lg space-y-4 rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6"
          >
            <h3 className="font-heading text-lg font-bold text-[#064E3B]">Laporan Pemanfaatan</h3>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#172B25]">Dipakai untuk apa?</label>
              <input
                required
                value={utilForm.utilizationType}
                onChange={(e) => setUtilForm({ ...utilForm, utilizationType: e.target.value })}
                className="sketch-input w-full rounded-xl px-3 py-2 text-sm font-semibold outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#172B25]">Cerita singkat hasilnya</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={utilForm.description}
                onChange={(e) => setUtilForm({ ...utilForm, description: e.target.value })}
                placeholder="Contoh: Sudah diolah jadi 25 tas patchwork siap jual."
                className="sketch-input w-full rounded-xl p-3 text-sm font-medium outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUtilModal(null)}
                className="rounded-full border border-[#064E3B]/14 bg-white px-4 py-2 text-xs font-bold text-[#172B25]"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
              >
                Simpan Laporan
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
        >
          <form
            onSubmit={handleConfirmDirectUtilization}
            className="sl-bento-card w-full max-w-md space-y-4 rounded-3xl border border-[#064E3B]/15 bg-white p-5 sm:p-6"
          >
            <h3 className="font-heading text-lg font-bold text-[#064E3B]">Konfirmasi Pemanfaatan</h3>
            <p className="text-xs font-medium text-[#3F5951]">
              Barang: <strong>{directUtilModal.materialName}</strong> ({formatWeight(directUtilModal.requestedQuantity, directUtilModal.materialUnit)})
            </p>
            <p className="rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] p-3 text-xs font-medium text-[#064E3B]">
              Langkah ini terpisah dari serah-terima agar pemilik barang tahu barangnya benar-benar dipakai kembali atau diolah.
            </p>
            <textarea
              required
              minLength={10}
              rows={3}
              value={directUtilNote}
              onChange={(e) => setDirectUtilNote(e.target.value)}
              placeholder="Contoh: Kardus sudah dipakai untuk kemasan kiriman komunitas UMKM minggu ini."
              className="sketch-input w-full rounded-xl p-3 text-sm font-medium outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDirectUtilModal(null)}
                className="rounded-full border border-[#064E3B]/14 bg-white px-4 py-2 text-xs font-bold text-[#172B25]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === directUtilModal.id || directUtilNote.trim().length < 10}
                className="rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60"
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
