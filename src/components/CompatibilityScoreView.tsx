import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  RotateCcw,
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
import { INDONESIA_PROVINCES } from '../shared/locationUtils.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';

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
  { value: 'semua', label: 'Seluruh Indonesia (38 Provinsi)' },
  ...INDONESIA_PROVINCES.map((prov) => ({ value: prov.id, label: prov.name })),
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
            stroke="#D1FAE5"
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
          <span className="font-mono text-lg font-bold leading-none text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">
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
      ? '#064E3B'
      : detail.score! >= 65
        ? '#047857'
        : detail.score! >= 45
          ? '#D97706'
          : '#D12C4A';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#172B25] dark:text-[#ECFDF5]">
          {label}{' '}
          <span className="font-normal text-[#3F5951] dark:text-[#A7D3C5]">({weightPct}%)</span>
        </span>
        {isMissing ? (
          <span className="text-[11px] font-semibold text-[#7A6329] dark:text-[#E8DFC0]">
            Data belum tersedia
          </span>
        ) : (
          <span className="font-mono text-[11px] font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
            {detail.score}%
          </span>
        )}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECFDF5] dark:bg-[#123128]">
        <div
          className="h-full rounded-full transition-all duration-500 ease-out"
          style={{
            width: `${isMissing ? 0 : Math.max(4, detail.score!)}%`,
            backgroundColor: barColor,
          }}
        />
      </div>
      <p className="text-[11px] leading-snug text-[#3F5951] dark:text-[#A7D3C5]">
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
  const matchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      matchAbortRef.current?.abort();
    };
  }, []);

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

    matchAbortRef.current?.abort();
    const controller = new AbortController();
    matchAbortRef.current = controller;

    setError(null);
    setLoading(true);
    try {
      const data = await runCompatibilityMatch(
        {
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
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setResult(data);
      }
    } catch (err) {
      if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kendala saat menghitung skor kecocokan material.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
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
          locationPreference: location === 'semua' ? 'indonesia' : location,
          locationScope: location === 'semua' ? 'all_indonesia' : 'province',
          provinceId: location === 'semua' ? null : location,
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
      <section className="sl-bento-card relative overflow-hidden rounded-[28px] border border-[#064E3B]/12 bg-gradient-to-br from-[#ECFDF5] via-[#F8FAF8] to-[#D1FAE5]/40 p-6 shadow-[0_18px_48px_rgba(6,78,59,0.08)] sm:rounded-[32px] sm:p-9 dark:border-[#A7F3D0]/16 dark:from-[#0C2B22] dark:via-[#0E2720] dark:to-[#092019]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-[#6EE7B7]/30 blur-3xl dark:bg-[#047857]/20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#A7F3D0]/25 blur-3xl dark:bg-[#6EE7B7]/12"
        />

        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-3">
            <p className="sl-eyebrow inline-flex items-center gap-1.5 uppercase tracking-[0.14em]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI Compatibility Score
            </p>
            <h1 className="sl-h1 text-[#064E3B] dark:text-[#ECFDF5]">
              Find Your Material Match
            </h1>
            <p className="text-sm font-medium leading-relaxed text-[#3F5951] sm:text-base dark:text-[#A7D3C5]">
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
                className="rounded-2xl border border-[#064E3B]/12 bg-white/90 px-3.5 py-2.5 text-center backdrop-blur-sm dark:border-[#A7F3D0]/14 dark:bg-[#102B23]/90"
              >
                <p className="font-mono text-base font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                  {w.weight}%
                </p>
                <p className="text-[11px] font-semibold text-[#3F5951] whitespace-nowrap dark:text-[#A7D3C5]">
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
          noValidate
          className="sl-bento-card space-y-5 rounded-[26px] border border-[#064E3B]/12 bg-white/95 p-5 shadow-[0_14px_38px_rgba(6,78,59,0.06)] backdrop-blur-md sm:p-7 lg:col-span-8 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]/95"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#064E3B]/10 pb-4 dark:border-[#A7F3D0]/12">
            <div>
              <h2 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                Spesifikasi Kebutuhan UMKM
              </h2>
              <p className="text-xs text-[#3F5951] dark:text-[#A7D3C5]">
                Skor 0–100% dihitung secara objektif langsung dari data PostgreSQL Second Life.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAgent(buildAgentPrompt())}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3.5 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#047857]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Tanya AI Agent
            </button>
          </div>

          {/* Row 1: Material Type + Custom Type */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                <Layers className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
                Material Type
              </span>
              <select
                value={materialType}
                onChange={(e) => setMaterialType(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              >
                {MATERIAL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
                Material Condition
              </span>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
              <span className="text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                Jenis Material Khusus
              </span>
              <input
                type="text"
                value={customMaterialType}
                onChange={(e) => setCustomMaterialType(e.target.value)}
                placeholder="Contoh: Kanvas, Tenun Nusantara, Batik, Drill"
                className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 text-sm text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </label>
          )}

          {/* Row 2: Preferred Color + Color Search / Hex */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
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
                        ? 'border-[#064E3B] bg-[#D1FAE5] text-[#064E3B] shadow-sm dark:border-[#6EE7B7] dark:bg-[#123128] dark:text-[#A7F3D0]'
                        : 'border-[#064E3B]/16 bg-white text-[#3F5951] hover:border-[#047857]/40 dark:border-[#A7F3D0]/16 dark:bg-[#092019] dark:text-[#A7D3C5] dark:hover:border-[#6EE7B7]/40'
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
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                  <Search className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
                  Pencarian Nama / Kode Hex Warna (Opsional)
                </span>
                <div className="relative flex items-center">
                  <span
                    className="pointer-events-none absolute left-3 h-4 w-4 rounded-full border border-black/15"
                    style={{
                      backgroundColor:
                        /^#[0-9a-f]{3,6}$/i.test(colorQuery.trim())
                          ? colorQuery.trim()
                          : selectedColorMeta?.hex || '#047857',
                    }}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={colorQuery}
                    onChange={(e) => setColorQuery(e.target.value)}
                    placeholder="Misal: Navy atau #1E3A8A"
                    className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] pl-9 pr-3.5 text-sm text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                  />
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                  <Ruler className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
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
                    className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] pl-3.5 pr-16 font-mono text-sm font-semibold text-[#064E3B] outline-none tabular-nums transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#6EE7B7]"
                  />
                  <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                    meter
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Row 3: Location + Additional Requirements */}
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-1.5 sm:col-span-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
                Wilayah Pencarian
              </span>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              >
                {LOCATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                Additional Requirements (Opsional)
              </span>
              <textarea
                rows={2}
                value={additionalRequirements}
                onChange={(e) => setAdditionalRequirements(e.target.value)}
                placeholder="Contoh: Cocok untuk produksi tote bag UMKM, bebas noda tinta, potongan minimal 50 cm."
                className="w-full resize-none rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 py-2.5 text-sm text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#D12C4A]/25 bg-[#FDE8EC] px-4 py-3 text-xs font-semibold text-[#A11D38] sm:flex-row sm:items-center dark:bg-[#3A1620] dark:text-[#FDA4AF]"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => runMatch(sortBy)}
                disabled={loading}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#A11D38]/30 bg-white px-3.5 py-1.5 text-xs font-bold text-[#A11D38] transition-colors hover:bg-[#A11D38] hover:text-white disabled:opacity-60 dark:border-[#FDA4AF]/35 dark:bg-[#240D13] dark:text-[#FECDD3] dark:hover:bg-[#A11D38]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba Lagi
              </button>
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
                  <Sparkles className="h-4 w-4 text-[#D1FAE5]" aria-hidden="true" />
                  Find My Best Match
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSaveAsNeed}
              disabled={savingNeed}
              className="sl-btn-secondary px-5 py-2.5 text-xs"
            >
              <BookmarkPlus className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
              {savingNeed ? 'Menyimpan...' : 'Simpan sebagai Kebutuhan'}
            </button>
          </div>
        </form>

        {/* Score Tiers & Methodology Panel */}
        <aside className="sl-bento-card flex flex-col justify-between gap-5 rounded-[26px] border border-[#064E3B]/12 bg-gradient-to-b from-[#F8FAF8] to-[#ECFDF5]/60 p-6 shadow-[0_12px_32px_rgba(6,78,59,0.05)] lg:col-span-4 dark:border-[#A7F3D0]/14 dark:from-[#0E2720] dark:to-[#0A1F19]">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
              <h3 className="font-heading text-sm font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                Kategori Compatibility Score
              </h3>
            </div>

            <div className="space-y-2.5">
              {SCORE_TIERS.map((tier, idx) => {
                const max = idx === 0 ? 100 : SCORE_TIERS[idx - 1].min - 1;
                return (
                  <div
                    key={tier.key}
                    className="flex items-center justify-between gap-2 rounded-2xl border bg-white/90 px-3.5 py-2.5 dark:bg-[#092019]/90"
                    style={{ borderColor: `${tier.borderColor}66` }}
                  >
                    <span className="text-xs font-bold" style={{ color: tier.color }}>
                      {tier.label}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#172B25] tabular-nums dark:text-[#ECFDF5]">
                      {tier.min}–{max}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-[#064E3B]/10 bg-white/85 p-4 text-xs leading-relaxed text-[#3F5951] dark:border-[#A7F3D0]/12 dark:bg-[#092019]/85 dark:text-[#A7D3C5]">
            <p className="font-semibold text-[#064E3B] dark:text-[#ECFDF5]">Prinsip Transparansi</p>
            <p>
              Kuantitas dihitung dengan rumus{' '}
              <span className="font-mono font-semibold text-[#064E3B] dark:text-[#6EE7B7]">
                MIN(Stok / Kebutuhan, 1) × 100
              </span>
              . Atribut yang kosong ditandai{' '}
              <span className="font-semibold text-[#7A6329] dark:text-[#E8DFC0]">
                &ldquo;Data belum tersedia&rdquo;
              </span>{' '}
              dan tidak pernah dianggap cocok 100%.
            </p>
          </div>
        </aside>
      </div>

      {/* Results Section */}
      {loading && (
        <section className="space-y-4">
          <div className="sl-bento-card rounded-[26px] border border-[#064E3B]/12 bg-white/95 p-6 shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]/95">
            <SecondLifeInlineLoader
              variant="search"
              messageOverride="Membandingkan jenis material, warna, kondisi fisik, dan stok nyata di database Second Life..."
            />
          </div>
          <div className="grid gap-4">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="sl-bento-card grid gap-5 rounded-[26px] border border-[#064E3B]/10 bg-white p-5 sm:p-6 lg:grid-cols-12 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]"
              >
                <div className="flex flex-col gap-4 sm:flex-row lg:col-span-5">
                  <div className="sl-shimmer h-36 w-full shrink-0 rounded-2xl sm:w-36" />
                  <div className="flex-1 space-y-2.5">
                    <div className="sl-shimmer h-5 w-3/4 rounded-lg" />
                    <div className="sl-shimmer h-3.5 w-1/2 rounded-lg" />
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      <div className="sl-shimmer h-8 rounded-lg" />
                      <div className="sl-shimmer h-8 rounded-lg" />
                    </div>
                  </div>
                </div>
                <div className="space-y-3 lg:col-span-5">
                  <div className="sl-shimmer h-8 rounded-lg" />
                  <div className="sl-shimmer h-8 rounded-lg" />
                  <div className="sl-shimmer h-8 rounded-lg" />
                </div>
                <div className="flex items-center justify-center lg:col-span-2">
                  <div className="sl-shimmer h-20 w-20 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!loading && result && (
        <section className="space-y-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-heading text-xl font-bold tracking-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
                Your Best Material Matches
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
                Berikut material yang paling sesuai dengan kebutuhan produksi kamu.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                <span>Urutkan:</span>
                <select
                  value={sortBy}
                  onChange={(e) => handleSortChange(e.target.value as CompatibilitySortMode)}
                  className="min-h-[38px] rounded-xl border border-[#064E3B]/16 bg-white px-3 text-xs font-semibold text-[#064E3B] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
          <div className="flex flex-col gap-3 rounded-[24px] border border-[#064E3B]/14 bg-gradient-to-r from-[#ECFDF5] via-white to-[#F8FAF8] p-5 shadow-sm sm:flex-row sm:items-start dark:border-[#A7F3D0]/16 dark:from-[#123128] dark:via-[#0E2720] dark:to-[#0B201A]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#064E3B] to-[#047857] text-white">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-heading text-xs font-bold tracking-wide text-[#064E3B] uppercase dark:text-[#ECFDF5]">
                  Ringkasan Second Life AI
                </p>
                <span className="text-[11px] font-medium text-[#047857] dark:text-[#6EE7B7]">
                  · {result.providerLabel} · {result.totalEvaluated} listing dievaluasi
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#172B25] dark:text-[#D1FAE5]">
                {result.aiOverview}
              </p>
            </div>
          </div>

          {/* Read-Only Multi-Supplier Suggestion */}
          {result.multiSupplierSuggestion?.canSuggest && (
            <div className="rounded-[24px] border border-[#D8C99A] bg-[#FAF6EA] p-5 shadow-sm dark:border-[#E8DFC0]/25 dark:bg-[#232016]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E8DFC0] text-[#5D4E2E] dark:bg-[#322C1D] dark:text-[#E8DFC0]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-sm font-bold text-[#5D4E2E] dark:text-[#E8DFC0]">
                      Rekomendasi Multi-Supplier (Read-Only)
                    </h3>
                    <span className="font-mono text-xs font-bold text-[#5D4E2E] tabular-nums dark:text-[#E8DFC0]">
                      Total {result.multiSupplierSuggestion.combinedAvailableMeters} /{' '}
                      {result.multiSupplierSuggestion.requiredQuantityMeters} m
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#5D4E2E] dark:text-[#E8DFC0]/90">
                    {result.multiSupplierSuggestion.explanation}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {result.multiSupplierSuggestion.suppliers.map((sup) => (
                      <span
                        key={sup.materialId}
                        className="rounded-xl border border-[#D8C99A]/80 bg-white/85 px-3 py-1.5 text-[11px] font-semibold text-[#5D4E2E] dark:border-[#E8DFC0]/25 dark:bg-[#17150F] dark:text-[#E8DFC0]"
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
            <div className="sl-bento-card flex flex-col items-center gap-4 rounded-[28px] border border-[#064E3B]/12 bg-white/95 px-6 py-12 text-center shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]/95">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                <Search className="h-7 w-7" aria-hidden="true" />
              </div>
              <div className="max-w-lg space-y-1.5">
                <h3 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                  Belum ada material aktif di database untuk dicocokkan
                </h3>
                <p className="text-sm leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                  Sistem tidak menampilkan produk atau skor fiktif. Tambahkan listing material pertamamu, simpan kebutuhan ini agar langsung dicocokkan saat stok masuk, atau diskusikan alternatif bersama Second Life AI Agent.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenMaterials}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:brightness-105"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Tambah Material
                </button>
                <button
                  type="button"
                  onClick={handleSaveAsNeed}
                  disabled={savingNeed}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#064E3B]/20 bg-[#ECFDF5] px-5 py-2.5 text-xs font-semibold text-[#064E3B] hover:bg-[#D1FAE5] dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]"
                >
                  <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                  Simpan sebagai Kebutuhan
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAgent(buildAgentPrompt())}
                  className="sl-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold"
                >
                  <Sparkles className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
                  Tanya AI Agent
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5">
              {result.matches.map((match) => (
                <article
                  key={match.materialId}
                  className="sl-eco-card overflow-hidden rounded-[26px] border border-[#064E3B]/12 bg-white shadow-[0_12px_34px_rgba(6,78,59,0.06)] transition-all duration-200 hover:border-[#047857]/35 hover:shadow-[0_18px_44px_rgba(6,78,59,0.1)] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
                >
                  <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-12">
                    {/* Image & Identity */}
                    <div className="flex flex-col gap-4 sm:flex-row lg:col-span-5">
                      <div className="h-36 w-full shrink-0 overflow-hidden rounded-2xl bg-[#D1FAE5] sm:h-36 sm:w-36 dark:bg-[#123128]">
                        <ImageWithFallback
                          src={match.imageUrl || undefined}
                          alt={match.materialName}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <h3 className="font-heading text-lg font-bold leading-snug text-[#064E3B] dark:text-[#ECFDF5]">
                            {match.materialName}
                          </h3>
                          <p className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
                            Supplier: {match.supplierName}
                            {match.supplierOrg ? ` · ${match.supplierOrg}` : ''}
                          </p>
                        </div>

                        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                          <div>
                            <dt className="text-[#3F5951] dark:text-[#A7D3C5]">Jenis</dt>
                            <dd className="font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                              {match.materialType || 'Data belum tersedia'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#3F5951] dark:text-[#A7D3C5]">Warna</dt>
                            <dd className="font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                              {match.color || 'Data belum tersedia'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#3F5951] dark:text-[#A7D3C5]">Kondisi</dt>
                            <dd className="font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                              {match.condition || 'Data belum tersedia'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#3F5951] dark:text-[#A7D3C5]">Tersedia</dt>
                            <dd className="font-mono font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                              {match.availableQuantity} {match.unit}
                            </dd>
                          </div>
                        </dl>

                        {match.shortfallMeters !== null && match.shortfallMeters > 0 && (
                          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF6EA] px-2.5 py-1 text-[11px] font-semibold text-[#7A6329] dark:bg-[#232016] dark:text-[#E8DFC0]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Kurang {match.shortfallMeters} meter dari target
                          </div>
                        )}
                        {match.shortfallMeters === 0 && (
                          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#D1FAE5] px-2.5 py-1 text-[11px] font-semibold text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Stok mencukupi kebutuhan
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Score Breakdown */}
                    <div className="space-y-3 border-t border-[#064E3B]/10 pt-4 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5 dark:border-[#A7F3D0]/12">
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
                    <div className="flex flex-row items-center justify-between gap-4 border-t border-[#064E3B]/10 pt-4 lg:col-span-2 lg:flex-col lg:justify-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4 dark:border-[#A7F3D0]/12">
                      <ScoreRing
                        score={match.compatibilityScore}
                        tierColor={match.tier.color}
                        tierLabel={match.tier.label}
                      />
                      <button
                        type="button"
                        onClick={() => handleViewMaterial(match)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#047857] dark:bg-[#047857] dark:hover:bg-[#059669]"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        View Material
                      </button>
                    </div>
                  </div>

                  {/* Explanation Footer */}
                  <div className="border-t border-[#064E3B]/10 bg-[#F8FAF8] px-5 py-3 text-xs leading-relaxed text-[#3F5951] sm:px-6 dark:border-[#A7F3D0]/12 dark:bg-[#092019] dark:text-[#A7D3C5]">
                    <span className="font-semibold text-[#064E3B] dark:text-[#ECFDF5]">Penjelasan AI: </span>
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
