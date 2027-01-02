import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  ExternalLink,
  Layers,
  List,
  MapPin,
  Package,
  ShieldCheck,
  Target,
  Wrench,
} from 'lucide-react';
import {
  getProvinceById,
  getServiceTypeLabel,
  INDONESIA_CENTER,
} from '../../shared/locationUtils.ts';

const MAX_DISTRICT_ZOOM = 13;

class MapRenderErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export interface ExploreMapCluster {
  id: string;
  kind: 'area_cluster';
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  latitude: number;
  longitude: number;
  materialCount: number;
  needCount: number;
  ownerCount?: number;
  sampleMaterials: Array<{
    id: number;
    name: string;
    listingGroup: string;
    category: string;
    materialType?: string;
    quantity: number;
    unit: string;
    isFree: boolean;
  }>;
  sampleNeeds: Array<{
    id: number;
    requiredMaterial: string;
    requiredQuantity: number;
    unit: string;
  }>;
  privacyNote: string;
}

export interface ExploreMapService {
  id: string;
  serviceId: number;
  kind: 'service';
  name: string;
  serviceType: string;
  publicAddress: string;
  operatingHours: string;
  acceptedMaterials: string[];
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  latitude: number;
  longitude: number;
}

interface ExploreEcosystemMapProps {
  scope: 'indonesia' | 'province';
  selectedProvinceId?: string;
  onChangeScope: (next: 'indonesia' | 'province') => void;
  clusters: ExploreMapCluster[];
  services: ExploreMapService[];
  loading: boolean;
  onOpenFullMap: () => void;
  onAddMaterial: () => void;
  onSelectService?: (serviceId: number) => void;
  onSelectTab?: (tab: 'materials' | 'needs' | 'services') => void;
}

function MapViewportSync({
  scope,
  selectedProvinceId,
}: {
  scope: 'indonesia' | 'province';
  selectedProvinceId?: string;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (scope === 'province' && selectedProvinceId) {
      const prov = getProvinceById(selectedProvinceId);
      if (prov) {
        map.panTo({ lat: prov.latitude, lng: prov.longitude });
        map.setZoom(Math.min(7, MAX_DISTRICT_ZOOM));
        return;
      }
    }
    map.panTo(INDONESIA_CENTER);
    map.setZoom(5);
  }, [map, scope, selectedProvinceId]);

  return null;
}

export function ExploreEcosystemMap({
  scope,
  selectedProvinceId,
  onChangeScope,
  clusters,
  services,
  loading,
  onOpenFullMap,
  onAddMaterial,
  onSelectService,
  onSelectTab,
}: ExploreEcosystemMapProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [mapFailed, setMapFailed] = useState<boolean>(() =>
    Boolean((window as unknown as { __gmpMapFailed?: boolean }).__gmpMapFailed),
  );
  const [selectedCluster, setSelectedCluster] = useState<ExploreMapCluster | null>(null);
  const [selectedService, setSelectedService] = useState<ExploreMapService | null>(null);

  useEffect(() => {
    const onFailed = () => setMapFailed(true);
    window.addEventListener('gmp-map-failed', onFailed);
    window.addEventListener('gmp-quota-exceeded', onFailed);
    return () => {
      window.removeEventListener('gmp-map-failed', onFailed);
      window.removeEventListener('gmp-quota-exceeded', onFailed);
    };
  }, []);

  const canShowInteractiveMap = Boolean(apiKey) && !mapFailed;

  const selectedProv = selectedProvinceId ? getProvinceById(selectedProvinceId) : undefined;
  const isProvinceFocused = scope === 'province' && Boolean(selectedProv);

  const visibleClusters = isProvinceFocused
    ? clusters.filter((c) => c.provinceId === selectedProvinceId)
    : clusters;
  const visibleServices = isProvinceFocused
    ? services.filter((s) => s.provinceId === selectedProvinceId)
    : services;
  const totalMarkers = visibleClusters.length + visibleServices.length;

  return (
    <section className="sl-bento-card overflow-hidden rounded-3xl bg-white dark:bg-[#0E2720]">
      {/* Header Peta / Daftar Sebaran */}
      <div className="flex flex-col gap-3 border-b border-[#064E3B]/10 bg-[#F8FAF8] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-[#A7F3D0]/12 dark:bg-[#092019]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {canShowInteractiveMap ? (
              <MapPin className="h-5 w-5 text-[#047857] dark:text-[#6EE7B7]" strokeWidth={2.2} />
            ) : (
              <List className="h-5 w-5 text-[#047857] dark:text-[#6EE7B7]" strokeWidth={2.2} />
            )}
            <h2 className="text-xl font-bold tracking-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
              {canShowInteractiveMap ? 'Peta Sebaran Ekosistem' : 'Daftar Sebaran Wilayah'}
            </h2>
            <span className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
              · {isProvinceFocused && selectedProv ? selectedProv.name : 'Seluruh Indonesia (38 Provinsi)'}
            </span>
          </div>
          <p className="text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
            {isProvinceFocused && selectedProv
              ? `Sebaran umum stok material, kebutuhan usaha, dan mitra jasa terverifikasi di ${selectedProv.name} (maks. tingkat kecamatan).`
              : 'Sebaran nyata material, kebutuhan usaha, dan mitra jasa terverifikasi dari seluruh provinsi (presisi maks. kecamatan).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isProvinceFocused && (
            <button
              type="button"
              onClick={() => {
                setSelectedCluster(null);
                setSelectedService(null);
                onChangeScope('indonesia');
              }}
              className="min-h-[38px] rounded-xl border border-[#064E3B]/15 bg-[#064E3B] px-3 text-xs font-bold text-white transition-colors hover:bg-[#047857] whitespace-nowrap shrink-0"
            >
              Semua Indonesia
            </button>
          )}

          {canShowInteractiveMap && (
            <button
              type="button"
              onClick={() => setMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
              className="sl-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Layers className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
              {mapType === 'roadmap' ? 'Satelit' : 'Peta'}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenFullMap}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-[#D1FAE5] px-3 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] whitespace-nowrap shrink-0 dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#6EE7B7] dark:hover:bg-[#184035]"
          >
            <Compass className="h-3.5 w-3.5" />
            {canShowInteractiveMap ? 'Peta Indonesia' : 'Direktori Wilayah'}
          </button>
        </div>
      </div>

      {/* Legenda Jenis Titik */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#064E3B]/10 bg-white px-4 py-2.5 text-xs font-semibold text-[#172B25] sm:px-5 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720] dark:text-[#ECFDF5]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#064E3B]/20 bg-[#6EE7B7]" />
          Material / Pemilik
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#B45309]/30 bg-[#D97706]" />
          Kebutuhan UMKM
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#022C22]/25 bg-[#064E3B] dark:border-[#6EE7B7]/40" />
          Mitra Jasa Terverifikasi
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
          Maks. tingkat kecamatan (privasi terjaga)
        </span>
      </div>

      {/* Area Peta Google Maps atau Fallback Daftar Biasa */}
      {canShowInteractiveMap ? (
        <div className="relative h-[320px] w-full bg-[#ECFDF5] sm:h-[400px] dark:bg-[#092019]">
          <MapRenderErrorBoundary onError={() => setMapFailed(true)}>
            <APIProvider
              apiKey={apiKey}
              language="id"
              region="ID"
              onError={() => setMapFailed(true)}
            >
              <GoogleMap
                defaultCenter={
                  isProvinceFocused && selectedProv
                    ? { lat: selectedProv.latitude, lng: selectedProv.longitude }
                    : INDONESIA_CENTER
                }
                defaultZoom={isProvinceFocused ? 7 : 5}
                maxZoom={MAX_DISTRICT_ZOOM}
                mapId="DEMO_MAP_ID"
                mapTypeId={mapType}
                gestureHandling="greedy"
                disableDefaultUI={false}
                zoomControl
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                <MapViewportSync scope={scope} selectedProvinceId={selectedProvinceId} />

                {visibleClusters.map((c) => {
                  const hasNeedsOnly = c.materialCount === 0 && c.needCount > 0;
                  const bgColor = hasNeedsOnly ? '#D97706' : '#047857';
                  const glyphColor = hasNeedsOnly ? '#FFFFFF' : '#D1FAE5';
                  return (
                    <AdvancedMarker
                      key={c.id}
                      position={{ lat: c.latitude, lng: c.longitude }}
                      title={`${c.regencyName}: ${c.materialCount} material, ${c.needCount} kebutuhan UMKM`}
                      onClick={() => {
                        setSelectedService(null);
                        setSelectedCluster(c);
                      }}
                    >
                      <Pin
                        background={bgColor}
                        borderColor="#022C22"
                        glyphColor={glyphColor}
                        scale={1.15}
                      />
                    </AdvancedMarker>
                  );
                })}

                {visibleServices.map((s) => (
                  <AdvancedMarker
                    key={s.id}
                    position={{ lat: s.latitude, lng: s.longitude }}
                    title={`${s.name} — ${getServiceTypeLabel(s.serviceType)}`}
                    onClick={() => {
                      setSelectedCluster(null);
                      setSelectedService(s);
                    }}
                  >
                    <Pin
                      background="#064E3B"
                      borderColor="#A7F3D0"
                      glyphColor="#6EE7B7"
                      scale={1.08}
                    />
                  </AdvancedMarker>
                ))}

                {selectedCluster && (
                  <InfoWindow
                    position={{ lat: selectedCluster.latitude, lng: selectedCluster.longitude }}
                    onCloseClick={() => setSelectedCluster(null)}
                  >
                    <div className="max-w-[240px] space-y-2 p-1 text-[#172B25]">
                      <div className="flex items-start gap-2">
                        <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B]" />
                        <div>
                          <p className="text-sm font-bold leading-tight text-[#172B25]">
                            {selectedCluster.regencyName}
                          </p>
                          <p className="text-[11px] font-medium text-[#3F5951]">
                            {selectedCluster.provinceName}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                        <div className="rounded-lg border border-[#064E3B]/14 bg-[#D1FAE5]/60 px-2 py-1 text-[#064E3B]">
                          {selectedCluster.materialCount} Material
                        </div>
                        <div className="rounded-lg border border-[#D97706]/25 bg-[#FEF3C7]/70 px-2 py-1 text-[#92400E]">
                          {selectedCluster.needCount} Kebutuhan
                        </div>
                      </div>

                      {selectedCluster.sampleMaterials.length > 0 && (
                        <div className="space-y-0.5 text-[11px]">
                          <p className="font-bold text-[#064E3B]">Material tersedia:</p>
                          {selectedCluster.sampleMaterials.slice(0, 3).map((m) => (
                            <p key={m.id} className="truncate font-medium text-[#3F5951]">
                              • {m.name} ({m.quantity} {m.unit})
                            </p>
                          ))}
                        </div>
                      )}

                      {selectedCluster.sampleNeeds.length > 0 && (
                        <div className="space-y-0.5 text-[11px]">
                          <p className="font-bold text-[#064E3B]">Kebutuhan UMKM:</p>
                          {selectedCluster.sampleNeeds.slice(0, 2).map((n) => (
                            <p key={n.id} className="truncate font-medium text-[#3F5951]">
                              • {n.requiredMaterial} ({n.requiredQuantity} {n.unit})
                            </p>
                          ))}
                        </div>
                      )}

                      <p className="text-[11px] font-medium text-[#3F5951]">
                        {selectedCluster.privacyNote}
                      </p>

                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCluster(null);
                            onSelectTab?.('materials');
                          }}
                          className="flex-1 rounded-lg border border-[#064E3B]/16 bg-[#D1FAE5] px-2 py-1 text-[11px] font-bold text-[#064E3B]"
                        >
                          Material
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCluster(null);
                            onSelectTab?.('needs');
                          }}
                          className="flex-1 rounded-lg bg-[#064E3B] px-2 py-1 text-[11px] font-bold text-white"
                        >
                          Kebutuhan
                        </button>
                      </div>
                    </div>
                  </InfoWindow>
                )}

                {selectedService && (
                  <InfoWindow
                    position={{ lat: selectedService.latitude, lng: selectedService.longitude }}
                    onCloseClick={() => setSelectedService(null)}
                  >
                    <div className="max-w-[240px] space-y-2 p-1 text-[#172B25]">
                      <div className="flex items-start gap-2">
                        <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B]" />
                        <div>
                          <p className="text-sm font-bold leading-tight text-[#172B25]">
                            {selectedService.name}
                          </p>
                          <p className="text-[11px] font-semibold text-[#047857]">
                            {getServiceTypeLabel(selectedService.serviceType)}
                          </p>
                        </div>
                      </div>
                      <p className="text-[11px] font-medium text-[#3F5951]">
                        {selectedService.regencyName}, {selectedService.provinceName}
                      </p>
                      {selectedService.acceptedMaterials.length > 0 && (
                        <p className="text-[11px] font-medium text-[#172B25]">
                          Menangani: {selectedService.acceptedMaterials.slice(0, 4).join(', ')}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectService?.(selectedService.serviceId);
                          setSelectedService(null);
                        }}
                        className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#064E3B] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#047857]"
                      >
                        Lihat Detail Mitra
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          </MapRenderErrorBoundary>

          {/* Overlay Status Kosong yang Jujur */}
          {!loading && totalMarkers === 0 && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm">
              <div className="pointer-events-auto sl-glass-card space-y-2 rounded-2xl p-3.5">
                <div className="flex items-start gap-2.5">
                  <Target className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                      {isProvinceFocused && selectedProv
                        ? `Belum ada titik aktivitas nyata di ${selectedProv.name}.`
                        : 'Belum ada titik aktivitas nyata di peta Indonesia.'}
                    </p>
                    <p className="text-[11px] font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                      Peta tidak menampilkan titik simulasi. Titik akan muncul otomatis setelah pemilik kain, UMKM penerima, atau mitra jasa terverifikasi terdaftar.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onAddMaterial}
                  className="sl-btn-primary inline-flex min-h-[36px] items-center justify-center rounded-xl px-3.5 text-[11px] font-bold"
                >
                  Tambahkan Material Pertama
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 bg-[#F8FAF8] p-4 sm:p-5 dark:bg-[#092019]">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#064E3B]/12 bg-white px-3.5 py-2.5 text-xs font-medium text-[#3F5951] dark:border-[#A7F3D0]/12 dark:bg-[#0E2720] dark:text-[#A7D3C5]">
            <span>
              {mapFailed
                ? 'Peta interaktif tidak dapat dimuat saat ini — menampilkan daftar wilayah & mitra jasa biasa.'
                : 'Mode daftar wilayah aktif (kunci Google Maps opsional belum dipasang).'}
            </span>
          </div>

          {!loading && totalMarkers === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#064E3B]/20 bg-white p-6 text-center dark:border-[#A7F3D0]/20 dark:bg-[#0E2720]">
              <Target className="h-6 w-6 text-[#047857] dark:text-[#6EE7B7]" />
              <p className="text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                {isProvinceFocused && selectedProv
                  ? `Belum ada aktivitas nyata di ${selectedProv.name}.`
                  : 'Belum ada sebaran aktivitas nyata tercatat.'}
              </p>
              <button
                type="button"
                onClick={onAddMaterial}
                className="sl-btn-primary mt-1 inline-flex min-h-[38px] items-center justify-center rounded-xl px-4 text-xs font-bold"
              >
                Tambahkan Material Pertama
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {visibleClusters.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[#064E3B]/12 bg-white p-4 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                        {c.regencyName}
                      </p>
                      <p className="truncate text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                        {c.provinceName}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold">
                      <span className="rounded-lg bg-[#D1FAE5] px-2 py-0.5 text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
                        {c.materialCount} Material
                      </span>
                      <span className="rounded-lg bg-[#FEF3C7] px-2 py-0.5 text-[#92400E] dark:bg-[#2F210B] dark:text-[#FCD34D]">
                        {c.needCount} Kebutuhan
                      </span>
                    </div>
                  </div>
                  {c.sampleMaterials.length > 0 && (
                    <p className="truncate text-xs text-[#3F5951] dark:text-[#B4CDC6]">
                      Contoh: {c.sampleMaterials.slice(0, 2).map((m) => `${m.name} (${m.quantity} ${m.unit})`).join(' · ')}
                    </p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectTab?.('materials')}
                      className="min-h-[34px] flex-1 rounded-xl border border-[#064E3B]/15 bg-[#ECFDF5] px-3 text-[11px] font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#6EE7B7]"
                    >
                      Lihat Material
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTab?.('needs')}
                      className="min-h-[34px] flex-1 rounded-xl bg-[#064E3B] px-3 text-[11px] font-bold text-white transition-colors hover:bg-[#047857]"
                    >
                      Lihat Kebutuhan
                    </button>
                  </div>
                </div>
              ))}

              {visibleServices.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[#064E3B]/12 bg-white p-4 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                        {s.name}
                      </p>
                      <p className="truncate text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                        {getServiceTypeLabel(s.serviceType)} · {s.regencyName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectService?.(s.serviceId)}
                    className="inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3 text-[11px] font-bold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0]"
                  >
                    Lihat Detail Mitra
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ringkasan Privasi Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#064E3B]/10 bg-[#F8FAF8] px-4 py-2.5 text-[11px] font-medium text-[#3F5951] sm:px-5 dark:border-[#A7F3D0]/12 dark:bg-[#092019] dark:text-[#A7D3C5]">
        <span>
          Menampilkan <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">{visibleClusters.length}</strong> area sebaran &amp;{' '}
          <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">{visibleServices.length}</strong> mitra jasa terverifikasi.
        </span>
        <span>Presisi lokasi dibatasi hingga tingkat kecamatan — alamat pribadi tidak pernah dibuka.</span>
      </div>
    </section>
  );
}
