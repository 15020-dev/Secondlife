import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bot,
  CheckCircle2,
  ClipboardList,
  FolderPlus,
  History,
  Package,
  Shield,
  ShieldCheck,
  Trash2,
  UserX,
  Users,
} from 'lucide-react';
import { apiRequest, type SessionConfig } from '../../lib/api.ts';
import {
  formatDateTimeId,
  formatLocationLabel,
  formatWeight,
  type ListingGroup,
} from '../../shared/constants.ts';
import { ContextualSkeleton } from '../SecondLifeLoader.tsx';

type AdminTab =
  | 'overview'
  | 'users'
  | 'listings'
  | 'categories'
  | 'reports'
  | 'requests'
  | 'audit'
  | 'agent'
  | 'approvals'
  | 'deletions';

interface AdminDashboardViewProps {
  session: SessionConfig;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function AdminDashboardView({ session, onNotify }: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [usersList, setUsersList] = useState<Array<{
    id: number;
    name: string;
    email: string;
    role: string;
    location: string;
    isActive: boolean;
    isAdmin: boolean;
    emailVerified: boolean;
    createdAt: string;
  }>>([]);
  const [listings, setListings] = useState<Array<{
    id: number;
    name: string;
    listingGroup: string;
    category: string;
    quantity: number;
    unit: string;
    location: string;
    availabilityStatus: string;
    ownerName: string;
    ownerEmail: string;
    createdAt: string;
  }>>([]);
  const [categories, setCategories] = useState<Array<{
    id: number;
    listingGroup: ListingGroup;
    name: string;
    description: string;
    isActive: boolean;
    sortOrder: number;
  }>>([]);
  const [reports, setReports] = useState<Array<{
    id: number;
    reporterName: string;
    targetType: string;
    targetId: number;
    reason: string;
    details: string;
    status: string;
    adminNote: string;
    createdAt: string;
  }>>([]);
  const [directRequests, setDirectRequests] = useState<Array<{
    id: number;
    materialName: string;
    requestedQuantity: number;
    unit: string;
    statusLabel: string;
    createdAt: string;
  }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{
    id: number;
    action: string;
    targetType: string;
    summary: string;
    actorName: string | null;
    createdAt: string;
  }>>([]);
  const [agentLogs, setAgentLogs] = useState<Array<{
    id: number;
    providerMode: string;
    toolName: string;
    status: string;
    durationMs: number;
    userName: string | null;
    createdAt: string;
  }>>([]);
  const [agentApprovals, setAgentApprovals] = useState<Array<{
    id: number;
    actionType: string;
    title: string;
    summary: string;
    status: string;
    decisionNote: string;
    userName: string | null;
    createdAt: string;
  }>>([]);
  const [deletionReqs, setDeletionReqs] = useState<Array<{
    id: number;
    userName: string;
    userEmail: string;
    reason: string;
    status: string;
    adminNote: string;
    createdAt: string;
  }>>([]);

  // Tambah kategori
  const [catGroup, setCatGroup] = useState<ListingGroup>('ITEMS');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadTab = useCallback(async () => {
    setLoading(true);
    try {
      const ov = await apiRequest<{ stats: Record<string, number> }>(session, '/api/admin/overview');
      setStats(ov.stats);

      if (tab === 'users') {
        const res = await apiRequest<{ users: typeof usersList }>(session, '/api/admin/users');
        setUsersList(res.users);
      } else if (tab === 'listings') {
        const res = await apiRequest<{ listings: typeof listings }>(session, '/api/admin/listings');
        setListings(res.listings);
      } else if (tab === 'categories') {
        const res = await apiRequest<{ categories: typeof categories }>(session, '/api/admin/categories');
        setCategories(res.categories);
      } else if (tab === 'reports') {
        const res = await apiRequest<{ reports: typeof reports }>(session, '/api/admin/reports');
        setReports(res.reports);
      } else if (tab === 'requests') {
        const res = await apiRequest<{ directRequests: typeof directRequests }>(session, '/api/admin/requests');
        setDirectRequests(res.directRequests);
      } else if (tab === 'audit') {
        const res = await apiRequest<{ logs: typeof auditLogs }>(session, '/api/admin/audit-logs');
        setAuditLogs(res.logs);
      } else if (tab === 'agent') {
        const res = await apiRequest<{ logs: typeof agentLogs }>(session, '/api/admin/agent-logs');
        setAgentLogs(res.logs);
      } else if (tab === 'approvals') {
        const res = await apiRequest<{ approvals: typeof agentApprovals }>(session, '/api/admin/approvals');
        setAgentApprovals(res.approvals);
      } else if (tab === 'deletions') {
        const res = await apiRequest<{ requests: typeof deletionReqs }>(session, '/api/admin/deletion-requests');
        setDeletionReqs(res.requests);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Belum bisa memuat data admin.', 'error');
    } finally {
      setLoading(false);
    }
  }, [session, tab, onNotify]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const toggleUserActive = async (id: number, current: boolean) => {
    try {
      await apiRequest(session, `/api/admin/users/${id}`, {
        method: 'PATCH',
        body: { isActive: !current },
      });
      onNotify(current ? 'Akun pengguna dinonaktifkan.' : 'Akun pengguna diaktifkan kembali.', 'success');
      loadTab();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.', 'error');
    }
  };

  const deleteListing = async (id: number, name: string) => {
    try {
      await apiRequest(session, `/api/admin/listings/${id}`, { method: 'DELETE' });
      onNotify(`Listing "${name}" dihapus.`, 'success');
      loadTab();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus listing.', 'error');
    }
  };

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest(session, '/api/admin/categories', {
        method: 'POST',
        body: { listingGroup: catGroup, name: catName.trim(), description: catDesc.trim() },
      });
      setCatName('');
      setCatDesc('');
      onNotify('Kategori baru berhasil ditambahkan.', 'success');
      loadTab();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah kategori.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCategory = async (id: number, current: boolean) => {
    try {
      await apiRequest(session, `/api/admin/categories/${id}`, {
        method: 'PATCH',
        body: { isActive: !current },
      });
      loadTab();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui kategori.', 'error');
    }
  };

  const updateReportStatus = async (id: number, status: 'resolved' | 'dismissed') => {
    try {
      await apiRequest(session, `/api/admin/reports/${id}`, {
        method: 'PATCH',
        body: { status, adminNote: status === 'resolved' ? 'Sudah ditindaklanjuti admin.' : 'Tidak ditemukan pelanggaran.' },
      });
      onNotify('Status laporan diperbarui.', 'success');
      loadTab();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui laporan.', 'error');
    }
  };

  const decideDeletionRequest = async (id: number, status: 'approved' | 'rejected') => {
    try {
      await apiRequest(session, `/api/admin/deletion-requests/${id}`, {
        method: 'PATCH',
        body: {
          status,
          adminNote:
            status === 'approved'
              ? 'Akun dinonaktifkan sesuai permintaan pengguna.'
              : 'Permintaan ditolak oleh admin.',
        },
      });
      onNotify(
        status === 'approved' ? 'Permintaan hapus akun disetujui (akun dinonaktifkan).' : 'Permintaan hapus akun ditolak.',
        'success',
      );
      loadTab();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses permintaan hapus akun.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12 animate-fade-up">
      <div className="sl-dark-forest-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/10">
            <Shield className="h-5 w-5 text-[#A7F3D0]" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-bold leading-tight sm:text-2xl">
              Dashboard Admin
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#D1FAE5]/85">
              Kelola pengguna, barang, kategori, laporan, dan aktivitas komunitas SECOND LIFE.
            </p>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'overview' as const, label: 'Ringkasan', icon: Shield },
          { key: 'users' as const, label: 'Pengguna', icon: Users },
          { key: 'listings' as const, label: 'Listing', icon: Package },
          { key: 'categories' as const, label: 'Kategori', icon: FolderPlus },
          { key: 'reports' as const, label: `Laporan (${stats['openReports'] ?? 0})`, icon: AlertTriangle },
          { key: 'requests' as const, label: 'Permintaan', icon: ClipboardList },
          { key: 'agent' as const, label: 'Agen AI', icon: Bot },
          { key: 'approvals' as const, label: `Persetujuan (${stats['pendingApprovals'] ?? 0})`, icon: ShieldCheck },
          { key: 'deletions' as const, label: `Hapus Akun (${stats['pendingDeletions'] ?? 0})`, icon: UserX },
          { key: 'audit' as const, label: 'Log Audit', icon: History },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`sketch-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                active ? 'bg-[#064E3B] text-white' : 'bg-white text-[#172B25]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <ContextualSkeleton variant="dashboard" label="Memuat ringkasan admin..." />
      ) : (
        <>
          {tab === 'overview' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Pengguna Aktif', value: `${stats['activeUsers'] ?? 0} / ${stats['totalUsers'] ?? 0}`, bg: '#FFFFFF' },
                { label: 'Barang Tersedia', value: `${stats['availableListings'] ?? 0} / ${stats['totalListings'] ?? 0}`, bg: '#ECFDF5' },
                { label: 'Permintaan Menunggu', value: String(stats['pendingRequests'] ?? 0), bg: '#FAF8F2' },
                { label: 'Laporan Terbuka', value: String(stats['openReports'] ?? 0), bg: '#FEF3C7' },
                { label: 'Eksekusi Tool Agen', value: String(stats['agentToolCalls'] ?? 0), bg: '#FFFFFF' },
                { label: 'Persetujuan Menunggu', value: String(stats['pendingApprovals'] ?? 0), bg: '#D1FAE5' },
                { label: 'Hapus Akun Menunggu', value: String(stats['pendingDeletions'] ?? 0), bg: '#FDE8EC' },
              ].map((c) => (
                <div key={c.label} className="sl-bento-card rounded-xl p-4" style={{ backgroundColor: c.bg }}>
                  <p className="text-xs font-bold text-[#3F5951]">{c.label}</p>
                  <p className="font-mono mt-2 text-2xl font-bold text-[#064E3B] tabular-nums">{c.value}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'users' && (
            <div className="sl-bento-card overflow-x-auto rounded-2xl bg-white">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-[#064E3B]/10 bg-[#ECFDF5] text-[#064E3B]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Nama</th>
                    <th className="px-4 py-3 font-bold">Email</th>
                    <th className="px-4 py-3 font-bold">Kota</th>
                    <th className="px-4 py-3 font-bold">Peran</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#064E3B]/10">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-bold text-[#172B25]">{u.name}</td>
                      <td className="px-4 py-3 font-medium text-[#3F5951]">{u.email}</td>
                      <td className="px-4 py-3 font-semibold">{formatLocationLabel(u.location)}</td>
                      <td className="px-4 py-3 font-semibold">{u.isAdmin ? 'Admin' : u.role}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded border border-[#064E3B]/15 px-2 py-0.5 text-[10px] font-bold ${u.isActive ? 'bg-[#ECFDF5] text-[#064E3B]' : 'bg-[#FDE8EC] text-[#A11D38]'}`}>
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleUserActive(u.id, u.isActive)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#064E3B]/15 bg-[#FAF8F2] px-2.5 py-1 text-[11px] font-bold text-[#172B25] hover:bg-white"
                        >
                          {u.isActive ? <Ban className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5 text-[#047857]" />}
                          {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'listings' && (
            <div className="sl-bento-card overflow-x-auto rounded-2xl bg-white">
              {listings.length === 0 ? (
                <p className="p-8 text-center text-sm font-semibold text-[#3F5951]">Belum ada barang yang terdaftar.</p>
              ) : (
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-[#064E3B]/10 bg-[#ECFDF5] text-[#064E3B]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Barang</th>
                      <th className="px-4 py-3 font-bold">Kategori</th>
                      <th className="px-4 py-3 font-bold">Jumlah</th>
                      <th className="px-4 py-3 font-bold">Pemilik</th>
                      <th className="px-4 py-3 font-bold">Lokasi</th>
                      <th className="px-4 py-3 font-bold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#064E3B]/10">
                    {listings.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3 font-bold text-[#172B25]">{item.name}</td>
                        <td className="px-4 py-3 font-medium text-[#3F5951]">{item.listingGroup} · {item.category}</td>
                        <td className="px-4 py-3 font-semibold tabular-nums">{formatWeight(item.quantity, item.unit)}</td>
                        <td className="px-4 py-3 font-medium">{item.ownerName}</td>
                        <td className="px-4 py-3 font-semibold">{formatLocationLabel(item.location)}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => deleteListing(item.id, item.name)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D12C4A]/20 bg-[#FDE8EC] px-2.5 py-1 text-[11px] font-bold text-[#A11D38]"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {tab === 'categories' && (
            <div className="space-y-4">
              <form onSubmit={addCategory} className="sl-bento-card grid gap-3 rounded-2xl bg-[#FAF8F2] p-4 sm:grid-cols-12">
                <select
                  value={catGroup}
                  onChange={(e) => setCatGroup(e.target.value as ListingGroup)}
                  className="sketch-input rounded-xl bg-white px-3 py-2 text-xs font-bold sm:col-span-3"
                >
                  <option value="ITEMS">ITEMS</option>
                  <option value="FOOD">FOOD</option>
                  <option value="SERVICE">SERVICE</option>
                </select>
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Nama kategori baru"
                  className="sketch-input rounded-xl bg-white px-3 py-2 text-xs font-semibold sm:col-span-4"
                />
                <input
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Deskripsi singkat"
                  className="sketch-input rounded-xl bg-white px-3 py-2 text-xs font-semibold sm:col-span-3"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="sketch-btn rounded-xl bg-[#064E3B] px-3 py-2 text-xs font-bold text-white hover:bg-[#047857] sm:col-span-2"
                >
                  Tambah
                </button>
              </form>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {categories.map((cat) => (
                  <div key={cat.id} className="sl-bento-card flex flex-col justify-between gap-2 rounded-xl bg-white p-4">
                    <div>
                      <span className="rounded border border-[#064E3B]/15 bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#064E3B]">
                        {cat.listingGroup}
                      </span>
                      <h3 className="font-heading mt-1.5 text-base font-bold leading-tight text-[#172B25]">{cat.name}</h3>
                      <p className="mt-0.5 text-xs font-medium text-[#3F5951]">{cat.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCategory(cat.id, cat.isActive)}
                      className={`mt-2 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                        cat.isActive
                          ? 'border-[#064E3B]/15 bg-[#ECFDF5] text-[#064E3B]'
                          : 'border-[#D12C4A]/20 bg-[#FDE8EC] text-[#A11D38]'
                      }`}
                    >
                      {cat.isActive ? 'Aktif (Klik untuk Nonaktifkan)' : 'Nonaktif (Klik untuk Aktifkan)'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'reports' && (
            <div className="space-y-3">
              {reports.length === 0 ? (
                <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-semibold text-[#3F5951]">
                  Belum ada laporan pengguna.
                </div>
              ) : (
                reports.map((rep) => (
                  <div key={rep.id} className="sl-bento-card flex flex-wrap items-start justify-between gap-3 rounded-xl bg-white p-4">
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-[#172B25]">
                        {rep.reason} · <span className="text-[#047857]">{rep.targetType} #{rep.targetId}</span>
                      </p>
                      <p className="font-medium text-[#3F5951]">{rep.details || 'Tidak ada rincian tambahan.'}</p>
                      <p className="text-[11px] font-semibold text-[#3F5951]">
                        Pelapor: {rep.reporterName} · {formatDateTimeId(rep.createdAt)} · Status: {rep.status}
                      </p>
                    </div>
                    {rep.status === 'open' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => updateReportStatus(rep.id, 'resolved')}
                          className="sketch-btn rounded-lg bg-[#064E3B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#047857]"
                        >
                          Selesaikan
                        </button>
                        <button
                          type="button"
                          onClick={() => updateReportStatus(rep.id, 'dismissed')}
                          className="sketch-btn rounded-lg bg-[#FAF8F2] px-3 py-1.5 text-xs font-bold text-[#172B25]"
                        >
                          Abaikan
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'requests' && (
            <div className="sl-bento-card overflow-x-auto rounded-2xl bg-white">
              {directRequests.length === 0 ? (
                <p className="p-8 text-center text-sm font-semibold text-[#3F5951]">Belum ada permintaan barang.</p>
              ) : (
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="border-b border-[#064E3B]/10 bg-[#ECFDF5] text-[#064E3B]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Barang</th>
                      <th className="px-4 py-3 font-bold">Jumlah</th>
                      <th className="px-4 py-3 font-bold">Status</th>
                      <th className="px-4 py-3 font-bold">Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#064E3B]/10">
                    {directRequests.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-bold text-[#172B25]">{r.materialName}</td>
                        <td className="px-4 py-3 font-semibold tabular-nums">{formatWeight(r.requestedQuantity, r.unit)}</td>
                        <td className="px-4 py-3 font-bold text-[#064E3B]">{r.statusLabel}</td>
                        <td className="px-4 py-3 font-medium text-[#3F5951]">{formatDateTimeId(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {tab === 'audit' && (
            <div className="sl-bento-card overflow-x-auto rounded-2xl bg-white">
              {auditLogs.length === 0 ? (
                <p className="p-8 text-center text-sm font-semibold text-[#3F5951]">Belum ada catatan audit.</p>
              ) : (
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="border-b border-[#064E3B]/10 bg-[#ECFDF5] text-[#064E3B]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Waktu</th>
                      <th className="px-4 py-3 font-bold">Aktivitas</th>
                      <th className="px-4 py-3 font-bold">Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#064E3B]/10">
                    {auditLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold text-[#3F5951]">{formatDateTimeId(l.createdAt)}</td>
                        <td className="px-4 py-3 font-medium text-[#172B25]">{l.summary}</td>
                        <td className="px-4 py-3 font-bold text-[#064E3B]">{l.actorName || 'Sistem'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          {tab === 'agent' && (
            <div className="sl-bento-card overflow-x-auto rounded-2xl bg-white">
              {agentLogs.length === 0 ? (
                <p className="p-8 text-center text-sm font-semibold text-[#3F5951]">Belum ada log eksekusi tool Agen AI.</p>
              ) : (
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="border-b border-[#064E3B]/10 bg-[#ECFDF5] text-[#064E3B]">
                    <tr>
                      <th className="px-4 py-3 font-bold">Waktu</th>
                      <th className="px-4 py-3 font-bold">Tool</th>
                      <th className="px-4 py-3 font-bold">Mode</th>
                      <th className="px-4 py-3 font-bold">Durasi</th>
                      <th className="px-4 py-3 font-bold">Pengguna</th>
                      <th className="px-4 py-3 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#064E3B]/10">
                    {agentLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold text-[#3F5951]">{formatDateTimeId(l.createdAt)}</td>
                        <td className="px-4 py-3 font-mono font-bold text-[#064E3B]">{l.toolName}</td>
                        <td className="px-4 py-3 font-medium">{l.providerMode}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">{l.durationMs} ms</td>
                        <td className="px-4 py-3 font-semibold">{l.userName || '—'}</td>
                        <td className="px-4 py-3 font-bold">{l.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {tab === 'approvals' && (
            <div className="space-y-3">
              {agentApprovals.length === 0 ? (
                <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-semibold text-[#3F5951]">
                  Belum ada catatan persetujuan Agen AI.
                </div>
              ) : (
                agentApprovals.map((a) => (
                  <div key={a.id} className="sl-bento-card rounded-xl bg-white p-4 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-[#172B25]">
                        {a.title} <span className="font-mono text-[#047857]">({a.actionType})</span>
                      </p>
                      <span className="rounded border border-[#064E3B]/15 bg-[#FAF8F2] px-2 py-0.5 text-[10px] font-bold text-[#064E3B]">
                        {a.status}
                      </span>
                    </div>
                    <p className="font-medium text-[#3F5951]">{a.summary}</p>
                    <p className="text-[11px] font-semibold text-[#3F5951]">
                      Oleh: {a.userName || '—'} · {formatDateTimeId(a.createdAt)}
                      {a.decisionNote ? ` · Catatan: ${a.decisionNote}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'deletions' && (
            <div className="space-y-3">
              {deletionReqs.length === 0 ? (
                <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-semibold text-[#3F5951]">
                  Tidak ada pengajuan penghapusan akun.
                </div>
              ) : (
                deletionReqs.map((d) => (
                  <div key={d.id} className="sl-bento-card flex flex-wrap items-start justify-between gap-3 rounded-xl bg-white p-4 text-xs">
                    <div className="space-y-1">
                      <p className="font-bold text-[#172B25]">
                        {d.userName} ({d.userEmail})
                      </p>
                      <p className="font-medium text-[#3F5951]">Alasan: {d.reason}</p>
                      <p className="text-[11px] font-semibold text-[#3F5951]">
                        Status: {d.status} · {formatDateTimeId(d.createdAt)}
                      </p>
                    </div>
                    {d.status === 'pending' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => decideDeletionRequest(d.id, 'approved')}
                          className="sketch-btn rounded-lg bg-[#D12C4A] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Setujui Nonaktif
                        </button>
                        <button
                          type="button"
                          onClick={() => decideDeletionRequest(d.id, 'rejected')}
                          className="sketch-btn rounded-lg bg-[#FAF8F2] px-3 py-1.5 text-xs font-bold text-[#172B25]"
                        >
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
