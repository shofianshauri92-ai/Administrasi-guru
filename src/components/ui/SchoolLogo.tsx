import React, { useState } from 'react';
import { DEFAULT_CREST_IMAGE } from '../../lib/utils';

interface SchoolLogoProps {
  src?: string | null;
  alt?: string;
  sizeClass?: string;
  className?: string;
}

export const SchoolLogo: React.FC<SchoolLogoProps> = ({
  src,
  alt = 'Logo Sekolah',
  sizeClass = 'h-9 w-9',
  className = '',
}) => {
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  const activeSrc = !failedPrimary && src ? src : DEFAULT_CREST_IMAGE;

  if (failedFallback) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-lg bg-[#0F2744] text-white ${sizeClass} ${className}`}
        aria-label={alt}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3 4 6.5v5.2c0 4.6 3.4 8.7 8 9.8 4.6-1.1 8-5.2 8-9.8V6.5L12 3Z" />
          <path d="M8.5 11.5 12 9.5l3.5 2v4l-3.5-1.5-3.5 1.5v-4Z" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white ${sizeClass} ${className}`}
    >
      <img
        src={activeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain"
        onError={() => {
          if (!failedPrimary && src) {
            setFailedPrimary(true);
          } else {
            setFailedFallback(true);
          }
        }}
      />
    </div>
  );
};
