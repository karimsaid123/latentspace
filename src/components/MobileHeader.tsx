'use client';

import React from 'react';
import Link from 'next/link';
import { Bookmark, Search, X } from 'lucide-react';
import ThemeToggle from './ThemeToggle';
import { useSavedArticles } from '@/lib/saved-storage';
import { triggerWindGust } from '@/lib/meadow-world';

export type MobileSection = 'feed' | 'benchmarks' | 'codex' | 'markets' | 'saved';

interface MobileHeaderProps {
  active: MobileSection;
  /** Optional search toggle (only rendered on pages that support inline search). */
  onToggleSearch?: () => void;
  isSearchOpen?: boolean;
}

const TABS: { id: Exclude<MobileSection, 'saved'>; href: string; label: string }[] = [
  { id: 'markets', href: '/', label: 'Investing' },
  { id: 'feed', href: '/news', label: 'News' },
  { id: 'benchmarks', href: '/benchmarks', label: 'Benchmarks' },
  { id: 'codex', href: '/codex', label: 'Codex' },
];

/**
 * Shared mobile header (< sm) styled in Veld Living Meadow v2.1.
 */
export default function MobileHeader({ active, onToggleSearch, isSearchOpen }: MobileHeaderProps) {
  const { count: savedCount } = useSavedArticles();

  return (
    <div className="sm:hidden select-none">
      {/* Row 1: brand + frosted utility controls */}
      <div className="flex items-center justify-between h-9 gap-2">
        <Link
          href="/"
          className="font-semibold text-[15px] tracking-[-0.025em] text-[#14261B] dark:text-[#EAF6EC] flex items-center gap-1.5 shrink-0"
        >
          Latent Space
          <span
            className="w-1.5 h-1.5 rounded-full bg-[#2F6140] dark:bg-[#5CC486] shrink-0"
            aria-hidden
          />
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleSearch && (
            <button
              type="button"
              onClick={onToggleSearch}
              className="veld-btn-ghost h-8 px-2.5 text-[12px]"
              aria-label={isSearchOpen ? 'Close search' : 'Open search'}
            >
              {isSearchOpen ? <X className="w-3.5 h-3.5" /> : <Search className="w-3.5 h-3.5" />}
            </button>
          )}
          <Link
            href="/saved"
            aria-current={active === 'saved' ? 'page' : undefined}
            className={`h-8 min-w-[52px] px-2.5 rounded-[9px] text-[12px] font-medium font-mono tabular-nums flex items-center justify-center gap-1 transition-colors border ${
              active === 'saved'
                ? 'bg-[#DFF0E4] dark:bg-[#1B422A]/85 text-[#154027] dark:text-[#CBEAD3] border-[#2F6140]/[0.24]'
                : 'bg-white/60 dark:bg-[#142E20]/70 text-[#2B4736] dark:text-[#CBEAD3] border-[#163E26]/[0.11] dark:border-[#8ED29E]/[0.16]'
            }`}
          >
            <Bookmark className="w-3 h-3 text-[#C47A1E] dark:text-[#E5B24C]" />
            <span>{savedCount}</span>
          </Link>
          <ThemeToggle />
        </div>
      </div>

      {/* Row 2: Frosted segmented nav rail */}
      <nav
        aria-label="Sections"
        className="grid grid-cols-4 gap-1 mt-3 rounded-[12px] border border-[#1A4B2E]/[0.08] dark:border-[#8ED29E]/[0.16] bg-[#D9EAE0]/55 dark:bg-[#0D2117]/70 p-[3px]"
      >
        {TABS.map((tab) => {
          const isActive = active === tab.id;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              onClick={() =>
                triggerWindGust({ xNorm: 0.15, yNorm: 0.94, strength: 0.5, direction: 1, tint: 'emerald' })
              }
              className={`h-8 flex items-center justify-center rounded-[9px] text-[11.5px] font-medium transition-all ${
                isActive
                  ? 'bg-white/95 dark:bg-[#1B422A] text-[#14261B] dark:text-[#EAF6EC] shadow-xs font-semibold'
                  : 'text-[#3D5546] dark:text-[#A4C2AF]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
