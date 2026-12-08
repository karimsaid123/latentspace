'use client';

import React, { memo } from 'react';
import Link from 'next/link';
import LiveClock from './LiveClock';
import { triggerWindGust } from '@/lib/meadow-world';

const Footer = memo(function Footer() {
  const handleNav = () => {
    triggerWindGust({
      xNorm: 0.12,
      yNorm: 0.94,
      strength: 0.55,
      direction: 1,
      tint: 'emerald',
    });
  };

  return (
    <footer className="w-full border-t border-[#18442A]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#EDF6F0]/[0.52] dark:bg-[#0B1B13]/[0.58] backdrop-blur-md pt-8 pb-20 select-none">
      <div className="max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-10 flex flex-col sm:flex-row justify-between items-center gap-4 text-[12px] text-[#4D6B59] dark:text-[#8CB89C]">
        <div className="flex items-center flex-wrap justify-center gap-x-4 gap-y-1.5">
          <Link
            href="/"
            onClick={handleNav}
            className="font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2F6140] dark:hover:text-[#6EA456] transition-colors"
          >
            Latent Space
          </Link>
          <span className="text-[#18442A]/20 dark:text-[#8ED29E]/25">·</span>
          <Link
            href="/"
            onClick={handleNav}
            className="font-medium text-[#2F6140] dark:text-[#6EA456] hover:underline"
          >
            Tech Markets
          </Link>
          <span className="text-[#18442A]/20 dark:text-[#8ED29E]/25">·</span>
          <Link
            href="/news"
            onClick={handleNav}
            className="hover:text-[#14261B] dark:hover:text-[#EAF6EC] transition-colors"
          >
            AI News
          </Link>
          <span className="text-[#18442A]/20 dark:text-[#8ED29E]/25">·</span>
          <Link
            href="/benchmarks"
            onClick={handleNav}
            className="hover:text-[#14261B] dark:hover:text-[#EAF6EC] transition-colors"
          >
            Benchmarks
          </Link>
          <span className="text-[#18442A]/20 dark:text-[#8ED29E]/25">·</span>
          <Link
            href="/codex"
            onClick={handleNav}
            className="hover:text-[#14261B] dark:hover:text-[#EAF6EC] transition-colors"
          >
            Codex
          </Link>
        </div>

        <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums">
          <span className="flex items-center gap-2 text-[#2F6140] dark:text-[#9AD8AC] font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4A824C] dark:bg-[#5CC486] animate-pulse" />
            <LiveClock prefix="LOCAL " useLocaleDefault />
          </span>
          <span className="text-[#647C6D] dark:text-[#8CB89C]">2026</span>
        </div>
      </div>
    </footer>
  );
});

export default Footer;
