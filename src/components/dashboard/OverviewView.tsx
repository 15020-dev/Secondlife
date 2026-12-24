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
import { SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';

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
            bg: '#E8F6F3',
          },
          {
            label: 'Menunggu Persetujuan',
            value: loading ? '—' : String(metrics?.pendingProposals ?? 0),
            sub: 'Perlu keputusanmu',
            bg: '#F6F3E9',
          },
          {
            label: 'Penyelamatan Selesai',
            value: loading ? '—' : String(metrics?.completedRescues ?? 0),
            sub: loading ? '—' : `${metrics?.approvedProposals ?? 0} sedang jalan`,
            bg: '#FDE5EE',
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
            bg: '#E8F6F3',
          },
          {
            label: 'Proposal Menunggu',
            value: loading ? '—' : String(metrics?.pendingProposals ?? 0),
            sub: 'Menunggu konfirmasi',
            bg: '#F6F3E9',
          },
          {
            label: 'Disetujui / Selesai',
            value: loading
              ? '—'
              : String((metrics?.approvedProposals ?? 0) + (metrics?.completedRescues ?? 0)),
            sub: loading ? '—' : `${metrics?.completedRescues ?? 0} tuntas`,
            bg: '#FDE5EE',
          },
        ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 animate-fade-up">
      {/* Header */}
      <div className="sketch-card flex flex-col justify-between gap-4 rounded-2xl bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <LeafMascot className="hidden h-14 w-14 shrink-0 sm:block" />
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wide text-[#17675F]">
              {user.role === 'seeker'
                ? 'Pencari Barang'
                : user.role === 'both'
                  ? 'Menawarkan & Mencari'
                  : 'Pemilik Barang'}{' '}
              · {user.location}
            </p>
            <h1 className="font-heading text-3xl leading-tight text-[#133A35] sm:text-4xl">
              Halo, {user.name.split('—')[0].trim()}!
            </h1>
            <p className="text-xs font-bold text-[#4D4D46]">
              Pantau stok barang, kecocokan, proposal agen, dan status pengiriman di satu tempat.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="sketch-btn inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#F6F3E9] px-4 py-2 text-xs font-extrabold text-[#133A35]"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {error && (
        <div className="sketch-card-sm rounded-xl bg-[#FDE8EC] p-4 text-sm font-bold text-[#B81D3B]">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className="sketch-card rounded-xl p-4"
            style={{ backgroundColor: c.bg }}
          >
            <p className="text-xs font-extrabold text-[#133A35]/80">{c.label}</p>
            <p className="font-mono mt-2 text-3xl font-bold text-[#133A35] tabular-nums">
              {c.value}
            </p>
            <p className="mt-1 text-xs font-bold text-[#133A35]/70">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* Aksi Cepat & Aktivitas Terbaru */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="sketch-card space-y-4 rounded-2xl bg-white p-5 lg:col-span-7">
          <div>
            <h2 className="font-heading text-3xl text-[#133A35]">Mau lanjut ngapain hari ini?</h2>
            <p className="mt-1 text-xs font-bold leading-relaxed text-[#4D4D46]">
              Lengkapi barang yang mau dibagikan atau tulis kebutuhanmu agar sistem bisa bantu mencocokkan.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('agent')}
              className="sketch-btn group flex flex-col justify-between rounded-xl bg-[#17675F] p-4 text-left text-white"
            >
              <div className="flex items-center justify-between">
                <Bot className="h-6 w-6" />
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
              <div className="mt-3">
                <p className="font-heading text-2xl leading-none">SECOND LIFE Agent</p>
                <p className="mt-1 text-[11px] font-bold text-white/90">
                  Cari barang, cek stok &amp; ide pemanfaatan langsung.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate(user.role === 'owner' ? 'materials' : 'requests')}
              className="sketch-btn group flex flex-col justify-between rounded-xl bg-[#F6F3E9] p-4 text-left text-[#133A35]"
            >
              <div className="flex items-center justify-between">
                {user.role === 'owner' ? (
                  <Package className="h-6 w-6" />
                ) : (
                  <ClipboardList className="h-6 w-6" />
                )}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
              <div className="mt-3">
                <p className="font-heading text-2xl leading-none">
                  {user.role === 'owner' ? 'Tambah / Scan Barang' : 'Cek Kecocokan'}
                </p>
                <p className="mt-1 text-[11px] font-bold text-[#133A35]/80">
                  {user.role === 'owner'
                    ? 'Unggah foto barang biar AI bantu kenali.'
                    : 'Lihat skor kecocokan 7 kriteria & gabung stok kecil.'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="sketch-btn group flex items-center justify-between rounded-xl bg-[#FDE5EE] p-4 text-left text-[#133A35] sm:col-span-2"
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 shrink-0" />
                <div>
                  <p className="font-heading text-2xl leading-none">Persetujuan & Pelacakan 9 Tahap</p>
                  <p className="mt-0.5 text-[11px] font-bold text-[#133A35]/80">
                    Setujui proposal, pantau pengiriman, dan kirim laporan pemanfaatan.
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </button>
          </div>
        </div>

        <div className="sketch-card flex flex-col rounded-2xl bg-white p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-heading text-3xl text-[#133A35]">Aktivitas Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs font-extrabold text-[#17675F] underline"
            >
              Lihat semua
            </button>
          </div>

          {loading ? (
            <SecondLifeInlineLoader variant="dashboard" compact />
          ) : !data?.recentActivity?.length ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#287A70]/26 p-6 text-center">
              <p className="text-sm font-bold text-[#4D4D46]">Belum ada aktivitas terbaru.</p>
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="sketch-btn mt-3 rounded-lg bg-[#17675F] px-3 py-1.5 text-xs font-extrabold text-white"
              >
                Buka SECOND LIFE Agent
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.recentActivity.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[#287A70]/15 bg-[#E8F6F3]/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-extrabold text-[#133A35]">
                      {getFriendlyAgentStepLabel(log.toolName)}
                    </span>
                    <span className="shrink-0 font-bold text-[#4D4D46] tabular-nums">
                      {formatDateTimeId(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-[#133A35]/85">{log.action}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
