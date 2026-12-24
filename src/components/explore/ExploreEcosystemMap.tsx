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
    <section className="sketch-card overflow-hidden rounded-3xl bg-white">
      {/* Header Peta */}
      <div className="flex flex-col gap-3 border-b border-[#287A70]/12 bg-[#F6F3E9]/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="h-5 w-5 text-[#F20B63]" strokeWidth={2.4} />
            <h2 className="text-xl font-extrabold tracking-tight text-[#133A35] sm:text-2xl">
              Peta Sebaran Ekosistem
            </h2>
            <span className="rounded-lg border border-[#287A70]/15 bg-[#DDF1EA] px-2.5 py-0.5 text-[11px] font-extrabold text-[#133A35]">
              {scope === 'samarinda' ? 'Fokus MVP: Samarinda' : 'Ekspansi: Kalimantan'}
            </span>
          </div>
          <p className="text-xs font-medium text-[#4D4D46] sm:text-sm">
            {scope === 'samarinda'
              ? 'Sebaran umum stok sisa kain, kebutuhan UMKM, dan mitra jasa terverifikasi di Samarinda & sekitarnya.'
              : 'Pratinjau jaringan 5 provinsi Pulau Kalimantan yang siap dikembangkan tanpa membangun ulang sistem.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Scope toggle */}
          <div className="inline-flex overflow-hidden rounded-xl border border-[#287A70]/15 bg-white">
            <button
              type="button"
              onClick={() => {
                setSelectedCluster(null);
                setSelectedService(null);
                onChangeScope('samarinda');
              }}
              className={`min-h-[38px] px-3 text-xs font-extrabold transition-colors ${
                scope === 'samarinda'
                  ? 'bg-[#17675F] text-white'
                  : 'bg-white text-[#133A35] hover:bg-[#F5F5F2]'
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
              className={`min-h-[38px] border-l border-[#287A70]/12 px-3 text-xs font-extrabold transition-colors ${
                scope === 'kalimantan'
                  ? 'bg-[#17675F] text-white'
                  : 'bg-white text-[#133A35] hover:bg-[#F5F5F2]'
              }`}
            >
              Kalimantan
            </button>
          </div>

          {/* Map / Satellite toggle */}
          <button
            type="button"
            onClick={() => setMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
            className="sketch-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-extrabold text-[#133A35]"
          >
            <Layers className="h-3.5 w-3.5" />
            {mapType === 'roadmap' ? 'Satelit' : 'Peta'}
          </button>

          <button
            type="button"
            onClick={onOpenFullMap}
            className="sketch-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#A5DCD0] px-3 text-xs font-extrabold text-[#133A35]"
          >
            <Compass className="h-3.5 w-3.5" />
            Peta Lengkap
          </button>
        </div>
      </div>

      {/* Legenda Jenis Titik */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#287A70]/12/15 bg-white px-4 py-2.5 text-xs font-bold text-[#133A35] sm:px-5">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#287A70]/15 bg-[#DDF1EA]" />
          Material / Pemilik
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#287A70]/15 bg-[#F20B63]" />
          Kebutuhan UMKM
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border border-[#287A70]/15 bg-[#17675F]" />
          Mitra Jasa Terverifikasi
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-[#4D4D46]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#17675F]" />
          Area umum saja (privasi terjaga)
        </span>
      </div>

      {/* Area Peta Google Maps */}
      <div className="relative h-[320px] w-full bg-[#E8F6F3] sm:h-[400px]">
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
                const bgColor = hasNeedsOnly ? '#F20B63' : '#287A70';
                const glyphColor = hasNeedsOnly ? '#FFFFFF' : '#17675F';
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
                      borderColor="#17675F"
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
                    background="#17675F"
                    borderColor="#287A70"
                    glyphColor="#287A70"
                    scale={1.08}
                  />
                </AdvancedMarker>
              ))}

              {selectedCluster && (
                <InfoWindow
                  position={{ lat: selectedCluster.latitude, lng: selectedCluster.longitude }}
                  onCloseClick={() => setSelectedCluster(null)}
                >
                  <div className="max-w-[240px] space-y-2 p-1 text-[#133A35]">
                    <div className="flex items-start gap-2">
                      <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#17675F]" />
                      <div>
                        <p className="text-sm font-extrabold leading-tight">
                          {selectedCluster.regencyName}
                        </p>
                        <p className="text-[11px] font-semibold text-[#4D4D46]">
                          {selectedCluster.provinceName}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                      <div className="rounded-lg border border-[#287A70]/16 bg-[#A5DCD0]/35 px-2 py-1">
                        {selectedCluster.materialCount} Material
                      </div>
                      <div className="rounded-lg border border-[#287A70]/16 bg-[#F20B63]/15 px-2 py-1">
                        {selectedCluster.needCount} Kebutuhan
                      </div>
                    </div>

                    {selectedCluster.sampleMaterials.length > 0 && (
                      <div className="space-y-0.5 text-[11px]">
                        <p className="font-extrabold text-[#133A35]">Material tersedia:</p>
                        {selectedCluster.sampleMaterials.slice(0, 3).map((m) => (
                          <p key={m.id} className="truncate font-medium text-[#3D4A47]">
                            • {m.name} ({m.quantity} {m.unit})
                          </p>
                        ))}
                      </div>
                    )}

                    {selectedCluster.sampleNeeds.length > 0 && (
                      <div className="space-y-0.5 text-[11px]">
                        <p className="font-extrabold text-[#133A35]">Kebutuhan UMKM:</p>
                        {selectedCluster.sampleNeeds.slice(0, 2).map((n) => (
                          <p key={n.id} className="truncate font-medium text-[#3D4D47]">
                            • {n.requiredMaterial} ({n.requiredQuantity} {n.unit})
                          </p>
                        ))}
                      </div>
                    )}

                    <p className="text-[10px] font-medium text-[#4D4D46]">
                      {selectedCluster.privacyNote}
                    </p>

                    <div className="flex gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCluster(null);
                          onSelectTab?.('materials');
                        }}
                        className="flex-1 rounded-lg border border-[#287A70]/18 bg-[#DDF1EA] px-2 py-1 text-[11px] font-extrabold text-[#133A35]"
                      >
                        Material
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCluster(null);
                          onSelectTab?.('needs');
                        }}
                        className="flex-1 rounded-lg border border-[#287A70]/18 bg-[#F20B63] px-2 py-1 text-[11px] font-extrabold text-white"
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
                  <div className="max-w-[240px] space-y-2 p-1 text-[#133A35]">
                    <div className="flex items-start gap-2">
                      <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-[#133A35]" />
                      <div>
                        <p className="text-sm font-extrabold leading-tight">
                          {selectedService.name}
                        </p>
                        <p className="text-[11px] font-bold text-[#17675F]">
                          {getServiceTypeLabel(selectedService.serviceType)}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] font-medium text-[#4D4D46]">
                      {selectedService.regencyName}, {selectedService.provinceName}
                    </p>
                    {selectedService.acceptedMaterials.length > 0 && (
                      <p className="text-[11px] font-medium text-[#133A35]">
                        Menangani: {selectedService.acceptedMaterials.slice(0, 4).join(', ')}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectService?.(selectedService.serviceId);
                        setSelectedService(null);
                      }}
                      className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-[#287A70]/18 bg-[#17675F] px-2.5 py-1.5 text-[11px] font-extrabold text-white"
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
            <Building2 className="h-8 w-8 text-[#4D4D46]" />
            <p className="text-sm font-bold text-[#133A35]">Peta interaktif belum tersedia.</p>
            <p className="max-w-md text-xs font-medium text-[#4D4D46]">
              Konfigurasi Google Maps belum aktif di lingkungan ini. Kamu tetap dapat menelusuri daftar material, kebutuhan UMKM, dan mitra jasa di bawah.
            </p>
          </div>
        )}

        {/* Overlay Status Kosong yang Jujur (ZERO marker palsu!) */}
        {!loading && totalMarkers === 0 && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-sm">
            <div className="pointer-events-auto sketch-card-sm space-y-2 rounded-2xl bg-white/95 p-3.5 backdrop-blur-sm">
              <div className="flex items-start gap-2.5">
                <Target className="mt-0.5 h-5 w-5 shrink-0 text-[#F20B63]" />
                <div className="space-y-0.5">
                  <p className="text-xs font-extrabold text-[#133A35]">
                    {scope === 'samarinda'
                      ? 'Belum ada titik aktivitas nyata di Samarinda.'
                      : 'Belum ada titik aktivitas nyata di Pulau Kalimantan.'}
                  </p>
                  <p className="text-[11px] font-medium leading-relaxed text-[#4D4D46]">
                    Peta tidak menampilkan titik simulasi. Titik akan muncul otomatis setelah pemilik kain, UMKM penerima, atau mitra jasa terverifikasi terdaftar.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onAddMaterial}
                className="sketch-btn inline-flex min-h-[34px] items-center justify-center rounded-xl bg-[#DDF1EA] px-3 text-[11px] font-extrabold text-[#133A35]"
              >
                Tambahkan Material Pertama
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Ringkasan Privasi Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#287A70]/12 bg-[#F5F5F2] px-4 py-2.5 text-[11px] font-semibold text-[#4D4D46] sm:px-5">
        <span>
          Menampilkan <strong className="text-[#133A35]">{visibleClusters.length}</strong> area sebaran &{' '}
          <strong className="text-[#133A35]">{visibleServices.length}</strong> mitra jasa terverifikasi.
        </span>
        <span>Alamat pribadi pengguna tidak pernah dibuka ke publik.</span>
      </div>
    </section>
  );
}
