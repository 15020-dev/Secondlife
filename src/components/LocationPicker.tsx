import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import {
  cleanRegionName,
  KALIMANTAN_PROVINCES,
  type AdminRegionOption,
  type LocationHierarchyValue,
} from '../shared/locationUtils.ts';
import { resolveApiUrl } from '../lib/api.ts';

interface LocationPickerProps {
  value: Partial<LocationHierarchyValue>;
  onChange: (next: LocationHierarchyValue) => void;
  showVillage?: boolean;
  showDistrict?: boolean;
  allowAllKalimantan?: boolean;
  allowAutocomplete?: boolean;
  allowGeolocation?: boolean;
  onGeolocation?: (coords: { latitude: number; longitude: number; accuracyMeters?: number }) => void;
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

export function LocationPicker({
  value,
  onChange,
  showVillage = true,
  showDistrict = true,
  allowAllKalimantan = false,
  allowAutocomplete = true,
  allowGeolocation = false,
  onGeolocation,
  compact = false,
  label = 'Wilayah Pulau Kalimantan',
  helperText,
  required = false,
  disabled = false,
}: LocationPickerProps) {
  const [provinces, setProvinces] = useState<AdminRegionOption[]>(
    KALIMANTAN_PROVINCES.map((p) => ({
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

  const [loadingReg, setLoadingReg] = useState(false);
  const [loadingDist, setLoadingDist] = useState(false);
  const [loadingVill, setLoadingVill] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  // Load live provinces from PostgreSQL (keeps static fallback instantly available)
  useEffect(() => {
    let active = true;
    fetch(resolveApiUrl('/api/locations/provinces'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.provinces) && data.provinces.length > 0) {
          setProvinces(data.provinces);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // Load regencies whenever province changes
  useEffect(() => {
    if (!value.provinceId) {
      setRegencies([]);
      return;
    }
    let active = true;
    setLoadingReg(true);
    fetch(resolveApiUrl(`/api/locations/regencies?provinceId=${encodeURIComponent(value.provinceId)}`))
      .then((r) => (r.ok ? r.json() : { regencies: [] }))
      .then((data) => {
        if (active) setRegencies(Array.isArray(data?.regencies) ? data.regencies : []);
      })
      .catch(() => {
        if (active) setRegencies([]);
      })
      .finally(() => {
        if (active) setLoadingReg(false);
      });
    return () => {
      active = false;
    };
  }, [value.provinceId]);

  // Load districts whenever regency changes
  useEffect(() => {
    if (!showDistrict || !value.regencyId) {
      setDistricts([]);
      return;
    }
    let active = true;
    setLoadingDist(true);
    fetch(resolveApiUrl(`/api/locations/districts?regencyId=${encodeURIComponent(value.regencyId)}`))
      .then((r) => (r.ok ? r.json() : { districts: [] }))
      .then((data) => {
        if (active) setDistricts(Array.isArray(data?.districts) ? data.districts : []);
      })
      .catch(() => {
        if (active) setDistricts([]);
      })
      .finally(() => {
        if (active) setLoadingDist(false);
      });
    return () => {
      active = false;
    };
  }, [showDistrict, value.regencyId]);

  // Load villages whenever district changes
  useEffect(() => {
    if (!showVillage || !value.districtId) {
      setVillages([]);
      return;
    }
    let active = true;
    setLoadingVill(true);
    fetch(resolveApiUrl(`/api/locations/villages?districtId=${encodeURIComponent(value.districtId)}`))
      .then((r) => (r.ok ? r.json() : { villages: [] }))
      .then((data) => {
        if (active) setVillages(Array.isArray(data?.villages) ? data.villages : []);
      })
      .catch(() => {
        if (active) setVillages([]);
      })
      .finally(() => {
        if (active) setLoadingVill(false);
      });
    return () => {
      active = false;
    };
  }, [showVillage, value.districtId]);

  // Debounced autocomplete search across all 4 levels of Kalimantan
  useEffect(() => {
    if (!allowAutocomplete) return;
    const q = searchTerm.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(resolveApiUrl(`/api/locations/search?q=${encodeURIComponent(q)}&limit=12`))
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((data) => {
          setSearchResults(Array.isArray(data?.results) ? data.results : []);
          setSearchOpen(true);
        })
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchTerm, allowAutocomplete]);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const handleSelectHit = (hit: SearchHit) => {
    setSearchOpen(false);
    setSearchTerm(hit.fullLabel);
    onChange({
      provinceId: hit.provinceId,
      provinceName: hit.provinceName,
      regencyId: hit.regencyId || (hit.level === 'regency' ? hit.id : ''),
      regencyName: hit.regencyName || (hit.level === 'regency' ? hit.name : ''),
      districtId: hit.districtId || (hit.level === 'district' ? hit.id : ''),
      districtName: hit.districtName || (hit.level === 'district' ? hit.name : ''),
      villageId: hit.level === 'village' ? hit.id : '',
      villageName: hit.level === 'village' ? hit.name : '',
    });
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Browser ini belum mendukung fitur lokasi perangkat.');
      return;
    }
    setGeoBusy(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false);
        onGeolocation?.({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
        });
      },
      () => {
        setGeoBusy(false);
        setGeoError('Izin lokasi ditolak atau belum tersedia. Kamu tetap bisa memilih wilayah manual.');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const selectClass =
    'w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] focus:border-[#064E3B] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#F8FAF8] disabled:opacity-70 dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:disabled:bg-[#0E2720]';

  const levelBadge = (level: SearchHit['level']) => {
    if (level === 'province') return 'Provinsi';
    if (level === 'regency') return 'Kab/Kota';
    if (level === 'district') return 'Kecamatan';
    return 'Desa/Kel';
  };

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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#064E3B]/16 bg-[#D1FAE5] px-2.5 py-1 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] disabled:opacity-60 dark:border-[#A7F3D0]/20 dark:bg-[#123128] dark:text-[#A7F3D0]"
            >
              {geoBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              Gunakan Lokasi Saya
            </button>
          )}
        </div>
      )}

      {allowAutocomplete && (
        <div ref={searchWrapRef} className="relative">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F5951] dark:text-[#B4CDC6]" />
            <input
              type="text"
              value={searchTerm}
              disabled={disabled}
              onFocus={() => searchResults.length > 0 && setSearchOpen(true)}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari cepat: Pontianak, Palangka Raya, Banjarmasin, Samarinda, Tarakan, atau kecamatan..."
              className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] py-2 pr-9 pl-9 text-sm font-semibold text-[#172B25] placeholder:text-[#3F5951]/60 focus:border-[#064E3B] focus:bg-white focus:outline-none dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:bg-[#0E2720]"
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
                  setSearchOpen(false);
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-0.5 text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#194035]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {searchOpen && searchResults.length > 0 && (
            <div className="absolute z-40 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-[#064E3B]/16 bg-white p-1.5 shadow-[0_6px_18px_rgba(2,44,34,0.12)] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720]">
              {searchResults.map((hit) => (
                <button
                  key={`${hit.level}:${hit.id}`}
                  type="button"
                  onClick={() => handleSelectHit(hit)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-bold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                >
                  <span className="min-w-0 flex-1 truncate">{hit.fullLabel}</span>
                  <span className="shrink-0 rounded-md border border-[#064E3B]/16 bg-[#FAF8F2] px-1.5 py-0.5 text-[11px] font-bold text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]">
                    {levelBadge(hit.level)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        className={`grid gap-2.5 ${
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
          <span className="text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
            Provinsi (5 Wilayah Kalimantan)
          </span>
          <select
            value={value.provinceId || ''}
            required={required && !allowAllKalimantan}
            disabled={disabled}
            onChange={(e) => {
              const pId = e.target.value;
              const pObj = provinces.find((p) => p.id === pId);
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
            className={selectClass}
          >
            <option value="">
              {allowAllKalimantan ? 'Seluruh Pulau Kalimantan' : 'Pilih Provinsi'}
            </option>
            {provinces.map((p) => (
              <option key={p.id} value={p.id}>
                {cleanRegionName(p.name)}
              </option>
            ))}
          </select>
        </div>

        {/* Kabupaten/Kota */}
        <div className="space-y-1">
          <span className="text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
            Kabupaten / Kota {loadingReg ? '(memuat...)' : ''}
          </span>
          <select
            value={value.regencyId || ''}
            required={required && !allowAllKalimantan}
            disabled={disabled || !value.provinceId || loadingReg}
            onChange={(e) => {
              const rId = e.target.value;
              const rObj = regencies.find((r) => r.id === rId);
              onChange({
                provinceId: value.provinceId || '',
                provinceName: value.provinceName || provinces.find((p) => p.id === value.provinceId)?.name || '',
                regencyId: rId,
                regencyName: rObj?.name || '',
                districtId: '',
                districtName: '',
                villageId: '',
                villageName: '',
              });
            }}
            className={selectClass}
          >
            <option value="">
              {allowAllKalimantan ? 'Semua Kab/Kota' : value.provinceId ? 'Pilih Kabupaten / Kota' : 'Pilih provinsi dulu'}
            </option>
            {regencies.map((r) => (
              <option key={r.id} value={r.id}>
                {cleanRegionName(r.name)}
              </option>
            ))}
          </select>
        </div>

        {/* Kecamatan */}
        {showDistrict && (
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
              Kecamatan {loadingDist ? '(memuat...)' : '(opsional)'}
            </span>
            <select
              value={value.districtId || ''}
              disabled={disabled || !value.regencyId || loadingDist}
              onChange={(e) => {
                const dId = e.target.value;
                const dObj = districts.find((d) => d.id === dId);
                onChange({
                  provinceId: value.provinceId || '',
                  provinceName: value.provinceName || '',
                  regencyId: value.regencyId || '',
                  regencyName: value.regencyName || '',
                  districtId: dId,
                  districtName: dObj?.name || '',
                  villageId: '',
                  villageName: '',
                });
              }}
              className={selectClass}
            >
              <option value="">
                {value.regencyId ? 'Semua / Pilih Kecamatan' : 'Pilih kab/kota dulu'}
              </option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {cleanRegionName(d.name)}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Desa/Kelurahan */}
        {showVillage && (
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-[#3F5951] dark:text-[#B4CDC6]">
              Desa / Kelurahan {loadingVill ? '(memuat...)' : '(opsional)'}
            </span>
            <select
              value={value.villageId || ''}
              disabled={disabled || !value.districtId || loadingVill}
              onChange={(e) => {
                const vId = e.target.value;
                const vObj = villages.find((v) => v.id === vId);
                onChange({
                  provinceId: value.provinceId || '',
                  provinceName: value.provinceName || '',
                  regencyId: value.regencyId || '',
                  regencyName: value.regencyName || '',
                  districtId: value.districtId || '',
                  districtName: value.districtName || '',
                  villageId: vId,
                  villageName: vObj?.name || '',
                });
              }}
              className={selectClass}
            >
              <option value="">
                {value.districtId ? 'Pilih Desa / Kelurahan' : 'Pilih kecamatan dulu'}
              </option>
              {villages.map((v) => (
                <option key={v.id} value={v.id}>
                  {cleanRegionName(v.name)}
                </option>
              ))}
            </select>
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
