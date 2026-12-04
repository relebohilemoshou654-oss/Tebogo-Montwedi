import React, { useState } from 'react';
import { Cpu } from 'lucide-react';

interface BrandImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const BrandImage: React.FC<BrandImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel = 'DOPE CLOUD TRADING',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0A1224] via-[#071127] to-[#05070D] text-[#C5D0DF] border border-[#087BFF]/25 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Cpu className="w-8 h-8 text-[#00B7FF] mb-2" />
        <span className="text-xs font-medium tracking-wide text-white/80 text-center px-3">
          {fallbackLabel}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
