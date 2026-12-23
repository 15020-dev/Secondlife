import React, { useState } from 'react';
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Heart,
  MapPin,
  MessageCircle,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { apiRequest, type MaterialRecord, type SessionConfig } from '../lib/api.ts';
import {
  AVAILABILITY_LABELS,
  formatLocationLabel,
  formatPrice,
  formatWeight,
  getGroupColor,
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
}: ItemDetailModalProps) {
  const [mode, setMode] = useState<'none' | 'request' | 'confirm_request' | 'report'>('none');
  const [message, setMessage] = useState('');
  const [reqQty, setReqQty] = useState('');
  const [reportReason, setReportReason] = useState('Informasi tidak sesuai');
  const [reportDetails, setReportDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!item) return null;

  const isOwner = Boolean(currentUserId && currentUserId === item.ownerId);
  const isAvailable = item.availabilityStatus === 'available' && item.quantity > 0;
  const groupColors = getGroupColor(item.listingGroup);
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
        text: 'Laporan sudah diterima dan akan ditinjau oleh admin.',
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/60 p-3 backdrop-blur-[2px] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail ${item.name}`}
      onClick={onClose}
    >
      <div
        className="sketch-card animate-fade-up flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#FFFFFF]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header warna grup */}
        <div
          className="flex items-center justify-between border-b-[2.5px] border-[#111111] px-4 py-3 sm:px-5"
          style={{ backgroundColor: groupColors.bg, color: groupColors.text }}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-90">
              {item.listingGroup} · {item.category}
            </p>
            <h2 className="font-hand truncate text-2xl leading-tight sm:text-3xl">{item.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail barang"
            className="ml-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-[#111111] bg-white text-[#111111] shadow-[2px_2px_0px_#111111] hover:bg-[#DCEEEB]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Isi Scrollable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {/* Foto */}
          <div className="relative mb-4 aspect-[16/9] w-full overflow-hidden rounded-xl border-[2.5px] border-[#111111] bg-[#DCEEEB]">
            {hasPhoto ? (
              <img
                src={sanitizeImageSrc(item.imageUrl)}
                alt={item.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <CategoryPlaceholderArt group={item.listingGroup} category={item.category} />
            )}
            <div className="absolute bottom-2.5 left-2.5 flex flex-wrap gap-1.5">
              <span className="rounded-md border-2 border-[#111111] bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0px_#111111]">
                {AVAILABILITY_LABELS[item.availabilityStatus] || item.availabilityStatus}
              </span>
              <span className="rounded-md border-2 border-[#111111] bg-[#DCEEEB] px-2.5 py-0.5 text-xs font-extrabold text-[#111111] shadow-[2px_2px_0px_#111111]">
                {ITEM_STATUS_LABELS[item.itemStatus] || item.itemStatus}
              </span>
            </div>
          </div>

          {isCompost && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border-2 border-[#111111] bg-[#D9E5C3] p-3 text-sm font-semibold text-[#111111]">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-extrabold">Khusus Organik / Kompos — Bukan untuk Dikonsumsi</p>
                <p className="text-xs leading-relaxed">
                  {item.handlingRule || 'Gunakan hanya untuk pengomposan, pupuk tanaman, atau eco-enzyme.'}
                </p>
              </div>
            </div>
          )}
          {isEdible && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border-2 border-[#111111] bg-[#F2EBD2] p-3 text-sm font-semibold text-[#111111]">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-extrabold">Makanan Berlebih Layak Dibagikan</p>
                <p className="text-xs leading-relaxed">
                  {item.handlingRule ||
                    'Cek aroma, kemasan, dan waktu simpan sebelum dikonsumsi. Jangan campur dengan sampah organik.'}
                </p>
              </div>
            </div>
          )}

          {/* Ringkasan Cepat */}
          <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="sketch-card-sm rounded-lg bg-[#DCEEEB] p-2.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Stok</p>
              <p className="text-base font-black text-[#111111] tabular-nums">
                {formatWeight(item.quantity, item.unit)}
              </p>
            </div>
            <div className="sketch-card-sm rounded-lg bg-[#F2EBD2]/70 p-2.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Harga</p>
              <p className="text-base font-black text-[#111111] tabular-nums">{priceText}</p>
            </div>
            <div className="sketch-card-sm rounded-lg bg-white p-2.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Kondisi</p>
              <p className="text-sm font-extrabold text-[#111111]">{item.condition}</p>
            </div>
            <div className="sketch-card-sm rounded-lg bg-white p-2.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Area</p>
              <p className="text-sm font-extrabold text-[#111111]">
                {formatLocationLabel(item.location)}
              </p>
            </div>
          </div>

          {/* Deskripsi */}
          <div className="mb-4 space-y-2 rounded-xl border-2 border-[#111111] bg-[#FFFFFF] p-3.5">
            <h3 className="font-hand text-xl text-[#111111]">Cerita &amp; Kondisi Barang</h3>
            <p className="text-sm leading-relaxed text-[#222222]">
              {item.description || 'Belum ada catatan tambahan dari pemilik.'}
            </p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs font-bold text-[#4D4D46]">
              <span className="rounded border border-[#111111] bg-[#DCEEEB]/70 px-2 py-0.5">
                Jenis: {item.materialType}
              </span>
              <span className="rounded border border-[#111111] bg-[#DCEEEB]/70 px-2 py-0.5">
                Kebersihan: {item.cleanliness}
              </span>
              <span className="rounded border border-[#111111] bg-[#DCEEEB]/70 px-2 py-0.5">
                Kualitas: {item.qualityGrade}
              </span>
            </div>
          </div>

          {/* Lokasi Umum, Cara Ambil, dan Info Pemilik */}
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border-2 border-[#111111] bg-[#DCEEEB]/60 p-3">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-extrabold text-[#111111]">
                <MapPin className="h-4 w-4" /> Lokasi &amp; Cara Pengambilan
              </p>
              <p className="text-sm font-bold text-[#111111]">{formatLocationLabel(item.location, true)}</p>
              <p className="mt-1 text-xs text-[#4D4D46]">
                {item.pickupMethod || 'Ambil langsung atau janjian di titik umum sekitar lokasi.'}
              </p>
            </div>
            <div className="rounded-xl border-2 border-[#111111] bg-[#FFFFFF] p-3">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-extrabold text-[#111111]">
                <User className="h-4 w-4" /> Pemilik Barang
              </p>
              <p className="text-sm font-bold text-[#111111]">{item.ownerName}</p>
              <p className="text-xs text-[#4D4D46]">{item.ownerOrg}</p>
              <p className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-[#007365]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Nomor telepon dijaga privat sampai permintaan disetujui kedua pihak.
              </p>
            </div>
          </div>

          {!isCompost && !isEdible && item.handlingRule && (
            <div className="mb-4 rounded-xl border-2 border-[#111111] bg-[#F2EBD2]/40 p-3 text-xs font-semibold text-[#111111]">
              <strong>Tips penanganan:</strong> {item.handlingRule}
            </div>
          )}

          {feedback && (
            <div
              className={`mb-4 flex items-center gap-2 rounded-xl border-2 border-[#111111] p-3 text-sm font-bold ${
                feedback.type === 'ok' ? 'bg-[#DCEEEB] text-[#111111]' : 'bg-[#FDE8EC] text-[#B81D3B]'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Form Pengajuan Permintaan */}
          {mode === 'request' && (
            <form onSubmit={handlePrepareConfirm} className="sketch-card-sm mb-3 rounded-xl bg-[#DCEEEB] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-hand text-xl text-[#111111]">Ajukan Permintaan Barang</h4>
                <button
                  type="button"
                  onClick={() => setMode('none')}
                  className="text-xs font-extrabold underline"
                >
                  Batal
                </button>
              </div>
              <div className="mb-2.5">
                <label className="mb-1 block text-xs font-bold text-[#111111]">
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
                  className="sketch-input w-40 rounded-lg bg-white px-3 py-1.5 text-sm font-bold outline-none"
                />
              </div>
              <label className="mb-1 block text-xs font-bold text-[#111111]">
                Pesan singkat untuk pemilik <span className="text-[#B81D3B]">*</span>
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="sketch-input mb-3 w-full rounded-lg bg-white p-2.5 text-sm font-medium outline-none"
                placeholder="Tulis keperluanmu dan rencana waktu ambil barang..."
              />
              <button
                type="submit"
                className="sketch-btn rounded-lg bg-[#008C7B] px-4 py-2 text-sm font-extrabold text-white"
              >
                Tinjau Permintaan
              </button>
            </form>
          )}

          {/* Langkah Konfirmasi (Human Approval) */}
          {mode === 'confirm_request' && (
            <div className="sketch-card-sm mb-3 space-y-3 rounded-xl bg-[#F2EBD2] p-4">
              <h4 className="font-hand text-2xl leading-none text-[#111111]">
                Konfirmasi Sebelum Mengirim
              </h4>
              <div className="space-y-1 rounded-lg border-2 border-[#111111] bg-white p-3 text-xs font-bold text-[#111111]">
                <p>Barang: {item.name}</p>
                <p>Jumlah: {formatWeight(Number(reqQty), item.unit)}</p>
                <p>Pemilik: {item.ownerName}</p>
                <p>Catatan: {message}</p>
              </div>
              <p className="text-[11px] font-bold text-[#111111]/85">
                Stok barang hanya akan dikurangi jika pemilik menyetujui permintaanmu.
              </p>
              {submitting && <SecondLifeInlineLoader variant="request" compact />}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSendRequest}
                  className="sketch-btn rounded-lg bg-[#008C7B] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-60"
                >
                  {submitting ? 'Mengirim...' : 'Lanjutkan'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setMode('request')}
                  className="sketch-btn rounded-lg bg-white px-4 py-2 text-xs font-extrabold text-[#111111]"
                >
                  Ubah
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setMode('none')}
                  className="rounded-lg border-2 border-[#111111] bg-[#FDE8EC] px-4 py-2 text-xs font-extrabold text-[#B81D3B]"
                >
                  Batalkan
                </button>
              </div>
            </div>
          )}

          {/* Form Laporkan Barang */}
          {mode === 'report' && (
            <form onSubmit={handleSendReport} className="sketch-card-sm mb-3 space-y-2.5 rounded-xl bg-[#FDE8EC] p-3.5">
              <div className="flex items-center justify-between">
                <h4 className="font-hand text-xl text-[#B81D3B]">Laporkan Barang</h4>
                <button
                  type="button"
                  onClick={() => setMode('none')}
                  className="text-xs font-extrabold underline"
                >
                  Batal
                </button>
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="sketch-input w-full rounded-lg bg-white px-3 py-2 text-xs font-extrabold outline-none"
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
                className="sketch-input w-full rounded-lg bg-white p-2.5 text-xs font-medium outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="sketch-btn rounded-lg bg-[#B81D3B] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-60"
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
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#B81D3B] underline"
              >
                <Flag className="h-3.5 w-3.5" />
                Laporkan barang ini
              </button>
            </div>
          )}
        </div>

        {/* Footer Aksi Utama */}
        <div className="flex flex-wrap items-center gap-2.5 border-t-[2.5px] border-[#111111] bg-[#B8DED8] p-3 sm:px-5">
          {!isOwner ? (
            <>
              <button
                type="button"
                onClick={handleOpenChat}
                className="sketch-btn flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-sm font-extrabold text-[#111111]"
              >
                <MessageCircle className="h-4 w-4" />
                Hubungi Pemilik
              </button>
              <button
                type="button"
                disabled={!isAvailable}
                onClick={openRequestForm}
                className="sketch-btn flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#008C7B] px-3 py-2.5 text-sm font-extrabold text-white disabled:opacity-55"
              >
                <PackageCheck className="h-4 w-4" />
                {isAvailable ? 'Ajukan Permintaan' : 'Stok Tidak Tersedia'}
              </button>
            </>
          ) : (
            <div className="flex-1 rounded-xl border-2 border-[#111111] bg-white px-3 py-2 text-center text-xs font-extrabold text-[#4D4D46]">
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
            aria-label={isSaved ? 'Hapus dari favorit' : 'Simpan ke favorit'}
            className={`sketch-btn flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-extrabold ${
              isSaved ? 'bg-[#FDE5EE] text-[#111111]' : 'bg-[#F2EBD2] text-[#111111]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isSaved ? 'fill-[#111111]' : ''}`} />
            {isSaved ? 'Difavoritkan' : 'Favorit'}
          </button>
        </div>
      </div>
    </div>
  );
}
