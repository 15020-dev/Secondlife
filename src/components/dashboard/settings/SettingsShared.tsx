import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SL_EASE } from '../../MotionPrimitives.tsx';

export type SettingsChapterId =
  | 'identity'
  | 'personalization'
  | 'appearance'
  | 'notifications'
  | 'security'
  | 'location'
  | 'accessibility'
  | 'account';

export interface SettingsChapterMeta {
  id: SettingsChapterId;
  num: string;
  label: string;
  kicker: string;
  headline: string;
  lead: string;
}

export const SETTINGS_CHAPTERS: SettingsChapterMeta[] = [
  {
    id: 'identity',
    num: '01',
    label: 'My Identity',
    kicker: 'Identitas & Kehadiran',
    headline: 'Wajah dirimu di ekosistem.',
    lead: 'Kelola bagaimana komunitas Indonesia mengenalimu tanpa mengorbankan privasi kontak pribadimu.',
  },
  {
    id: 'personalization',
    num: '02',
    label: 'Personalization',
    kicker: 'Preferensi & Bahasa',
    headline: 'Ritme pencarian yang sesuai.',
    lead: 'Sesuaikan fokus kategori material, bahasa antarmuka, format penanggalan, dan kepadatan tata letak.',
  },
  {
    id: 'appearance',
    num: '03',
    label: 'Appearance',
    kicker: 'Studio Visual & Tema',
    headline: 'Atmosfer cahaya antarmuka.',
    lead: 'Pratinjau langsung perpaduan kertas terang alami dan kanvas hutan emerald gelap sebelum kamu menerapkan.',
  },
  {
    id: 'notifications',
    num: '04',
    label: 'Notifications',
    kicker: 'Sinyal & Prioritas Kabar',
    headline: 'Hanya kabar yang berarti.',
    lead: 'Kelompokkan pembaruan transaksi mendesak dari sinyal ekosistem dan rekomendasi AI secara presisi.',
  },
  {
    id: 'security',
    num: '05',
    label: 'Privacy & Security',
    kicker: 'Kredensial & Batas Privasi',
    headline: 'Kontrol penuh atas datamu.',
    lead: 'Verifikasi email, pembaruan kata sandi, visibilitas profil publik, dan manajemen sesi aktif perangkat.',
  },
  {
    id: 'location',
    num: '06',
    label: 'My Location',
    kicker: 'Geografi Nusantara',
    headline: 'Jangkauan lokal yang tepat.',
    lead: 'Tetapkan wilayah administratif resmi Indonesia (38 provinsi) dan kendalikan koordinat perangkat secara privat.',
  },
  {
    id: 'accessibility',
    num: '07',
    label: 'Accessibility',
    kicker: 'Kenyamanan & Bantuan',
    headline: 'Nyaman dibaca untuk semua.',
    lead: 'Atur gerak terkurangi, kontras tinggi, skala teks, fokus papan ketik, serta akses cepat ke tim dukungan.',
  },
  {
    id: 'account',
    num: '08',
    label: 'Account Management',
    kicker: 'Siklus & Status Akun',
    headline: 'Sesi keluar & pengajuan akun.',
    lead: 'Akhiri sesi perangkat dengan aman atau kelola pengajuan penonaktifan akun secara transparan.',
  },
];

interface ChapterHeaderProps {
  chapter: SettingsChapterMeta;
  rightSlot?: React.ReactNode;
}

export function ChapterHeader({ chapter, rightSlot }: ChapterHeaderProps) {
  return (
    <div className="flex flex-col gap-5 border-b border-[#064E3B]/14 pb-7 dark:border-[#A7F3D0]/14 lg:flex-row lg:items-end lg:justify-between">
      <div className="space-y-3">
        <div className="flex items-baseline gap-3 text-xs font-semibold tracking-wider text-[#047857] uppercase dark:text-[#6EE7B7]">
          <span className="font-mono tabular-nums">{chapter.num}</span>
          <span aria-hidden="true">/</span>
          <span>{chapter.kicker}</span>
        </div>
        <h2 className="font-serif-editorial text-3xl leading-[1.06] font-semibold tracking-tight text-[#064E3B] sm:text-4xl lg:text-[2.75rem] dark:text-[#ECFDF5] [text-wrap:balance]">
          {chapter.headline}
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
          {chapter.lead}
        </p>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

interface EditorialSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  compact?: boolean;
}

export function EditorialSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  compact = false,
}: EditorialSwitchProps) {
  const prefersReduced = useReducedMotion();
  return (
    <div
      className={`flex items-start justify-between gap-5 ${
        compact ? 'py-3' : 'py-4'
      }`}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <span className="block text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
          {label}
        </span>
        {description && (
          <span className="block text-xs leading-relaxed text-[#3F5951] dark:text-[#9BBDB3]">
            {description}
          </span>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked
            ? 'border-[#064E3B] bg-[#064E3B] dark:border-[#6EE7B7] dark:bg-[#047857]'
            : 'border-[#064E3B]/20 bg-[#E8EEEA] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]'
        }`}
      >
        <motion.span
          layout={!prefersReduced}
          transition={{ duration: 0.18, ease: SL_EASE }}
          className={`block h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
            checked
              ? 'translate-x-5 bg-[#ECFDF5]'
              : 'translate-x-0 bg-white dark:bg-[#B4CDC6]'
          }`}
        />
      </button>
    </div>
  );
}

interface ChapterPagerProps {
  currentId: SettingsChapterId;
  onSelect: (id: SettingsChapterId) => void;
}

export function ChapterPager({ currentId, onSelect }: ChapterPagerProps) {
  const idx = SETTINGS_CHAPTERS.findIndex((c) => c.id === currentId);
  const prev = idx > 0 ? SETTINGS_CHAPTERS[idx - 1] : null;
  const next = idx < SETTINGS_CHAPTERS.length - 1 ? SETTINGS_CHAPTERS[idx + 1] : null;

  return (
    <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[#064E3B]/14 pt-6 dark:border-[#A7F3D0]/14">
      {prev ? (
        <button
          type="button"
          onClick={() => onSelect(prev.id)}
          className="group inline-flex items-center gap-3 text-left transition-opacity hover:opacity-80"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#064E3B]/18 text-[#064E3B] transition-transform duration-200 group-hover:-translate-x-0.5 dark:border-[#A7F3D0]/22 dark:text-[#A7F3D0]">
            <ArrowLeft className="h-4 w-4" />
          </span>
          <span>
            <span className="block font-mono text-[11px] text-[#3F5951] tabular-nums dark:text-[#9BBDB3]">
              Bab Sebelumnya · {prev.num}
            </span>
            <span className="block text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
              {prev.label}
            </span>
          </span>
        </button>
      ) : (
        <div />
      )}

      {next ? (
        <button
          type="button"
          onClick={() => onSelect(next.id)}
          className="group ml-auto inline-flex items-center gap-3 text-right transition-opacity hover:opacity-80"
        >
          <span>
            <span className="block font-mono text-[11px] text-[#3F5951] tabular-nums dark:text-[#9BBDB3]">
              Bab Berikutnya · {next.num}
            </span>
            <span className="block text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
              {next.label}
            </span>
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#064E3B]/18 text-[#064E3B] transition-transform duration-200 group-hover:translate-x-0.5 dark:border-[#A7F3D0]/22 dark:text-[#A7F3D0]">
            <ArrowRight className="h-4 w-4" />
          </span>
        </button>
      ) : null}
    </div>
  );
}
