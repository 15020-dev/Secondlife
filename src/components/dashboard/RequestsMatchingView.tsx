import { useEffect, useState } from 'react';
import { ContextualSkeleton, SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Layers,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  apiRequest,
  type AggregationOption,
  type ApiUser,
  type MatchResultItem,
  type RequestRecord,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  CONDITION_OPTIONS,
  formatDateId,
  formatLocationLabel,
  formatWeight,
  LOCATION_OPTIONS,
  MATERIAL_CATEGORIES,
  MATERIAL_TYPES,
  normalizeLocation,
  QUALITY_GRADES,
} from '../../shared/constants.ts';

interface RequestsMatchingViewProps {
  session: SessionConfig;
  user: ApiUser;
  refreshTick: number;
  onDataChanged: () => void;
  onSendToAgent: (requestId: number, goal: string) => void;
  onGoToTracking: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

interface MatchResponse {
  request: RequestRecord;
  compatibleResults: MatchResultItem[];
  rejectedResults: MatchResultItem[];
  aggregationOptions: AggregationOption[];
  scoringNote: string;
}

export function RequestsMatchingView({
  session,
  user,
  refreshTick,
  onDataChanged,
  onSendToAgent,
  onGoToTracking,
  onNotify,
}: RequestsMatchingViewProps) {
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [matchData, setMatchData] = useState<MatchResponse | null>(null);
  const [matchingId, setMatchingId] = useState<number | null>(null);
  const [creatingProposal, setCreatingProposal] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<RequestRecord | null>(null);
  const [savingRequest, setSavingRequest] = useState(false);
  const defaultForm = {
    requiredMaterial: '',
    category: MATERIAL_CATEGORIES[0] as string,
    materialType: MATERIAL_TYPES[0] as string,
    requiredQuantity: '8',
    unit: 'kg',
    preferredColor: 'Warna bumi / campuran bersih',
    requiredCondition: 'Baik',
    minimumQuality: 'B' as 'A' | 'B' | 'C',
    locationPreference: '',
    deadline: '',
    additionalRequirements: 'Bersih dan siap pakai untuk kerajinan.',
  };
  const [form, setForm] = useState(defaultForm);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ requests: RequestRecord[] }>(session, '/api/requests');
      setRequests(res.requests);
      if (res.requests.length > 0 && !matchData) {
        await runMatch(res.requests[0].id, true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat kebutuhan.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setMatchData(null);
    loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.mode, session.demoPersona, refreshTick]);

  const runMatch = async (requestId: number, silent = false) => {
    setMatchingId(requestId);
    try {
      const res = await apiRequest<MatchResponse>(session, `/api/requests/${requestId}/match`, {
        method: 'POST',
      });
      setMatchData(res);
      if (!silent) onNotify('Cek kecocokan & gabung stok kecil selesai.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghitung kecocokan.', 'error');
    } finally {
      setMatchingId(null);
    }
  };

  const openCreateModal = () => {
    setEditingRequest(null);
    setForm(defaultForm);
    setModalOpen(true);
  };

  const openEditModal = (req: RequestRecord) => {
    setEditingRequest(req);
    setForm({
      requiredMaterial: req.requiredMaterial,
      category: req.category,
      materialType: req.materialType,
      requiredQuantity: String(req.requiredQuantity),
      unit: req.unit,
      preferredColor: req.preferredColor || 'Bebas',
      requiredCondition: req.requiredCondition || 'Baik',
      minimumQuality: req.minimumQuality || 'B',
      locationPreference: normalizeLocation(req.locationPreference) || '',
      deadline: req.deadline || '',
      additionalRequirements: req.additionalRequirements || '',
    });
    setModalOpen(true);
  };

  const handleSaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenLocation = normalizeLocation(form.locationPreference);
    if (!chosenLocation) {
      onNotify('Pilih wilayah Kalimantan terlebih dahulu.', 'error');
      return;
    }
    setSavingRequest(true);
    try {
      const payload = {
        ...form,
        locationPreference: chosenLocation,
        requiredQuantity: Number(form.requiredQuantity),
      };
      const res = editingRequest
        ? await apiRequest<{ request: RequestRecord }>(
            session,
            `/api/requests/${editingRequest.id}`,
            { method: 'PATCH', body: payload },
          )
        : await apiRequest<{ request: RequestRecord }>(session, '/api/requests', {
            method: 'POST',
            body: payload,
          });
      const wasEditing = Boolean(editingRequest);
      setModalOpen(false);
      setEditingRequest(null);
      setForm(defaultForm);
      onNotify(
        wasEditing
          ? 'Perubahan kebutuhan sudah disimpan.'
          : 'Kebutuhan barumu sudah tersimpan.',
        'success',
      );
      await loadRequests();
      await runMatch(res.request.id, true);
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan kebutuhan.', 'error');
    } finally {
      setSavingRequest(false);
    }
  };

  const handleDeleteRequest = async (req: RequestRecord) => {
    try {
      await apiRequest(session, `/api/requests/${req.id}`, { method: 'DELETE' });
      if (matchData?.request.id === req.id) setMatchData(null);
      onNotify('Kebutuhan dihapus.', 'success');
      await loadRequests();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus kebutuhan.', 'error');
    }
  };

  const handleCreateManualProposal = async (option: AggregationOption) => {
    if (!matchData) return;
    setCreatingProposal(true);
    try {
      await apiRequest(session, '/api/proposals', {
        method: 'POST',
        body: {
          requestId: matchData.request.id,
          materialIds: option.selectedItems.map((i) => i.materialId),
        },
      });
      onNotify('Proposal sudah dibuat dan menunggu persetujuan semua pihak.', 'success');
      onDataChanged();
      onGoToTracking();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat proposal.', 'error');
    } finally {
      setCreatingProposal(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 sl-page-enter">
      <div className="sl-dark-forest-panel flex flex-col justify-between gap-4 rounded-3xl p-5 text-white sm:flex-row sm:items-center sm:p-6">
        <div>
          <h1 className="font-heading text-xl font-bold tracking-tight sm:text-2xl">Kebutuhan &amp; Pencocokan</h1>
          <p className="mt-1 text-xs font-medium text-[#D1FAE5]/90 sm:text-sm">
            Sistem menghitung skor kecocokan 7 kriteria dan menggabungkan stok kecil yang benar-benar cocok.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#064E3B] shadow-sm transition-colors hover:bg-[#D1FAE5]"
        >
          <Plus className="h-4 w-4" />
          Buat Kebutuhan
        </button>
      </div>

      {/* Daftar Kebutuhan */}
      <div className="sl-bento-card overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
        <div className="flex items-center justify-between border-b border-[#064E3B]/10 bg-[#ECFDF5] px-5 py-3.5 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
          <h2 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Daftar Kebutuhan</h2>
          <span className="rounded-md border border-[#064E3B]/14 bg-white px-2.5 py-0.5 text-xs font-bold text-[#064E3B] tabular-nums dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#A7F3D0]">
            {requests.length} permintaan
          </span>
        </div>

        {loading ? (
          <div className="p-5">
            <ContextualSkeleton variant="list" count={3} label="Memuat daftar kebutuhan..." />
          </div>
        ) : requests.length === 0 ? (
          <div className="p-8 text-center text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
            Belum ada kebutuhan yang dicatat.
          </div>
        ) : (
          <div className="divide-y divide-[#064E3B]/10 dark:divide-[#A7F3D0]/12">
            {matchingId !== null && (
              <div className="p-4">
                <SecondLifeInlineLoader variant="request" compact />
              </div>
            )}
            {requests.map((r) => {
              const isSelected = matchData?.request.id === r.id;
              return (
                <div
                  key={r.id}
                  className={`flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center ${
                    isSelected ? 'bg-[#ECFDF5]/45 dark:bg-[#123128]/55' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#3F5951] dark:text-[#A7D3C5]">
                      <span>{r.seekerOrg || r.seekerName}</span>
                      <span>·</span>
                      <span className="rounded border border-[#064E3B]/14 bg-white px-1.5 py-0.5 font-mono text-[#064E3B] tabular-nums dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#6EE7B7]">
                        {formatWeight(r.requiredQuantity, r.unit)}
                      </span>
                      <span>·</span>
                      <span>{r.materialType}</span>
                      <span>·</span>
                      <span>Min. Kelas {r.minimumQuality}</span>
                      {r.deadline && <span>· Tenggat {formatDateId(r.deadline)}</span>}
                    </div>
                    <h3 className="font-heading text-lg font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
                      {r.requiredMaterial}
                    </h3>
                    <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                      Area: {formatLocationLabel(r.locationPreference)} · Kondisi: {r.requiredCondition}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => runMatch(r.id)}
                      disabled={matchingId === r.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/16 bg-white px-3.5 py-2 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                      {matchingId === r.id ? 'Menghitung...' : 'Hitung Cocok'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToAgent(
                          r.id,
                          `Carikan ${r.requiredQuantity} ${r.unit} ${r.materialType.toLowerCase()} bersih buat "${r.requiredMaterial}", cek kecocokan, gabung stok kecil kalau perlu, lalu susun proposal untuk ditinjau manusia.`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] dark:bg-[#047857] dark:hover:bg-[#059669]"
                    >
                      <Bot className="h-3.5 w-3.5" />
                      Minta Agen AI
                    </button>
                    {r.seekerId === user.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          aria-label={`Edit ${r.requiredMaterial}`}
                          className="rounded-xl border border-[#064E3B]/14 bg-[#FAF8F2] p-2 text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRequest(r)}
                          aria-label={`Hapus ${r.requiredMaterial}`}
                          className="rounded-xl bg-[#FDE8EC] p-2 text-[#A11D38] transition-colors hover:bg-[#D12C4A] hover:text-white dark:bg-[#3A161F] dark:text-[#FECDD3]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hasil Pencocokan & Agregasi */}
      {matchData && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#064E3B]/12 bg-[#FAF8F2] p-4 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#123128] dark:text-[#A7F3D0]">
            {matchData.scoringNote}
          </div>

          {matchData.aggregationOptions.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-[#047857] dark:text-[#6EE7B7]" />
                <h2 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">Usulan Gabungan Stok Kecil</h2>
              </div>

              {matchData.aggregationOptions.map((opt) => (
                <div key={opt.label} className="sl-bento-card space-y-4 rounded-3xl border border-[#064E3B]/12 bg-white p-5 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
                  <div className="flex flex-col justify-between gap-3 border-b border-[#064E3B]/10 pb-3 md:flex-row md:items-center dark:border-[#A7F3D0]/12">
                    <div>
                      <h3 className="font-heading text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">{opt.label}</h3>
                      <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">{opt.explanation}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <div className="text-right">
                        <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Terkumpul</p>
                        <p className="font-mono text-lg font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                          {formatWeight(opt.totalAllocatedQuantity, matchData.request.unit)}
                          <span className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                            {' '}/ {formatWeight(opt.targetQuantity, matchData.request.unit)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={creatingProposal}
                        onClick={() => handleCreateManualProposal(opt)}
                        className="whitespace-nowrap rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
                      >
                        Buat Proposal
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {opt.selectedItems.map((it) => (
                      <div
                        key={it.materialId}
                        className="space-y-1 rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5]/60 p-3.5 text-xs dark:border-[#A7F3D0]/14 dark:bg-[#123128]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#172B25] dark:text-[#ECFDF5]">
                            {it.ownerOrg || it.ownerName}
                          </span>
                          <span className="font-mono font-bold text-[#047857] tabular-nums dark:text-[#6EE7B7]">
                            {formatWeight(it.allocatedQuantity, it.unit)}
                          </span>
                        </div>
                        <p className="font-semibold text-[#064E3B] dark:text-[#A7F3D0]">{it.materialName}</p>
                        <p className="font-medium text-[#3F5951] tabular-nums dark:text-[#B4CDC6]">
                          Skor {it.compatibilityScore}/100 · {it.materialType} · Kelas {it.qualityGrade}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Kompatibel vs Ditolak */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="sl-bento-card overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white lg:col-span-7 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
              <div className="flex items-center gap-2 border-b border-[#064E3B]/10 bg-[#ECFDF5] px-5 py-3.5 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                <CheckCircle2 className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
                <h3 className="font-heading text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                  Cocok ({matchData.compatibleResults.length})
                </h3>
              </div>
              <div className="divide-y divide-[#064E3B]/10 dark:divide-[#A7F3D0]/12">
                {matchData.compatibleResults.length === 0 ? (
                  <p className="p-5 text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                    Belum ada stok yang memenuhi syarat minimum.
                  </p>
                ) : (
                  matchData.compatibleResults.map((m) => (
                    <div key={m.materialId} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-heading text-base font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
                            {m.materialName}
                          </p>
                          <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                            {m.ownerOrg || m.ownerName} · {formatWeight(m.quantity, m.unit)} · {formatLocationLabel(m.location)}
                          </p>
                        </div>
                        <span className="rounded-lg bg-[#064E3B] px-2.5 py-0.5 font-mono text-xs font-bold text-white tabular-nums dark:bg-[#047857]">
                          {m.compatibilityScore}/100
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECFDF5] dark:bg-[#123128]">
                        <div
                          className="h-full rounded-full bg-[#047857] dark:bg-[#6EE7B7]"
                          style={{ width: `${Math.min(100, m.compatibilityScore)}%` }}
                        />
                      </div>
                      <p className="text-xs font-medium text-[#172B25] dark:text-[#D1FAE5]">{m.matchingReason}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="sl-bento-card overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white lg:col-span-5 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
              <div className="flex items-center gap-2 border-b border-[#D12C4A]/15 bg-[#FDE8EC] px-5 py-3.5 dark:bg-[#3A161F]">
                <AlertCircle className="h-4 w-4 text-[#A11D38] dark:text-[#FECDD3]" />
                <h3 className="font-heading text-base font-bold text-[#A11D38] dark:text-[#FECDD3]">
                  Dilewati ({matchData.rejectedResults.length})
                </h3>
              </div>
              <div className="divide-y divide-[#064E3B]/10 dark:divide-[#A7F3D0]/12">
                {matchData.rejectedResults.length === 0 ? (
                  <p className="p-5 text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">Semua stok cocok.</p>
                ) : (
                  matchData.rejectedResults.map((m) => (
                    <div key={m.materialId} className="space-y-1.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">{m.materialName}</p>
                        <span className="shrink-0 rounded bg-[#FDE8EC] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#A11D38] tabular-nums dark:bg-[#3A161F] dark:text-[#FECDD3]">
                          {m.compatibilityScore}
                        </span>
                      </div>
                      <div className="rounded-lg border border-[#D12C4A]/20 bg-[#FDE8EC]/55 p-2 text-[11px] font-semibold text-[#A11D38] dark:bg-[#3A161F]/70 dark:text-[#FECDD3]">
                        {m.potentialIssues.map((iss, i) => (
                          <p key={i}>• {iss}</p>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat Kebutuhan */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="sl-bento-card my-6 w-full max-w-2xl overflow-hidden rounded-3xl border border-[#064E3B]/15 bg-white dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
            <div className="flex items-center justify-between border-b border-[#064E3B]/10 bg-[#FAF8F2] px-5 py-4 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              <h2 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                {editingRequest ? 'Edit Kebutuhan' : 'Buat Kebutuhan Baru'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditingRequest(null);
                }}
                aria-label="Tutup modal kebutuhan"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#064E3B] shadow-sm dark:bg-[#0E2720] dark:text-[#A7F3D0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveRequest} className="space-y-4 p-5 dark:bg-[#0E2720]">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Apa yang kamu butuhkan? <span className="text-[#D12C4A]">*</span>
                </label>
                <input
                  required
                  value={form.requiredMaterial}
                  onChange={(e) => setForm({ ...form, requiredMaterial: e.target.value })}
                  placeholder="Masukkan barang atau bahan yang sedang dicari"
                  className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kategori</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {MATERIAL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Jenis Bahan</label>
                  <select
                    value={form.materialType}
                    onChange={(e) => setForm({ ...form, materialType: e.target.value })}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {MATERIAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Jumlah &amp; Satuan <span className="text-[#D12C4A]">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      required
                      value={form.requiredQuantity}
                      onChange={(e) => setForm({ ...form, requiredQuantity: e.target.value })}
                      className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 font-mono text-sm font-semibold text-[#172B25] tabular-nums outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    />
                    <select
                      value={form.unit}
                      onChange={(e) => setForm({ ...form, unit: e.target.value })}
                      className="rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    >
                      <option value="kg">kg</option>
                      <option value="buah">buah</option>
                      <option value="meter">meter</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Lokasi <span className="text-[#D12C4A]">*</span>
                  </label>
                  <select
                    required
                    value={form.locationPreference}
                    onChange={(e) => setForm({ ...form, locationPreference: e.target.value })}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    <option value="">Pilih wilayah...</option>
                    {LOCATION_OPTIONS.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.fullLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kondisi Minimum</label>
                  <select
                    value={form.requiredCondition}
                    onChange={(e) => setForm({ ...form, requiredCondition: e.target.value })}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {CONDITION_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kualitas Minimum</label>
                  <select
                    value={form.minimumQuality}
                    onChange={(e) =>
                      setForm({ ...form, minimumQuality: e.target.value as 'A' | 'B' | 'C' })
                    }
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {QUALITY_GRADES.map((g) => (
                      <option key={g} value={g}>
                        Kelas {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditingRequest(null);
                  }}
                  className="sl-btn-secondary rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingRequest}
                  className="sl-btn-primary rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {savingRequest
                    ? 'Menyimpan...'
                    : editingRequest
                      ? 'Simpan Perubahan'
                      : 'Simpan Kebutuhan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
