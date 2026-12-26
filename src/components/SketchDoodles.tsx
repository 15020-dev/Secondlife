import React from 'react';

export function LeafHeartLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 36" fill="none" className={className} aria-hidden="true">
      <path
        d="M20 32C20 32 5 22 5 11.5C5 6.8 8.8 3.5 13.2 3.5C16.2 3.5 18.8 5.2 20 7.6C21.2 5.2 23.8 3.5 26.8 3.5C31.2 3.5 35 6.8 35 11.5C35 22 20 32 20 32Z"
        fill="#287A70"
        stroke="#17675F"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M20 30C20 22 21 15 26 9.5"
        stroke="#17675F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M20 21C16.5 18.5 14 15.5 12.5 12"
        stroke="#17675F"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M21 16C24.2 14.8 27 13 28.5 10.5"
        stroke="#D5ECE7"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EyesDoodle({ className = 'w-12 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 38" fill="none" className={className} aria-hidden="true">
      <ellipse cx="19" cy="19" rx="12" ry="15" fill="#FFFFFF" stroke="#17675F" strokeWidth="3.2" />
      <ellipse cx="45" cy="19" rx="12" ry="15" fill="#FFFFFF" stroke="#17675F" strokeWidth="3.2" />
      <ellipse cx="22" cy="19" rx="5.5" ry="7.5" fill="#17675F" />
      <ellipse cx="42" cy="19" rx="5.5" ry="7.5" fill="#17675F" />
      <circle cx="24" cy="16" r="1.8" fill="#FFFFFF" />
      <circle cx="44" cy="16" r="1.8" fill="#FFFFFF" />
    </svg>
  );
}

export function LeafMascot({ className = 'w-16 h-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 58C20 26 42 10 70 8C72 34 58 58 26 68C19 70 13 64 14 58Z"
        fill="#7DB484"
        stroke="#17675F"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M12 66C18 62 36 44 62 16" stroke="#17675F" strokeWidth="2.4" strokeLinecap="round" />
      {/* Pipi pink & mata imut */}
      <circle cx="38" cy="36" r="3" fill="#17675F" />
      <circle cx="51" cy="30" r="3" fill="#17675F" />
      <ellipse cx="34" cy="41" rx="4" ry="2.4" fill="#D99BAE" />
      <ellipse cx="55" cy="35" rx="4" ry="2.4" fill="#D99BAE" />
      <path d="M42 38C44 41 47 40 48 37" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" />
      {/* Tangan kecil */}
      <path d="M22 50L10 42" stroke="#17675F" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M58 46L69 52" stroke="#17675F" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function ShirtDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <path
        d="M18 10L10 17L4 28L12 32L15 24V46H41V24L44 32L52 28L46 17L38 10H33C32 14 24 14 23 10H18Z"
        fill="#D5ECE7"
        stroke="#17675F"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path d="M22 25L28 31L34 25" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M28 31V39" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function FoodBowlDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <path d="M10 26H46C46 39 38 46 28 46C18 46 10 39 10 26Z" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M16 26C16 19 21 15 28 15C35 15 40 19 40 26" fill="#A5DCD0" stroke="#17675F" strokeWidth="2.5" />
      <path d="M22 10C22 12 20 13 20 15" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M30 8C30 10 28 11 28 13" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M38 11C38 13 36 14 36 16" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M18 46H38" stroke="#17675F" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function ServicePeopleDoodle({ className = 'w-14 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 52" fill="none" className={className} aria-hidden="true">
      {/* Kiri */}
      <circle cx="15" cy="18" r="6" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.6" />
      <path d="M5 42C5 34 9.5 29 15 29C20.5 29 25 34 25 42" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.6" strokeLinecap="round" />
      {/* Kanan */}
      <circle cx="49" cy="18" r="6" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.6" />
      <path d="M39 42C39 34 43.5 29 49 29C54.5 29 59 34 59 42" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.6" strokeLinecap="round" />
      {/* Tengah */}
      <circle cx="32" cy="13" r="7" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.8" />
      <path d="M19 45C19 33 24.8 25 32 25C39.2 25 45 33 45 45" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function PinDoodle({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 28" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 26C12 26 21 17.5 21 10.5C21 5.5 17 2 12 2C7 2 3 5.5 3 10.5C3 17.5 12 26 12 26Z"
        fill="#FFFFFF"
        stroke="#17675F"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="10.5" r="3.2" fill="#17675F" />
    </svg>
  );
}

export function StarDoodle({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 2.5L17.4 10.1L25.6 10.9L19.4 16.4L21.2 24.5L14 20.3L6.8 24.5L8.6 16.4L2.4 10.9L10.6 10.1L14 2.5Z"
        fill="#17675F"
        stroke="#17675F"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlasticBottleDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <rect x="23" y="6" width="10" height="5" rx="1.5" fill="#D99BAE" stroke="#17675F" strokeWidth="2.4" />
      <path d="M23 11L17 20V45C17 47.8 19.2 50 22 50H34C36.8 50 39 47.8 39 45V20L33 11H23Z" fill="#D5ECE7" stroke="#17675F" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M17 28H39V37H17V28Z" fill="#287A70" stroke="#17675F" strokeWidth="2.1" />
      <path d="M21 21L20 24" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function CardboardBoxDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <path d="M10 21L28 13L46 21V41L28 49L10 41V21Z" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M10 21L28 29L46 21" stroke="#17675F" strokeWidth="2.3" strokeLinejoin="round" />
      <path d="M28 29V49" stroke="#17675F" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M19 17L37 25" stroke="#287A70" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function MetalCanDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <ellipse cx="28" cy="14" rx="13" ry="4.5" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.5" />
      <path d="M15 14V42C15 44.5 20.8 46.5 28 46.5C35.2 46.5 41 44.5 41 42V14" fill="#8DBAB3" stroke="#17675F" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M15 24C15 26 20.8 27.5 28 27.5C35.2 27.5 41 26 41 24" stroke="#17675F" strokeWidth="2" />
      <path d="M15 33C15 35 20.8 36.5 28 36.5C35.2 36.5 41 35 41 33" stroke="#17675F" strokeWidth="2" />
      <ellipse cx="28" cy="14" rx="4.5" ry="1.8" fill="#D5ECE7" stroke="#17675F" strokeWidth="1.6" />
    </svg>
  );
}

export function GlassBottleDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <rect x="24" y="6" width="8" height="6" rx="1.5" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.3" />
      <path d="M24 12V19C24 21 17 24 17 31V44C17 47.3 19.7 50 23 50H33C36.3 50 39 47.3 39 44V31C39 24 32 21 32 19V12H24Z" fill="#A5DCD0" stroke="#17675F" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M21 32V42" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="32" cy="38" r="3.5" fill="#D99BAE" stroke="#17675F" strokeWidth="1.8" />
    </svg>
  );
}

export function FabricScrapDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <path d="M10 17L28 11L33 30L14 35L10 17Z" fill="#287A70" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M24 23L43 18L47 37L28 42L24 23Z" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M16 35L34 31L39 46L20 49L16 35Z" fill="#D99BAE" stroke="#17675F" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M19 20L26 18" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeDasharray="2.5 2.5" />
    </svg>
  );
}

export function WoodPieceDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <path d="M9 29L27 17L47 25L29 39L9 29Z" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M9 29V37L29 47V39L9 29Z" fill="#D9BD8B" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M29 39V47L47 33V25L29 39Z" fill="#C4A06A" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M18 28L33 21" stroke="#17675F" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M24 33L39 26" stroke="#17675F" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ElectronicsDoodle({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={className} aria-hidden="true">
      <rect x="9" y="13" width="38" height="26" rx="4" fill="#FFFFFF" stroke="#17675F" strokeWidth="2.6" />
      <rect x="14" y="18" width="28" height="16" rx="2" fill="#8DBAB3" stroke="#17675F" strokeWidth="2.1" />
      <path d="M22 44H34" stroke="#17675F" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M28 39V44" stroke="#17675F" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="20" cy="26" r="2.2" fill="#E8D1A9" stroke="#17675F" strokeWidth="1.5" />
      <path d="M26 26H36" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyBoxMascot({ className = 'w-20 h-20' }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
      <path d="M16 34L40 24L64 34V58L40 68L16 58V34Z" fill="#E8D1A9" stroke="#17675F" strokeWidth="2.8" strokeLinejoin="round" />
      <path d="M16 34L8 25L32 16L40 24" fill="#D9BD8B" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M64 34L72 25L48 16L40 24" fill="#D9BD8B" stroke="#17675F" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M40 24V68" stroke="#17675F" strokeWidth="2.3" />
      <circle cx="29" cy="46" r="2.6" fill="#17675F" />
      <circle cx="51" cy="46" r="2.6" fill="#17675F" />
      <path d="M36 53C38 51 42 51 44 53" stroke="#17675F" strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="25" cy="51" rx="3.2" ry="1.8" fill="#D99BAE" />
      <ellipse cx="55" cy="51" rx="3.2" ry="1.8" fill="#D99BAE" />
      <path d="M40 16C40 10 45 7 51 7C51 13 46 17 40 16Z" fill="#287A70" stroke="#17675F" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}

export function CategoryMiniIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: string;
  className?: string;
}) {
  const c = category.toLowerCase();
  if (c.includes('plastik')) return <PlasticBottleDoodle className={className} />;
  if (c.includes('kertas') || c.includes('kardus')) return <CardboardBoxDoodle className={className} />;
  if (c.includes('logam') || c.includes('kaleng')) return <MetalCanDoodle className={className} />;
  if (c.includes('kaca')) return <GlassBottleDoodle className={className} />;
  if (c.includes('tekstil') || c.includes('kain') || c.includes('linen') || c.includes('denim') || c.includes('batik')) {
    return <FabricScrapDoodle className={className} />;
  }
  if (c.includes('kayu')) return <WoodPieceDoodle className={className} />;
  if (c.includes('elektronik')) return <ElectronicsDoodle className={className} />;
  if (c.includes('kompos') || c.includes('organik')) return <LeafMascot className={className} />;
  if (c.includes('makanan') || c.includes('pangan')) return <FoodBowlDoodle className={className} />;
  if (c.includes('perbaikan') || c.includes('jasa') || c.includes('daur ulang') || c.includes('jemput') || c.includes('pengolahan')) {
    return <ServicePeopleDoodle className={className} />;
  }
  return <ShirtDoodle className={className} />;
}

export function CategoryPlaceholderArt({
  group,
  category,
}: {
  group?: string;
  category?: string;
}) {
  const lower = (category || '').toLowerCase();
  const isCompost = lower.includes('kompos') || lower.includes('organik');
  const surfaceClass =
    group === 'FOOD'
      ? isCompost
        ? 'bg-gradient-to-br from-[#ECF4EA] to-[#DDE9D9] text-[#2B5338] dark:from-[#122B1E] dark:to-[#0C1F15] dark:text-[#A7F3D0]'
        : 'bg-gradient-to-br from-[#F9F5E8] to-[#EFE8D2] text-[#5D4E2E] dark:from-[#232016] dark:to-[#19160E] dark:text-[#E8DFC0]'
      : group === 'SERVICE'
        ? 'bg-gradient-to-br from-[#F6F3E9] to-[#EAE2CC] text-[#4C3F23] dark:from-[#221F17] dark:to-[#18150F] dark:text-[#E8DFC0]'
        : 'bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5] text-[#064E3B] dark:from-[#123128] dark:to-[#0B201A] dark:text-[#A7F3D0]';

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden p-5 text-center ${surfaceClass}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full border border-current/10 bg-white/30 dark:bg-white/5"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 -left-10 h-32 w-32 rounded-full border border-current/10 bg-white/25 dark:bg-white/5"
      />
      <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl border border-current/15 bg-white/75 shadow-sm backdrop-blur-sm dark:bg-[#0B201A]/75">
        {group === 'FOOD' ? (
          isCompost ? (
            <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6 stroke-current" strokeWidth="1.9" aria-hidden="true">
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6 stroke-current" strokeWidth="1.9" aria-hidden="true">
              <path d="M4 11h16a1 1 0 0 1 1 1 8 8 0 0 1-16 0 1 1 0 0 1 1-1Z" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M8 21h8" strokeLinecap="round" />
              <path d="M12 19v2" strokeLinecap="round" />
              <path d="M8 7c0-1.5 1-2.5 1-3.5M12 7c0-1.5 1-2.5 1-3.5M16 7c0-1.5 1-2.5 1-3.5" strokeLinecap="round" />
            </svg>
          )
        ) : group === 'SERVICE' ? (
          <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6 stroke-current" strokeWidth="1.9" aria-hidden="true">
            <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6 stroke-current" strokeWidth="1.9" aria-hidden="true">
            <path d="M12 3L4 7.5v9L12 21l8-4.5v-9L12 3Z" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4 7.5L12 12l8-4.5M12 12v9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </div>
      <span className="relative z-10 text-xs font-semibold tracking-tight opacity-90">
        {isCompost ? 'Organik Kompos' : category || 'Foto Belum Diunggah'}
      </span>
    </div>
  );
}
