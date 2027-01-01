import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  GitCompareArrows,
  History,
  Info,
  Layers,
  Loader2,
  MapPin,
  PackagePlus,
  Recycle,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  decideAgentApprovalRequest,
  type ApiUser,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  checkPairwiseCompatibility,
  convertAnalysisToDraft,
  deleteSmartAnalysis,
  fetchSmartAnalyses,
  fetchSmartDashboard,
  matchSmartAnalysis,
  prepareSmartRequestApproval,
  runSmartMaterialAnalysis,
  saveSmartCorrection,
  type SmartDashboardResponse,
  type SmartMatchResponse,
  type SmartMaterialAnalysisData,
} from '../../lib/smartMaterialApi.ts';
import {
  formatDateTimeId,
  formatLocationLabel,
  formatRupiahDigits,
  getFriendlyAgentStepLabel,
  LOCATION_OPTIONS,
  MANDATORY_PRICE_ERROR,
  normalizeLocation,
  parseRupiahInput,
  toFriendlyErrorMessage,
  type SupportedLocation,
} from '../../shared/constants.ts';
import {
  CONTAMINATION_LEVEL_LABELS,
  DAMAGE_LEVEL_LABELS,
  getMaterialGroupDefinition,
  getSortingClassDefinition,
  MATERIAL_TAXONOMY_GROUPS,
  SORTING_CLASSES,
  type AnalysisMethod,
  type ContaminationLevel,
  type DamageLevel,
  type MaterialGroupKey,
  type SortingClassKey,
} from '../../shared/materialTaxonomy.ts';
import { BrandLogo } from '../BrandLogo.tsx';
import { SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';

interface MaterialIntelligenceViewProps {
  session: SessionConfig;
  user: ApiUser;
  onDataChanged: () => void;
  onOpenMaterials: () => void;
  onOpenAgent: (prompt?: string) => void;
  onNotify: (msg: string, tone: 'success' | 'error') => void;
}

type IntelligenceTab = 'analyze' | 'dashboard' | 'history';

const SAMPLE_PROMPTS = [
  'Saya punya 15 kilogram kain sisa jahitan, sebagian masih bagus dan sebagian sudah rusak.',
  'Ada 20 kg kardus bekas kering dan bersih di Surabaya, tidak sobek.',
  'Aku punya banyak botol plastik PET dan kardus, tolong pilahkan.',
  'Baterai bekas dan kaleng cat sisa rumah tangga, apakah aman dibagikan?',
];

export function MaterialIntelligenceView({
  session,
  user,
  onDataChanged,
  onOpenMaterials,
  onOpenAgent,
  onNotify,
}: MaterialIntelligenceViewProps) {
  const [tab, setTab] = useState<IntelligenceTab>('analyze');

  // Analyzer inputs
  const [method, setMethod] = useState<AnalysisMethod>('text');
  const [inputText, setInputText] = useState('');
  const [title, setTitle] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [manualGroup, setManualGroup] = useState<MaterialGroupKey>('TEKSTIL');
  const [manualSubcategory, setManualSubcategory] = useState('Katun');
  const [quantity, setQuantity] = useState<string>('');
  const [unit, setUnit] = useState('kg');
  const [condition, setCondition] = useState('');
  const [cleanliness, setCleanliness] = useState('');
  const [damageLevel, setDamageLevel] = useState<DamageLevel>('unknown');
  const [contaminationLevel, setContaminationLevel] = useState<ContaminationLevel>('unknown');
  const [sizeNote, setSizeNote] = useState('');
  const [location, setLocation] = useState<SupportedLocation>(
    user.regencyId || user.provinceId || normalizeLocation(user.location) || 'indonesia',
  );

  // Active result & operations
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<SmartMaterialAnalysisData | null>(null);
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchResult, setMatchResult] = useState<SmartMatchResponse | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftPriceInput, setDraftPriceInput] = useState('');
  const [pendingApproval, setPendingApproval] = useState<{
    actionId: string;
    title: string;
    summary: string;
  } | null>(null);
  const [approvalBusy, setApprovalBusy] = useState(false);

  // Correction modal/panel
  const [editOpen, setEditOpen] = useState(false);
  const [editGroup, setEditGroup] = useState<MaterialGroupKey>('UNKNOWN');
  const [editSubcategory, setEditSubcategory] = useState('');
  const [editSorting, setEditSorting] = useState<SortingClassKey>('NEEDS_VERIFICATION');
  const [editNote, setEditNote] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // Dashboard state
  const [dashboard, setDashboard] = useState<SmartDashboardResponse | null>(null);
  const [dashLoading, setDashLoading] = useState(false);

  // History & Compatibility state
  const [historyItems, setHistoryItems] = useState<SmartMaterialAnalysisData[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyClassFilter, setHistoryClassFilter] = useState('SEMUA');

  const [compA, setCompA] = useState({
    materialGroup: 'KERTAS' as MaterialGroupKey,
    subcategory: 'Kardus',
    condition: 'Kering & bersih',
    cleanliness: 'Bersih',
    contaminationLevel: 'none' as ContaminationLevel,
  });
  const [compB, setCompB] = useState({
    materialGroup: 'KERTAS' as MaterialGroupKey,
    subcategory: 'Kardus',
    condition: 'Basah & lembab',
    cleanliness: 'Lembab',
    contaminationLevel: 'medium' as ContaminationLevel,
  });
  const [compBusy, setCompBusy] = useState(false);
  const [compResult, setCompResult] = useState<{
    compatible: boolean;
    score: number;
    status: string;
    reasons: string[];
    warnings: string[];
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    try {
      const data = await fetchSmartDashboard(session);
      setDashboard(data);
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal memuat dashboard Material Intelligence.'), 'error');
    } finally {
      setDashLoading(false);
    }
  }, [session, onNotify]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await fetchSmartAnalyses(session, {
        search: historySearch.trim() || undefined,
        sortingClass: historyClassFilter !== 'SEMUA' ? historyClassFilter : undefined,
      });
      setHistoryItems(data.items);
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal memuat riwayat analisis.'), 'error');
    } finally {
      setHistoryLoading(false);
    }
  }, [session, historySearch, historyClassFilter, onNotify]);

  useEffect(() => {
    if (tab === 'dashboard') loadDashboard();
    if (tab === 'history') loadHistory();
  }, [tab, loadDashboard, loadHistory]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Pilih file gambar (JPG, PNG, atau WebP).', 'error');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      onNotify('Ukuran foto maksimal 3 MB agar analisis cepat.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const runAnalysis = async () => {
    setMatchResult(null);
    setPendingApproval(null);
    setEditOpen(false);
    setAnalyzeError(null);

    if (
      (method === 'image' && !imageDataUrl) ||
      ((method === 'text' || method === 'mixed') && !inputText.trim() && !imageDataUrl)
    ) {
      const msg =
        method === 'image'
          ? 'Unggah foto material terlebih dahulu.'
          : 'Tuliskan deskripsi material terlebih dahulu.';
      setAnalyzeError(msg);
      onNotify(msg, 'error');
      return;
    }

    setAnalyzing(true);
    try {
      const res = await runSmartMaterialAnalysis(session, {
        method,
        title: title.trim() || undefined,
        text: inputText.trim() || undefined,
        imageDataUrl: imageDataUrl || undefined,
        manualGroup: method === 'manual' ? manualGroup : undefined,
        manualSubcategory: method === 'manual' ? manualSubcategory : undefined,
        quantity: quantity ? Number(quantity) : undefined,
        unit,
        condition: condition.trim() || undefined,
        cleanliness: cleanliness.trim() || undefined,
        damageLevel,
        contaminationLevel,
        sizeNote: sizeNote.trim() || undefined,
        location,
        saveImmediately: true,
      });
      const merged: SmartMaterialAnalysisData = {
        ...res.analysis,
        id: res.saved?.id,
        createdAt: res.saved?.createdAt,
        trace: res.analysis.trace,
      };
      setActiveResult(merged);
      setEditGroup(merged.materialGroup);
      setEditSubcategory(merged.subcategory);
      setEditSorting(merged.sortingClass);
      onNotify('Analisis selesai dan tersimpan ke riwayatmu.', 'success');
      if (tab === 'dashboard') loadDashboard();
    } catch (err) {
      const msg = toFriendlyErrorMessage(err, 'Belum bisa menganalisis material saat ini.');
      setAnalyzeError(msg);
      onNotify(msg, 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAnalysis();
  };

  const handleRunMatch = async (target: SmartMaterialAnalysisData) => {
    if (!target.id) {
      onNotify('Simpan hasil analisis terlebih dahulu.', 'error');
      return;
    }
    setMatchBusy(true);
    setMatchResult(null);
    try {
      const res = await matchSmartAnalysis(session, target.id);
      setMatchResult(res);
      onNotify(
        `Ditemukan ${res.compatibleNeeds.length} kebutuhan & ${res.compatibleOffers.length} penawaran cocok.`,
        'success',
      );
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Belum bisa mencocokkan material saat ini.'), 'error');
    } finally {
      setMatchBusy(false);
    }
  };

  const handleConvertToDraft = async (target: SmartMaterialAnalysisData) => {
    if (!target.id) return;
    const parsedPrice = parseRupiahInput(draftPriceInput);
    if (parsedPrice === null) {
      onNotify(MANDATORY_PRICE_ERROR, 'error');
      return;
    }
    setDraftBusy(true);
    try {
      const res = await convertAnalysisToDraft(session, target.id, parsedPrice);
      setActiveResult((prev) =>
        prev && prev.id === target.id ? { ...prev, linkedDraftMaterialId: res.draft.id } : prev,
      );
      setDraftPriceInput('');
      onDataChanged();
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal menyimpan ke draft barang.'), 'error');
    } finally {
      setDraftBusy(false);
    }
  };

  const handlePrepareRequest = async (offer: { id: number; name: string; quantity: number }) => {
    try {
      const res = await prepareSmartRequestApproval(session, {
        materialId: offer.id,
        quantity: Math.min(offer.quantity, activeResult?.quantity || offer.quantity),
        message: `Halo, saya menemukan barang ini lewat Smart Material Matching untuk ${activeResult?.subcategory || offer.name}.`,
      });
      setPendingApproval({
        actionId: res.pendingConfirmation.actionId,
        title: res.pendingConfirmation.title,
        summary: res.pendingConfirmation.summary,
      });
      onNotify('Tinjau dan setujui permintaan sebelum dikirim ke pemilik.', 'success');
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal menyiapkan permintaan.'), 'error');
    }
  };

  const handleDecideApproval = async (confirmed: boolean) => {
    if (!pendingApproval) return;
    setApprovalBusy(true);
    try {
      const res = await decideAgentApprovalRequest(session, pendingApproval.actionId, {
        confirmed,
      });
      setPendingApproval(null);
      onDataChanged();
      onNotify(res.reply, confirmed ? 'success' : 'success');
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Belum bisa memproses persetujuan.'), 'error');
    } finally {
      setApprovalBusy(false);
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeResult?.id) return;
    setEditBusy(true);
    try {
      const res = await saveSmartCorrection(session, activeResult.id, {
        materialGroup: editGroup,
        subcategory: editSubcategory.trim() || getMaterialGroupDefinition(editGroup).subcategories[0],
        sortingClass: editSorting,
        note: editNote.trim(),
      });
      setActiveResult((prev) =>
        prev ? { ...prev, ...res.item, trace: prev.trace } : res.item,
      );
      setEditOpen(false);
      setEditNote('');
      onNotify('Koreksi tersimpan sebagai riwayat tervalidasi.', 'success');
      if (tab === 'history') loadHistory();
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal menyimpan koreksi.'), 'error');
    } finally {
      setEditBusy(false);
    }
  };

  const handleDeleteHistory = async (id: number) => {
    try {
      await deleteSmartAnalysis(session, id);
      setHistoryItems((prev) => prev.filter((i) => i.id !== id));
      if (activeResult?.id === id) setActiveResult(null);
      onNotify('Riwayat analisis dihapus.', 'success');
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal menghapus riwayat.'), 'error');
    }
  };

  const handleCheckCompatibility = async () => {
    setCompBusy(true);
    try {
      const res = await checkPairwiseCompatibility(session, compA, compB);
      setCompResult(res);
    } catch (err) {
      onNotify(toFriendlyErrorMessage(err, 'Gagal memeriksa kecocokan.'), 'error');
    } finally {
      setCompBusy(false);
    }
  };

  const activeGroupDef = activeResult
    ? getMaterialGroupDefinition(activeResult.materialGroup)
    : null;
  const activeSortDef = activeResult
    ? getSortingClassDefinition(activeResult.sortingClass)
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10 sl-page-enter">
      {/* Header Banner */}
      <div className="sl-bento-card flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#064E3B]/12 bg-white p-5 sm:p-6 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#064E3B] text-white shadow-[0_10px_28px_rgba(6,78,59,0.16)]">
            <Recycle className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#064E3B]/12 bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold tracking-wider text-[#064E3B] uppercase dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0]">
              <Sparkles className="h-3 w-3 text-[#047857] dark:text-[#6EE7B7]" />
              Smart Material Sorting &amp; Recycling AI
            </span>
            <h1 className="font-heading mt-1.5 text-xl font-bold tracking-tight text-[#172B25] sm:text-2xl dark:text-[#ECFDF5]">
              Kenali, Pilah &amp; Cocokkan Materialmu
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
              12 kelompok material universal, pengecekan keamanan khusus, dan pencocokan nyata di seluruh Indonesia.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onOpenAgent('Aku punya beberapa material bekas di rumah. Tolong bantu pilah dan carikan cara pemanfaatannya.')
          }
          className="inline-flex items-center gap-2 rounded-full border border-[#064E3B]/18 bg-[#ECFDF5] px-4 py-2.5 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184034]"
        >
          <Bot className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
          Tanya Agen AI
        </button>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'analyze' as const, label: 'Analisis Material', icon: Sparkles, bg: 'bg-[#064E3B] text-white dark:bg-[#047857]' },
          { key: 'dashboard' as const, label: 'Dashboard Intelijen', icon: BarChart3, bg: 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]' },
          { key: 'history' as const, label: 'Riwayat & Uji Kecocokan', icon: History, bg: 'bg-[#FAF8F2] text-[#064E3B] border border-[#064E3B]/20 dark:bg-[#122921] dark:text-[#ECFDF5] dark:border-[#A7F3D0]/20' },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                active ? t.bg : 'border border-[#064E3B]/12 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ANALYZE MATERIAL */}
      {tab === 'analyze' && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Form Input */}
          <form
            onSubmit={handleAnalyze}
            className="sl-bento-card space-y-4 rounded-3xl bg-white p-5 lg:col-span-5 dark:bg-[#0E2720]"
          >
            <div>
              <p className="mb-2 text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                Pilih Metode Analisis
              </p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'text' as const, label: 'Deskripsi Teks', icon: Edit3 },
                  { key: 'image' as const, label: 'Foto Barang', icon: Camera },
                  { key: 'mixed' as const, label: 'Campuran (Foto+Teks)', icon: Layers },
                  { key: 'manual' as const, label: 'Pilih Manual', icon: ClipboardCheck },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setMethod(m.key)}
                      className={`flex items-center gap-2 rounded-xl border border-[#064E3B]/14 px-3 py-2 text-xs font-semibold transition-all dark:border-[#A7F3D0]/15 ${
                        method === m.key
                          ? 'bg-[#064E3B] text-white shadow-sm dark:bg-[#047857]'
                          : 'bg-[#ECFDF5]/60 text-[#172B25] hover:bg-[#ECFDF5] dark:bg-[#123128] dark:text-[#EAF4F1] dark:hover:bg-[#173D32]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sample prompts */}
            {(method === 'text' || method === 'mixed') && (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                  Contoh cepat:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_PROMPTS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setInputText(sp)}
                      className="rounded-lg border border-[#064E3B]/15 bg-[#ECFDF5]/50 px-2.5 py-1 text-left text-[11px] font-medium text-[#172B25] hover:bg-[#FAF8F2] dark:border-[#A7F3D0]/15 dark:bg-[#123128] dark:text-[#EAF4F1] dark:hover:bg-[#173D32]"
                    >
                      {sp.slice(0, 38)}…
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Photo Upload */}
            {(method === 'image' || method === 'mixed') && (
              <div className="rounded-2xl border-2 border-dashed border-[#047857]/25 bg-[#ECFDF5]/40 p-3 dark:border-[#6EE7B7]/25 dark:bg-[#123128]/50">
                <label className="flex cursor-pointer flex-col items-center gap-2 text-center">
                  {imageDataUrl ? (
                    <img
                      src={imageDataUrl}
                      alt="Pratinjau foto material"
                      className="max-h-40 rounded-xl border border-[#064E3B]/15 object-cover"
                    />
                  ) : (
                    <>
                      <Upload className="h-6 w-6 text-[#064E3B] dark:text-[#6EE7B7]" />
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                        Unggah Foto Material (JPG/PNG/WebP, maks 3 MB)
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-[#FAF8F2] p-2 text-[11px] font-medium text-[#3F5951] dark:bg-[#123128] dark:text-[#B4CDC6]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Identifikasi foto hanya berupa perkiraan visual dan tidak dapat memastikan komposisi kimia atau jenis polimer secara pasti.
                </p>
              </div>
            )}

            {/* Text Description */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                Judul Singkat (Opsional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Kardus pindahan bersih"
                className="w-full rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              />
            </div>

            {method !== 'manual' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Deskripsi Material {method === 'text' ? '*' : '(Opsional)'}
                </label>
                <textarea
                  rows={3}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder='Contoh: "Saya punya 15 kilogram kain sisa jahitan, sebagian masih bagus dan sebagian sudah rusak."'
                  className="w-full rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                />
              </div>
            )}

            {/* Manual Category Selection */}
            {method === 'manual' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kelompok Material</label>
                  <select
                    value={manualGroup}
                    onChange={(e) => {
                      const nextKey = e.target.value as MaterialGroupKey;
                      setManualGroup(nextKey);
                      setManualSubcategory(getMaterialGroupDefinition(nextKey).subcategories[0] || '');
                    }}
                    className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {MATERIAL_TAXONOMY_GROUPS.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Subkategori</label>
                  <select
                    value={manualSubcategory}
                    onChange={(e) => setManualSubcategory(e.target.value)}
                    className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {getMaterialGroupDefinition(manualGroup).subcategories.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Quantity, Unit & Location */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25] dark:text-[#EAF4F1]">Jumlah</label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Auto"
                  className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25] dark:text-[#EAF4F1]">Satuan</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-2 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                >
                  {['kg', 'unit', 'pcs', 'buah', 'lembar', 'dus', 'karung', 'liter', 'botol'].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25] dark:text-[#EAF4F1]">Wilayah</label>
                <select
                  value={location}
                  onChange={(e) => setLocation(e.target.value as SupportedLocation)}
                  className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-2 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                >
                  <option value="indonesia">Seluruh Indonesia</option>
                  {LOCATION_OPTIONS.map((loc) => (
                    <option key={loc.value} value={loc.value}>
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Condition Details */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25] dark:text-[#EAF4F1]">Tingkat Kerusakan</label>
                <select
                  value={damageLevel}
                  onChange={(e) => setDamageLevel(e.target.value as DamageLevel)}
                  className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                >
                  {Object.entries(DAMAGE_LEVEL_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#172B25] dark:text-[#EAF4F1]">Kontaminasi</label>
                <select
                  value={contaminationLevel}
                  onChange={(e) => setContaminationLevel(e.target.value as ContaminationLevel)}
                  className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                >
                  {Object.entries(CONTAMINATION_LEVEL_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                placeholder="Catatan kondisi (opsional)"
                className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              />
              <input
                type="text"
                value={cleanliness}
                onChange={(e) => setCleanliness(e.target.value)}
                placeholder="Kebersihan (opsional)"
                className="sl-input-focus w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-bold text-[#172B25] outline-none dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              />
            </div>

            {analyzeError && (
              <div
                role="alert"
                className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#D12C4A]/25 bg-[#FDE8EC] px-3.5 py-2.5 text-xs font-bold text-[#A11D38] sm:flex-row sm:items-center dark:bg-[#3A1620] dark:text-[#FDA4AF]"
              >
                <span>{analyzeError}</span>
                <button
                  type="button"
                  onClick={() => void runAnalysis()}
                  disabled={analyzing}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#A11D38]/30 bg-white px-3 py-1 text-xs font-bold text-[#A11D38] transition-colors hover:bg-[#A11D38] hover:text-white disabled:opacity-60 dark:border-[#FDA4AF]/35 dark:bg-[#240D13] dark:text-[#FECDD3]"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={analyzing}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#047857] disabled:opacity-65"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menganalisis Material...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analisis Material
                </>
              )}
            </button>
          </form>

          {/* Results Column */}
          <div className="space-y-4 lg:col-span-7">
            {!activeResult && !analyzing && (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#064E3B]/12 bg-[#ECFDF5]/50 p-8 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                  <Recycle className="h-8 w-8" />
                </div>
                <h2 className="font-heading text-xl font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                  Siap Memilah Materialmu
                </h2>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                  Masukkan deskripsi barang, unggah foto, atau pilih kategori manual. SECOND LIFE AI akan membantu mengidentifikasi jenis, keamanan, kelas pemilahan, rekomendasi, dan kandidat kecocokan di sekitarmu.
                </p>
              </div>
            )}

            {analyzing && (
              <div className="sl-bento-card relative flex flex-col items-center gap-4 overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
                <div
                  aria-hidden="true"
                  className="sl-scan-line pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#047857] shadow-[0_0_12px_rgba(4,120,87,0.55)]"
                />
                <BrandLogo variant="mark" sizeClass="h-14 w-14" loadingSpin />
                <p className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                  Menganalisis informasi material...
                </p>
                <p className="max-w-sm text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                  Menyiapkan hasil analisis, pengecekan keamanan khusus, dan menyusun rekomendasi terbaik.
                </p>
                <div className="relative h-1.5 w-48 overflow-hidden rounded-full bg-[#D1FAE5] dark:bg-[#123128]">
                  <div className="sl-progress-runner absolute inset-y-0 left-0 w-2/5 rounded-full bg-[#047857]" />
                </div>
              </div>
            )}

            {activeResult && !analyzing && activeGroupDef && activeSortDef && (
              <div className="space-y-4 sl-morph-enter">
                {/* Main Classification Card */}
                <div className="sl-bento-card overflow-hidden rounded-3xl border border-[#064E3B]/12 bg-white dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[#064E3B]/12 px-5 py-3.5"
                    style={{ backgroundColor: activeSortDef.bg, color: activeSortDef.text }}
                  >
                    <div>
                      <p className="text-[11px] font-semibold tracking-wider uppercase opacity-90">
                        Hasil Pemilahan · Intelligent Analysis
                      </p>
                      <h2 className="font-heading text-xl font-bold leading-snug sm:text-2xl">
                        {activeSortDef.label}
                      </h2>
                    </div>
                    <span className="rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1 text-[11px] font-bold text-[#172B25]">
                      {activeResult.confidenceLevel}
                    </span>
                  </div>

                  <div className="space-y-4 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
                          {activeGroupDef.label} · {activeResult.subcategory}
                        </p>
                        <h3 className="font-heading text-2xl font-bold text-[#172B25] dark:text-[#ECFDF5]">
                          {activeResult.title}
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                            {formatLocationLabel(activeResult.location)}
                          </span>
                          <span>· {activeResult.quantity} {activeResult.unit}</span>
                          <span>· {activeResult.condition}</span>
                          <span>· {activeResult.cleanliness}</span>
                        </p>
                      </div>
                      {activeResult.userCorrected && (
                        <span className="rounded-md border border-[#064E3B]/18 bg-[#FAF8F2] px-2 py-0.5 text-[11px] font-bold">
                          Dikoreksi Pengguna
                        </span>
                      )}
                    </div>

                    <p className="rounded-xl border border-[#064E3B]/14 bg-[#ECFDF5]/60 p-3 text-xs font-medium leading-relaxed text-[#172B25] dark:bg-[#123128]">
                      <strong>Alasan klasifikasi:</strong> {activeResult.sortingReason}
                    </p>

                    {/* Safety Alert if Special Handling */}
                    {activeResult.specialHandlingFlag && activeResult.safetyWarnings.length > 0 && (
                      <div className="rounded-2xl border border-[#D12C4A]/22 bg-[#FDE8EC] p-4 dark:bg-[#3A1620]">
                        <div className="mb-2 flex items-center gap-2 text-[#A11D38] dark:text-[#FDA4AF]">
                          <ShieldAlert className="h-5 w-5 shrink-0" />
                          <p className="text-xs font-bold tracking-wide">
                            PERINGATAN PENANGANAN KHUSUS — DIBLOKIR DARI DISTRIBUSI NORMAL
                          </p>
                        </div>
                        <div className="space-y-2">
                          {activeResult.safetyWarnings.map((w) => (
                            <div key={w.label} className="rounded-xl border border-[#D12C4A]/30 bg-white/85 p-2.5 text-xs dark:bg-[#171216]">
                              <p className="font-bold text-[#A11D38] dark:text-[#FDA4AF]">{w.label}</p>
                              <p className="mt-0.5 font-medium text-[#172B25]">{w.warning}</p>
                              <p className="mt-1 font-semibold text-[#3F5951]">Saran aman: {w.guidance}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Uncertainty Notice */}
                    <p className="flex items-start gap-2 rounded-xl border border-[#064E3B]/14 bg-[#FAF8F2] p-3 text-[11px] font-medium text-[#172B25]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                      <span>{activeResult.uncertaintyNotes}</span>
                    </p>

                    {/* Mixed Components */}
                    {activeResult.detectedComponents.length > 1 && (
                      <div>
                        <p className="mb-2 text-xs font-bold text-[#172B25]">
                          Komponen Terdeteksi ({activeResult.detectedComponents.length}) — Harap Dipisahkan
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {activeResult.detectedComponents.map((c, idx) => (
                            <div
                              key={`${c.subcategory}-${idx}`}
                              className="rounded-xl border border-[#064E3B]/12 bg-white p-2.5 text-xs"
                            >
                              <p className="font-bold text-[#172B25]">
                                {c.subcategory}{' '}
                                <span className="text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                                  ({getMaterialGroupDefinition(c.materialGroup).label})
                                </span>
                              </p>
                              <p className="mt-0.5 text-[11px] font-medium text-[#3F5951]">
                                {c.note}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Reuse Potential Bars */}
                    <div className="rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3.5">
                      <p className="mb-2 text-xs font-bold text-[#172B25]">
                        Perkiraan Potensi Jalur Pemanfaatan
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {[
                          { label: 'Pakai Ulang (Reusable)', val: activeResult.reusePotential.reusable, color: 'bg-[#064E3B]' },
                          { label: 'Perbaikan (Repairable)', val: activeResult.reusePotential.repairable, color: 'bg-[#047857]' },
                          { label: 'Upcycling Kreatif', val: activeResult.reusePotential.upcyclable, color: 'bg-[#6EE7B7]' },
                          { label: 'Daur Ulang (Recyclable)', val: activeResult.reusePotential.recyclable, color: 'bg-[#D1FAE5]' },
                          ...(activeResult.reusePotential.organic > 0
                            ? [{ label: 'Pengolahan Organik', val: activeResult.reusePotential.organic, color: 'bg-[#10B981]' }]
                            : []),
                        ].map((bar) => (
                          <div key={bar.label}>
                            <div className="mb-0.5 flex justify-between text-[11px] font-semibold">
                              <span>{bar.label}</span>
                              <span className="font-mono tabular-nums">{bar.val}%</span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full border border-[#064E3B]/14 bg-white dark:bg-[#123128]">
                              <div className={`h-full ${bar.color}`} style={{ width: `${bar.val}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] font-medium text-[#3F5951]">
                        {activeResult.reusePotential.basis}
                      </p>
                    </div>

                    {/* Recommendations */}
                    <div>
                      <p className="mb-2 text-xs font-bold text-[#172B25]">
                        Rekomendasi Pemanfaatan &amp; Alasannya
                      </p>
                      <div className="space-y-2">
                        {activeResult.recommendations.map((rec, i) => (
                          <div
                            key={`${rec.title}-${i}`}
                            className="rounded-xl border border-[#064E3B]/12 bg-white p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-[#172B25]">{rec.title}</p>
                              <span className="rounded border border-[#064E3B]/14 bg-[#FAF8F2] px-2 py-0.5 text-[11px] font-semibold text-[#064E3B]">
                                {rec.channel}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-[#3F5951]">
                              {rec.description}
                            </p>
                            <p className="mt-1 text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                              Alasan: {rec.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div className="flex flex-wrap gap-2 border-t border-[#064E3B]/12 pt-3 dark:border-[#A7F3D0]/14">
                      <button
                        type="button"
                        disabled={matchBusy || activeResult.specialHandlingFlag || !activeResult.id}
                        onClick={() => handleRunMatch(activeResult)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50"
                      >
                        <Search className="h-3.5 w-3.5" />
                        {matchBusy ? 'Mencari kecocokan...' : 'Cari Pihak yang Membutuhkan'}
                      </button>

                      {!activeResult.linkedDraftMaterialId && !activeResult.specialHandlingFlag && (
                        <div className="relative flex items-center">
                          <span className="pointer-events-none absolute left-2.5 text-xs font-bold text-[#064E3B] dark:text-[#6EE7B7]">
                            Rp
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label="Harga Penawaran (Rupiah)"
                            value={draftPriceInput}
                            onChange={(e) => setDraftPriceInput(formatRupiahDigits(e.target.value))}
                            placeholder="Harga (Rupiah)"
                            className="min-h-[38px] w-40 rounded-xl border border-[#064E3B]/15 bg-white py-1.5 pr-2.5 pl-8 font-mono text-xs font-semibold text-[#172B25] tabular-nums outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={
                          draftBusy ||
                          activeResult.specialHandlingFlag ||
                          Boolean(activeResult.linkedDraftMaterialId) ||
                          !activeResult.id
                        }
                        onClick={() => handleConvertToDraft(activeResult)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-[#FAF8F2] px-3.5 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] disabled:opacity-50 dark:border-[#A7F3D0]/18 dark:bg-[#122921] dark:text-[#ECFDF5] dark:hover:bg-[#18382D]"
                      >
                        <PackagePlus className="h-3.5 w-3.5" />
                        {activeResult.linkedDraftMaterialId
                          ? 'Sudah Jadi Draft'
                          : draftBusy
                            ? 'Menyimpan...'
                            : 'Simpan ke Draft Barang'}
                      </button>

                      {activeResult.linkedDraftMaterialId && (
                        <button
                          type="button"
                          onClick={onOpenMaterials}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-[#ECFDF5] px-3.5 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]"
                        >
                          Buka Tambah Barang
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setEditOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Koreksi Hasil
                      </button>
                    </div>

                    {/* Inline Correction Form */}
                    {editOpen && activeResult.id && (
                      <form
                        onSubmit={handleSaveCorrection}
                        className="space-y-3 rounded-2xl border border-[#064E3B]/14 bg-[#FAF8F2] p-4 dark:border-[#A7F3D0]/16 dark:bg-[#122921]"
                      >
                        <p className="text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                          Koreksi Klasifikasi (Tersimpan sebagai Riwayat Tervalidasi)
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          <select
                            value={editGroup}
                            onChange={(e) => {
                              const k = e.target.value as MaterialGroupKey;
                              setEditGroup(k);
                              setEditSubcategory(getMaterialGroupDefinition(k).subcategories[0] || '');
                            }}
                            className="rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-2 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          >
                            {MATERIAL_TAXONOMY_GROUPS.map((g) => (
                              <option key={g.key} value={g.key}>
                                {g.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editSubcategory}
                            onChange={(e) => setEditSubcategory(e.target.value)}
                            placeholder="Subkategori"
                            className="rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-2 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          />
                          <select
                            value={editSorting}
                            onChange={(e) => setEditSorting(e.target.value as SortingClassKey)}
                            className="rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-2 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          >
                            {SORTING_CLASSES.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.shortLabel}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Catatan singkat alasan koreksi (opsional)"
                          className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={editBusy}
                            className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                          >
                            {editBusy ? 'Menyimpan...' : 'Simpan Koreksi'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditOpen(false)}
                            className="rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          >
                            Batal
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Real Backend Processing Trace */}
                    {activeResult.trace && activeResult.trace.length > 0 && (
                      <details className="rounded-xl border border-[#064E3B]/14 bg-white p-3 dark:border-[#A7F3D0]/16 dark:bg-[#092019]">
                        <summary className="cursor-pointer text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                          Lihat Tahapan Analisis ({activeResult.trace.length} langkah)
                        </summary>
                        <ol className="mt-2 space-y-1.5 text-[11px]">
                          {activeResult.trace.map((st) => (
                            <li
                              key={st.step}
                              className="flex items-start justify-between gap-2 rounded-lg bg-[#ECFDF5]/45 px-2.5 py-1.5 dark:bg-[#123128]/70"
                            >
                              <div>
                                <p className="font-bold text-[#172B25] dark:text-[#ECFDF5]">
                                  {st.step}. {st.label}
                                </p>
                                <p className="font-medium text-[#3F5951] dark:text-[#A7D3C5]">{st.detail}</p>
                              </div>
                              <span className="shrink-0 font-mono text-[11px] font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                                {st.durationMs}ms
                              </span>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </div>
                </div>

                {/* Matching Results */}
                {matchResult && (
                  <div className="sl-bento-card space-y-3 rounded-3xl border border-[#064E3B]/12 bg-white p-5">
                    <h3 className="font-heading text-lg font-bold text-[#064E3B]">
                      Hasil Pencocokan Nyata di Database
                    </h3>
                    <p className="rounded-xl bg-[#FAF8F2] px-3 py-2 text-[11px] font-semibold text-[#172B25]">
                      {matchResult.quantityMatch.notice}
                    </p>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-2xl border border-[#064E3B]/12 bg-[#ECFDF5]/45 p-3">
                        <p className="mb-2 text-xs font-bold text-[#064E3B]">
                          Kebutuhan Pengguna Cocok ({matchResult.compatibleNeeds.length})
                        </p>
                        {matchResult.compatibleNeeds.length === 0 ? (
                          <p className="text-xs font-medium text-[#3F5951]">
                            Belum ada kebutuhan terbuka yang cocok di {formatLocationLabel(activeResult.location)}.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {matchResult.compatibleNeeds.map((n) => (
                              <div key={n.id} className="rounded-xl border border-[#064E3B]/12 bg-white p-2.5 text-xs">
                                <p className="font-bold text-[#172B25]">{n.title}</p>
                                <p className="text-[11px] font-bold text-[#047857]">
                                  Butuh {n.quantity} {n.unit} · Skor {n.compatibility.score}%
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-[#064E3B]/12 bg-[#FAF8F2] p-3">
                        <p className="mb-2 text-xs font-bold text-[#064E3B]">
                          Penawaran Tersedia Cocok ({matchResult.compatibleOffers.length})
                        </p>
                        {matchResult.compatibleOffers.length === 0 ? (
                          <p className="text-xs font-medium text-[#3F5951]">
                            Belum ada penawaran aktif serupa dari pengguna lain.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {matchResult.compatibleOffers.map((o) => (
                              <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#064E3B]/12 bg-white p-2.5 text-xs">
                                <div>
                                  <p className="font-bold text-[#172B25]">{o.name}</p>
                                  <p className="text-[11px] font-bold text-[#047857]">
                                    {o.quantity} {o.unit} · Skor {o.compatibility.score}%
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handlePrepareRequest(o)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#064E3B] px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#047857]"
                                >
                                  <Send className="h-3 w-3" />
                                  Ajukan
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Pending HITL Approval */}
                {pendingApproval && (
                  <div className="sl-bento-card rounded-2xl border border-[#064E3B]/15 bg-[#FAF8F2] p-4">
                    <p className="text-xs font-bold text-[#064E3B]">
                      Konfirmasi Persetujuan (Human-in-the-Loop)
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#172B25]">
                      {pendingApproval.summary}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={approvalBusy}
                        onClick={() => handleDecideApproval(true)}
                        className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
                      >
                        {approvalBusy ? 'Memproses...' : 'Setujui & Kirim Permintaan'}
                      </button>
                      <button
                        type="button"
                        disabled={approvalBusy}
                        onClick={() => handleDecideApproval(false)}
                        className="rounded-xl border border-[#064E3B]/14 bg-white px-4 py-2 text-xs font-bold text-[#172B25]"
                      >
                        Batalkan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DASHBOARD INTELIJEN */}
      {tab === 'dashboard' && (
        <div className="space-y-5">
          {dashLoading || !dashboard ? (
            <div className="space-y-4">
              <div className="sl-bento-card rounded-3xl border border-[#064E3B]/12 bg-white p-6">
                <SecondLifeInlineLoader
                  variant="analyze"
                  compact
                  messageOverride="Memuat statistik nyata dari database..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="sl-shimmer h-24 rounded-2xl" />
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Total Dianalisis', val: dashboard.summary.totalAnalyzed, bg: 'bg-white text-[#172B25]' },
                  { label: 'Reusable', val: dashboard.summary.reusable, bg: 'bg-[#064E3B] text-white' },
                  { label: 'Repairable', val: dashboard.summary.repairable, bg: 'bg-[#D1FAE5] text-[#064E3B]' },
                  { label: 'Upcyclable', val: dashboard.summary.upcyclable, bg: 'bg-[#ECFDF5] text-[#064E3B]' },
                  { label: 'Recyclable', val: dashboard.summary.recyclable, bg: 'bg-[#FAF8F2] text-[#172B25]' },
                  { label: 'Organik', val: dashboard.summary.organicProcessing, bg: 'bg-[#DCEAD0] text-[#172B25]' },
                  { label: 'Perlu Verifikasi', val: dashboard.summary.needsVerification, bg: 'bg-[#FEF3C7] text-[#92400E]' },
                  { label: 'Penanganan Khusus', val: dashboard.summary.specialHandling, bg: 'bg-[#D12C4A] text-white' },
                ].map((kpi) => (
                  <div key={kpi.label} className={`sl-bento-card rounded-2xl border border-[#064E3B]/12 p-4 ${kpi.bg}`}>
                    <p className="text-[11px] font-bold opacity-85">{kpi.label}</p>
                    <p className="font-mono mt-1.5 text-2xl font-bold leading-none tabular-nums sm:text-3xl">{kpi.val}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* Category Distribution */}
                <div className="sl-bento-card rounded-3xl border border-[#064E3B]/12 bg-white p-5">
                  <h2 className="font-heading text-lg font-bold text-[#064E3B]">
                    Distribusi Kategori Material
                  </h2>
                  {dashboard.categoryDistribution.length === 0 ? (
                    <p className="mt-3 text-xs font-medium text-[#3F5951]">
                      Belum ada material yang dianalisis. Mulai di tab Analisis Material ya.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {dashboard.categoryDistribution.map((c) => {
                        const pct =
                          dashboard.summary.totalAnalyzed > 0
                            ? Math.round((c.count / dashboard.summary.totalAnalyzed) * 100)
                            : 0;
                        return (
                          <div key={c.key}>
                            <div className="mb-0.5 flex justify-between text-xs font-bold">
                              <span>{c.label}</span>
                              <span className="tabular-nums">{c.count} ({pct}%)</span>
                            </div>
                            <div className="h-3 overflow-hidden rounded-full border border-[#047857]/15 bg-[#ECFDF5]/60 dark:border-[#6EE7B7]/20 dark:bg-[#092019]">
                              <div
                                className="h-full"
                                style={{ width: `${Math.max(pct, 4)}%`, backgroundColor: c.colorBg }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Top Needed Materials */}
                <div className="sl-bento-card rounded-3xl bg-white p-5">
                  <h2 className="sl-h3 text-[#064E3B]">
                    Material Paling Banyak Dibutuhkan
                  </h2>
                  {dashboard.topNeededMaterials.length === 0 ? (
                    <p className="mt-3 text-xs font-medium text-[#3F5951]">
                      Belum ada permintaan kebutuhan terbuka di database.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {dashboard.topNeededMaterials.map((n) => (
                        <div
                          key={n.category}
                          className="flex items-center justify-between rounded-xl border border-[#064E3B]/12 bg-[#FAF8F2] px-3 py-2 text-xs font-semibold"
                        >
                          <span>{n.category}</span>
                          <span className="font-mono tabular-nums">
                            {n.count} permintaan · {Number(n.totalQuantity.toFixed(1))} total
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* Recent AI Recommendations */}
                <div className="sl-bento-card rounded-3xl bg-white p-5">
                  <h2 className="sl-h3 text-[#064E3B]">
                    Rekomendasi Terbaru
                  </h2>
                  {dashboard.recentRecommendations.length === 0 ? (
                    <p className="mt-3 text-xs font-medium text-[#3F5951]">
                      Rekomendasi akan tampil di sini setelah kamu menganalisis material.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {dashboard.recentRecommendations.map((r, i) => (
                        <div key={`${r.analysisId}-${i}`} className="rounded-xl border border-[#064E3B]/12 bg-white p-3 text-xs">
                          <p className="text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                            {r.materialTitle} · {r.sortingClass}
                          </p>
                          <p className="font-bold text-[#172B25]">{r.title}</p>
                          <p className="text-[11px] font-medium text-[#3F5951]">{r.description}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Sorting Activity */}
                <div className="sl-bento-card rounded-3xl bg-white p-5">
                  <h2 className="sl-h3 text-[#064E3B]">
                    Aktivitas Pemilahan Nyata
                  </h2>
                  {dashboard.recentActivity.length === 0 ? (
                    <p className="mt-3 text-xs font-medium text-[#3F5951]">
                      Belum ada aktivitas pemilahan tercatat.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {dashboard.recentActivity.slice(0, 7).map((act) => (
                        <div key={act.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5]/40 px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#172B25]">
                              {getFriendlyAgentStepLabel(act.toolName)}
                            </p>
                            <p className="text-[11px] font-medium text-[#3F5951]">
                              {formatDateTimeId(act.createdAt)}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-bold text-[#047857] tabular-nums dark:text-[#6EE7B7]">
                            {act.durationMs}ms
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: RIWAYAT & UJI KECOCOKAN */}
      {tab === 'history' && (
        <div className="space-y-5">
          {/* Pairwise Compatibility Checker */}
          <div className="sl-bento-card space-y-4 rounded-3xl bg-white p-5 dark:bg-[#0E2720]">
            <div className="flex items-center gap-2">
              <GitCompareArrows className="h-5 w-5 text-[#047857] dark:text-[#6EE7B7]" />
              <h2 className="sl-h3 text-[#064E3B] dark:text-[#ECFDF5]">
                Uji Kecocokan Dua Material (Compatibility Engine)
              </h2>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {[
                { label: 'Material A', state: compA, setState: setCompA, bg: 'bg-[#ECFDF5]/45 dark:bg-[#123128]/50' },
                { label: 'Material B', state: compB, setState: setCompB, bg: 'bg-[#FAF8F2] dark:bg-[#122921]' },
              ].map((side) => (
                <div key={side.label} className={`space-y-2 rounded-2xl border border-[#064E3B]/12 p-3.5 dark:border-[#A7F3D0]/14 ${side.bg}`}>
                  <p className="text-xs font-bold text-[#064E3B] dark:text-[#6EE7B7]">{side.label}</p>
                  <select
                    value={side.state.materialGroup}
                    onChange={(e) => {
                      const nextKey = e.target.value as MaterialGroupKey;
                      side.setState((prev) => ({
                        ...prev,
                        materialGroup: nextKey,
                        subcategory: getMaterialGroupDefinition(nextKey).subcategories[0] || '',
                      }));
                    }}
                    className="w-full rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {MATERIAL_TAXONOMY_GROUPS.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={side.state.subcategory}
                    onChange={(e) => side.setState((prev) => ({ ...prev, subcategory: e.target.value }))}
                    className="w-full rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {getMaterialGroupDefinition(side.state.materialGroup).subcategories.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={side.state.condition}
                      onChange={(e) => side.setState((prev) => ({ ...prev, condition: e.target.value }))}
                      placeholder="Kondisi"
                      className="rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    />
                    <select
                      value={side.state.contaminationLevel}
                      onChange={(e) =>
                        side.setState((prev) => ({
                          ...prev,
                          contaminationLevel: e.target.value as ContaminationLevel,
                        }))
                      }
                      className="rounded-lg border border-[#064E3B]/15 bg-white px-2 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    >
                      {Object.entries(CONTAMINATION_LEVEL_LABELS).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              disabled={compBusy}
              onClick={handleCheckCompatibility}
              className="inline-flex items-center gap-2 rounded-xl bg-[#064E3B] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
            >
              <GitCompareArrows className="h-4 w-4" />
              {compBusy ? 'Memeriksa...' : 'Cek Kompatibilitas'}
            </button>

            {compResult && (
              <div
                className={`rounded-2xl border border-[#064E3B]/14 p-4 text-xs dark:border-[#A7F3D0]/16 ${
                  compResult.compatible ? 'bg-[#ECFDF5] dark:bg-[#123128]' : 'bg-[#FDE8EC] dark:bg-[#3A1620]'
                }`}
              >
                <p className="flex items-center gap-1.5 font-bold text-[#172B25] dark:text-[#ECFDF5]">
                  {compResult.compatible ? (
                    <CheckCircle2 className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-[#D12C4A] dark:text-[#FDA4AF]" />
                  )}
                  {compResult.compatible ? 'Kompatibel' : 'Tidak Kompatibel — Harap Pisahkan'} (Skor: {compResult.score}%)
                </p>
                {compResult.reasons.map((r) => (
                  <p key={r} className="mt-1 font-medium text-[#172B25] dark:text-[#ECFDF5]">• {r}</p>
                ))}
                {compResult.warnings.map((w) => (
                  <p key={w} className="mt-1 font-semibold text-[#A11D38] dark:text-[#FDA4AF]">⚠ {w}</p>
                ))}
              </div>
            )}
          </div>

          {/* Saved History List */}
          <div className="sl-bento-card space-y-4 rounded-3xl bg-white p-5 dark:bg-[#0E2720]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="sl-h3 text-[#064E3B] dark:text-[#ECFDF5]">
                Riwayat Analisis Tersimpan
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari material..."
                  className="rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3 py-1.5 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                />
                <select
                  value={historyClassFilter}
                  onChange={(e) => setHistoryClassFilter(e.target.value)}
                  className="rounded-xl border border-[#064E3B]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                >
                  <option value="SEMUA">Semua Kelas</option>
                  {SORTING_CLASSES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {historyLoading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="sl-shimmer h-16 rounded-2xl" />
                ))}
              </div>
            ) : historyItems.length === 0 ? (
              <div className="rounded-2xl bg-[#ECFDF5]/40 p-6 text-center text-xs font-medium text-[#3F5951] dark:bg-[#092019] dark:text-[#A7D3C5]">
                Belum ada riwayat analisis yang cocok.
              </div>
            ) : (
              <div className="space-y-2.5">
                {historyItems.map((item) => {
                  const sDef = getSortingClassDefinition(item.sortingClass);
                  const gDef = getMaterialGroupDefinition(item.materialGroup);
                  return (
                    <div
                      key={item.id}
                      className="sl-eco-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-3.5 dark:bg-[#092019]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-md border border-[#064E3B]/14 px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: sDef.bg, color: sDef.text }}
                          >
                            {sDef.shortLabel}
                          </span>
                          <span className="text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                            {gDef.label} · {item.subcategory}
                          </span>
                          {item.userCorrected && (
                            <span className="rounded bg-[#FAF8F2] px-1.5 py-0.5 text-[11px] font-semibold dark:bg-[#122921] dark:text-[#ECFDF5]">
                              Dikoreksi
                            </span>
                          )}
                        </div>
                        <p className="font-heading mt-1 truncate text-base font-bold text-[#172B25] dark:text-[#ECFDF5]">
                          {item.title}
                        </p>
                        <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                          {item.quantity} {item.unit} · {formatLocationLabel(item.location)} · {formatDateTimeId(item.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveResult(item);
                            setEditGroup(item.materialGroup);
                            setEditSubcategory(item.subcategory);
                            setEditSorting(item.sortingClass);
                            setTab('analyze');
                          }}
                          className="rounded-xl border border-[#064E3B]/15 bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]"
                        >
                          Buka Detail
                        </button>
                        {item.id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteHistory(item.id!)}
                            aria-label="Hapus riwayat"
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#D12C4A]/20 bg-[#FDE8EC] text-[#A11D38] dark:bg-[#3A1620] dark:text-[#FDA4AF]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
