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
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';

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
      <div className="mx-auto max-w-5xl py-16">
        <SecondLifeInlineLoader variant="dashboard" messageOverride="Memuat profil supplier..." />
      </div>
    );
  }

  if (error || !supplier) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 rounded-[24px] border border-[#17675F]/12 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#133A35]">
          {error || 'Profil supplier tidak tersedia.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#17675F] px-5 py-2 text-sm font-semibold text-white"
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
        className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#17675F] transition-colors hover:text-[#287A70]"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali
      </button>

      {/* Editorial Supplier Header */}
      <section className="overflow-hidden rounded-[26px] border border-[#17675F]/12 bg-white shadow-[0_14px_40px_rgba(23,103,95,0.06)]">
        <div className="h-2 w-full bg-gradient-to-r from-[#17675F] via-[#A5DCD0] to-[#315D4D]" />
        <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start lg:col-span-8">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#E8F6F3] to-[#DDF1EA] ring-1 ring-[#17675F]/12">
              {supplier.avatarUrl ? (
                <img
                  src={sanitizeImageSrc(supplier.avatarUrl)}
                  alt={supplier.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Store className="h-9 w-9 text-[#17675F]" strokeWidth={1.6} />
              )}
            </div>

            <div className="min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#4B635E]">
                <span>Profil Penyedia Sumber Daya</span>
                <span aria-hidden="true">·</span>
                <span>Bergabung {formatDateId(supplier.joinedAt)}</span>
                {supplier.isPartnerVerified && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#17675F]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Mitra Terverifikasi
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-heading text-2xl font-bold tracking-tight text-[#133A35] sm:text-3xl">
                {supplier.organization || supplier.name}
              </h1>

              {supplier.organization && (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3B524E]">
                  <User className="h-3.5 w-3.5 text-[#287A70]" />
                  {supplier.name}
                </p>
              )}

              <p className="max-w-2xl text-sm leading-relaxed text-[#4B635E]">
                {supplier.bio ||
                  'Penyedia material dan layanan aktif di ekosistem berkelanjutan Second Life.'}
              </p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-medium text-[#3B524E]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#17675F]" />
                  {formatLocationLabel(supplier.regencyId || supplier.location, true)}
                </span>
                {supplier.lastStockUpdate && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-[#287A70]" />
                    Pembaruan terakhir {formatDateId(supplier.lastStockUpdate)}
                  </span>
                )}
                {!supplier.isPartnerVerified && (
                  <span className="text-[#5B726D]">
                    Status verifikasi mitra: belum diverifikasi
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-[#17675F]/10 pt-5 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="font-mono text-2xl font-bold text-[#17675F] tabular-nums">
                  {supplier.availableListingsCount}
                </p>
                <p className="text-xs font-medium text-[#4B635E]">Stok Tersedia</p>
              </div>
              <div>
                <p className="font-mono text-2xl font-bold text-[#133A35] tabular-nums">
                  {supplier.totalPublishedListings}
                </p>
                <p className="text-xs font-medium text-[#4B635E]">Total Listing</p>
              </div>
            </div>

            {supplier.categories.length > 0 && (
              <p className="text-xs font-medium text-[#4B635E]">
                Kategori:{' '}
                <span className="font-semibold text-[#17675F]">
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
                className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-5 py-2.5 text-sm font-semibold text-white transition-all hover:brightness-105"
              >
                <MessageCircle className="h-4 w-4" />
                Hubungi Supplier
              </button>
            )}
          </div>
        </div>

        {supplier.verifiedServices.length > 0 && (
          <div className="border-t border-[#17675F]/10 bg-[#F4FAF8] px-6 py-4 sm:px-8">
            <p className="mb-2 text-xs font-semibold text-[#17675F]">
              Layanan &amp; Fasilitas Terverifikasi
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#3B524E]">
              {supplier.verifiedServices.map((svc) => (
                <span key={svc.id} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#17675F]" />
                  <strong className="font-semibold text-[#133A35]">{svc.name}</strong>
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
        <div className="flex items-end justify-between gap-4 border-b border-[#17675F]/10 pb-3">
          <div>
            <h2 className="font-heading text-xl font-bold text-[#133A35]">
              Katalog &amp; Ketersediaan Aktual
            </h2>
            <p className="text-xs font-medium text-[#4B635E]">
              Seluruh listing berikut diambil langsung dari database Second Life.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17675F] tabular-nums">
            <Package className="h-4 w-4" />
            {listings.length} listing
          </span>
        </div>

        {listings.length === 0 ? (
          <div className="rounded-[22px] border border-[#17675F]/12 bg-white px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[#133A35]">
              Belum ada listing aktif dari supplier ini.
            </p>
            <p className="mt-1 text-xs text-[#4B635E]">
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
