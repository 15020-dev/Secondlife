import { useEffect, useState } from 'react';
import { ArrowRight, Bot, CheckCircle2, ClipboardList, Package, RefreshCw } from 'lucide-react';
import {
  apiRequest,
  type ActivityLogRecord,
  type ApiUser,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  formatDateTimeId,
  formatWeight,
  getFriendlyAgentStepLabel,
} from '../../shared/constants.ts';
import { LeafMascot } from '../SketchDoodles.tsx';
import { ContextualSkeleton, SecondLifeErrorState } from '../SecondLifeLoader.tsx';

interface OverviewResponse {
  role: 'owner' | 'seeker' | 'both';
  isDemo: boolean;
  metrics: {
    totalMaterials: number;
    availableMaterials: number;
    totalWeightKg: number;
    activeRequests: number;
    matchedMaterials: number;
    pendingProposals: number;
    approvedProposals: number;
    completedRescues: number;
  };
  recentActivity: ActivityLogRecord[];
  agentMode?: string;
}

interface OverviewViewProps {
  session: SessionConfig;
  user: ApiUser;
  refreshTick: number;
  onNavigate: (tab: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function OverviewView({
  session,
  user,
  refreshTick,
  onNavigate,
  onNotify,
}: OverviewViewProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<OverviewResponse>(session, '/api/overview');
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat ringkasan.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.mode, refreshTick]);

  const metrics = data?.metrics;

  const cards =
    user.role === 'owner'
      ? [
          {
            label: 'Barang & Material Saya',
            value: loading ? '—' : String(metrics?.totalMaterials ?? 0),
            sub: loading ? '—' : `Total ${formatWeight(metrics?.totalWeightKg ?? 0)}`,
            bg: '#FFFFFF',
          },
          {
            label: 'Stok Tersedia',
            value: loading ? '—' : String(metrics?.availableMaterials ?? 0),
            sub: 'Siap dicocokkan',
            bg: '#ECFDF5',
          },
          {
            label: 'Menunggu Persetujuan',
            value: loading ? '—' : String(metrics?.pendingProposals ?? 0),
            sub: 'Perlu keputusanmu',
            bg: '#FAF8F2',
          },
          {
            label: 'Penyelamatan Selesai',
            value: loading ? '—' : String(metrics?.completedRescues ?? 0),
            sub: loading ? '—' : `${metrics?.approvedProposals ?? 0} sedang jalan`,
            bg: '#D1FAE5',
          },
        ]
      : [
          {
            label: 'Kebutuhan Aktif',
            value: loading ? '—' : String(metrics?.activeRequests ?? 0),
            sub: 'Permintaan tercatat',
            bg: '#FFFFFF',
          },
          {
            label: 'Barang Cocok',
            value: loading ? '—' : String(metrics?.matchedMaterials ?? 0),
            sub: 'Lolos cek kecocokan',
            bg: '#ECFDF5',
          },
          {
            label: 'Proposal Menunggu',
            value: loading ? '—' : String(metrics?.pendingProposals ?? 0),
            sub: 'Menunggu konfirmasi',
            bg: '#FAF8F2',
          },
          {
            label: 'Disetujui / Selesai',
            value: loading
              ? '—'
              : String((metrics?.approvedProposals ?? 0) + (metrics?.completedRescues ?? 0)),
            sub: loading ? '—' : `${metrics?.completedRescues ?? 0} tuntas`,
            bg: '#D1FAE5',
          },
        ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 sl-page-enter">
      {/* Header */}
      <div className="sl-bento-card flex flex-col justify-between gap-4 rounded-3xl border border-[#064E3B]/12 bg-white p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-3.5">
          <LeafMascot className="hidden h-13 w-13 shrink-0 sm:block" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#047857]">
              {user.role === 'seeker'
                ? 'Pencari Barang'
                : user.role === 'both'
                  ? 'Menawarkan & Mencari'
                  : 'Pemilik Barang'}{' '}
              · {user.location}
            </p>
            <h1 className="font-heading text-xl font-bold tracking-tight text-[#172B25] sm:text-2xl">
              Halo, {user.name.split('—')[0].trim()}!
            </h1>
            <p className="text-xs font-medium text-[#3F5951]">
              Pantau stok barang, kecocokan, proposal agen, dan status pengiriman di satu tempat.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-[#064E3B]/16 bg-[#FAF8F2] px-4 py-2 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {error && (
        <SecondLifeErrorState message={error} onRetry={load} />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className="sl-bento-card rounded-2xl border border-[#064E3B]/12 p-4"
            style={{ backgroundColor: c.bg }}
          >
            <p className="text-xs font-bold text-[#3F5951]">{c.label}</p>
            <p className="font-mono mt-2 text-2xl font-bold text-[#064E3B] tabular-nums sm:text-3xl">
              {c.value}
            </p>
            <p className="mt-1 text-xs font-medium text-[#3F5951]">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Aksi Cepat & Aktivitas Terbaru */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="sl-bento-card space-y-4 rounded-3xl border border-[#064E3B]/12 bg-white p-5 sm:p-6 lg:col-span-7">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#064E3B]">Mau lanjut ngapain hari ini?</h2>
            <p className="mt-1 text-xs font-medium leading-relaxed text-[#3F5951]">
              Lengkapi barang yang mau dibagikan atau tulis kebutuhanmu agar sistem bisa bantu mencocokkan.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('agent')}
              className="group flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#064E3B] to-[#047857] p-4 text-left text-white shadow-sm transition-all hover:brightness-105"
            >
              <div className="flex items-center justify-between">
                <Bot className="h-6 w-6" />
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
              <div className="mt-3">
                <p className="font-heading text-base font-bold leading-snug">SECOND LIFE Agent</p>
                <p className="mt-1 text-[11px] font-medium text-[#D1FAE5]">
                  Cari barang, cek stok &amp; ide pemanfaatan langsung.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate(user.role === 'owner' ? 'materials' : 'requests')}
              className="group flex flex-col justify-between rounded-2xl border border-[#064E3B]/12 bg-[#FAF8F2] p-4 text-left text-[#172B25] transition-colors hover:bg-[#ECFDF5]"
            >
              <div className="flex items-center justify-between text-[#064E3B]">
                {user.role === 'owner' ? (
                  <Package className="h-6 w-6" />
                ) : (
                  <ClipboardList className="h-6 w-6" />
                )}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
              <div className="mt-3">
                <p className="font-heading text-base font-bold leading-snug text-[#064E3B]">
                  {user.role === 'owner' ? 'Tambah / Scan Barang' : 'Cek Kecocokan'}
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#3F5951]">
                  {user.role === 'owner'
                    ? 'Unggah foto barang biar AI bantu kenali.'
                    : 'Lihat skor kecocokan 7 kriteria & gabung stok kecil.'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="group flex items-center justify-between rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] p-4 text-left text-[#064E3B] transition-colors hover:bg-[#D1FAE5] sm:col-span-2"
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 shrink-0 text-[#047857]" />
                <div>
                  <p className="font-heading text-base font-bold leading-snug">Persetujuan & Pelacakan 9 Tahap</p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#3F5951]">
                    Setujui proposal, pantau pengiriman, dan kirim laporan pemanfaatan.
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>

        <div className="sl-bento-card flex flex-col rounded-3xl border border-[#064E3B]/12 bg-white p-5 sm:p-6 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-heading text-lg font-bold text-[#064E3B]">Aktivitas Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs font-bold text-[#047857] underline underline-offset-4 hover:text-[#064E3B]"
            >
              Lihat semua
            </button>
          </div>

          {loading ? (
            <ContextualSkeleton variant="list" count={4} />
          ) : !data?.recentActivity?.length ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#047857]/30 p-6 text-center">
              <p className="text-sm font-semibold text-[#3F5951]">Belum ada aktivitas terbaru.</p>
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="mt-3 rounded-full bg-[#064E3B] px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
              >
                Buka SECOND LIFE Agent
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.recentActivity.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[#064E3B]/10 bg-[#ECFDF5]/45 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-[#064E3B]">
                      {getFriendlyAgentStepLabel(log.toolName)}
                    </span>
                    <span className="shrink-0 font-medium text-[#3F5951] tabular-nums">
                      {formatDateTimeId(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-[#172B25]">{log.action}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
