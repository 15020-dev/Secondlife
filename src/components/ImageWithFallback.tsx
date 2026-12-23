import { useState } from 'react';
import { Scissors } from 'lucide-react';
import { sanitizeImageSrc } from '../shared/constants.ts';

interface ImageWithFallbackProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function ImageWithFallback({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
}: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeImageSrc(src);

  if (failed || !safeSrc) {
    return (
      <div className="w-full h-full bg-[#EEF9F3] flex flex-col items-center justify-center gap-2 p-4 text-[#123B32]">
        <Scissors className="w-6 h-6 opacity-70" />
        <span className="text-xs font-medium text-center leading-snug text-[#69766F]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
