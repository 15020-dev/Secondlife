import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Heart,
  HelpCircle,
  Leaf,
  MessageSquare,
  PackageCheck,
  Truck,
} from 'lucide-react';
import {
  apiRequest,
  type DbNotificationRecord,
  type InquiryRecord,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import { formatDateTimeId } from '../shared/constants.ts';
import { SketchItemCard } from './SketchItemCard.tsx';
import { ContextualSkeleton } from './SecondLifeLoader.tsx';

interface SavedAndInquiriesViewProps {
  mode: 'saved' | 'notifications' | 'faq';
  session: SessionConfig | null;
  savedItems: MaterialRecord[];
  savedIds: Set<number>;
  onNotificationsChanged?: () => void;
  onOpenDetail: (item: MaterialRecord) => void;
  onToggleSave: (item: MaterialRecord) => void;
  onOpenTab: (t: string) => void;
  onRequireAuth: () => void;
}

const FAQ_LIST = [
  {
    q: 'Wilayah mana saja yang dilayani SECOND LIFE saat ini?',
    a: 'SECOND LIFE melayani seluruh wilayah Indonesia — mencakup 38 provinsi dan 514 kabupaten/kota. Kamu bisa mengganti lokasi aktif kapan saja dari menu lokasi di bagian atas Beranda.',
  },
  {
    q: 'Apa bedanya filter SEMUA, ITEMS, FOOD, dan SERVICE?',
    a: 'SEMUA menampilkan seluruh daftar barang dan layanan. ITEMS untuk barang bekas dan bahan olah ulang seperti kain atau kardus. FOOD untuk makanan layak berbagi dan sisa organik kompos. SERVICE untuk jasa perbaikan, jemput, atau upcycling.',
  },
  {
    q: 'Bagaimana aturan makanan dan sisa organik kompos?',
    a: 'Makanan yang masih layak dikonsumsi dan sisa organik untuk kompos selalu dipisahkan di dua bagian berbeda. Pastikan kamu memeriksa kondisi, kemasan, dan waktu pengambilan sebelum menerima makanan.',
  },
  {
    q: 'Apakah harga barang harus selalu diisi?',
    a: 'Tidak harus. Kamu bisa menandai barang sebagai Gratis, mengisi nominal harga, atau mengosongkannya sehingga tertulis "Belum ditentukan" sampai disepakati bersama.',
  },
  {
    q: 'Apakah SECOND LIFE Agent bisa langsung mengirim permintaan tanpa izin saya?',
    a: 'Tidak bisa. SECOND LIFE Agent hanya membantu mencari, mencocokkan, dan menyusun rencana. Tindakan baru akan dijalankan setelah kamu menekan Lanjutkan.',
  },
  {
    q: 'Apakah nomor telepon saya langsung terlihat oleh semua orang?',
    a: 'Tidak. Nomor telepon dijaga privat dan hanya dibagikan setelah kedua pihak menyetujui permintaan atau rencana penyaluran.',
  },
];

export function SavedAndInquiriesView({
  mode,
  session,
  savedItems,
  savedIds,
  onNotificationsChanged,
  onOpenDetail,
  onToggleSave,
  onOpenTab,
  onRequireAuth,
}: SavedAndInquiriesViewProps) {
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [notifications, setNotifications] = useState<DbNotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [openFaq, setOpenFaq] = useState<number>(0);
  const notifAbortRef = useRef<AbortController | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!session) return;
    notifAbortRef.current?.abort();
    const controller = new AbortController();
    notifAbortRef.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiRequest<{ notifications: DbNotificationRecord[] }>(
        session,
        '/api/notifications/v2',
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setNotifications(res.notifications);
      }
    } catch (err) {
      if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
        return;
      }
      setLoadError(err instanceof Error ? err.message : 'Belum bisa memuat notifikasi.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    if (mode === 'saved') {
      const controller = new AbortController();
      setLoading(true);
      setLoadError(null);
      apiRequest<{ inquiries: InquiryRecord[] }>(session, '/api/inquiries', {
        signal: controller.signal,
      })
        .then((res) => {
          if (!controller.signal.aborted) setInquiries(res.inquiries);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => {
        controller.abort();
      };
    }
    if (mode === 'notifications') {
      loadNotifications();
      return () => {
        notifAbortRef.current?.abort();
      };
    }
  }, [mode, session, loadNotifications]);

  const handleOpenNotification = async (n: DbNotificationRecord) => {
    if (session && !n.isRead) {
      try {
        await apiRequest(session, `/api/notifications/${n.id}/read`, {
          method: 'PATCH',
        });
        setNotifications((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)),
        );
        onNotificationsChanged?.();
      } catch {
        // Tetap navigasi meski gagal menandai dibaca
      }
    }
    if (n.targetTab) {
      onOpenTab(n.targetTab);
    }
  };

  const handleMarkAllRead = async () => {
    if (!session) return;
    setMarkingAll(true);
    try {
      await apiRequest(session, '/api/notifications/read-all', {
        method: 'POST',
      });
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      onNotificationsChanged?.();
    } finally {
      setMarkingAll(false);
    }
  };

  if (mode === 'faq') {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-5 pb-8 animate-fade-up">
        <div className="sl-bento-card flex items-center gap-3.5 rounded-2xl bg-[#FAF8F2] p-5 dark:bg-[#0E2720]">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-[#A7F3D0] dark:bg-[#123128]">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#EAF4F1]">
              FAQ &amp; Panduan
            </h1>
            <p className="mt-0.5 text-xs font-semibold text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
              Jawaban singkat seputar cara berbagi, mencari, dan memanfaatkan barang di SECOND LIFE.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {FAQ_LIST.map((item, idx) => {
            const expanded = openFaq === idx;
            return (
              <div
                key={item.q}
                className="sl-bento-card overflow-hidden rounded-xl bg-white dark:bg-[#0E2720]"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(expanded ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                >
                  <span className="font-heading text-base font-bold leading-snug text-[#172B25] dark:text-[#EAF4F1]">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-[#064E3B] transition-transform dark:text-[#6EE7B7] ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="border-t border-[#064E3B]/10 bg-[#ECFDF5]/60 px-5 py-4 text-sm font-medium leading-relaxed text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#123128] dark:text-[#EAF4F1]">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="sl-dark-forest-panel flex flex-col items-center gap-4 rounded-2xl p-6 text-center text-white sm:flex-row sm:text-left">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#A7F3D0]/25 bg-[#047857]/60 text-[#D1FAE5]">
            <Leaf className="h-7 w-7" />
          </div>
          <div className="flex-1">
            <h2 className="font-heading text-lg font-bold leading-tight sm:text-xl">
              Masih punya pertanyaan lain?
            </h2>
            <p className="mt-1 text-sm font-medium text-[#D1FAE5]/90">
              Tanyakan langsung ke SECOND LIFE Agent atau mulai cari barang yang kamu butuhkan dari Beranda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('agent')}
            className="shrink-0 rounded-xl bg-[#D1FAE5] px-4 py-2.5 text-sm font-bold text-[#064E3B] shadow-sm transition-colors hover:bg-[#A7F3D0]"
          >
            Buka Agent
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'notifications') {
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    const renderNotifStyle = (type: string) => {
      if (type === 'saved') {
        return {
          bg: 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]',
          icon: <Heart className="h-5 w-5 fill-current" />,
        };
      }
      if (type === 'approval') {
        return {
          bg: 'bg-[#064E3B] text-white dark:bg-[#047857]',
          icon: <CheckCircle2 className="h-5 w-5" />,
        };
      }
      if (type === 'message' || type === 'inquiry') {
        return {
          bg: 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#3A2B11] dark:text-[#FDE68A]',
          icon: <MessageSquare className="h-5 w-5" />,
        };
      }
      if (type === 'status') {
        return {
          bg: 'bg-[#ECFDF5] text-[#047857] dark:bg-[#123128] dark:text-[#A7F3D0]',
          icon: <Truck className="h-5 w-5" />,
        };
      }
      return {
        bg: 'bg-[#FAF8F2] text-[#064E3B] dark:bg-[#123128] dark:text-[#EAF4F1]',
        icon: <PackageCheck className="h-5 w-5" />,
      };
    };

    if (!session) {
      return (
        <div className="mx-auto max-w-lg py-10">
          <div className="sl-bento-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center dark:bg-[#0E2720]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#6EE7B7]">
              <Bell className="h-7 w-7" />
            </div>
            <h1 className="font-heading text-lg font-bold text-[#172B25] sm:text-xl dark:text-[#EAF4F1]">
              Masuk untuk melihat notifikasi
            </h1>
            <p className="text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Semua kabar permintaan baru, persetujuan, dan pesan pengguna lain tersimpan aman di akunmu.
            </p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="rounded-xl bg-[#064E3B] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#047857]"
            >
              Masuk / Daftar
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto w-full max-w-4xl space-y-5 pb-8 animate-fade-up">
        <div className="sl-bento-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#ECFDF5] via-white to-[#D1FAE5]/65 p-5 dark:from-[#0C2920] dark:via-[#0E2720] dark:to-[#123128]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-[#A7F3D0] dark:bg-[#123128]">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#EAF4F1]">
                Notifikasi
              </h1>
              <p className="mt-0.5 text-xs font-semibold text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
                {unreadCount > 0
                  ? `${unreadCount} notifikasi belum dibaca.`
                  : 'Semua kabar sudah kamu baca.'}
              </p>
            </div>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={markingAll}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#064E3B]/18 bg-white px-3.5 py-2 text-xs font-bold text-[#064E3B] shadow-sm transition-colors hover:bg-[#ECFDF5] disabled:opacity-60 dark:border-[#A7F3D0]/20 dark:bg-[#123128] dark:text-[#EAF4F1] dark:hover:bg-[#194035]"
            >
              <CheckCheck className="h-4 w-4" />
              {markingAll ? 'Menyimpan...' : 'Tandai semua dibaca'}
            </button>
          )}
        </div>

        {loading && notifications.length === 0 ? (
          <ContextualSkeleton variant="list" count={4} label="Memuat notifikasi..." />
        ) : loadError && notifications.length === 0 ? (
          <div className="sl-bento-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center dark:bg-[#0E2720]">
            <p className="text-sm font-semibold text-[#B81D3B] dark:text-[#FDA4AF]">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadNotifications()}
              className="sl-btn-secondary min-h-[40px] rounded-xl px-4 text-xs font-bold"
            >
              Coba Lagi
            </button>
          </div>
        ) : notifications.length === 0 ? (
          <div className="sl-bento-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center dark:bg-[#0E2720]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#6EE7B7]">
              <Bell className="h-7 w-7" />
            </div>
            <p className="font-heading text-lg font-bold text-[#172B25] dark:text-[#EAF4F1]">
              Belum ada notifikasi baru.
            </p>
            <p className="text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Pembaruan permintaan, persetujuan, dan pesan baru akan muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((n) => {
              const st = renderNotifStyle(n.type);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleOpenNotification(n)}
                  className={`sl-bento-card flex w-full items-start gap-3 rounded-xl p-4 text-left transition ${
                    n.isRead
                      ? 'bg-white opacity-85 dark:bg-[#0E2720]'
                      : 'bg-[#ECFDF5]/60 dark:bg-[#123128]'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#064E3B]/12 dark:border-[#A7F3D0]/14 ${st.bg}`}
                  >
                    {st.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-heading text-base font-bold leading-snug text-[#172B25] dark:text-[#EAF4F1]">
                        {n.title}
                      </p>
                      {!n.isRead && (
                        <span className="mt-0.5 shrink-0 rounded border border-[#064E3B]/15 bg-[#D1FAE5] px-1.5 py-0.5 text-[11px] font-bold text-[#064E3B] dark:border-[#6EE7B7]/25 dark:bg-[#064E3B] dark:text-[#D1FAE5]">
                          Baru
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                      {n.description}
                    </p>
                    <p className="mt-1 text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                      {formatDateTimeId(n.createdAt)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // mode === 'saved' (Favorit)
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pb-8 animate-fade-up">
      <section className="space-y-4">
        <div className="sl-bento-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#ECFDF5] via-white to-[#D1FAE5]/65 p-5 text-[#172B25] dark:from-[#0C2920] dark:via-[#0E2720] dark:to-[#123128] dark:text-[#EAF4F1]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-[#A7F3D0] dark:bg-[#123128]">
              <Heart className="h-5 w-5 fill-current" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#EAF4F1]">
                Favorit
              </h1>
              <p className="mt-0.5 text-xs font-semibold text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
                Daftar barang yang sudah kamu simpan agar mudah ditemukan lagi.
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-[#064E3B]/15 bg-white px-3 py-1 text-sm font-bold text-[#064E3B] tabular-nums dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1]">
            {savedItems.length} item
          </span>
        </div>

        {savedItems.length === 0 ? (
          <div className="sl-bento-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center dark:bg-[#0E2720]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#6EE7B7]">
              <Heart className="h-7 w-7" />
            </div>
            <p className="font-heading text-lg font-bold text-[#172B25] dark:text-[#EAF4F1]">
              Belum ada barang favorit.
            </p>
            <p className="max-w-md text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Tekan ikon hati pada barang yang kamu suka di Beranda atau halaman kategori untuk menyimpannya di sini.
            </p>
            <button
              type="button"
              onClick={() => onOpenTab('home')}
              className="rounded-xl bg-[#064E3B] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#047857]"
            >
              Jelajahi Beranda
            </button>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {savedItems.map((item) => (
              <SketchItemCard
                key={item.id}
                item={item}
                onOpenDetail={onOpenDetail}
                onToggleSave={onToggleSave}
                isSaved={savedIds.has(item.id)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#064E3B] dark:text-[#6EE7B7]" />
          <h2 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#EAF4F1]">
            Riwayat Tanya Barang
          </h2>
        </div>

        {loading ? (
          <ContextualSkeleton variant="list" count={3} />
        ) : inquiries.length === 0 ? (
          <div className="sl-bento-card rounded-2xl bg-white p-6 text-center text-sm font-semibold text-[#3F5951] dark:bg-[#0E2720] dark:text-[#B4CDC6]">
            Belum ada riwayat pertanyaan barang yang tercatat.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {inquiries.map((inq) => (
              <div key={inq.id} className="sl-bento-card rounded-xl bg-white p-4 dark:bg-[#0E2720]">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`rounded border border-[#064E3B]/15 px-2 py-0.5 text-[11px] font-bold dark:border-[#A7F3D0]/18 ${
                      inq.inquiryType === 'contact'
                        ? 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]'
                        : 'bg-[#FAF8F2] text-[#172B25] dark:bg-[#123128] dark:text-[#EAF4F1]'
                    }`}
                  >
                    {inq.inquiryType === 'contact' ? 'Pesan Tanya' : 'Permintaan'}
                  </span>
                  <span className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                    {formatDateTimeId(inq.createdAt)}
                  </span>
                </div>
                <p className="font-heading text-base font-bold leading-tight text-[#172B25] dark:text-[#EAF4F1]">
                  {inq.materialName}
                </p>
                <p className="mt-1.5 rounded-lg border border-[#064E3B]/10 bg-[#ECFDF5]/50 p-2.5 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#123128] dark:text-[#EAF4F1]">
                  {inq.message}
                </p>
                <p className="mt-2 text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                  Dari: {inq.senderName} → Pemilik: {inq.ownerName}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
