'use client';

import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { INVESTING_UI_COPY } from '@/lib/investing-copy';

interface NFADisclaimerBannerProps {
  className?: string;
}

export default function NFADisclaimerBanner({ className = '' }: NFADisclaimerBannerProps) {
  const [isDismissed, setIsDismissed] = useState(false);

  if (isDismissed) {
    return (
      <div
        className={`mb-5 px-4 py-2.5 rounded-[14px] border border-[#C47A1E]/[0.24] dark:border-[#E5B24C]/[0.24] bg-[#FDF5E5]/[0.82] dark:bg-[#2A2012]/[0.72] backdrop-blur-md flex items-center justify-between gap-3 text-[12px] ${className}`}
      >
        <div className="flex items-center gap-2 text-[#8E540E] dark:text-[#F0CA7B] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#C47A1E] dark:bg-[#E5B24C] shrink-0" />
          <span>{INVESTING_UI_COPY.nfaDisclaimer.short}</span>
        </div>
        <button
          type="button"
          onClick={() => setIsDismissed(false)}
          className="text-[11.5px] font-semibold text-[#8E540E] dark:text-[#F0CA7B] hover:underline cursor-pointer shrink-0"
        >
          Details
        </button>
      </div>
    );
  }

  return (
    <div
      className={`relative mb-6 p-4 sm:p-5 rounded-[18px] border border-[#C47A1E]/[0.26] dark:border-[#E5B24C]/[0.24] bg-[#FDF5E5]/[0.84] dark:bg-[#271F12]/[0.76] backdrop-blur-xl shadow-soft ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#C47A1E]/[0.16] dark:border-[#E5B24C]/[0.16]">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C] shrink-0" />
          <span className="veld-eyebrow !text-[#8E540E] dark:!text-[#F0CA7B]">
            {INVESTING_UI_COPY.nfaDisclaimer.badge}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsDismissed(true)}
          className="veld-btn-ghost !h-7 !px-2.5 text-[11.5px] self-end sm:self-auto"
          title="Minimize disclaimer"
        >
          Dismiss
        </button>
      </div>

      <p className="pt-2.5 text-[13px] text-[#5C3D18] dark:text-[#E8D5B0] leading-relaxed">
        {INVESTING_UI_COPY.nfaDisclaimer.body}
      </p>
    </div>
  );
}
