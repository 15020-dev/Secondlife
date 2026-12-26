import { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  Compass,
  ExternalLink,
  Layers,
  MapPin,
  Package,
  ShieldCheck,
  Target,
  Wrench,
} from 'lucide-react';
import {
  getServiceTypeLabel,
  KALIMANTAN_CENTER,
  SAMARINDA_CENTER,
} from '../../shared/locationUtils.ts';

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
  scope: 'samarinda' | 'kalimantan';
  onChangeScope: (next: 'samarinda' | 'kalimantan') => void;
  clusters: ExploreMapCluster[];
  services: ExploreMapService[];
  loading: boolean;
  onOpenFullMap: () => void;
  onAddMaterial: () => void;
  onSelectService?: (serviceId: number) => void;
  onSelectTab?: (tab: 'materials' | 'needs' | 'services') => void;
}

function MapViewportSync({ scope }: { scope: 'samarinda' | 'kalimantan' }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (scope === 'samarinda') {
      map.panTo(SAMARINDA_CENTER);
      map.setZoom(12);
    } else {
      map.panTo(KALIMANTAN_CENTER);
      map.setZoom(6);
    }
  }, [map, scope]);

  return null;
}

export function ExploreEcosystemMap({
  scope,
  onChangeScope,
  clusters,
  services,
  loading,
  onOpenFullMap,
  onAddMaterial,
  onSelectService,
  onSelectTab,
}: ExploreEcosystemMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [selectedCluster, setSelectedCluster] = useState<ExploreMapCluster | null>(null);
  const [selectedService, setSelectedService] = useState<ExploreMapService | null>(null);

  const visibleClusters =
    scope === 'samarinda' ? clusters.filter((c) => c.regencyId === '64.72') : clusters;
  const visibleServices =
    scope === 'samarinda' ? services.filter((s) => s.regencyId === '64.72') : services;
  const totalMarkers = visibleClusters.length + visibleServices.length;

  return (
    <section className="sl-bento-card overflow-hidden rounded-3xl bg-white dark:bg-[#0E2720]">
      {/* Header Peta */}
      <div className="flex flex-col gap-3 border-b border-[#064E3B]/10 bg-[#F8FAF8] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-[#A7F3D0]/12 dark:bg-[#092019]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="h-5 w-5 text-[#047857] dark:text-[#6EE7B7]" strokeWidth={2.2} />
            <h2 className="text-xl font-bold tracking-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
              Peta Sebaran Ekosistem
            </h2>
            <span className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
              · {scope === 'samarinda' ? 'Fokus MVP: Samarinda' : 'Ekspansi: Kalimantan'}
            </span>
          </div>
          <p className="text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
            {scope === 'samarinda'
              ? 'Sebaran umum stok sisa kain, kebutuhan UMKM, dan mitra jasa terverifikasi di Samarinda & sekitarnya.'
              : 'Pratinjau jaringan 5 provinsi Pulau Kalimantan yang siap dikembangkan tanpa membangun ulang sistem.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Scope toggle */}
          <div className="inline-flex overflow-hidden rounded-xl border border-[#064E3B]/15 bg-white dark:border-[#A7F3D0]/18 dark:bg-[#0E2720]">
            <button
              type="button"
              onClick={() => {
                setSelectedCluster(null);
                setSelectedService(null);
                onChangeScope('samarinda');
              }}
              className={`min-h-[38px] px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                scope === 'samarinda'
                  ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                  : 'bg-white text-[#172B25] hover:bg-[#F2F7F4] dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
              }`}
            >
              Samarinda
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedCluster(null);
                setSelectedService(null);
                onChangeScope('kalimantan');
              }}
              className={`min-h-[38px] border-l border-[#064E3B]/12 px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 dark:border-[#A7F3D0]/15 ${
                scope === 'kalimantan'
                  ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                  : 'bg-white text-[#172B25] hover:bg-[#F2F7F4] dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
              }`}
            >
              Kalimantan
            </button>
          </div>

          {/* Map / Satellite toggle */}
          <button
            type="button"
            onClick={() => setMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
            className="sl-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap shrink-0"
          >
            <Layers className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
            {mapType === 'roadmap' ? 'Satelit' : 'Peta'}
          </button>

          <button
            type="button"
            onClick={onOpenFullMap}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-[#D1FAE5] px-3 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] whitespace-nowrap shrink-0 dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#6EE7B7] dark:hover:bg-[#184035]"
          >
            <Compass className="h-3.5 w-3.5" />
            Peta Lengkap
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
          Area umum saja (privasi terjaga)
        </span>
      </div>

      {/* Area Peta Google Maps */}
      <div className="relative h-[320px] w-full bg-[#ECFDF5] sm:h-[400px] dark:bg-[#092019]">
        {apiKey ? (
          <APIProvider apiKey={apiKey}>
            <GoogleMap
              defaultCenter={scope === 'samarinda' ? SAMARINDA_CENTER : KALIMANTAN_CENTER}
              defaultZoom={scope === 'samarinda' ? 12 : 6}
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
              <MapViewportSync scope={scope} />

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
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <Building2 className="h-8 w-8 text-[#047857] dark:text-[#6EE7B7]" />
            <p className="text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">Peta interaktif belum tersedia.</p>
            <p className="max-w-md text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              Konfigurasi Google Maps belum aktif di lingkungan ini. Kamu tetap dapat menelusuri daftar material, kebutuhan UMKM, dan mitra jasa di bawah.
            </p>
          </div>
        )}

        {/* Overlay Status Kosong yang Jujur (ZERO marker palsu!) */}
        {!loading && totalMarkers === 0 && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm">
            <div className="pointer-events-auto sl-glass-card space-y-2 rounded-2xl p-3.5">
              <div className="flex items-start gap-2.5">
                <Target className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                    {scope === 'samarinda'
                      ? 'Belum ada titik aktivitas nyata di Samarinda.'
                      : 'Belum ada titik aktivitas nyata di Pulau Kalimantan.'}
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

      {/* Ringkasan Privasi Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#064E3B]/10 bg-[#F8FAF8] px-4 py-2.5 text-[11px] font-medium text-[#3F5951] sm:px-5 dark:border-[#A7F3D0]/12 dark:bg-[#092019] dark:text-[#A7D3C5]">
        <span>
          Menampilkan <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">{visibleClusters.length}</strong> area sebaran &amp;{' '}
          <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">{visibleServices.length}</strong> mitra jasa terverifikasi.
        </span>
        <span>Alamat pribadi pengguna tidak pernah dibuka ke publik.</span>
      </div>
    </section>
  );
}
