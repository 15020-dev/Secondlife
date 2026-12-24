import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Heart,
  HelpCircle,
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
import { EmptyBoxMascot, LeafMascot } from './SketchDoodles.tsx';
import { SketchItemCard } from './SketchItemCard.tsx';
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';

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
    a: 'Saat ini SECOND LIFE khusus melayani wilayah Samarinda dan Balikpapan, Kalimantan Timur. Kamu bisa mengganti lokasi aktif kapan saja dari menu lokasi di bagian atas Beranda.',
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
  const [markingAll, setMarkingAll] = useState(false);
  const [openFaq, setOpenFaq] = useState<number>(0);

  const loadNotifications = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: DbNotificationRecord[] }>(
        session,
        '/api/notifications/v2',
      );
      setNotifications(res.notifications);
    } catch {
      // Abaikan jika gagal sementara
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    if (mode === 'saved') {
      let active = true;
      setLoading(true);
      apiRequest<{ inquiries: InquiryRecord[] }>(session, '/api/inquiries')
        .then((res) => {
          if (active) setInquiries(res.inquiries);
        })
        .catch(() => undefined)
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }
    if (mode === 'notifications') {
      loadNotifications();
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
        <div className="sketch-card flex items-center gap-3 rounded-2xl bg-[#F6F3E9] p-5">
          <HelpCircle className="h-8 w-8 shrink-0 text-[#133A35]" />
          <div>
            <h1 className="font-heading text-4xl leading-none text-[#133A35]">
              FAQ &amp; Panduan
            </h1>
            <p className="mt-1 text-sm font-bold text-[#133A35]/80">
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
                className="sketch-card overflow-hidden rounded-xl bg-white"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(expanded ? -1 : idx)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                >
                  <span className="font-heading text-2xl leading-snug text-[#133A35]">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 transition-transform ${
                      expanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {expanded && (
                  <div className="border-t border-[#287A70]/12/15 bg-[#E8F6F3]/40 px-5 py-4 text-sm font-semibold leading-relaxed text-[#133A35]">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="sketch-card flex flex-col items-center gap-3 rounded-2xl bg-[#17675F] p-6 text-center text-white sm:flex-row sm:text-left">
          <LeafMascot className="h-16 w-16 shrink-0" />
          <div className="flex-1">
            <h2 className="font-heading text-3xl leading-none">
              Masih punya pertanyaan lain?
            </h2>
            <p className="mt-1 text-sm font-semibold text-white/90">
              Tanyakan langsung ke SECOND LIFE Agent atau mulai cari barang yang kamu butuhkan dari Beranda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('agent')}
            className="sketch-btn shrink-0 rounded-xl bg-[#F6F3E9] px-4 py-2.5 text-sm font-extrabold text-[#133A35]"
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
        return { bg: 'bg-[#FDE5EE]', icon: <Heart className="h-5 w-5 fill-[#17675F]" /> };
      }
      if (type === 'approval') {
        return { bg: 'bg-[#17675F] text-white', icon: <CheckCircle2 className="h-5 w-5" /> };
      }
      if (type === 'message' || type === 'inquiry') {
        return { bg: 'bg-[#FDE5EE]', icon: <MessageSquare className="h-5 w-5" /> };
      }
      if (type === 'status') {
        return { bg: 'bg-[#8DBAB3]', icon: <Truck className="h-5 w-5" /> };
      }
      return { bg: 'bg-[#F6F3E9]', icon: <PackageCheck className="h-5 w-5" /> };
    };

    if (!session) {
      return (
        <div className="mx-auto max-w-lg py-10">
          <div className="sketch-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center">
            <Bell className="h-10 w-10 text-[#17675F]" />
            <h1 className="font-heading text-3xl text-[#133A35]">
              Masuk untuk melihat notifikasi
            </h1>
            <p className="text-sm font-semibold text-[#4D4D46]">
              Semua kabar permintaan baru, persetujuan, dan pesan pengguna lain tersimpan aman di akunmu.
            </p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="sketch-btn rounded-xl bg-[#17675F] px-5 py-2.5 text-sm font-extrabold text-white"
            >
              Masuk / Daftar
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto w-full max-w-4xl space-y-5 pb-8 animate-fade-up">
        <div className="sketch-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDE5EE] p-5">
          <div className="flex items-center gap-3">
            <Bell className="h-7 w-7 text-[#133A35]" />
            <div>
              <h1 className="font-heading text-4xl leading-none text-[#133A35]">
                Notifikasi
              </h1>
              <p className="mt-1 text-sm font-bold text-[#133A35]/85">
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
              className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-[#133A35] disabled:opacity-60"
            >
              <CheckCheck className="h-4 w-4" />
              {markingAll ? 'Menyimpan...' : 'Tandai semua dibaca'}
            </button>
          )}
        </div>

        {loading && notifications.length === 0 ? (
          <SecondLifeInlineLoader variant="dashboard" />
        ) : notifications.length === 0 ? (
          <div className="sketch-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center">
            <EmptyBoxMascot className="h-20 w-20" />
            <p className="font-heading text-3xl text-[#133A35]">
              Belum ada notifikasi baru.
            </p>
            <p className="text-sm font-semibold text-[#4D4D46]">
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
                  className={`sketch-btn flex w-full items-start gap-3 rounded-xl p-4 text-left ${
                    n.isRead ? 'bg-white opacity-85' : 'bg-[#F5FBF9]'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#287A70]/15 ${st.bg}`}
                  >
                    {st.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-heading text-2xl leading-tight text-[#133A35]">
                        {n.title}
                      </p>
                      {!n.isRead && (
                        <span className="mt-1 shrink-0 rounded border border-[#287A70]/18 bg-[#F6F3E9] px-1.5 py-0.5 text-[10px] font-black">
                          Baru
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-bold text-[#4D4D46]">
                      {n.description}
                    </p>
                    <p className="mt-1 text-[11px] font-bold text-[#17675F]">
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
        <div className="sketch-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDE5EE] p-5 text-[#133A35]">
          <div className="flex items-center gap-3">
            <Heart className="h-7 w-7 fill-[#17675F]" />
            <div>
              <h1 className="font-heading text-4xl leading-none">Favorit</h1>
              <p className="mt-1 text-sm font-bold text-[#133A35]/85">
                Daftar barang yang sudah kamu simpan agar mudah ditemukan lagi.
              </p>
            </div>
          </div>
          <span className="rounded-lg border border-[#287A70]/15 bg-white px-3 py-1 text-sm font-black text-[#133A35] tabular-nums">
            {savedItems.length} item
          </span>
        </div>

        {savedItems.length === 0 ? (
          <div className="sketch-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center">
            <EmptyBoxMascot className="h-20 w-20" />
            <p className="font-heading text-3xl text-[#133A35]">
              Belum ada barang favorit.
            </p>
            <p className="max-w-md text-sm font-semibold text-[#4D4D46]">
              Tekan ikon hati pada barang yang kamu suka di Beranda atau halaman kategori untuk menyimpannya di sini.
            </p>
            <button
              type="button"
              onClick={() => onOpenTab('home')}
              className="sketch-btn rounded-xl bg-[#17675F] px-5 py-2.5 text-sm font-extrabold text-white"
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
          <MessageSquare className="h-6 w-6 text-[#133A35]" />
          <h2 className="font-heading text-3xl text-[#133A35]">
            Riwayat Tanya Barang
          </h2>
        </div>

        {loading ? (
          <SecondLifeInlineLoader variant="dashboard" compact />
        ) : inquiries.length === 0 ? (
          <div className="sketch-card rounded-2xl bg-white p-6 text-center text-sm font-bold text-[#4D4D46]">
            Belum ada riwayat pertanyaan barang yang tercatat.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {inquiries.map((inq) => (
              <div key={inq.id} className="sketch-card rounded-xl bg-white p-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span
                    className={`rounded border border-[#287A70]/15 px-2 py-0.5 text-[10px] font-extrabold ${
                      inq.inquiryType === 'contact'
                        ? 'bg-[#E8F6F3]'
                        : 'bg-[#F6F3E9]'
                    }`}
                  >
                    {inq.inquiryType === 'contact' ? 'Pesan Tanya' : 'Permintaan'}
                  </span>
                  <span className="text-[11px] font-bold text-[#4D4D46]">
                    {formatDateTimeId(inq.createdAt)}
                  </span>
                </div>
                <p className="font-heading text-2xl leading-tight text-[#133A35]">
                  {inq.materialName}
                </p>
                <p className="mt-1 rounded-lg border border-[#287A70]/15 bg-[#E8F6F3]/40 p-2 text-xs font-semibold text-[#133A35]">
                  {inq.message}
                </p>
                <p className="mt-2 text-[11px] font-bold text-[#4D4D46]">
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
