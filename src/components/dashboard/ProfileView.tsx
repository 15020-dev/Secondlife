import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Heart,
  History,
  MapPin,
  Package,
  PlusCircle,
  Send,
  Settings,
  User,
} from 'lucide-react';
import {
  apiRequest,
  fetchProfileSummary,
  type ApiUser,
  type ItemRequestRecord,
  type MaterialRecord,
  type ProfileSummaryResponse,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  formatDateTimeId,
  formatLocationLabel,
  formatPrice,
  formatWeight,
} from '../../shared/constants.ts';
import { ContextualSkeleton, UpcycleMorphIllustration } from '../SecondLifeLoader.tsx';
import { CategoryPlaceholderArt, EmptyBoxMascot } from '../SketchDoodles.tsx';

type ProfileTab = 'listings' | 'requests' | 'favorites' | 'activity';

interface ProfileViewProps {
  session: SessionConfig;
  user: ApiUser;
  savedItems: MaterialRecord[];
  refreshTick: number;
  onOpenSettings: () => void;
  onOpenAddListing: () => void;
  onOpenDetail: (item: MaterialRecord) => void;
  onOpenApprovals: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function ProfileView({
  session,
  user,
  savedItems,
  refreshTick,
  onOpenSettings,
  onOpenAddListing,
  onOpenDetail,
  onOpenApprovals,
  onNotify,
}: ProfileViewProps) {
  const [tab, setTab] = useState<ProfileTab>('listings');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ProfileSummaryResponse | null>(null);
  const [myListings, setMyListings] = useState<MaterialRecord[]>([]);
  const [requests, setRequests] = useState<ItemRequestRecord[]>([]);
  const [publishingId, setPublishingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, matRes, reqRes] = await Promise.all([
        fetchProfileSummary(session),
        apiRequest<{ materials: MaterialRecord[] }>(session, '/api/materials?scope=mine'),
        apiRequest<{ requests: ItemRequestRecord[] }>(session, '/api/item-requests'),
      ]);
      setSummary(sumRes);
      setMyListings(matRes.materials || []);
      setRequests(reqRes.requests || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Belum bisa memuat profil.', 'error');
    } finally {
      setLoading(false);
    }
  }, [session, onNotify]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const handlePublishDraft = async (item: MaterialRecord) => {
    setPublishingId(item.id);
    try {
      await apiRequest(session, `/api/materials/${item.id}`, {
        method: 'PATCH',
        body: { isDraft: false },
      });
      onNotify(`"${item.name}" sekarang sudah tayang di katalog publik!`, 'success');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mempublikasikan draft.', 'error');
    } finally {
      setPublishingId(null);
    }
  };

  const initials = (user.name || 'SL')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  const roleLabel =
    user.role === 'owner'
      ? 'Pemilik Barang'
      : user.role === 'seeker'
        ? 'Pencari Barang'
        : 'Pemilik & Pencari';

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12 sl-page-enter">
      {/* Header Profil */}
      <div className="sl-bento-card relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FAF8F2] via-white to-[#ECFDF5]/80 p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#064E3B]/15 bg-white shadow-[0_10px_28px_rgba(6,78,59,0.08)]">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="font-heading text-2xl font-bold text-[#064E3B]">{initials || <User className="h-9 w-9" />}</span>
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl">
                  {user.name}
                </h1>
                {user.emailVerified && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#064E3B]/15 bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#064E3B]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#047857]" /> Terverifikasi
                  </span>
                )}
              </div>
              {user.username && (
                <p className="font-mono text-xs font-bold text-[#3F5951]">
                  @{user.username}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-semibold text-[#172B25]">
                <span className="inline-flex items-center gap-1 rounded-md border border-[#064E3B]/12 bg-white px-2 py-0.5">
                  <MapPin className="h-3 w-3 text-[#064E3B]" />
                  {formatLocationLabel(user.location)}
                </span>
                <span className="rounded-md border border-[#064E3B]/12 bg-[#ECFDF5] px-2 py-0.5 text-[#064E3B]">
                  {roleLabel}
                </span>
                {user.organization && (
                  <span className="rounded-md border border-[#064E3B]/12 bg-white px-2 py-0.5">
                    {user.organization}
                  </span>
                )}
              </div>
              {user.bio ? (
                <p className="max-w-xl pt-1 text-sm font-medium text-[#3F5951]">
                  {user.bio}
                </p>
              ) : (
                <p className="pt-1 text-xs font-semibold italic text-[#3F5951]">
                  Belum ada bio singkat. Tambahkan melalui Pengaturan Akun.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#172B25]"
            >
              <Settings className="h-4 w-4" /> Pengaturan Akun
            </button>
            <button
              type="button"
              onClick={onOpenAddListing}
              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#047857]"
            >
              <PlusCircle className="h-4 w-4" /> Tambah Barang
            </button>
          </div>
        </div>
      </div>

      {/* Statistik Nyata dari Database */}
      {loading ? (
        <ContextualSkeleton variant="cards" count={3} label="Memuat statistik & aktivitas..." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Barang Ditawarkan', value: summary?.stats.publishedListings ?? 0, bg: '#FFFFFF' },
              { label: 'Draft Belum Tayang', value: summary?.stats.draftListings ?? 0, bg: '#FEF3C7' },
              { label: 'Serah Terima Selesai', value: summary?.stats.completedRequests ?? 0, bg: '#ECFDF5' },
              { label: 'Terbukti Dimanfaatkan', value: summary?.stats.utilizationConfirmedCount ?? 0, bg: '#D1FAE5' },
            ].map((s, idx) => (
              <div
                key={s.label}
                style={{ backgroundColor: s.bg, animationDelay: `${idx * 45}ms` }}
                className="sl-bento-card sl-stagger-item rounded-2xl p-4"
              >
                <p className="text-[11px] font-bold text-[#3F5951]">{s.label}</p>
                <p className="font-heading mt-1 text-2xl font-bold leading-none text-[#064E3B] tabular-nums sm:text-3xl">
                  {s.value}
                </p>
              </div>
            ))}
          </div>

          {/* Lencana Kontribusi Nyata (tanpa badge palsu) */}
          <div className="sl-bento-card rounded-2xl bg-white p-5">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-[#064E3B]" />
              <h2 className="font-heading text-lg font-bold leading-none text-[#064E3B]">
                Pencapaian Nyata
              </h2>
            </div>
            {summary && summary.badges.length > 0 ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {summary.badges.map((badge) => (
                  <div
                    key={badge.id}
                    className="sl-bento-card flex items-start gap-3 rounded-xl bg-[#ECFDF5] p-3"
                  >
                    <Award className="mt-0.5 h-5 w-5 shrink-0 text-[#047857]" />
                    <div>
                      <p className="text-xs font-bold text-[#172B25]">{badge.title}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-[#3F5951]">
                        {badge.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#047857]/30 bg-[#ECFDF5]/45 p-5 text-center sm:flex-row sm:text-left">
                <div className="w-24 shrink-0">
                  <UpcycleMorphIllustration story="cardboard" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#172B25]">
                    Belum ada lencana yang terbuka
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[#3F5951]">
                    Lencana dihitung otomatis dari aktivitas nyatamu—misalnya saat kamu membagikan listing pertama atau menyelesaikan serah-terima barang.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Tabs Konten Profil */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'listings' as const, label: `Barang Saya (${myListings.length})`, icon: Package },
              { id: 'requests' as const, label: `Permintaan (${requests.length})`, icon: Send },
              { id: 'favorites' as const, label: `Favorit (${savedItems.length})`, icon: Heart },
              { id: 'activity' as const, label: 'Riwayat Aktivitas', icon: History },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`sketch-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
                    tab === t.id ? 'bg-[#064E3B] text-white' : 'bg-white text-[#172B25]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Daftar Barang & Draft */}
          {tab === 'listings' && (
            myListings.length === 0 ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center">
                <EmptyBoxMascot className="h-20 w-20" />
                <p className="font-heading text-lg font-bold text-[#172B25]">Belum ada barang yang kamu tawarkan</p>
                <p className="text-xs font-medium text-[#3F5951]">
                  Yuk bagikan barang layak pakai, makanan berlebih, atau jasamu untuk warga sekitar.
                </p>
                <button
                  type="button"
                  onClick={onOpenAddListing}
                  className="sketch-btn rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#047857]"
                >
                  Tambah Barang Pertama
                </button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {myListings.map((item) => (
                  <div
                    key={item.id}
                    className="sl-eco-card flex flex-col overflow-hidden rounded-2xl bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDetail(item)}
                      className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#064E3B]/10 bg-[#ECFDF5]"
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <CategoryPlaceholderArt group={item.listingGroup} />
                      )}
                      {item.isDraft && (
                        <span className="absolute top-2 left-2 rounded-md border border-[#92400E]/20 bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                          DRAFT
                        </span>
                      )}
                    </button>
                    <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                      <div>
                        <p className="text-[11px] font-bold text-[#047857]">
                          {item.listingGroup} · {item.category}
                        </p>
                        <h3 className="font-heading text-base font-bold leading-tight text-[#172B25]">
                          {item.name}
                        </h3>
                        <p className="text-xs font-semibold text-[#3F5951]">
                          {formatWeight(item.quantity, item.unit)} · {formatPrice(item.isFree, item.priceAmount)}
                        </p>
                      </div>
                      {item.isDraft && (
                        <button
                          type="button"
                          disabled={publishingId === item.id}
                          onClick={() => handlePublishDraft(item)}
                          className="sketch-btn mt-1 w-full rounded-xl bg-[#064E3B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#047857] disabled:opacity-60"
                        >
                          {publishingId === item.id ? 'Menayangkan...' : 'Publikasikan Sekarang'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Permintaan Terkait */}
          {tab === 'requests' && (
            requests.length === 0 ? (
              <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-semibold text-[#3F5951]">
                Belum ada riwayat permintaan barang.
              </div>
            ) : (
              <div className="space-y-3">
                {requests.slice(0, 12).map((req) => (
                  <div
                    key={req.id}
                    className="sl-bento-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4"
                  >
                    <div>
                      <span className="rounded border border-[#064E3B]/15 bg-[#FAF8F2] px-2 py-0.5 text-[10px] font-bold text-[#172B25]">
                        {req.direction === 'incoming' ? 'Masuk' : 'Keluar'} · {req.statusLabel}
                      </span>
                      <p className="font-heading mt-1 text-base font-bold leading-tight text-[#172B25]">
                        {req.materialName}
                      </p>
                      <p className="text-xs font-medium text-[#3F5951]">
                        {formatWeight(req.requestedQuantity, req.materialUnit)} · {formatDateTimeId(req.updatedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenApprovals}
                      className="sketch-btn rounded-xl bg-[#ECFDF5] px-3.5 py-2 text-xs font-bold text-[#064E3B]"
                    >
                      Kelola Permintaan
                    </button>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Favorit */}
          {tab === 'favorites' && (
            savedItems.length === 0 ? (
              <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-semibold text-[#3F5951]">
                Belum ada barang favorit yang kamu simpan.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {savedItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenDetail(item)}
                    className="sl-eco-card sl-card-interactive overflow-hidden rounded-2xl bg-white text-left"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#064E3B]/10 bg-[#ECFDF5]">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <CategoryPlaceholderArt group={item.listingGroup} />
                      )}
                    </div>
                    <div className="p-3.5">
                      <p className="font-heading text-base font-bold leading-tight text-[#172B25]">
                        {item.name}
                      </p>
                      <p className="text-xs font-semibold text-[#3F5951]">
                        {formatLocationLabel(item.location)} · {formatPrice(item.isFree, item.priceAmount)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )
          )}

          {/* Aktivitas Akun */}
          {tab === 'activity' && (
            <div className="sl-bento-card rounded-2xl bg-white p-5">
              {!summary || summary.recentActivity.length === 0 ? (
                <p className="text-center text-sm font-semibold text-[#3F5951]">
                  Belum ada aktivitas terbaru pada akunmu.
                </p>
              ) : (
                <div className="divide-y divide-[#064E3B]/10">
                  {summary.recentActivity.map((act) => (
                    <div key={act.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                      <p className="font-semibold text-[#172B25]">{act.summary}</p>
                      <span className="font-medium text-[#3F5951] tabular-nums">
                        {formatDateTimeId(act.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
