import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  cleanRegionName,
  INDONESIA_PROVINCES,
  type AdminRegionOption,
  type LocationHierarchyValue,
} from '../shared/locationUtils.ts';
import {
  FALLBACK_DISTRICTS,
  FALLBACK_REGENCIES,
  getFallbackDistricts,
  getFallbackRegencies,
  searchFallbackRegions,
} from '../shared/locationFallback.ts';
import { resolveApiUrl, reverseGeocodeLocation, type ReverseGeocodeResult } from '../lib/api.ts';

interface LocationPickerProps {
  value: Partial<LocationHierarchyValue>;
  onChange: (next: LocationHierarchyValue) => void;
  showVillage?: boolean;
  showDistrict?: boolean;
  allowAllIndonesia?: boolean;
  allowAllKalimantan?: boolean;
  allowAutocomplete?: boolean;
  allowGeolocation?: boolean;
  autoReverseGeocode?: boolean;
  onGeolocation?: (coords: { latitude: number; longitude: number; accuracyMeters?: number }) => void;
  onLocationConfirmed?: (loc: LocationHierarchyValue) => void;
  compact?: boolean;
  label?: string;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
}

interface SearchHit {
  id: string;
  name: string;
  level: 'province' | 'regency' | 'district' | 'village';
  provinceId: string;
  provinceName: string;
  regencyId?: string;
  regencyName?: string;
  districtId?: string;
  districtName?: string;
  fullLabel: string;
}

interface SelectItem {
  id: string;
  label: string;
  group?: string;
}

const ISLAND_GROUPS = [
  'Sumatera',
  'Jawa',
  'Bali & Nusa Tenggara',
  'Kalimantan',
  'Sulawesi',
  'Maluku & Papua',
] as const;

const LOCATION_FETCH_TIMEOUT_MS = 12_000;
const TRANSIENT_HTTP_STATUS = new Set([429, 502, 503, 504]);

const LOADING_TEXT = 'Memuat wilayah...';
const LOADING_REG_TEXT = 'Memuat kabupaten/kota...';
const LOADING_DIST_TEXT = 'Memuat kecamatan...';
const LOADING_VILL_TEXT = 'Memuat desa/kelurahan...';
const EMPTY_TEXT = 'Tidak ditemukan wilayah.';
const ERROR_TEXT = 'Gagal memuat data wilayah. Silakan coba kembali.';
const ERROR_EMPTY_SERVER =
  'Data wilayah di server kosong. Pastikan backend dan database wilayah sudah terdeploy.';
const ERROR_TIMEOUT =
  'Koneksi ke server wilayah melewati batas waktu (timeout). Silakan coba kembali.';
const ERROR_NETWORK_CORS =
  'Server wilayah tidak dapat dihubungi atau diblokir CORS. Periksa koneksi backend Production.';
const ERROR_NON_JSON =
  'Endpoint wilayah belum aktif di server (respons bukan JSON). Periksa deployment backend.';
const ERROR_BAD_PARAM =
  'Parameter kode wilayah tidak valid. Silakan pilih ulang wilayah induk.';
const DEFAULT_REGENCY_PLACEHOLDER = 'Pilih kabupaten/kota.';

type LocationErrorKind =
  | 'timeout'
  | 'network_or_cors'
  | 'bad_param'
  | 'db_unavailable'
  | 'non_json'
  | 'empty_data'
  | 'unknown';

class LocationFetchError extends Error {
  kind: LocationErrorKind;
  status?: number;
  retryable: boolean;

  constructor(message: string, kind: LocationErrorKind, retryable: boolean, status?: number) {
    super(message);
    this.name = 'LocationFetchError';
    this.kind = kind;
    this.retryable = retryable;
    this.status = status;
  }
}

function getLocationErrorMessage(err: unknown): string {
  if (err instanceof LocationFetchError) return err.message;
  if (err instanceof DOMException && err.name === 'AbortError') return ERROR_TIMEOUT;
  if (err instanceof TypeError) return ERROR_NETWORK_CORS;
  return ERROR_TEXT;
}

function waitMs(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchLocationJson<T>(url: string, parentSignal: AbortSignal): Promise<T> {
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    if (parentSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
    const timer = window.setTimeout(() => controller.abort(), LOCATION_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        if (res.status === 400 || res.status === 422) {
          throw new LocationFetchError(ERROR_BAD_PARAM, 'bad_param', false, res.status);
        }
        const isTransient = TRANSIENT_HTTP_STATUS.has(res.status);
        if (attempt < maxAttempts && isTransient) {
          await waitMs(500, parentSignal);
          continue;
        }
        const serverErr =
          res.status >= 500
            ? `Database atau server wilayah tidak tersedia (HTTP ${res.status}). Silakan coba beberapa saat lagi.`
            : `Gagal memuat data wilayah (HTTP ${res.status}). Silakan coba kembali.`;
        throw new LocationFetchError(serverErr, 'db_unavailable', isTransient, res.status);
      }
      if (!contentType.includes('application/json')) {
        throw new LocationFetchError(ERROR_NON_JSON, 'non_json', false, res.status);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastError = err;
      if (parentSignal.aborted) {
        throw err;
      }
      if (err instanceof LocationFetchError && !err.retryable) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await waitMs(500, parentSignal);
        continue;
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new LocationFetchError(ERROR_TEXT, 'unknown', false);
}

interface SearchableRegionSelectProps {
  ariaLabel: string;
  value: string;
  displayValue: string;
  placeholder: string;
  loadingText?: string;
  searchPlaceholder: string;
  emptyOptionLabel: string;
  items: SelectItem[];
  loading: boolean;
  error: string | null;
  emptyData: boolean;
  disabled: boolean;
  hasErrorStyle?: boolean;
  onSelect: (id: string) => void;
  onRetry?: () => void;
}

function SearchableRegionSelect({
  ariaLabel,
  value,
  displayValue,
  placeholder,
  loadingText = LOADING_TEXT,
  searchPlaceholder,
  emptyOptionLabel,
  items,
  loading,
  error,
  emptyData,
  disabled,
  hasErrorStyle = false,
  onSelect,
  onRetry,
}: SearchableRegionSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ top: 0, left: 0, width: 280, maxHeight: 280 });
  const [viewportBox, setViewportBox] = useState<{ height: number; offsetTop: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const prevOpenRef = useRef(false);
  const listboxId = useId();

  const updateFloatingPosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobileSheet(mobile);
    const vv = window.visualViewport;
    if (vv) {
      setViewportBox({ height: Math.round(vv.height), offsetTop: Math.round(vv.offsetTop) });
    } else {
      setViewportBox({ height: window.innerHeight, offsetTop: 0 });
    }
    if (mobile || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewH = vv ? vv.height : window.innerHeight;
    const viewW = window.innerWidth;
    const spaceBelow = viewH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxH = Math.max(180, Math.min(320, (openUp ? spaceAbove : spaceBelow) - 56));
    const width = Math.min(Math.max(rect.width, 240), viewW - 16);
    const left = Math.max(8, Math.min(rect.left, viewW - width - 8));
    const estimatedPanelH = Math.min(380, maxH + 62);
    const top = openUp
      ? Math.max(8, rect.top - estimatedPanelH - 6)
      : Math.min(viewH - 120, rect.bottom + 6);
    setPopoverStyle({ top, left, width, maxHeight: maxH });
  }, []);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.group ? item.group.toLowerCase().includes(q) : false),
    );
  }, [items, query]);

  // Flat list of selectable options including the empty/reset choice at index 0
  const flatOptions = useMemo(() => {
    const showEmptyOption = !query.trim() && emptyOptionLabel !== '';
    const head: Array<{ id: string; label: string; group?: string; isEmptyOption?: boolean }> =
      showEmptyOption ? [{ id: '', label: emptyOptionLabel, isEmptyOption: true }] : [];
    return [...head, ...filteredItems];
  }, [emptyOptionLabel, filteredItems, query]);

  // Group filtered items for visual island grouping (only when groups exist)
  const groupedSections = useMemo(() => {
    const hasGroups = filteredItems.some((item) => Boolean(item.group));
    if (!hasGroups) {
      return [{ group: '', items: filteredItems }];
    }
    const order: string[] = [];
    const map = new Map<string, SelectItem[]>();
    for (const item of filteredItems) {
      const g = item.group || 'Lainnya';
      if (!map.has(g)) {
        map.set(g, []);
        order.push(g);
      }
      map.get(g)!.push(item);
    }
    return order.map((g) => ({ group: g, items: map.get(g)! }));
  }, [filteredItems]);

  // Build lookup index from option id to flat index for keyboard highlight
  const flatIndexById = useMemo(() => {
    const map = new Map<string, number>();
    flatOptions.forEach((opt, idx) => map.set(opt.id, idx));
    return map;
  }, [flatOptions]);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setQuery('');
    const emptyOffset = emptyOptionLabel !== '' ? 1 : 0;
    const itemIdx = value ? items.findIndex((i) => i.id === value) : -1;
    setActiveIndex(itemIdx >= 0 ? itemIdx + emptyOffset : 0);
    updateFloatingPosition();
    const isTouchOrSmall =
      typeof window !== 'undefined' &&
      (window.innerWidth < 640 || window.matchMedia('(pointer: coarse)').matches);
    const raf = window.requestAnimationFrame(() => {
      updateFloatingPosition();
      // Do NOT auto-focus search on mobile/touch so virtual keyboard never covers the list
      if (!isTouchOrSmall) {
        searchInputRef.current?.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, value, items, emptyOptionLabel, updateFloatingPosition]);

  // Keep floating panel aligned on scroll / resize / mobile keyboard change
  useEffect(() => {
    if (!open) return;
    const onUpdate = () => updateFloatingPosition();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onUpdate);
    vv?.addEventListener('scroll', onUpdate);
    return () => {
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
      vv?.removeEventListener('resize', onUpdate);
      vv?.removeEventListener('scroll', onUpdate);
    };
  }, [open, updateFloatingPosition]);

  // Reset active index when search changes
  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
  }, [query, open]);

  // Close when disabled or clicking outside (checking BOTH trigger wrapper & portal panel)
  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDownGlobal = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDownGlobal, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDownGlobal, true);
    };
  }, [open]);

  // Keep active keyboard option scrolled into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-opt-index="${activeIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const commitSelection = (id: string) => {
    setOpen(false);
    setQuery('');
    onSelect(id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (flatOptions.length === 0 ? 0 : (prev + 1) % flatOptions.length));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatOptions.length === 0 ? 0 : (prev - 1 + flatOptions.length) % flatOptions.length,
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatOptions[activeIndex];
      if (target) {
        commitSelection(target.id);
      }
    }
  };

  const triggerText = loading
    ? loadingText
    : error && items.length === 0
      ? error
      : displayValue || (emptyData ? EMPTY_TEXT : placeholder);

  const isPlaceholder = !value || loading || (Boolean(error) && items.length === 0);
  const showEmptyOption = !query.trim() && emptyOptionLabel !== '';

  const optionPanelContent = (
    <>
      {isMobileSheet && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#064E3B]/10 px-4 py-3 dark:border-[#A7F3D0]/14">
          <p className="font-heading text-sm font-bold text-[#064E3B] dark:text-[#ECFDF5]">
            {ariaLabel}
          </p>
          <button
            type="button"
            aria-label={`Tutup ${ariaLabel}`}
            onClick={() => setOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Search Input */}
      <div className="relative shrink-0 border-b border-[#064E3B]/10 p-2.5 dark:border-[#A7F3D0]/12">
        <Search className="pointer-events-none absolute top-1/2 left-5 h-4 w-4 -translate-y-1/2 text-[#3F5951]/70 dark:text-[#B4CDC6]/70" />
        <input
          ref={searchInputRef}
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={searchPlaceholder}
          aria-label={`Cari dalam ${ariaLabel}`}
          className="min-h-[42px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] py-2 pr-9 pl-9 text-base font-medium text-[#172B25] placeholder:text-[#3F5951]/55 focus:border-[#064E3B] focus:bg-white focus:outline-none sm:min-h-[38px] sm:text-xs dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/55 dark:focus:bg-[#0B221B]"
        />
        {query && (
          <button
            type="button"
            aria-label="Hapus kata kunci"
            onClick={() => {
              setQuery('');
              searchInputRef.current?.focus();
            }}
            className="absolute top-1/2 right-4 -translate-y-1/2 rounded p-1.5 text-[#3F5951] hover:bg-[#ECFDF5] dark:text-[#B4CDC6] dark:hover:bg-[#194035]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Inline non-blocking error banner when showing local fallback data */}
      {error && items.length > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#D12C4A]/20 bg-[#FDE8EC]/80 px-3 py-2 text-[11px] font-semibold text-[#A11D38] dark:border-[#FDA4AF]/20 dark:bg-[#3A161F]/80 dark:text-[#FECDD3]">
          <span className="min-w-0 leading-snug">
            Gagal terhubung ke server — menampilkan data cadangan lokal.
          </span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-bold text-[#A11D38] dark:bg-[#1E0A10] dark:text-[#FECDD3]"
            >
              <RefreshCw className="h-3 w-3" />
              Coba Lagi
            </button>
          )}
        </div>
      )}

      <div
        ref={listRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        style={
          isMobileSheet
            ? { WebkitOverflowScrolling: 'touch' }
            : { maxHeight: `${popoverStyle.maxHeight}px` }
        }
        className={`touch-pan-y overflow-y-auto overscroll-contain p-2 ${
          isMobileSheet ? 'min-h-0 flex-1 pb-6' : ''
        }`}
      >
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 px-3 py-6 text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
            <Loader2 className="h-4 w-4 animate-spin text-[#047857]" />
            {loadingText}
          </div>
        ) : error && items.length === 0 ? (
          <div className="space-y-2.5 px-3 py-5 text-center">
            <p className="text-xs font-semibold text-[#A11D38] dark:text-[#FECDD3]">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#FDE8EC] px-3.5 py-1.5 text-xs font-bold text-[#A11D38] hover:bg-[#FBD5DC] dark:bg-[#3A161F] dark:text-[#FECDD3]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Lagi
              </button>
            )}
          </div>
        ) : (
          <>
            {showEmptyOption && (
              <button
                type="button"
                role="option"
                aria-selected={value === ''}
                data-opt-index={0}
                onMouseEnter={() => setActiveIndex(0)}
                onClick={() => commitSelection('')}
                className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors sm:min-h-[40px] sm:rounded-lg sm:px-2.5 sm:py-2 sm:text-xs ${
                  activeIndex === 0
                    ? 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#194035] dark:text-[#A7F3D0]'
                    : 'text-[#3F5951] hover:bg-[#F4F8F6] dark:text-[#B4CDC6] dark:hover:bg-[#123128]'
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{emptyOptionLabel}</span>
                {value === '' && (
                  <Check className="h-4 w-4 shrink-0 text-[#047857] sm:h-3.5 sm:w-3.5 dark:text-[#6EE7B7]" />
                )}
              </button>
            )}

            {filteredItems.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                {EMPTY_TEXT}
              </p>
            ) : (
              groupedSections.map((section) => (
                <div key={section.group || 'default'}>
                  {section.group && (
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#3F5951]/75 sm:px-2.5 dark:text-[#B4CDC6]/70">
                      {section.group}
                    </div>
                  )}
                  {section.items.map((item) => {
                    const optIdx = flatIndexById.get(item.id) ?? -1;
                    const isSelected = value === item.id;
                    const isActive = activeIndex === optIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-opt-index={optIdx}
                        onMouseEnter={() => optIdx >= 0 && setActiveIndex(optIdx)}
                        onClick={() => commitSelection(item.id)}
                        className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-bold transition-colors sm:min-h-[42px] sm:rounded-lg sm:px-2.5 sm:py-2 sm:text-xs ${
                          isActive
                            ? 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#194035] dark:text-[#A7F3D0]'
                            : isSelected
                              ? 'bg-[#F4FBF8] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]'
                              : 'text-[#172B25] hover:bg-[#F4F8F6] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {isSelected && (
                          <Check className="h-4 w-4 shrink-0 text-[#047857] sm:h-3.5 sm:w-3.5 dark:text-[#6EE7B7]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </>
        )}
      </div>
    </>
  );

  const portalNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          isMobileSheet ? (
            <div
              className="fixed inset-x-0 z-[220] flex flex-col justify-end bg-[#022C22]/55 backdrop-blur-[2px]"
              style={{
                top: `${viewportBox?.offsetTop ?? 0}px`,
                height: viewportBox ? `${viewportBox.height}px` : '100dvh',
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabel}
                className="flex max-h-[82%] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[#064E3B]/18 bg-white shadow-[0_-12px_40px_rgba(2,44,34,0.3)] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720]"
              >
                {optionPanelContent}
              </div>
            </div>
          ) : (
            <div
              ref={panelRef}
              style={{
                position: 'fixed',
                top: `${popoverStyle.top}px`,
                left: `${popoverStyle.left}px`,
                width: `${popoverStyle.width}px`,
              }}
              className="z-[220] flex flex-col overflow-hidden rounded-xl border border-[#064E3B]/16 bg-white shadow-[0_14px_34px_rgba(2,44,34,0.22)] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720]"
            >
              {optionPanelContent}
            </div>
          ),
          document.body,
        )
      : null;

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-left text-base font-semibold transition-colors focus:border-[#064E3B] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAF8] disabled:opacity-75 sm:text-sm dark:bg-[#123128] dark:disabled:bg-[#0E2720] ${
          hasErrorStyle
            ? 'border-[#D12C4A]/50 dark:border-[#FDA4AF]/45'
            : open
              ? 'border-[#064E3B] dark:border-[#6EE7B7]'
              : 'border-[#064E3B]/16 dark:border-[#A7F3D0]/18'
        } ${
          isPlaceholder
            ? 'text-[#3F5951]/75 dark:text-[#B4CDC6]/75'
            : 'text-[#172B25] dark:text-[#EAF4F1]'
        }`}
      >
        <span className="min-w-0 flex-1 truncate">{triggerText}</span>
        {loading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#047857] dark:text-[#6EE7B7]" />
        ) : (
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#3F5951] transition-transform dark:text-[#B4CDC6] ${
              open ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>
      {portalNode}
    </div>
  );
}

export function LocationPicker({
  value,
  onChange,
  showVillage = true,
  showDistrict = true,
  allowAllIndonesia,
  allowAllKalimantan = false,
  allowAutocomplete = true,
  allowGeolocation = false,
  autoReverseGeocode = true,
  onGeolocation,
  onLocationConfirmed,
  compact = false,
  label = 'Wilayah Indonesia',
  helperText,
  required = false,
  disabled = false,
}: LocationPickerProps) {
  const allowAllRegions = allowAllIndonesia ?? allowAllKalimantan;
  const provinceId = (value.provinceId || '').trim();
  const regencyId = (value.regencyId || '').trim();
  const districtId = (value.districtId || '').trim();
  const villageId = (value.villageId || '').trim();

  const [provinces, setProvinces] = useState<AdminRegionOption[]>(
    INDONESIA_PROVINCES.map((p) => ({
      id: p.id,
      name: p.name,
      capital: p.capital,
      latitude: p.latitude,
      longitude: p.longitude,
    })),
  );
  const [regencies, setRegencies] = useState<AdminRegionOption[]>([]);
  const [districts, setDistricts] = useState<AdminRegionOption[]>([]);
  const [villages, setVillages] = useState<AdminRegionOption[]>([]);

  const [loadingProv, setLoadingProv] = useState(false);
  const [loadingReg, setLoadingReg] = useState(false);
  const [loadingDist, setLoadingDist] = useState(false);
  const [loadingVill, setLoadingVill] = useState(false);
  const [regLoadedFor, setRegLoadedFor] = useState('');
  const [distLoadedFor, setDistLoadedFor] = useState('');
  const [villLoadedFor, setVillLoadedFor] = useState('');

  const [provError, setProvError] = useState<string | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [distError, setDistError] = useState<string | null>(null);
  const [villError, setVillError] = useState<string | null>(null);

  const [provRetrySeq, setProvRetrySeq] = useState(0);
  const [regRetrySeq, setRegRetrySeq] = useState(0);
  const [distRetrySeq, setDistRetrySeq] = useState(0);
  const [villRetrySeq, setVillRetrySeq] = useState(0);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchActiveIndex, setSearchActiveIndex] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchEmpty, setSearchEmpty] = useState(false);
  const [searchRetrySeq, setSearchRetrySeq] = useState(0);
  const [searchPopoverStyle, setSearchPopoverStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ top: 0, left: 0, width: 280, maxHeight: 240 });
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoStepLabel, setGeoStepLabel] = useState('');
  const [detectedRegion, setDetectedRegion] = useState<ReverseGeocodeResult | null>(null);
  const [detectedCoords, setDetectedCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  } | null>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchListRef = useRef<HTMLDivElement>(null);

  // Load live provinces from PostgreSQL (or server official dataset fallback)
  useEffect(() => {
    const controller = new AbortController();
    setLoadingProv(true);
    setProvError(null);
    fetchLocationJson<{ provinces?: AdminRegionOption[] }>(
      resolveApiUrl('/api/locations/provinces'),
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (Array.isArray(data?.provinces) && data.provinces.length > 0) {
          setProvinces(
            data.provinces.map((p) => ({
              ...p,
              id: String(p.id).trim(),
              name: cleanRegionName(p.name),
            })),
          );
          setProvError(null);
        } else {
          setProvError(ERROR_EMPTY_SERVER);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setProvError(getLocationErrorMessage(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingProv(false);
      });
    return () => {
      controller.abort();
    };
  }, [provRetrySeq]);

  // Load regencies whenever province changes (falls back to local official data on API failure)
  useEffect(() => {
    if (!provinceId) {
      setRegencies([]);
      setRegLoadedFor('');
      setRegError(null);
      setLoadingReg(false);
      return;
    }
    const fallbackRegs = getFallbackRegencies(provinceId);
    const controller = new AbortController();
    setRegencies(fallbackRegs);
    setRegLoadedFor('');
    setRegError(null);
    setLoadingReg(true);
    fetchLocationJson<{ regencies?: AdminRegionOption[] }>(
      resolveApiUrl(`/api/locations/regencies?provinceId=${encodeURIComponent(provinceId)}`),
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          const list = Array.isArray(data?.regencies)
            ? data.regencies.map((r) => ({
                ...r,
                id: String(r.id).trim(),
                provinceId: r.provinceId ? String(r.provinceId).trim() : provinceId,
                name: cleanRegionName(r.name),
              }))
            : [];
          if (list.length === 0) {
            setRegencies(fallbackRegs);
            setRegLoadedFor(fallbackRegs.length > 0 ? provinceId : '');
            setRegError(
              fallbackRegs.length > 0
                ? `${ERROR_EMPTY_SERVER} Menampilkan data cadangan lokal.`
                : ERROR_EMPTY_SERVER,
            );
          } else {
            setRegencies(list);
            setRegLoadedFor(provinceId);
            setRegError(null);
          }
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          const msg = getLocationErrorMessage(err);
          setRegencies(fallbackRegs);
          setRegLoadedFor(fallbackRegs.length > 0 ? provinceId : '');
          setRegError(
            fallbackRegs.length > 0 ? `${msg} Menampilkan data cadangan lokal.` : msg,
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingReg(false);
      });
    return () => {
      controller.abort();
    };
  }, [provinceId, regRetrySeq]);

  // Load districts whenever regency changes (falls back to local official data on API failure)
  useEffect(() => {
    if (!showDistrict || !regencyId) {
      setDistricts([]);
      setDistLoadedFor('');
      setDistError(null);
      setLoadingDist(false);
      return;
    }
    const fallbackDists = getFallbackDistricts(regencyId);
    const controller = new AbortController();
    setDistricts(fallbackDists);
    setDistLoadedFor('');
    setDistError(null);
    setLoadingDist(true);
    fetchLocationJson<{ districts?: AdminRegionOption[] }>(
      resolveApiUrl(`/api/locations/districts?regencyId=${encodeURIComponent(regencyId)}`),
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          const list = Array.isArray(data?.districts)
            ? data.districts.map((d) => ({
                ...d,
                id: String(d.id).trim(),
                regencyId: d.regencyId ? String(d.regencyId).trim() : regencyId,
                name: cleanRegionName(d.name),
              }))
            : [];
          if (list.length === 0) {
            setDistricts(fallbackDists);
            setDistLoadedFor(fallbackDists.length > 0 ? regencyId : '');
            setDistError(
              fallbackDists.length > 0
                ? `${ERROR_EMPTY_SERVER} Menampilkan data cadangan lokal.`
                : ERROR_EMPTY_SERVER,
            );
          } else {
            setDistricts(list);
            setDistLoadedFor(regencyId);
            setDistError(null);
          }
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          const msg = getLocationErrorMessage(err);
          setDistricts(fallbackDists);
          setDistLoadedFor(fallbackDists.length > 0 ? regencyId : '');
          setDistError(
            fallbackDists.length > 0 ? `${msg} Menampilkan data cadangan lokal.` : msg,
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDist(false);
      });
    return () => {
      controller.abort();
    };
  }, [showDistrict, regencyId, distRetrySeq]);

  // Load villages whenever district changes (clears stale child lists immediately)
  useEffect(() => {
    if (!showVillage || !districtId) {
      setVillages([]);
      setVillLoadedFor('');
      setVillError(null);
      setLoadingVill(false);
      return;
    }
    const controller = new AbortController();
    setVillages([]);
    setVillLoadedFor('');
    setVillError(null);
    setLoadingVill(true);
    fetchLocationJson<{ villages?: AdminRegionOption[] }>(
      resolveApiUrl(`/api/locations/villages?districtId=${encodeURIComponent(districtId)}`),
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          const list = Array.isArray(data?.villages)
            ? data.villages.map((v) => ({
                ...v,
                id: String(v.id).trim(),
                districtId: v.districtId ? String(v.districtId).trim() : districtId,
                name: cleanRegionName(v.name),
              }))
            : [];
          if (list.length === 0) {
            setVillages([]);
            setVillLoadedFor('');
            setVillError(ERROR_EMPTY_SERVER);
          } else {
            setVillages(list);
            setVillLoadedFor(districtId);
            setVillError(null);
          }
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setVillages([]);
          setVillLoadedFor('');
          setVillError(getLocationErrorMessage(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingVill(false);
      });
    return () => {
      controller.abort();
    };
  }, [showVillage, districtId, villRetrySeq]);

  const provinceItems = useMemo<SelectItem[]>(() => {
    const islandLookup = new Map<string, string>(
      INDONESIA_PROVINCES.map((p) => [p.id, p.islandGroup]),
    );
    const groups: readonly string[] = [...ISLAND_GROUPS, 'Lainnya'];
    const result: SelectItem[] = [];
    for (const grp of groups) {
      for (const p of provinces) {
        if ((islandLookup.get(p.id) || 'Lainnya') === grp) {
          result.push({ id: p.id, label: cleanRegionName(p.name), group: grp });
        }
      }
    }
    return result;
  }, [provinces]);

  const regencyItems = useMemo<SelectItem[]>(
    () => regencies.map((r) => ({ id: r.id, label: cleanRegionName(r.name) })),
    [regencies],
  );
  const districtItems = useMemo<SelectItem[]>(
    () => districts.map((d) => ({ id: d.id, label: cleanRegionName(d.name) })),
    [districts],
  );
  const villageItems = useMemo<SelectItem[]>(
    () => villages.map((v) => ({ id: v.id, label: cleanRegionName(v.name) })),
    [villages],
  );

  const resolveProvinceName = (id: string) =>
    provinces.find((p) => p.id === id)?.name ||
    INDONESIA_PROVINCES.find((p) => p.id === id)?.name ||
    (value.provinceId === id ? value.provinceName || '' : '');
  const resolveRegencyName = (id: string) =>
    regencies.find((r) => r.id === id)?.name ||
    FALLBACK_REGENCIES.find((r) => r.id === id)?.name ||
    (value.regencyId === id ? value.regencyName || '' : '');
  const resolveDistrictName = (id: string) =>
    districts.find((d) => d.id === id)?.name ||
    FALLBACK_DISTRICTS.find((d) => d.id === id)?.name ||
    (value.districtId === id ? value.districtName || '' : '');
  const resolveVillageName = (id: string) =>
    villages.find((v) => v.id === id)?.name || (value.villageId === id ? value.villageName || '' : '');

  // Debounced autocomplete search across all 4 levels of Indonesia (with local fallback on failure)
  useEffect(() => {
    if (!allowAutocomplete) return;
    const q = searchTerm.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchError(null);
      setSearchEmpty(false);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      setSearchError(null);
      setSearchEmpty(false);
      fetchLocationJson<{ results?: SearchHit[] }>(
        resolveApiUrl(`/api/locations/search?q=${encodeURIComponent(q)}&limit=12`),
        controller.signal,
      )
        .then((data) => {
          if (!controller.signal.aborted) {
            const hits = Array.isArray(data?.results) ? data.results : [];
            if (hits.length === 0 && provError) {
              const fb = searchFallbackRegions(q, 12);
              setSearchResults(fb);
              setSearchEmpty(fb.length === 0);
              setSearchError(`${ERROR_EMPTY_SERVER}${fb.length > 0 ? ' Menampilkan data cadangan lokal.' : ''}`);
              setSearchOpen(fb.length > 0);
            } else {
              setSearchResults(hits);
              setSearchEmpty(hits.length === 0);
              setSearchActiveIndex(0);
              setSearchOpen(true);
            }
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            const fb = searchFallbackRegions(q, 12);
            const msg = getLocationErrorMessage(err);
            setSearchResults(fb);
            setSearchEmpty(false);
            setSearchActiveIndex(0);
            setSearchOpen(fb.length > 0);
            setSearchError(fb.length > 0 ? `${msg} Menampilkan data cadangan lokal.` : msg);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchTerm, allowAutocomplete, provError, searchRetrySeq]);

  // Keep portaled autocomplete dropdown aligned and inside visualViewport (above mobile keyboard)
  useEffect(() => {
    if (!searchOpen) return;
    const updatePosition = () => {
      const anchor = searchWrapRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vv = window.visualViewport;
      const vpTop = vv ? vv.offsetTop : 0;
      const vpLeft = vv ? vv.offsetLeft : 0;
      const vpWidth = vv ? vv.width : window.innerWidth;
      const vpHeight = vv ? vv.height : window.innerHeight;
      const gap = 6;
      const margin = 10;
      const spaceBelow = vpTop + vpHeight - rect.bottom - margin - gap;
      const spaceAbove = rect.top - vpTop - margin - gap;
      const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
      const avail = Math.max(120, Math.min(260, openUpward ? spaceAbove : spaceBelow));
      const width = Math.min(Math.max(rect.width, 220), vpWidth - margin * 2);
      const left = Math.max(vpLeft + margin, Math.min(rect.left, vpLeft + vpWidth - width - margin));
      const top = openUpward
        ? Math.max(vpTop + margin, rect.top - gap - avail)
        : Math.min(rect.bottom + gap, vpTop + vpHeight - margin - avail);
      setSearchPopoverStyle({ top, left, width, maxHeight: avail });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
    };
  }, [searchOpen, searchResults.length, searching, searchEmpty]);

  // Close autocomplete dropdown on outside pointerdown or Escape
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        searchWrapRef.current &&
        !searchWrapRef.current.contains(target) &&
        (!searchListRef.current || !searchListRef.current.contains(target))
      ) {
        setSearchOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [searchOpen]);

  // Scroll active autocomplete option into view
  useEffect(() => {
    if (!searchOpen || !searchListRef.current) return;
    const el = searchListRef.current.querySelector<HTMLElement>(
      `[data-hit-index="${searchActiveIndex}"]`,
    );
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [searchActiveIndex, searchOpen]);

  const handleSelectHit = (hit: SearchHit) => {
    setSearchOpen(false);
    setSearchError(null);
    setSearchEmpty(false);
    setSearchTerm(hit.fullLabel);
    onChange({
      provinceId: String(hit.provinceId).trim(),
      provinceName: cleanRegionName(hit.provinceName),
      regencyId: String(hit.regencyId || (hit.level === 'regency' ? hit.id : '')).trim(),
      regencyName: cleanRegionName(hit.regencyName || (hit.level === 'regency' ? hit.name : '')),
      districtId: String(hit.districtId || (hit.level === 'district' ? hit.id : '')).trim(),
      districtName: cleanRegionName(hit.districtName || (hit.level === 'district' ? hit.name : '')),
      villageId: hit.level === 'village' ? String(hit.id).trim() : '',
      villageName: hit.level === 'village' ? cleanRegionName(hit.name) : '',
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searchOpen || searchResults.length === 0) {
      if (e.key === 'ArrowDown' && searchResults.length > 0) {
        e.preventDefault();
        setSearchOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSearchActiveIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSearchActiveIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = searchResults[searchActiveIndex];
      if (target) handleSelectHit(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSearchOpen(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Browser ini belum mendukung deteksi lokasi. Kamu tetap bisa memilih wilayah manual.');
      return;
    }
    setGeoBusy(true);
    setGeoError(null);
    setDetectedRegion(null);
    setDetectedCoords(null);
    setGeoStepLabel('Meminta izin lokasi...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
        };
        if (!autoReverseGeocode) {
          setGeoBusy(false);
          setGeoStepLabel('');
          onGeolocation?.(coords);
          return;
        }
        try {
          setGeoStepLabel('Mengenali wilayah...');
          const resolved = await reverseGeocodeLocation(coords.latitude, coords.longitude);
          setDetectedRegion(resolved);
          setDetectedCoords(coords);
          setGeoError(null);
        } catch (err) {
          setGeoError(
            `${err instanceof Error ? err.message : 'Gagal mengenali wilayah dari lokasi perangkat.'} Kamu tetap bisa memilih wilayah manual.`,
          );
        } finally {
          setGeoBusy(false);
          setGeoStepLabel('');
        }
      },
      (err) => {
        setGeoBusy(false);
        setGeoStepLabel('');
        if (err.code === 1) {
          setGeoError('Izin lokasi ditolak. Aktifkan izin lokasi di browser atau pilih wilayah manual di bawah.');
        } else if (err.code === 2) {
          setGeoError('GPS atau sinyal lokasi sedang mati/tidak tersedia. Kamu tetap bisa memilih wilayah manual.');
        } else if (err.code === 3) {
          setGeoError('Pencarian lokasi melewati batas waktu. Coba lagi atau pilih wilayah manual.');
        } else {
          setGeoError('Lokasi tidak dapat dideteksi saat ini. Kamu tetap bisa memilih wilayah manual.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleConfirmDetectedLocation = () => {
    if (!detectedRegion) return;
    const nextValue: LocationHierarchyValue = {
      provinceId: detectedRegion.provinceId,
      provinceName: cleanRegionName(detectedRegion.provinceName),
      regencyId: detectedRegion.regencyId,
      regencyName: cleanRegionName(detectedRegion.regencyName),
      districtId: detectedRegion.districtId || '',
      districtName: detectedRegion.districtName ? cleanRegionName(detectedRegion.districtName) : '',
      villageId: '',
      villageName: '',
    };
    setSearchTerm('');
    setSearchOpen(false);
    setDetectedRegion(null);
    setGeoError(null);
    onChange(nextValue);
    onLocationConfirmed?.(nextValue);
    if (detectedCoords) {
      onGeolocation?.(detectedCoords);
      setDetectedCoords(null);
    }
  };

  const handleCancelDetectedLocation = () => {
    setDetectedRegion(null);
    setDetectedCoords(null);
  };

  const levelBadge = (level: SearchHit['level']) => {
    if (level === 'province') return 'Provinsi';
    if (level === 'regency') return 'Kab/Kota';
    if (level === 'district') return 'Kecamatan';
    return 'Desa/Kel';
  };

  const regIsEmpty = Boolean(
    provinceId && !loadingReg && !regError && regLoadedFor === provinceId && regencies.length === 0,
  );
  const distIsEmpty = Boolean(
    regencyId && !loadingDist && !distError && distLoadedFor === regencyId && districts.length === 0,
  );
  const villIsEmpty = Boolean(
    districtId && !loadingVill && !villError && villLoadedFor === districtId && villages.length === 0,
  );

  const renderFieldError = (message: string | null, onRetry: () => void, labelId: string) =>
    message ? (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D12C4A]/30 bg-[#FDE8EC] px-2.5 py-1.5 text-[11px] font-bold text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A161F] dark:text-[#FECDD3]">
        <span className="min-w-0 leading-snug">{message}</span>
        <button
          type="button"
          onClick={onRetry}
          aria-label={`Muat ulang ${labelId}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-bold text-[#A11D38] shadow-sm transition-colors hover:bg-[#FFF5F7] dark:bg-[#1E0A10] dark:text-[#FECDD3]"
        >
          <RefreshCw className="h-3 w-3" />
          Coba Lagi
        </button>
      </div>
    ) : null;

  return (
    <div className="space-y-3">
      {(label || allowGeolocation) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {label && (
            <label className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#064E3B] dark:text-[#6EE7B7]">
              <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
              {label}
              {required && <span className="text-[#D12C4A]">*</span>}
            </label>
          )}
          {allowGeolocation && (
            <button
              type="button"
              disabled={geoBusy || disabled}
              onClick={handleUseMyLocation}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#064E3B]/16 bg-[#D1FAE5] px-2.5 py-1 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] disabled:opacity-60 dark:border-[#A7F3D0]/20 dark:bg-[#123128] dark:text-[#A7F3D0]"
            >
              {geoBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              {geoBusy ? geoStepLabel || 'Mendeteksi...' : 'Gunakan Lokasi Saya'}
            </button>
          )}
        </div>
      )}

      {detectedRegion && (
        <div
          role="region"
          aria-label="Konfirmasi lokasi terdeteksi"
          className="space-y-2.5 rounded-xl border border-[#047857]/35 bg-[#ECFDF5] p-3 text-xs dark:border-[#6EE7B7]/35 dark:bg-[#123128]"
        >
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-bold text-[#064E3B] dark:text-[#A7F3D0]">
                Konfirmasi lokasi yang terdeteksi
              </p>
              <dl className="grid grid-cols-1 gap-1 text-[11px] sm:grid-cols-3">
                <div>
                  <dt className="text-[#3F5951] dark:text-[#9BBDB3]">Provinsi</dt>
                  <dd className="font-bold text-[#172B25] dark:text-[#EAF4F1]">
                    {cleanRegionName(detectedRegion.provinceName)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#3F5951] dark:text-[#9BBDB3]">Kabupaten / Kota</dt>
                  <dd className="font-bold text-[#172B25] dark:text-[#EAF4F1]">
                    {cleanRegionName(detectedRegion.regencyName)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#3F5951] dark:text-[#9BBDB3]">Kecamatan</dt>
                  <dd className="font-bold text-[#172B25] dark:text-[#EAF4F1]">
                    {detectedRegion.districtName
                      ? cleanRegionName(detectedRegion.districtName)
                      : 'Pilih manual bila perlu'}
                  </dd>
                </div>
              </dl>
              <p className="text-[11px] text-[#3F5951] dark:text-[#B4CDC6]">
                {detectedRegion.matchSource === 'nearest_centroid'
                  ? 'Perkiraan dari pusat kota/kabupaten terdekat. Koordinat & alamat persis tidak ditampilkan ke publik.'
                  : 'Koordinat & alamat persis tidak disimpan atau ditampilkan ke publik — cukup kota/kecamatan.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            <button
              type="button"
              onClick={handleConfirmDetectedLocation}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#064E3B] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#047857] dark:bg-[#047857]"
            >
              <Check className="h-3.5 w-3.5" />
              Ya, Gunakan Lokasi Ini
            </button>
            <button
              type="button"
              onClick={handleCancelDetectedLocation}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#064E3B]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#172B25] transition-colors hover:bg-[#F4F8F6] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
            >
              <X className="h-3.5 w-3.5" />
              Batal
            </button>
          </div>
        </div>
      )}

      {allowAutocomplete && (
        <div ref={searchWrapRef} className="relative z-20">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F5951] dark:text-[#B4CDC6]" />
            <input
              type="text"
              value={searchTerm}
              disabled={disabled}
              role="combobox"
              aria-expanded={searchOpen && (searchResults.length > 0 || searchEmpty || searching)}
              aria-autocomplete="list"
              onFocus={() => {
                if (searchResults.length > 0 || searchEmpty) setSearchOpen(true);
              }}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Cari cepat: Jakarta, Surabaya, Bandung, Medan, Denpasar, Samarinda, atau kecamatan..."
              className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] py-2 pr-9 pl-9 text-base font-semibold text-[#172B25] placeholder:text-[#3F5951]/60 focus:border-[#064E3B] focus:bg-white focus:outline-none sm:text-sm dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:bg-[#0E2720]"
            />
            {searching ? (
              <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-[#064E3B] dark:text-[#6EE7B7]" />
            ) : searchTerm ? (
              <button
                type="button"
                aria-label="Hapus pencarian lokasi"
                onClick={() => {
                  setSearchTerm('');
                  setSearchResults([]);
                  setSearchEmpty(false);
                  setSearchError(null);
                  setSearchOpen(false);
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#194035]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {searchOpen &&
            (searching || searchResults.length > 0 || searchEmpty) &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={searchListRef}
                role="listbox"
                style={{
                  position: 'fixed',
                  top: `${searchPopoverStyle.top}px`,
                  left: `${searchPopoverStyle.left}px`,
                  width: `${searchPopoverStyle.width}px`,
                  maxHeight: `${searchPopoverStyle.maxHeight}px`,
                }}
                className="z-[230] touch-pan-y overflow-y-auto overscroll-contain rounded-xl border border-[#064E3B]/16 bg-white p-1.5 shadow-[0_14px_34px_rgba(2,44,34,0.24)] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720]"
              >
                {searching ? (
                  <div className="flex items-center justify-center gap-2 px-3 py-3 text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#047857]" />
                    {LOADING_TEXT}
                  </div>
                ) : searchResults.length > 0 ? (
                  searchResults.map((hit, idx) => (
                    <button
                      key={`${hit.level}:${hit.id}`}
                      type="button"
                      role="option"
                      aria-selected={searchActiveIndex === idx}
                      data-hit-index={idx}
                      onMouseEnter={() => setSearchActiveIndex(idx)}
                      onClick={() => handleSelectHit(hit)}
                      className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                        searchActiveIndex === idx
                          ? 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#194035] dark:text-[#A7F3D0]'
                          : 'text-[#172B25] hover:bg-[#F4F8F6] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{hit.fullLabel}</span>
                      <span className="shrink-0 rounded-md border border-[#064E3B]/16 bg-[#FAF8F2] px-1.5 py-0.5 text-[11px] font-bold text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]">
                        {levelBadge(hit.level)}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-3 text-center text-xs font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                    {EMPTY_TEXT}
                  </p>
                )}
              </div>,
              document.body,
            )}

          {searchError && (
            <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-[#D12C4A]/30 bg-[#FDE8EC] px-2.5 py-1.5 text-[11px] font-semibold text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A161F] dark:text-[#FECDD3]">
              <span className="min-w-0 leading-snug">{searchError}</span>
              <button
                type="button"
                onClick={() => setSearchRetrySeq((s) => s + 1)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-bold text-[#A11D38] shadow-sm transition-colors hover:bg-[#FFF5F7] dark:bg-[#1E0A10] dark:text-[#FECDD3]"
              >
                <RefreshCw className="h-3 w-3" />
                Coba Lagi
              </button>
            </div>
          )}
        </div>
      )}

      <div
        className={`grid gap-3 ${
          compact
            ? showDistrict
              ? 'grid-cols-1 sm:grid-cols-3'
              : 'grid-cols-1 sm:grid-cols-2'
            : showVillage
              ? 'grid-cols-1 sm:grid-cols-2'
              : showDistrict
                ? 'grid-cols-1 sm:grid-cols-3'
                : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {/* Provinsi */}
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
            Provinsi (38 Wilayah Indonesia)
            {loadingProv && <Loader2 className="h-3 w-3 animate-spin text-[#047857]" />}
          </span>
          <SearchableRegionSelect
            ariaLabel="Pilih Provinsi"
            value={provinceId}
            displayValue={provinceId ? cleanRegionName(resolveProvinceName(provinceId)) : ''}
            placeholder={allowAllRegions ? 'Seluruh Indonesia' : 'Pilih Provinsi'}
            searchPlaceholder="Cari provinsi atau pulau..."
            emptyOptionLabel={allowAllRegions ? 'Seluruh Indonesia' : 'Pilih Provinsi'}
            items={provinceItems}
            loading={loadingProv && provinces.length === 0}
            error={provError}
            emptyData={provinces.length === 0}
            disabled={disabled}
            hasErrorStyle={Boolean(provError)}
            onRetry={() => setProvRetrySeq((s) => s + 1)}
            onSelect={(pId) => {
              const pObj = provinces.find((p) => p.id === pId);
              setSearchTerm('');
              setSearchOpen(false);
              setSearchEmpty(false);
              setRegencies([]);
              setDistricts([]);
              setVillages([]);
              setRegLoadedFor('');
              setDistLoadedFor('');
              setVillLoadedFor('');
              setRegError(null);
              setDistError(null);
              setVillError(null);
              onChange({
                provinceId: pId,
                provinceName: pObj?.name || '',
                regencyId: '',
                regencyName: '',
                districtId: '',
                districtName: '',
                villageId: '',
                villageName: '',
              });
            }}
          />
          {renderFieldError(provError, () => setProvRetrySeq((s) => s + 1), 'provinsi')}
        </div>

        {/* Kabupaten/Kota */}
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
            Kabupaten / Kota
            {loadingReg && <Loader2 className="h-3 w-3 animate-spin text-[#047857]" />}
          </span>
          <SearchableRegionSelect
            ariaLabel="Pilih Kabupaten atau Kota"
            value={regencyId}
            displayValue={regencyId ? cleanRegionName(resolveRegencyName(regencyId)) : ''}
            placeholder={
              !provinceId
                ? allowAllRegions
                  ? 'Semua Kab/Kota'
                  : 'Pilih provinsi dulu'
                : allowAllRegions
                  ? 'Semua Kab/Kota'
                  : DEFAULT_REGENCY_PLACEHOLDER
            }
            loadingText={LOADING_REG_TEXT}
            searchPlaceholder="Cari kabupaten atau kota..."
            emptyOptionLabel={allowAllRegions ? 'Semua Kab/Kota' : DEFAULT_REGENCY_PLACEHOLDER}
            items={regencyItems}
            loading={loadingReg}
            error={regError}
            emptyData={regIsEmpty}
            disabled={disabled || !provinceId || (loadingReg && regencies.length === 0)}
            hasErrorStyle={Boolean(regError)}
            onRetry={() => setRegRetrySeq((s) => s + 1)}
            onSelect={(rId) => {
              const rObj = regencies.find((r) => r.id === rId);
              setSearchTerm('');
              setSearchOpen(false);
              setSearchEmpty(false);
              setDistricts([]);
              setVillages([]);
              setDistLoadedFor('');
              setVillLoadedFor('');
              setDistError(null);
              setVillError(null);
              onChange({
                provinceId,
                provinceName: resolveProvinceName(provinceId),
                regencyId: rId,
                regencyName: rObj?.name || '',
                districtId: '',
                districtName: '',
                villageId: '',
                villageName: '',
              });
            }}
          />
          {renderFieldError(regError, () => setRegRetrySeq((s) => s + 1), 'kabupaten atau kota')}
        </div>

        {/* Kecamatan */}
        {showDistrict && (
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
              Kecamatan {loadingDist ? '' : '(opsional)'}
              {loadingDist && <Loader2 className="h-3 w-3 animate-spin text-[#047857]" />}
            </span>
            <SearchableRegionSelect
              ariaLabel="Pilih Kecamatan"
              value={districtId}
              displayValue={districtId ? cleanRegionName(resolveDistrictName(districtId)) : ''}
              placeholder={!regencyId ? 'Pilih kab/kota dulu' : 'Semua / Pilih Kecamatan'}
              loadingText={LOADING_DIST_TEXT}
              searchPlaceholder="Cari kecamatan..."
              emptyOptionLabel="Semua / Pilih Kecamatan"
              items={districtItems}
              loading={loadingDist}
              error={distError}
              emptyData={distIsEmpty}
              disabled={disabled || !regencyId || (loadingDist && districts.length === 0)}
              hasErrorStyle={Boolean(distError)}
              onRetry={() => setDistRetrySeq((s) => s + 1)}
              onSelect={(dId) => {
                const dObj = districts.find((d) => d.id === dId);
                setVillages([]);
                setVillLoadedFor('');
                setVillError(null);
                onChange({
                  provinceId,
                  provinceName: resolveProvinceName(provinceId),
                  regencyId,
                  regencyName: resolveRegencyName(regencyId),
                  districtId: dId,
                  districtName: dObj?.name || '',
                  villageId: '',
                  villageName: '',
                });
              }}
            />
            {renderFieldError(distError, () => setDistRetrySeq((s) => s + 1), 'kecamatan')}
          </div>
        )}

        {/* Desa/Kelurahan */}
        {showVillage && (
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
              Desa / Kelurahan {loadingVill ? '' : '(opsional)'}
              {loadingVill && <Loader2 className="h-3 w-3 animate-spin text-[#047857]" />}
            </span>
            <SearchableRegionSelect
              ariaLabel="Pilih Desa atau Kelurahan"
              value={villageId}
              displayValue={villageId ? cleanRegionName(resolveVillageName(villageId)) : ''}
              placeholder={!districtId ? 'Pilih kecamatan dulu' : 'Pilih Desa / Kelurahan'}
              loadingText={LOADING_VILL_TEXT}
              searchPlaceholder="Cari desa atau kelurahan..."
              emptyOptionLabel="Pilih Desa / Kelurahan"
              items={villageItems}
              loading={loadingVill}
              error={villError}
              emptyData={villIsEmpty}
              disabled={disabled || !districtId || loadingVill}
              hasErrorStyle={Boolean(villError)}
              onRetry={() => setVillRetrySeq((s) => s + 1)}
              onSelect={(vId) => {
                const vObj = villages.find((v) => v.id === vId);
                onChange({
                  provinceId,
                  provinceName: resolveProvinceName(provinceId),
                  regencyId,
                  regencyName: resolveRegencyName(regencyId),
                  districtId,
                  districtName: resolveDistrictName(districtId),
                  villageId: vId,
                  villageName: vObj?.name || '',
                });
              }}
            />
            {renderFieldError(villError, () => setVillRetrySeq((s) => s + 1), 'desa atau kelurahan')}
          </div>
        )}
      </div>

      {geoError && (
        <p className="rounded-lg border border-[#D12C4A]/35 bg-[#FDE8EC] px-2.5 py-1.5 text-xs font-bold text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A161F] dark:text-[#FECDD3]">
          {geoError}
        </p>
      )}
      {helperText && (
        <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">{helperText}</p>
      )}
    </div>
  );
}
