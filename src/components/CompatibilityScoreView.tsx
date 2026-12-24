import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Eye,
  Info,
  Layers,
  Loader2,
  MapPin,
  PlusCircle,
  Ruler,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  apiRequest,
  runCompatibilityMatch,
  type ApiUser,
  type CompatibilityMatchApiResponse,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import {
  COLOR_OPTIONS,
  CONDITION_FORM_OPTIONS,
  DEFAULT_COMPATIBILITY_WEIGHTS,
  MATERIAL_TYPE_OPTIONS,
  SCORE_TIERS,
  type CompatibilityMatchResult,
  type CompatibilitySortMode,
  type ParameterScoreDetail,
} from '../shared/compatibilityEngine.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';

interface CompatibilityScoreViewProps {
  session: SessionConfig | null;
  user: ApiUser | null;
  catalogItems: MaterialRecord[];
  onOpenDetail: (item: MaterialRecord) => void;
  onOpenAgent: (presetPrompt?: string) => void;
  onOpenMaterials: () => void;
  onRequireAuth: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'favorite') => void;
}

const SORT_OPTIONS: Array<{ value: CompatibilitySortMode; label: string }> = [
  { value: 'compatibility', label: 'Highest Compatibility' },
  { value: 'quantity', label: 'Highest Quantity' },
  { value: 'condition', label: 'Best Condition' },
  { value: 'color', label: 'Closest Color Match' },
  { value: 'recent', label: 'Recently Added' },
];

const LOCATION_OPTIONS = [
  { value: 'semua', label: 'Semua Kalimantan' },
  { value: 'samarinda', label: 'Samarinda' },
  { value: 'balikpapan', label: 'Balikpapan' },
];

function ScoreRing({
  score,
  tierColor,
  tierLabel,
}: {
  score: number;
  tierColor: string;
  tierLabel: string;
}) {
  const radius = 32;
  const stroke = 6;
  const norm = radius - stroke / 2;
  const circumference = 2 * Math.PI * norm;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-20 w-20">
        <svg viewBox="0 0 64 64" className="h-20 w-20 -rotate-90">
          <circle
            cx="32"
            cy="32"
            r={norm}
            fill="none"
            stroke="#DDF1EA"
            strokeWidth={stroke}
          />
          <circle
            cx="32"
            cy="32"
            r={norm}
            fill="none"
            stroke={tierColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-bold leading-none text-[#17675F] tabular-nums">
            {clamped}%
          </span>
        </div>
      </div>
      <span
        className="text-center text-[11px] font-semibold leading-tight"
        style={{ color: tierColor }}
      >
        {tierLabel}
      </span>
    </div>
  );
}

function BreakdownRow({
  label,
  weightPct,
  detail,
}: {
  label: string;
  weightPct: number;
  detail: ParameterScoreDetail;
}) {
  const isMissing = detail.score === null;
  const barColor = isMissing
    ? '#B9C8C4'
    : detail.score! >= 85
      ? '#17675F'
      : detail.score! >= 65
        ? '#287A70'
        : detail.score! >= 45
          ? '#9E8135'
          : '#A45A6E';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#133A35]">
          {label}{' '}
          <span className="font-normal text-[#5B726D]">({weightPct}%)</span>
        </span>
        {isMissing ? (
          <span className="text-[11px] font-semibold text-[#7A6329]">
            Data belum tersedia
          </span>
        ) : (
          <span className="font-mono text-[11px] font-bold text-[#17675F] tabular-nums">
            {detail.score}%
          </span>
        )}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8F6F3]">
        <div
          className="h-full rounded-full transition-all duration-500 ease-out"
          style={{
            width: `${isMissing ? 0 : Math.max(4, detail.score!)}%`,
            backgroundColor: barColor,
          }}
        />
      </div>
      <p className="text-[11px] leading-snug text-[#4B635E]">
        {detail.explanation}
      </p>
    </div>
  );
}

export function CompatibilityScoreView({
  session,
  user,
  catalogItems,
  onOpenDetail,
  onOpenAgent,
  onOpenMaterials,
  onRequireAuth,
  onNotify,
}: CompatibilityScoreViewProps) {
  const [materialType, setMaterialType] = useState<string>('Cotton');
  const [customMaterialType, setCustomMaterialType] = useState<string>('');
  const [preferredColor, setPreferredColor] = useState<string>('Blue');
  const [colorQuery, setColorQuery] = useState<string>('');
  const [condition, setCondition] = useState<string>('Good');
  const [requiredQuantity, setRequiredQuantity] = useState<string>('5');
  const [additionalRequirements, setAdditionalRequirements] = useState<string>('');
  const [location, setLocation] = useState<string>('semua');
  const [sortBy, setSortBy] = useState<CompatibilitySortMode>('compatibility');

  const [loading, setLoading] = useState(false);
  const [savingNeed, setSavingNeed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompatibilityMatchApiResponse | null>(null);

  const activeWeights = result?.weights ?? DEFAULT_COMPATIBILITY_WEIGHTS;

  const selectedColorMeta = useMemo(
    () => COLOR_OPTIONS.find((c) => c.value === preferredColor),
    [preferredColor],
  );

  const runMatch = async (nextSort: CompatibilitySortMode = sortBy) => {
    const qtyNum = Number(requiredQuantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Masukkan jumlah kebutuhan material lebih dari 0 meter.');
      return;
    }
    if (materialType === 'Other' && !customMaterialType.trim()) {
      setError('Sebutkan jenis material khusus ketika memilih "Other".');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const data = await runCompatibilityMatch({
        materialType,
        customMaterialType: materialType === 'Other' ? customMaterialType.trim() : undefined,
        preferredColor,
        colorQuery: colorQuery.trim() || undefined,
        condition,
        requiredQuantity: qtyNum,
        unit: 'meter',
        additionalRequirements: additionalRequirements.trim() || undefined,
        location,
        sortBy: nextSort,
      });
      setResult(data);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kendala saat menghitung skor kecocokan material.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runMatch(sortBy);
  };

  const handleSortChange = (nextSort: CompatibilitySortMode) => {
    setSortBy(nextSort);
    if (result) {
      runMatch(nextSort);
    }
  };

  const handleViewMaterial = (match: CompatibilityMatchResult) => {
    const existing = catalogItems.find((item) => item.id === match.materialId);
    if (existing) {
      onOpenDetail(existing);
      return;
    }
    // Build minimal safe MaterialRecord projection from real backend match data
    onOpenDetail({
      id: match.materialId,
      ownerId: match.ownerId,
      ownerName: match.supplierName,
      ownerOrg: match.supplierOrg,
      name: match.materialName,
      category: match.category,
      materialType: match.materialType || 'Belum diisi',
      quantity: match.availableQuantity,
      unit: match.unit,
      color: match.color || 'Belum diisi',
      condition: match.condition || 'Belum diisi',
      cleanliness: '-',
      qualityGrade: 'B',
      location: match.location,
      publicAreaLabel: match.publicAreaLabel,
      imageUrl: match.imageUrl || '',
      verificationStatus: 'terverifikasi',
      availabilityStatus: match.availabilityStatus,
      description: match.description,
      listingGroup: 'ITEMS',
      itemStatus: 'bahan_daur_ulang',
      isFree: match.isFree,
      priceAmount: match.priceAmount,
      distanceLabel: match.publicAreaLabel,
      pickupMethod: 'Konfirmasi langsung dengan supplier',
      handlingRule: '',
      isDemo: false,
      createdAt: match.createdAt || new Date().toISOString(),
      updatedAt: match.createdAt || new Date().toISOString(),
    });
  };

  const handleSaveAsNeed = async () => {
    if (!session || !user) {
      onRequireAuth();
      return;
    }
    const qtyNum = Number(requiredQuantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      onNotify('Masukkan jumlah kebutuhan lebih dari 0 meter terlebih dahulu.', 'error');
      return;
    }
    setSavingNeed(true);
    try {
      const effectiveType =
        materialType === 'Other' && customMaterialType.trim()
          ? customMaterialType.trim()
          : materialType;
      const effectiveColor = colorQuery.trim() || preferredColor;
      await apiRequest(session, '/api/requests', {
        method: 'POST',
        body: {
          requiredMaterial: `${effectiveType} ${effectiveColor} (${qtyNum} meter)`.slice(0, 180),
          category: 'Tekstil & Kain',
          materialType: effectiveType,
          requiredQuantity: qtyNum,
          unit: 'meter',
          preferredColor: effectiveColor,
          requiredCondition: condition,
          minimumQuality: condition === 'Excellent' ? 'A' : 'B',
          locationPreference: location === 'semua' ? 'samarinda' : location,
          locationScope: location === 'semua' ? 'all_kalimantan' : 'regency',
          additionalRequirements: additionalRequirements.trim(),
        },
      });
      onNotify('Kebutuhan material berhasil disimpan ke Permintaan & Kecocokan.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Belum berhasil menyimpan kebutuhan.',
        'error',
      );
    } finally {
      setSavingNeed(false);
    }
  };

  const buildAgentPrompt = () => {
    const effectiveType =
      materialType === 'Other' && customMaterialType.trim()
        ? customMaterialType.trim()
        : materialType;
    const effectiveColor = colorQuery.trim() || preferredColor;
    return `Saya membutuhkan ${requiredQuantity || 5} meter kain ${effectiveType} berwarna ${effectiveColor} dengan kondisi ${condition}.`;
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pb-10 sl-page-enter sm:space-y-10">
      {/* Luxury Eco-Tech Hero Banner */}
      <section className="relative overflow-hidden rounded-[28px] border border-[#287A70]/15 bg-gradient-to-br from-[#E8F6F3] via-white to-[#F6F3E9] p-6 shadow-[0_18px_48px_rgba(23,103,95,0.08)] sm:rounded-[32px] sm:p-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-[#A5DCD0]/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#D9AEBB]/20 blur-3xl"
        />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-3">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#287A70] uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI Compatibility Score
            </p>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-[#17675F] sm:text-4xl [text-wrap:balance]">
              Find Your Material Match
            </h1>
            <p className="text-sm font-medium leading-relaxed text-[#4B635E] sm:text-[15px]">
              Temukan material yang sesuai dengan kebutuhan produksi bisnis kamu melalui pencocokan cerdas Second Life AI.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: 'Material Type', weight: Math.round(activeWeights.materialType * 100) },
              { label: 'Color', weight: Math.round(activeWeights.color * 100) },
              { label: 'Condition', weight: Math.round(activeWeights.condition * 100) },
              { label: 'Quantity', weight: Math.round(activeWeights.quantity * 100) },
            ].map((w) => (
              <div
                key={w.label}
                className="rounded-2xl border border-[#287A70]/12 bg-white/85 px-3.5 py-2.5 text-center backdrop-blur-sm"
              >
                <p className="font-mono text-base font-bold text-[#17675F] tabular-nums">
                  {w.weight}%
                </p>
                <p className="text-[10px] font-semibold text-[#4B635E] whitespace-nowrap">
                  {w.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Layout: Requirement Form + Score Legend */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-[26px] border border-[#287A70]/14 bg-white/94 p-5 shadow-[0_14px_38px_rgba(23,103,95,0.06)] backdrop-blur-md sm:p-7 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#287A70]/10 pb-4">
            <div>
              <h2 className="font-heading text-lg font-bold text-[#17675F]">
                Spesifikasi Kebutuhan UMKM
              </h2>
              <p className="text-xs text-[#4B635E]">
                Skor 0–100% dihitung secara objektif langsung dari data PostgreSQL Second Life.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAgent(buildAgentPrompt())}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#E8F6F3] px-3.5 py-1.5 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#17675F] hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Tanya AI Agent
            </button>
          </div>

          {/* Row 1: Material Type + Custom Type */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#17675F]">
                <Layers className="h-3.5 w-3.5 text-[#287A70]" aria-hidden="true" />
                Material Type
              </span>
              <select
                value={materialType}
                onChange={(e) => setMaterialType(e.target.value)}
                className="sketch-input min-h-[44px] w-full rounded-xl bg-[#F8FCFA] px-3.5 text-sm font-medium text-[#133A35] outline-none"
              >
                {MATERIAL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#17675F]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#287A70]" aria-hidden="true" />
                Material Condition
              </span>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="sketch-input min-h-[44px] w-full rounded-xl bg-[#F8FCFA] px-3.5 text-sm font-medium text-[#133A35] outline-none"
              >
                {CONDITION_FORM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {materialType === 'Other' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#17675F]">
                Jenis Material Khusus
              </span>
              <input
                type="text"
                value={customMaterialType}
                onChange={(e) => setCustomMaterialType(e.target.value)}
                placeholder="Contoh: Kanvas, Tenun Samarinda, Batik, Drill"
                className="sketch-input min-h-[44px] w-full rounded-xl bg-[#F8FCFA] px-3.5 text-sm text-[#133A35] outline-none"
              />
            </label>
          )}

          {/* Row 2: Preferred Color + Color Search / Hex */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-[#17675F]">
              Preferred Color
            </span>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((c) => {
                const active = preferredColor === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setPreferredColor(c.value)}
                    className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? 'border-[#17675F] bg-[#DDF1EA] text-[#17675F] shadow-sm'
                        : 'border-[#287A70]/16 bg-white text-[#4B635E] hover:border-[#287A70]/40'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                      style={{ backgroundColor: c.hex }}
                      aria-hidden="true"
                    />
                    {c.value}
                  </button>
                );
              })}
            </div>
            <div className="grid gap-4 pt-1 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#17675F]">
                  <Search className="h-3.5 w-3.5 text-[#287A70]" aria-hidden="true" />
                  Pencarian Nama / Kode Hex Warna (Opsional)
                </span>
                <div className="relative flex items-center">
                  <span
                    className="pointer-events-none absolute left-3 h-4 w-4 rounded-full border border-black/15"
                    style={{
                      backgroundColor:
                        /^#[0-9a-f]{3,6}$/i.test(colorQuery.trim())
                          ? colorQuery.trim()
                          : selectedColorMeta?.hex || '#287A70',
                    }}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={colorQuery}
                    onChange={(e) => setColorQuery(e.target.value)}
                    placeholder="Misal: Navy atau #1E3A8A"
                    className="sketch-input min-h-[44px] w-full rounded-xl bg-[#F8FCFA] pl-9 pr-3.5 text-sm text-[#133A35] outline-none"
                  />
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#17675F]">
                  <Ruler className="h-3.5 w-3.5 text-[#287A70]" aria-hidden="true" />
                  Required Quantity (Meter)
                </span>
                <div className="relative flex items-center">
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    required
                    value={requiredQuantity}
                    onChange={(e) => setRequiredQuantity(e.target.value)}
                    placeholder="5"
                    className="sketch-input min-h-[44px] w-full rounded-xl bg-[#F8FCFA] pl-3.5 pr-16 font-mono text-sm font-semibold text-[#17675F] outline-none tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#4B635E]">
                    meter
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Row 3: Location + Additional Requirements */}
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-1.5 sm:col-span-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#17675F]">
                <MapPin className="h-3.5 w-3.5 text-[#287A70]" aria-hidden="true" />
                Wilayah Pencarian
              </span>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="sketch-input min-h-[44px] w-full rounded-xl bg-[#F8FCFA] px-3.5 text-sm font-medium text-[#133A35] outline-none"
              >
                {LOCATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-[#17675F]">
                Additional Requirements (Opsional)
              </span>
              <textarea
                rows={2}
                value={additionalRequirements}
                onChange={(e) => setAdditionalRequirements(e.target.value)}
                placeholder="Contoh: Cocok untuk produksi tote bag UMKM, bebas noda tinta, potongan minimal 50 cm."
                className="sketch-input w-full resize-none rounded-xl bg-[#F8FCFA] px-3.5 py-2.5 text-sm text-[#133A35] outline-none"
              />
            </label>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#D12C4A]/25 bg-[#FDE8EC] px-4 py-3 text-xs font-semibold text-[#A11D38]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="sl-ai-cta-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Menghitung Compatibility Score...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-[#DDF1EA]" aria-hidden="true" />
                  Find My Best Match
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSaveAsNeed}
              disabled={savingNeed}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-[#287A70]/22 bg-white px-5 py-2.5 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#E8F6F3] disabled:opacity-60"
            >
              <BookmarkPlus className="h-4 w-4 text-[#287A70]" aria-hidden="true" />
              {savingNeed ? 'Menyimpan...' : 'Simpan sebagai Kebutuhan'}
            </button>
          </div>
        </form>

        {/* Score Tiers & Methodology Panel */}
        <aside className="flex flex-col justify-between gap-5 rounded-[26px] border border-[#287A70]/14 bg-gradient-to-b from-[#F4FAF8] to-[#F6F3E9] p-6 shadow-[0_12px_32px_rgba(23,103,95,0.05)] lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#287A70]" aria-hidden="true" />
              <h3 className="font-heading text-sm font-bold text-[#17675F]">
                Kategori Compatibility Score
              </h3>
            </div>

            <div className="space-y-2.5">
              {SCORE_TIERS.map((tier, idx) => {
                const max = idx === 0 ? 100 : SCORE_TIERS[idx - 1].min - 1;
                return (
                  <div
                    key={tier.key}
                    className="flex items-center justify-between gap-2 rounded-2xl border bg-white/85 px-3.5 py-2.5"
                    style={{ borderColor: `${tier.borderColor}66` }}
                  >
                    <span className="text-xs font-bold" style={{ color: tier.color }}>
                      {tier.label}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#133A35] tabular-nums">
                      {tier.min}–{max}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-[#287A70]/12 bg-white/80 p-4 text-xs leading-relaxed text-[#4B635E]">
            <p className="font-semibold text-[#17675F]">Prinsip Transparansi</p>
            <p>
              Kuantitas dihitung dengan rumus{' '}
              <span className="font-mono font-semibold text-[#17675F]">
                MIN(Stok / Kebutuhan, 1) × 100
              </span>
              . Atribut yang kosong ditandai{' '}
              <span className="font-semibold text-[#7A6329]">
                &ldquo;Data belum tersedia&rdquo;
              </span>{' '}
              dan tidak pernah dianggap cocok 100%.
            </p>
          </div>
        </aside>
      </div>

      {/* Results Section */}
      {loading && (
        <section className="flex flex-col items-center justify-center gap-3 rounded-[26px] border border-[#287A70]/14 bg-white/90 px-6 py-14 text-center shadow-sm">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DDF1EA] text-[#17675F]">
            <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
          </div>
          <h3 className="font-heading text-lg font-bold text-[#17675F]">
            Menganalisis Ketersediaan Material...
          </h3>
          <p className="max-w-md text-xs text-[#4B635E]">
            Membandingkan jenis material, kedekatan warna, kondisi fisik, dan ketersediaan stok nyata di database Second Life.
          </p>
        </section>
      )}

      {!loading && result && (
        <section className="space-y-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-heading text-xl font-bold tracking-tight text-[#17675F] sm:text-2xl">
                Your Best Material Matches
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
                Berikut material yang paling sesuai dengan kebutuhan produksi kamu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#4B635E]">
                <span>Urutkan:</span>
                <select
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value as CompatibilitySortMode)}
                  className="sketch-input min-h-[38px] rounded-xl bg-white px-3 text-xs font-semibold text-[#17675F] outline-none"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Grounded AI Overview Banner */}
          <div className="flex flex-col gap-3 rounded-[24px] border border-[#287A70]/16 bg-gradient-to-r from-[#E8F6F3] via-white to-[#F6F3E9] p-5 shadow-sm sm:flex-row sm:items-start">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#17675F] to-[#287A70] text-white">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-heading text-xs font-bold tracking-wide text-[#17675F] uppercase">
                  Ringkasan Second Life AI
                </p>
                <span className="text-[11px] font-medium text-[#287A70]">
                  · {result.providerLabel} · {result.totalEvaluated} listing dievaluasi
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#133A35]">
                {result.aiOverview}
              </p>
            </div>
          </div>

          {/* Read-Only Multi-Supplier Suggestion */}
          {result.multiSupplierSuggestion?.canSuggest && (
            <div className="rounded-[24px] border border-[#D8C99A] bg-[#FAF6EA] p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E8DFC0] text-[#5D4E2E]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-sm font-bold text-[#5D4E2E]">
                      Rekomendasi Multi-Supplier (Read-Only)
                    </h3>
                    <span className="font-mono text-xs font-bold text-[#5D4E2E] tabular-nums">
                      Total {result.multiSupplierSuggestion.combinedAvailableMeters} /{' '}
                      {result.multiSupplierSuggestion.requiredQuantityMeters} m
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#5D4E2E]">
                    {result.multiSupplierSuggestion.explanation}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {result.multiSupplierSuggestion.suppliers.map((sup) => (
                      <span
                        key={sup.materialId}
                        className="rounded-xl border border-[#D8C99A]/80 bg-white/85 px-3 py-1.5 text-[11px] font-semibold text-[#5D4E2E]"
                      >
                        {sup.supplierName}: {sup.availableQuantityMeters} m ({sup.compatibilityScore}%)
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Match Cards OR Honest Empty Database State */}
          {result.matches.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-[28px] border border-[#287A70]/14 bg-white/94 px-6 py-12 text-center shadow-sm">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E8F6F3] text-[#17675F]">
                <Search className="h-7 w-7" aria-hidden="true" />
              </div>
              <div className="max-w-lg space-y-1.5">
                <h3 className="font-heading text-lg font-bold text-[#17675F]">
                  Belum ada material aktif di database untuk dicocokkan
                </h3>
                <p className="text-sm leading-relaxed text-[#4B635E]">
                  Sistem tidak menampilkan produk atau skor fiktif. Tambahkan listing material pertamamu, simpan kebutuhan ini agar langsung dicocokkan saat stok masuk, atau diskusikan alternatif bersama Second Life AI Agent.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenMaterials}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:brightness-105"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Tambah Material
                </button>
                <button
                  type="button"
                  onClick={handleSaveAsNeed}
                  disabled={savingNeed}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#287A70]/22 bg-[#E8F6F3] px-5 py-2.5 text-xs font-semibold text-[#17675F] hover:bg-[#DDF1EA]"
                >
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                  Simpan sebagai Kebutuhan
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAgent(buildAgentPrompt())}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#287A70]/20 bg-white px-5 py-2.5 text-xs font-semibold text-[#17675F] hover:bg-[#F6F3E9]"
                >
                  <Sparkles className="h-4 w-4 text-[#287A70]" aria-hidden="true" />
                  Tanya AI Agent
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5">
              {result.matches.map((match) => (
                <article
                  key={match.materialId}
                  className="overflow-hidden rounded-[26px] border border-[#287A70]/14 bg-white/95 shadow-[0_12px_34px_rgba(23,103,95,0.06)] transition-all duration-200 hover:border-[#287A70]/35 hover:shadow-[0_18px_44px_rgba(23,103,95,0.1)]"
                >
                  <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12">
                    {/* Image & Identity */}
                    <div className="flex flex-col gap-4 sm:flex-row lg:col-span-5">
                      <div className="h-36 w-full shrink-0 overflow-hidden rounded-2xl bg-[#DDF1EA] sm:h-36 sm:w-36">
                        <ImageWithFallback
                          src={match.imageUrl || undefined}
                          alt={match.materialName}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <h3 className="font-heading text-lg font-bold leading-snug text-[#17675F]">
                            {match.materialName}
                          </h3>
                          <p className="text-xs font-semibold text-[#287A70]">
                            Supplier: {match.supplierName}
                            {match.supplierOrg ? ` · ${match.supplierOrg}` : ''}
                          </p>
                        </div>

                        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                          <div>
                            <dt className="text-[#5B726D]">Jenis</dt>
                            <dd className="font-semibold text-[#133A35]">
                              {match.materialType || 'Data belum tersedia'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#5B726D]">Warna</dt>
                            <dd className="font-semibold text-[#133A35]">
                              {match.color || 'Data belum tersedia'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#5B726D]">Kondisi</dt>
                            <dd className="font-semibold text-[#133A35]">
                              {match.condition || 'Data belum tersedia'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#5B726D]">Tersedia</dt>
                            <dd className="font-mono font-bold text-[#17675F] tabular-nums">
                              {match.availableQuantity} {match.unit}
                            </dd>
                          </div>
                        </dl>

                        {match.shortfallMeters !== null && match.shortfallMeters > 0 && (
                          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF6EA] px-2.5 py-1 text-[11px] font-semibold text-[#7A6329]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Kurang {match.shortfallMeters} meter dari target
                          </div>
                        )}
                        {match.shortfallMeters === 0 && (
                          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#DDF1EA] px-2.5 py-1 text-[11px] font-semibold text-[#17675F]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Stok mencukupi kebutuhan
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Score Breakdown */}
                    <div className="space-y-3 border-t border-[#287A70]/10 pt-4 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                      <BreakdownRow
                        label="Material Type"
                        weightPct={Math.round(activeWeights.materialType * 100)}
                        detail={match.breakdown.materialType}
                      />
                      <BreakdownRow
                        label="Color"
                        weightPct={Math.round(activeWeights.color * 100)}
                        detail={match.breakdown.color}
                      />
                      <BreakdownRow
                        label="Condition"
                        weightPct={Math.round(activeWeights.condition * 100)}
                        detail={match.breakdown.condition}
                      />
                      <BreakdownRow
                        label="Quantity"
                        weightPct={Math.round(activeWeights.quantity * 100)}
                        detail={match.breakdown.quantity}
                      />
                    </div>

                    {/* Circular Score & Action */}
                    <div className="flex flex-row items-center justify-between gap-4 border-t border-[#287A70]/10 pt-4 lg:col-span-2 lg:flex-col lg:justify-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                      <ScoreRing
                        score={match.compatibilityScore}
                        tierColor={match.tier.color}
                        tierLabel={match.tier.label}
                      />
                      <button
                        type="button"
                        onClick={() => handleViewMaterial(match)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#17675F] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#287A70]"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        View Material
                      </button>
                    </div>
                  </div>

                  {/* Explanation Footer */}
                  <div className="border-t border-[#287A70]/10 bg-[#F8FCFA] px-5 py-3 text-xs leading-relaxed text-[#3B524E] sm:px-6">
                    <span className="font-semibold text-[#17675F]">Penjelasan AI: </span>
                    {match.summaryExplanation}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
