'use client';

import React from 'react';
import { Info } from 'lucide-react';

interface NFADisclaimerBannerProps {
  className?: string;
}

export default function NFADisclaimerBanner({ className = '' }: NFADisclaimerBannerProps) {
  return (
    <p
      className={`flex items-center justify-center gap-1.5 text-[12px] text-[#5B7465] dark:text-[#84A892] text-center py-1 ${className}`}
    >
      <Info className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
      <span>
        Informational only — AI forecasts are probabilistic estimates, not financial advice.
      </span>
    </p>
  );
}
