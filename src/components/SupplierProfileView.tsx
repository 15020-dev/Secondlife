import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Package,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { fetchWithAuth, type MaterialRecord } from '../lib/api.ts';
import {
  formatDateId,
  formatLocationLabel,
  sanitizeImageSrc,
} from '../shared/constants.ts';
import { getServiceTypeLabel } from '../shared/locationUtils.ts';
import { SketchItemCard } from './SketchItemCard.tsx';
import { ContextualSkeleton } from './SecondLifeLoader.tsx';

interface SupplierProfileData {
  id: number;
  name: string;
  organization: string;
  avatarUrl: string;
  bio: string;
  role: string;
  location: string;
  provinceId: string | null;
  regencyId: string | null;
  districtId: string | null;
  isPartnerVerified: boolean;
  isEmailVerified: boolean;
  joinedAt: string;
  lastStockUpdate: string | null;
  categories: string[];
  totalPublishedListings: number;
  availableListingsCount: number;
  verifiedServices: Array<{
    id: number;
    name: string;
    serviceType: string;
    verificationStatus: string;
  }>;
}

interface SupplierProfileViewProps {
  supplierId: number | null;
  currentUserId?: number;
  savedIds: Set<number>;
  onBack: () => void;
  onOpenDetail: (item: MaterialRecord) => void;
  onToggleSave: (item: MaterialRecord) => void;
  onStartChat: (target: {
    otherUserId: number;
    otherUserName: string;
    materialId: number;
    materialName: string;
  }) => void;
}

const GROUP_DISPLAY: Record<string, string> = {
  ITEMS: 'Textile & Material',
  FOOD: 'Organic & Pangan',
  SERVICE: 'Layanan & Jasa',
};

export function SupplierProfileView({
  supplierId,
  currentUserId,
  savedIds,
  onBack,
  onOpenDetail,
  onToggleSave,
  onStartChat,
}: SupplierProfileViewProps) {
  const [supplier, setSupplier] = useState<SupplierProfileData | null>(null);
  const [listings, setListings] = useState<MaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supplierId) {
      setLoading(false);
      setError('Supplier tidak ditemukan.');
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchWithAuth(`/api/suppliers/${supplierId}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          supplier?: SupplierProfileData;
          listings?: MaterialRecord[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.supplier) {
          setError(data.error || 'Profil supplier belum dapat dimuat.');
          return;
        }
        setSupplier(data.supplier);
        setListings(Array.isArray(data.listings) ? data.listings : []);
      })
      .catch(() => {
        if (active) setError('Terjadi kendala saat memuat profil supplier.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [supplierId]);

  if (loading) {
    return (
      <div className="py-4">
        <ContextualSkeleton variant="supplier" label="Memuat profil supplier..." />
      </div>
    );
  }

  if (error || !supplier) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 rounded-[24px] border border-[#064E3B]/12 bg-white p-8 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
        <p className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
          {error || 'Profil supplier tidak tersedia.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#047857]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali
        </button>
      </div>
    );
  }

  const isSelf = Boolean(currentUserId && currentUserId === supplier.id);
  const firstListing = listings[0];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pb-12 sl-page-enter">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#064E3B] transition-colors hover:text-[#047857] dark:text-[#A7F3D0] dark:hover:text-[#6EE7B7]"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali
      </button>

      {/* Editorial Supplier Header */}
      <section className="sl-bento-card overflow-hidden rounded-[26px] bg-white dark:bg-[#0E2720]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#022C22] via-[#047857] to-[#6EE7B7]" />
        <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start lg:col-span-8">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5] ring-1 ring-[#064E3B]/12 dark:from-[#123128] dark:to-[#0E2720] dark:ring-[#A7F3D0]/16">
              {supplier.avatarUrl ? (
                <img
                  src={sanitizeImageSrc(supplier.avatarUrl)}
                  alt={supplier.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Store className="h-9 w-9 text-[#064E3B] dark:text-[#6EE7B7]" strokeWidth={1.6} />
              )}
            </div>

            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                <span>Profil Penyedia Sumber Daya</span>
                <span aria-hidden="true">·</span>
                <span>Bergabung {formatDateId(supplier.joinedAt)}</span>
                {supplier.isPartnerVerified && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#047857] dark:text-[#6EE7B7]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Mitra Terverifikasi
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-heading text-2xl font-bold tracking-tight text-[#172B25] sm:text-3xl dark:text-[#EAF4F1]">
                {supplier.organization || supplier.name}
              </h1>

              {supplier.organization && (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                  <User className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                  {supplier.name}
                </p>
              )}

              <p className="max-w-2xl text-sm leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                {supplier.bio ||
                  'Penyedia material dan layanan aktif di ekosistem berkelanjutan Second Life.'}
              </p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                  {formatLocationLabel(supplier.regencyId || supplier.location, true)}
                </span>
                {supplier.lastStockUpdate && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                    Pembaruan terakhir {formatDateId(supplier.lastStockUpdate)}
                  </span>
                )}
                {!supplier.isPartnerVerified && (
                  <span className="text-[#5B726D] dark:text-[#9AB5AD]">
                    Status verifikasi mitra: belum diverifikasi
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-[#064E3B]/10 pt-5 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7 dark:border-[#A7F3D0]/14">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="font-mono text-2xl font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                  {supplier.availableListingsCount}
                </p>
                <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">Stok Tersedia</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-[#172B25] tabular-nums dark:text-[#EAF4F1]">
                  {supplier.totalPublishedListings}
                </p>
                <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">Total Listing</p>
              </div>
            </div>

            {supplier.categories.length > 0 && (
              <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Kategori:{' '}
                <span className="font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                  {supplier.categories.map((c) => GROUP_DISPLAY[c] || c).join(' · ')}
                </span>
              </p>
            )}

            {!isSelf && firstListing && (
              <button
                type="button"
                onClick={() =>
                  onStartChat({
                    otherUserId: supplier.id,
                    otherUserName: supplier.organization || supplier.name,
                    materialId: firstListing.id,
                    materialName: firstListing.name,
                  })
                }
                className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105"
              >
                <MessageCircle className="h-4 w-4" />
                Hubungi Supplier
              </button>
            )}
          </div>
        </div>

        {supplier.verifiedServices.length > 0 && (
          <div className="border-t border-[#064E3B]/10 bg-[#F8FAF8] px-6 py-4 sm:px-8 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
            <p className="mb-2 text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
              Layanan &amp; Fasilitas Terverifikasi
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              {supplier.verifiedServices.map((svc) => (
                <span key={svc.id} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                  <strong className="font-semibold text-[#172B25] dark:text-[#EAF4F1]">{svc.name}</strong>
                  <span aria-hidden="true">·</span>
                  <span>{getServiceTypeLabel(svc.serviceType)}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Supplier Active Listings */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 border-b border-[#064E3B]/10 pb-3 dark:border-[#A7F3D0]/14">
          <div>
            <h2 className="font-heading text-xl font-bold text-[#172B25] dark:text-[#EAF4F1]">
              Katalog &amp; Ketersediaan Aktual
            </h2>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Seluruh listing berikut diambil langsung dari database Second Life.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] tabular-nums dark:text-[#A7F3D0]">
            <Package className="h-4 w-4" />
            {listings.length} listing
          </span>
        </div>

        {listings.length === 0 ? (
          <div className="rounded-[22px] border border-[#064E3B]/12 bg-white px-6 py-12 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
            <p className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
              Belum ada listing aktif dari supplier ini.
            </p>
            <p className="mt-1 text-xs text-[#3F5951] dark:text-[#B4CDC6]">
              Silakan cek kembali nanti atau jelajahi penyedia lain di wilayah Kalimantan.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((item) => (
              <SketchItemCard
                key={item.id}
                item={item}
                isSaved={savedIds.has(item.id)}
                onOpenDetail={onOpenDetail}
                onToggleSave={onToggleSave}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
