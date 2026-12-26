import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Save, Sparkles, Sun } from 'lucide-react';
import type { AppPreferences } from '../../../lib/api.ts';
import { ChapterHeader, SETTINGS_CHAPTERS } from './SettingsShared.tsx';

interface AppearanceStudioSectionProps {
  appPrefs: AppPreferences;
  setAppPrefs: React.Dispatch<React.SetStateAction<AppPreferences>>;
  savingPrefs: boolean;
  onReplayIntro?: () => void;
  onSaveThemeImmediately: (nextTheme: AppPreferences['theme']) => void;
}

export function AppearanceStudioSection({
  appPrefs,
  setAppPrefs,
  savingPrefs,
  onReplayIntro,
  onSaveThemeImmediately,
}: AppearanceStudioSectionProps) {
  const chapter = SETTINGS_CHAPTERS[2];
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const previewDark =
    appPrefs.theme === 'dark' || (appPrefs.theme === 'system' && systemPrefersDark);

  const THEME_OPTIONS: Array<{
    value: AppPreferences['theme'];
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
    swatchBgClass: string;
    iconClass: string;
  }> = [
    {
      value: 'light',
      title: 'Light Mode',
      subtitle: 'Kanvas kertas ekologis #F8FAF8 & krem hangat #F6F3E9.',
      icon: Sun,
      swatchBgClass: 'bg-[#F8FAF8]',
      iconClass: 'text-[#064E3B]',
    },
    {
      value: 'dark',
      title: 'Dark Mode',
      subtitle: 'Kanvas hutan malam #071914 dengan aksen mint bercahaya.',
      icon: Moon,
      swatchBgClass: 'bg-[#071914]',
      iconClass: 'text-[#6EE7B7]',
    },
    {
      value: 'system',
      title: 'System Default',
      subtitle: `Mengikuti pengaturan perangkatmu (${systemPrefersDark ? 'Saat ini Gelap' : 'Saat ini Terang'}).`,
      icon: Monitor,
      swatchBgClass: 'bg-gradient-to-br from-[#F8FAF8] via-[#E8EEEA] to-[#071914]',
      iconClass: 'text-[#047857]',
    },
  ];

  const handleSelectTheme = (nextTheme: AppPreferences['theme']) => {
    setAppPrefs((prev) => ({ ...prev, theme: nextTheme }));
    onSaveThemeImmediately(nextTheme);
  };

  return (
    <section className="space-y-8">
      <ChapterHeader
        chapter={chapter}
        rightSlot={
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
            <Save className="h-3.5 w-3.5" />
            {savingPrefs
              ? 'Menerapkan ke seluruh halaman...'
              : 'Diterapkan otomatis & tersimpan ke akun'}
          </span>
        }
      />

      <div className="grid gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Spatial Theme Selectors (5 cols) */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-5">
          <div className="space-y-3">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = appPrefs.theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => handleSelectTheme(opt.value)}
                  className={`flex w-full items-center gap-4 rounded-[22px] border p-4 text-left transition-all duration-200 ${
                    active
                      ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7] dark:bg-[#0E362A]'
                      : 'border-[#064E3B]/15 bg-white text-[#172B25] hover:border-[#047857]/45 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                  }`}
                >
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-black/10 ${opt.swatchBgClass}`}
                  >
                    <Icon className={`h-5 w-5 ${opt.iconClass}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold">{opt.title}</p>
                      {active && (
                        <span className="font-mono text-[10px] tracking-wider text-[#A7F3D0] uppercase">
                          Aktif
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        active ? 'text-[#D1FAE5]/85' : 'text-[#4B635E] dark:text-[#9BBDB3]'
                      }`}
                    >
                      {opt.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-3 rounded-2xl bg-[#F6F3E9] p-4 text-xs leading-relaxed text-[#3F5951] dark:bg-[#102B23] dark:text-[#B4CDC6]">
            <p>
              Pemilihan tema langsung memperbarui seluruh kanvas, header, kartu material, formulir, dan halaman AI Rescue Agent secara konsisten.
            </p>
            {onReplayIntro && (
              <button
                type="button"
                onClick={onReplayIntro}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#064E3B]/20 bg-white px-4 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#6EE7B7]/25 dark:bg-[#0E2720] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" aria-hidden="true" />
                Putar Ulang Intro Pembuka
              </button>
            )}
          </div>
        </div>

        {/* Right: Centerpiece Interactive Live Interface Canvas Preview (7 cols) */}
        <div
          className={`flex flex-col justify-between rounded-[28px] border p-6 transition-colors duration-300 sm:p-8 lg:col-span-7 ${
            previewDark
              ? 'border-[#6EE7B7]/25 bg-[#071914] text-[#EAF4F1]'
              : 'border-[#064E3B]/15 bg-[#F8FAF8] text-[#172B25]'
          }`}
        >
          <div className="flex items-center justify-between border-b pb-4 text-xs transition-colors"
            style={{
              borderColor: previewDark ? 'rgba(167,243,208,0.14)' : 'rgba(6,78,59,0.12)',
            }}
          >
            <span className="font-mono tracking-wider uppercase opacity-75">
              Pratinjau Kanvas Langsung · {previewDark ? 'Deep Forest Night' : 'Eco-Luminous Daylight'}
            </span>
            <span className="font-mono tabular-nums opacity-75">SECOND LIFE UI</span>
          </div>

          {/* Live Simulated Second Life Frame */}
          <div className="my-6 space-y-5">
            {/* Mini Header Specimen */}
            <div
              className="flex items-center justify-between rounded-2xl border px-4 py-3 transition-colors"
              style={{
                backgroundColor: previewDark ? '#0E2720' : '#FFFFFF',
                borderColor: previewDark ? 'rgba(167,243,208,0.16)' : 'rgba(6,78,59,0.1)',
              }}
            >
              <span className="font-heading text-sm font-bold tracking-tight">SECOND LIFE</span>
              <div className="flex items-center gap-4 text-[11px] font-medium opacity-80">
                <span>Beranda</span>
                <span>Textile</span>
                <span>AI Agent</span>
              </div>
              <span
                className="rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{
                  backgroundColor: previewDark ? '#047857' : '#064E3B',
                  color: '#FFFFFF',
                }}
              >
                Jelajahi
              </span>
            </div>

            {/* Typography & Material Card Specimen */}
            <div className="grid gap-4 sm:grid-cols-5">
              <div className="space-y-2.5 sm:col-span-3">
                <p
                  className="text-[11px] font-semibold tracking-wider uppercase"
                  style={{ color: previewDark ? '#6EE7B7' : '#047857' }}
                >
                  Tipografi &amp; Kontras
                </p>
                <p className="font-serif-editorial text-2xl leading-tight font-semibold">
                  Katun Tenun Sisa Produksi Studio Samarinda
                </p>
                <p className="text-xs leading-relaxed opacity-80">
                  Komposisi kontras menjaga kenyamanan membaca angka kuantitas, lokasi Kalimantan, dan catatan kondisi bahan.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <span
                    className="rounded-full px-3.5 py-1.5 text-[11px] font-semibold"
                    style={{
                      backgroundColor: previewDark ? '#6EE7B7' : '#064E3B',
                      color: previewDark ? '#022C22' : '#FFFFFF',
                    }}
                  >
                    Ajukan Permintaan
                  </span>
                  <span
                    className="rounded-full border px-3.5 py-1.5 text-[11px] font-semibold"
                    style={{
                      borderColor: previewDark ? 'rgba(167,243,208,0.25)' : 'rgba(6,78,59,0.2)',
                    }}
                  >
                    Simpan
                  </span>
                </div>
              </div>

              <div
                className="flex flex-col justify-between rounded-2xl border p-4 transition-colors sm:col-span-2"
                style={{
                  backgroundColor: previewDark ? '#102B23' : '#F6F3E9',
                  borderColor: previewDark ? 'rgba(167,243,208,0.16)' : 'rgba(6,78,59,0.12)',
                }}
              >
                <div>
                  <span
                    className="font-mono text-[10px] uppercase opacity-75"
                  >
                    Textile · Grade A
                  </span>
                  <p className="mt-1 text-sm font-bold">8,5 kg tersedia</p>
                </div>
                <div className="mt-4 border-t pt-2.5 text-[11px] opacity-80"
                  style={{
                    borderColor: previewDark ? 'rgba(167,243,208,0.12)' : 'rgba(6,78,59,0.12)',
                  }}
                >
                  Kota Samarinda · Gratis
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] opacity-75">
            <span>Palet: Deep Forest · Emerald · Soft Mint</span>
            <span className="font-mono">Contrast WCAG AA+</span>
          </div>
        </div>
      </div>
    </section>
  );
}
