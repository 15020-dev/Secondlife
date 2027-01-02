import React, { useEffect, useRef, useState } from 'react';
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  Heart,
  Layers,
  Loader2,
  MapPin,
  MessageCircle,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import {
  apiRequest,
  fetchPublic,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import type {
  AlternativeCandidate,
  SmartDistanceInfo,
} from '../shared/intelligenceEngine.ts';
import {
  AVAILABILITY_LABELS,
  formatLocationLabel,
  formatPrice,
  formatWeight,
  ITEM_STATUS_LABELS,
  sanitizeImageSrc,
} from '../shared/constants.ts';
import { CategoryPlaceholderArt } from './SketchDoodles.tsx';

interface ItemDetailModalProps {
  item: MaterialRecord | null;
  session: SessionConfig | null;
  currentUserId?: number;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: (item: MaterialRecord) => void;
  onRequireAuth: () => void;
  onStartChat?: (target: {
    otherUserId: number;
    otherUserName: string;
    materialId: number;
    materialName: string;
  }) => void;
  onRequestCreated?: () => void;
  onOpenSupplier?: (ownerId: number) => void;
}

interface AlternativeApiItem {
  item: AlternativeCandidate;
  relevanceScore: number;
  sameFamily: boolean;
  stockSufficient: boolean;
  reasons: string[];
  differences: string[];
  distance: SmartDistanceInfo;
}

export function ItemDetailModal({
  item,
  session,
  currentUserId,
  isSaved,
  onClose,
  onToggleSave,
  onRequireAuth,
  onStartChat,
  onRequestCreated,
  onOpenSupplier,
}: ItemDetailModalProps) {
  const [mode, setMode] = useState<'none' | 'request' | 'confirm_request' | 'report'>('none');
  const [message, setMessage] = useState('');
  const [reqQty, setReqQty] = useState('');
  const [reportReason, setReportReason] = useState('Informasi tidak sesuai');
  const [reportDetails, setReportDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [altOpen, setAltOpen] = useState(false);
  const [altLoading, setAltLoading] = useState(false);
  const [altError, setAltError] = useState<string | null>(null);
  const [altMessage, setAltMessage] = useState<string>('');
  const [alternatives, setAlternatives] = useState<AlternativeApiItem[]>([]);
  const altAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    altAbortRef.current?.abort();
    altAbortRef.current = null;
    setMode('none');
    setFeedback(null);
    setAltOpen(false);
    setAltLoading(false);
    setAltError(null);
    setAltMessage('');
    setAlternatives([]);
    return () => {
      altAbortRef.current?.abort();
    };
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, submitting, onClose]);

  if (!item) return null;

  const handleToggleAlternatives = async () => {
    if (altOpen) {
      altAbortRef.current?.abort();
      setAltOpen(false);
      return;
    }
    if (!session) {
      onRequireAuth();
      return;
    }
    setAltOpen(true);
    if (alternatives.length > 0 || altMessage) return;
    altAbortRef.current?.abort();
    const controller = new AbortController();
    altAbortRef.current = controller;
    setAltLoading(true);
    setAltError(null);
    try {
      const res = await fetchPublic('/api/public/intelligence/alternatives', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          excludeId: item.id,
          listingGroup: item.listingGroup,
          category: item.category,
          materialType: item.materialType,
          color: item.color,
          condition: item.condition,
          requiredQuantity: item.quantity > 0 ? item.quantity : undefined,
          unit: item.unit,
          provinceId: item.provinceId ?? null,
          regencyId: item.regencyId ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        alternatives?: AlternativeApiItem[];
        message?: string;
        error?: string;
      };
      if (controller.signal.aborted) return;
      if (!res.ok) {
        throw new Error(data.error || 'Belum bisa memuat alternatif serupa.');
      }
      setAlternatives(Array.isArray(data.alternatives) ? data.alternatives : []);
      setAltMessage(
        data.message ||
          'Belum ditemukan alternatif yang layak dari stok tersedia saat ini.',
      );
    } catch (err) {
      if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
        return;
      }
      setAltError(
        err instanceof Error ? err.message : 'Belum bisa memuat alternatif serupa.',
      );
    } finally {
      if (!controller.signal.aborted) {
        setAltLoading(false);
      }
    }
  };

  const isOwner = Boolean(currentUserId && currentUserId === item.ownerId);
  const isAvailable = item.availabilityStatus === 'available' && item.quantity > 0;
  const headerSurfaceCls =
    item.listingGroup === 'FOOD'
      ? 'bg-[#FAF8F2] text-[#7A5B14] dark:bg-[#2A2312] dark:text-[#FDE68A]'
      : item.listingGroup === 'SERVICE'
        ? 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]'
        : 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]';
  const isCompost = item.listingGroup === 'FOOD' && item.category.toLowerCase().includes('kompos');
  const isEdible = item.listingGroup === 'FOOD' && !isCompost;
  const priceText = formatPrice(item.isFree, item.priceAmount);
  const hasPhoto = Boolean(item.imageUrl && item.imageUrl.trim().length > 0);

  const openRequestForm = () => {
    if (!session) {
      onRequireAuth();
      return;
    }
    setFeedback(null);
    setReqQty(String(Math.min(1, item.quantity)));
    setMessage(`Halo, saya berminat mengajukan permintaan untuk "${item.name}".`);
    setMode('request');
  };

  const handleOpenChat = () => {
    if (!session) {
      onRequireAuth();
      return;
    }
    if (isOwner) return;
    if (onStartChat) {
      onStartChat({
        otherUserId: item.ownerId,
        otherUserName: item.ownerName,
        materialId: item.id,
        materialName: item.name,
      });
      onClose();
    }
  };

  const handleOpenReport = () => {
    if (!session) {
      onRequireAuth();
      return;
    }
    setFeedback(null);
    setReportDetails('');
    setMode('report');
  };

  const handlePrepareConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(reqQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setFeedback({ type: 'err', text: 'Jumlah yang diminta harus lebih dari 0.' });
      return;
    }
    if (qtyNum > item.quantity) {
      setFeedback({
        type: 'err',
        text: `Jumlah melebihi stok tersedia (${formatWeight(item.quantity, item.unit)}).`,
      });
      return;
    }
    if (message.trim().length < 5) {
      setFeedback({ type: 'err', text: 'Tulis pesan singkat minimal 5 karakter untuk pemilik barang.' });
      return;
    }
    setFeedback(null);
    setMode('confirm_request');
  };

  const handleConfirmSendRequest = async () => {
    if (!session) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest(session, '/api/item-requests', {
        method: 'POST',
        body: {
          materialId: item.id,
          requestedQuantity: Number(reqQty),
          message: message.trim(),
        },
      });
      setFeedback({
        type: 'ok',
        text: 'Permintaan berhasil dikirim dan menunggu persetujuan pemilik barang.',
      });
      setMode('none');
      setMessage('');
      onRequestCreated?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim permintaan. Coba lagi sebentar ya.',
      });
      setMode('request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest(session, '/api/reports', {
        method: 'POST',
        body: {
          targetType: 'material',
          targetId: item.id,
          reason: reportReason,
          details: reportDetails.trim(),
        },
      });
      setFeedback({
        type: 'ok',
        text: 'Laporan sudah diterima dan akan ditinjau oleh tim pengelola SECOND LIFE.',
      });
      setMode('none');
      setReportDetails('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengirim laporan.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-[6px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail ${item.name}`}
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="sl-modal-surface animate-fade-up flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] shadow-[0_24px_70px_rgba(2,44,34,0.28)] sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header warna grup */}
        <div
          className={`flex shrink-0 items-center justify-between border-b border-[#064E3B]/10 px-4 py-3.5 sm:px-5 dark:border-[#A7F3D0]/12 ${headerSurfaceCls}`}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-semibold opacity-85">
              {item.listingGroup === 'ITEMS'
                ? 'Textile'
                : item.listingGroup === 'FOOD'
                  ? 'Organic'
                  : 'Service'}{' '}
              · {item.category}
            </p>
            <h2 className="font-heading truncate text-xl font-bold leading-tight sm:text-2xl">
              {item.name}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup detail barang"
            className="ml-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#064E3B]/15 bg-white/95 text-[#064E3B] shadow-sm transition-colors hover:bg-white disabled:opacity-50 dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Isi Scrollable */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {/* Foto */}
          <div className="relative mb-4 aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[#064E3B]/10 bg-[#ECFDF5]">
            {hasPhoto ? (
              <img
                src={sanitizeImageSrc(item.imageUrl)}
                alt={item.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <CategoryPlaceholderArt group={item.listingGroup} category={item.category} />
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-[#022C22]/75 via-[#022C22]/25 to-transparent px-3.5 pt-8 pb-2.5">
              <p className="text-xs font-semibold text-white">
                {AVAILABILITY_LABELS[item.availabilityStatus] || item.availabilityStatus}{' '}
                <span aria-hidden="true" className="mx-1.5 text-[#A7F3D0]">·</span>{' '}
                {ITEM_STATUS_LABELS[item.itemStatus] || item.itemStatus}
              </p>
              {hasPhoto &&
                (item.name.trim().toUpperCase().startsWith('[SIMULASI]') ||
                  (item.imageUrl || '').startsWith('/assets/simulasi/')) && (
                  <span className="shrink-0 text-[11px] font-medium text-white/90">
                    Gambar ilustrasi
                  </span>
                )}
            </div>
          </div>

          {isCompost && (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#064E3B]/18 bg-[#ECFDF5] p-3.5 text-sm font-medium text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
              <div>
                <p className="font-semibold">Khusus Organik / Kompos — Bukan untuk Dikonsumsi</p>
                <p className="text-xs leading-relaxed opacity-90">
                  {item.handlingRule || 'Gunakan hanya untuk pengomposan, pupuk tanaman, atau eco-enzyme.'}
                </p>
              </div>
            </div>
          )}
          {isEdible && (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#C2B386]/35 bg-[#FAF8F2] p-3.5 text-sm font-medium text-[#5D4E2E] dark:border-[#FDE68A]/20 dark:bg-[#2A2312] dark:text-[#FDE68A]">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#7A663B] dark:text-[#FDE68A]" />
              <div>
                <p className="font-semibold">Makanan Berlebih Layak Dibagikan</p>
                <p className="text-xs leading-relaxed opacity-90">
                  {item.handlingRule ||
                    'Cek aroma, kemasan, dan waktu simpan sebelum dikonsumsi. Jangan campur dengan sampah organik.'}
                </p>
              </div>
            </div>
          )}

          {/* Ringkasan Cepat */}
          <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl bg-[#ECFDF5] p-3 dark:bg-[#123128]">
              <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">Stok</p>
              <p className="font-mono text-base font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                {formatWeight(item.quantity, item.unit)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF8F2] p-3 dark:bg-[#123128]">
              <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">Harga</p>
              <p className="font-mono text-base font-bold text-[#172B25] tabular-nums dark:text-[#ECFDF5]">{priceText}</p>
            </div>
            <div className="rounded-2xl border border-[#064E3B]/10 bg-[#F8FAF8] p-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">Kondisi</p>
              <p className="text-sm font-semibold text-[#172B25] dark:text-[#ECFDF5]">{item.condition}</p>
            </div>
            <div className="rounded-2xl border border-[#064E3B]/10 bg-[#F8FAF8] p-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">Area</p>
              <p className="text-sm font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                {formatLocationLabel(item.publicAreaLabel || item.regencyId || item.location)}
              </p>
            </div>
          </div>

          {/* Deskripsi */}
          <div className="mb-4 space-y-2 rounded-2xl border border-[#064E3B]/10 bg-white p-4 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
            <h3 className="font-heading text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">Cerita &amp; Kondisi Barang</h3>
            <p className="text-sm leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              {item.description || 'Belum ada catatan tambahan dari pemilik.'}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              <span>Jenis: <strong className="text-[#172B25] dark:text-[#ECFDF5]">{item.materialType}</strong></span>
              <span>Kebersihan: <strong className="text-[#172B25] dark:text-[#ECFDF5]">{item.cleanliness}</strong></span>
              <span>Kualitas: <strong className="text-[#172B25] dark:text-[#ECFDF5]">{item.qualityGrade}</strong></span>
            </div>
          </div>

          {/* Lokasi Umum, Cara Ambil, dan Info Pemilik */}
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#064E3B]/10 bg-[#F8FAF8] p-3.5 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
                <MapPin className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Lokasi &amp; Jangkauan Pengambilan / Pengiriman
              </p>
              <p className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                {formatLocationLabel(item.publicAreaLabel || item.regencyId || item.location, true)}
              </p>
              <p className="mt-1 text-xs text-[#3F5951] dark:text-[#B4CDC6]">
                {item.pickupMethod || 'Ambil langsung atau janjian di titik umum sekitar lokasi.'}
              </p>
            </div>
            <div className="rounded-2xl border border-[#064E3B]/10 bg-white p-3.5 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
                <User className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" /> Pemilik Barang
              </p>
              <p className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">{item.ownerName}</p>
              <p className="text-xs text-[#3F5951] dark:text-[#B4CDC6]">{item.ownerOrg}</p>
              <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-[#047857] dark:text-[#6EE7B7]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Nomor telepon dijaga privat sampai permintaan disetujui kedua pihak.
              </p>
              {onOpenSupplier && (
                <button
                  type="button"
                  onClick={() => {
                    const targetId = item.ownerId;
                    onClose();
                    onOpenSupplier(targetId);
                  }}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#064E3B]/18 bg-[#ECFDF5] px-3 py-1.5 text-[11px] font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#A7F3D0]"
                >
                  <Store className="h-3.5 w-3.5" />
                  Lihat Profil Supplier
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Smart Alternatives Panel */}
          <div className="mb-4 rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3.5 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
                  <Layers className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
                  Smart Alternatives
                </p>
                <p className="text-[11px] text-[#3F5951] dark:text-[#B4CDC6]">
                  Cari alternatif sejenis dari stok aktual di database bila stok ini terbatas.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleAlternatives}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-[#064E3B]/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
              >
                {altLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                )}
                {altOpen ? 'Tutup Alternatif' : 'Cari Alternatif Serupa'}
              </button>
            </div>

            {altOpen && (
              <div className="mt-3 space-y-2.5 border-t border-[#064E3B]/12 pt-3 dark:border-[#A7F3D0]/12">
                {altLoading && (
                  <p className="flex items-center gap-2 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#047857] dark:text-[#6EE7B7]" />
                    Memindai stok tersedia yang sekeluarga...
                  </p>
                )}
                {!altLoading && altError && (
                  <p className="rounded-xl bg-[#FDE8EC] px-3 py-2 text-xs font-medium text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]">
                    {altError}
                  </p>
                )}
                {!altLoading && !altError && alternatives.length === 0 && (
                  <p className="rounded-xl bg-white px-3 py-2.5 text-xs font-medium text-[#3F5951] dark:bg-[#0E2720] dark:text-[#B4CDC6]">
                    {altMessage ||
                      'Belum ditemukan alternatif yang layak dari stok tersedia saat ini.'}
                  </p>
                )}
                {!altLoading && !altError && alternatives.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">{altMessage}</p>
                    {alternatives.map((alt) => (
                      <div
                        key={alt.item.id}
                        className="rounded-xl border border-[#064E3B]/14 bg-white p-3 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                              {alt.item.name}
                            </p>
                            <p className="text-[11px] text-[#3F5951] dark:text-[#B4CDC6]">
                              {alt.item.materialType} · {formatWeight(alt.item.quantity, alt.item.unit)} ·{' '}
                              {formatLocationLabel(alt.item.location)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-[#D1FAE5] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#064E3B] tabular-nums dark:bg-[#123128] dark:text-[#A7F3D0]">
                            {alt.relevanceScore}%
                          </span>
                        </div>
                        {alt.reasons.length > 0 && (
                          <p className="mt-1.5 text-[11px] text-[#064E3B] dark:text-[#A7F3D0]">
                            <strong>Kecocokan:</strong> {alt.reasons.join(' · ')}
                          </p>
                        )}
                        {alt.differences.length > 0 && (
                          <p className="mt-0.5 text-[11px] text-[#7A663B] dark:text-[#FDE68A]">
                            <strong>Perbedaan:</strong> {alt.differences.join(' · ')}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#3F5951] dark:text-[#B4CDC6]">
                          <span title={alt.distance.disclaimer}>
                            {alt.distance.label}
                          </span>
                          {onOpenSupplier && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenSupplier(alt.item.ownerId);
                              }}
                              className="font-semibold text-[#064E3B] underline hover:text-[#047857] dark:text-[#6EE7B7]"
                            >
                              Profil: {alt.item.ownerName}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {!isCompost && !isEdible && item.handlingRule && (
            <div className="mb-4 rounded-2xl bg-[#FAF8F2] p-3 text-xs font-medium text-[#5D4E2E] dark:bg-[#2A2312] dark:text-[#FDE68A]">
              <strong>Tips penanganan:</strong> {item.handlingRule}
            </div>
          )}

          {feedback && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-2xl border p-3 text-sm font-semibold ${
                feedback.type === 'ok'
                  ? 'border-[#064E3B]/20 bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]'
                  : 'border-[#D12C4A]/25 bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Form Pengajuan Permintaan */}
          {mode === 'request' && (
            <form onSubmit={handlePrepareConfirm} noValidate className="mb-3 rounded-2xl border border-[#064E3B]/15 bg-[#ECFDF5] p-4 dark:border-[#A7F3D0]/16 dark:bg-[#123128]">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-heading text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">Ajukan Permintaan Barang</h4>
                <button
                  type="button"
                  onClick={() => setMode('none')}
                  className="text-xs font-semibold text-[#047857] underline dark:text-[#6EE7B7]"
                >
                  Batal
                </button>
              </div>
              <div className="mb-2.5">
                <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Jumlah yang dibutuhkan ({item.unit}) — maks {formatWeight(item.quantity, item.unit)}
                </label>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  max={item.quantity}
                  required
                  value={reqQty}
                  onChange={(e) => setReqQty(e.target.value)}
                  className="w-40 rounded-xl border border-[#064E3B]/15 bg-white px-3 py-1.5 text-sm font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
                />
              </div>
              <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                Pesan singkat untuk pemilik <span className="text-[#D12C4A]">*</span>
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="mb-3 w-full rounded-xl border border-[#064E3B]/15 bg-white p-2.5 text-sm font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
                placeholder="Tulis keperluanmu dan rencana waktu ambil barang..."
              />
              <button
                type="submit"
                className="rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-5 py-2 text-sm font-semibold text-white shadow-sm"
              >
                Tinjau Permintaan
              </button>
            </form>
          )}

          {/* Langkah Konfirmasi (Human Approval) */}
          {mode === 'confirm_request' && (
            <div className="mb-3 space-y-3 rounded-2xl border border-[#C2B386]/35 bg-[#FAF8F2] p-4 dark:border-[#A7F3D0]/16 dark:bg-[#123128]">
              <h4 className="font-heading text-lg font-bold leading-none text-[#064E3B] dark:text-[#ECFDF5]">
                Konfirmasi Sebelum Mengirim
              </h4>
              <div className="space-y-1 rounded-xl border border-[#064E3B]/12 bg-white p-3 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]">
                <p>Barang: <strong>{item.name}</strong></p>
                <p>Jumlah: <strong>{formatWeight(Number(reqQty), item.unit)}</strong></p>
                <p>Pemilik: <strong>{item.ownerName}</strong></p>
                <p>Catatan: {message}</p>
              </div>
              <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Stok barang hanya akan dikurangi jika pemilik menyetujui permintaanmu.
              </p>
              {submitting && <SecondLifeInlineLoader variant="request" compact />}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSendRequest}
                  className="rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-5 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-60"
                >
                  {submitting ? 'Mengirim...' : 'Lanjutkan'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setMode('request')}
                  className="rounded-full border border-[#064E3B]/20 bg-white px-4 py-2 text-xs font-semibold text-[#064E3B] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
                >
                  Ubah
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setMode('none')}
                  className="rounded-full border border-[#D12C4A]/25 bg-[#FDE8EC] px-4 py-2 text-xs font-semibold text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]"
                >
                  Batalkan
                </button>
              </div>
            </div>
          )}

          {/* Form Laporkan Barang */}
          {mode === 'report' && (
            <form onSubmit={handleSendReport} noValidate className="mb-3 space-y-2.5 rounded-2xl border border-[#D12C4A]/25 bg-[#FDE8EC] p-4 dark:border-[#FDA4AF]/25 dark:bg-[#3A1620]">
              <div className="flex items-center justify-between">
                <h4 className="font-heading text-base font-bold text-[#A11D38] dark:text-[#FECDD3]">Laporkan Barang</h4>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setMode('none')}
                  className="text-xs font-semibold text-[#A11D38] underline dark:text-[#FECDD3]"
                >
                  Batal
                </button>
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-xl border border-[#D12C4A]/25 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] outline-none focus:border-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#171216] dark:text-[#ECFDF5]"
              >
                <option value="Informasi tidak sesuai">Informasi tidak sesuai</option>
                <option value="Barang tidak layak / berbahaya">Barang tidak layak / berbahaya</option>
                <option value="Spam atau penipuan">Spam atau penipuan</option>
                <option value="Kategori salah">Kategori salah</option>
              </select>
              <textarea
                rows={2}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Ceritakan singkat alasannya (opsional)..."
                className="w-full rounded-xl border border-[#D12C4A]/25 bg-white p-2.5 text-xs font-medium text-[#172B25] outline-none focus:border-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#171216] dark:text-[#ECFDF5]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#A11D38] px-5 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Mengirim laporan...' : 'Kirim Laporan'}
              </button>
            </form>
          )}

          {!isOwner && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleOpenReport}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A11D38] underline"
              >
                <Flag className="h-3.5 w-3.5" />
                Laporkan barang ini
              </button>
            </div>
          )}
        </div>

        {/* Footer Aksi Utama */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#064E3B]/10 bg-[#F8FAF8] p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:px-5 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
          {!isOwner ? (
            <>
              <button
                type="button"
                onClick={handleOpenChat}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[#064E3B]/20 bg-white px-4 py-2 text-sm font-semibold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
              >
                <MessageCircle className="h-4 w-4" />
                Chat Pemilik
              </button>
              <button
                type="button"
                disabled={!isAvailable}
                onClick={openRequestForm}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:opacity-55"
              >
                <PackageCheck className="h-4 w-4" />
                {isAvailable ? 'Ajukan Permintaan' : 'Stok Tidak Tersedia'}
              </button>
            </>
          ) : (
            <div className="flex-1 rounded-full border border-[#064E3B]/14 bg-white px-4 py-2.5 text-center text-xs font-semibold text-[#3F5951] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#B4CDC6]">
              Ini adalah barang yang kamu bagikan sendiri.
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (!session) {
                onRequireAuth();
                return;
              }
              onToggleSave(item);
            }}
            aria-label={isSaved ? 'Hapus dari tersimpan' : 'Simpan ke favorit'}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
              isSaved
                ? 'border-[#064E3B] bg-[#064E3B] text-white dark:bg-[#047857]'
                : 'border-[#064E3B]/18 bg-[#FAF8F2] text-[#064E3B] hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#A7F3D0]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isSaved ? 'fill-white' : ''}`} />
            {isSaved ? 'Tersimpan' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}
