'use client';

import React, { useRef, useEffect, useLayoutEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Bookmark, X } from 'lucide-react';
import ThemeToggle from './ThemeToggle';
import LiveClock from './LiveClock';
import { GuardianSpirit } from './GuardianSpirit';
import { useSavedArticles } from '@/lib/saved-storage';
import { LastSyncedIndicator } from './LastSyncedIndicator';
import { INVESTING_UI_COPY } from '@/lib/investing-copy';
import { triggerWindGust } from '@/lib/meadow-world';

export type ActiveSection =
  | 'investing'
  | 'news'
  | 'feed'
  | 'markets'
  | 'benchmarks'
  | 'codex'
  | 'saved';

interface GlobalHeaderProps {
  active: ActiveSection;
  /** Optional search toggle (for feed / search-enabled views) */
  onToggleSearch?: () => void;
  isSearchOpen?: boolean;
  searchQuery?: string;
  onSearch?: (q: string) => void;
  isSyncing?: boolean;
  lastSyncedTime?: number;
  onSync?: () => void;
  children?: React.ReactNode;
}

export const PRIMARY_TABS: {
  id: 'investing' | 'news' | 'benchmarks' | 'codex';
  href: string;
  label: string;
  mobileLabel: string;
  title: string;
}[] = [
  {
    id: 'investing',
    href: '/',
    label: 'Investing',
    mobileLabel: 'Investing',
    title: INVESTING_UI_COPY.tabs.INVESTING.description,
  },
  {
    id: 'news',
    href: '/news',
    label: 'News',
    mobileLabel: 'News',
    title: INVESTING_UI_COPY.tabs.NEWS.description,
  },
  {
    id: 'benchmarks',
    href: '/benchmarks',
    label: 'Benchmarks',
    mobileLabel: 'Bench',
    title: INVESTING_UI_COPY.tabs.BENCHMARKS.description,
  },
  {
    id: 'codex',
    href: '/codex',
    label: 'Codex',
    mobileLabel: 'Codex',
    title: INVESTING_UI_COPY.tabs.CODEX.description,
  },
];

/**
 * Sticky frosted morning-dew GlobalHeader modeled on Veld v2.1 TopBar.
 * Hosts the interactive mini GuardianSpirit medallion, spring-sliding
 * segmented navigation capsule, and ceramic dew-stone utilities.
 */
export default function GlobalHeader({
  active,
  onToggleSearch,
  isSearchOpen = false,
  searchQuery = '',
  onSearch,
  isSyncing = false,
  lastSyncedTime = 0,
  onSync,
  children,
}: GlobalHeaderProps) {
  const { count: savedCount } = useSavedArticles();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  const normalizedActive =
    active === 'feed' ? 'news' : active === 'markets' ? 'investing' : active;

  const [thumb, setThumb] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  // Measure active tab for silky spring-sliding porcelain thumb
  useLayoutEffect(() => {
    const measure = () => {
      const el = tabRefs.current[normalizedActive];
      if (!el) {
        setThumb((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return;
      }
      setThumb({
        left: el.offsetLeft,
        width: el.offsetWidth,
        ready: true,
      });
    };

    measure();

    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    return () => ro.disconnect();
  }, [normalizedActive]);

  // Focus search input when toggled open
  useEffect(() => {
    if (isSearchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isSearchOpen]);

  // Global keyboard shortcut '/' to focus search, ESC to exit
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      const isInputActive =
        activeElement instanceof HTMLInputElement ||
        activeElement instanceof HTMLTextAreaElement;

      if (e.key === '/' && !isInputActive) {
        e.preventDefault();
        if (onToggleSearch && !isSearchOpen) {
          onToggleSearch();
        } else {
          const firstSearchInput = document.querySelector<HTMLInputElement>('input[type="text"]');
          firstSearchInput?.focus();
        }
      } else if (e.key === 'Escape') {
        if (isSearchOpen && onToggleSearch) {
          onToggleSearch();
        } else if (isInputActive) {
          (activeElement as HTMLElement).blur();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSearchOpen, onToggleSearch]);

  const emitNavBreeze = () => {
    triggerWindGust({
      xNorm: 0.08,
      yNorm: 0.94,
      strength: 0.62,
      direction: 1,
      tint: 'emerald',
    });
  };

  return (
    <header className="sticky top-0 z-30 w-full border-b border-[#18442A]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#EDF6F0]/[0.78] dark:bg-[#0B1B13]/[0.82] backdrop-blur-2xl select-none transition-colors">
      {/* Subtle botanical progress scanline when syncing */}
      {isSyncing && (
        <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2F6140]/15 dark:bg-[#5CC486]/15 overflow-hidden">
          <div className="h-full w-1/3 animate-scanline" />
        </div>
      )}

      <div className="max-w-[1680px] mx-auto px-4 sm:px-8 lg:px-10 py-2.5">
        {/* ─────────────────────────────────────────────────────────────
            1. DESKTOP / TABLET UNIFIED BAR (md and up: 768px+)
        ───────────────────────────────────────────────────────────── */}
        <div className="hidden md:flex items-center justify-between gap-4">
          {/* Split Interactive Brand Lockup: Clickable Mini Spirit + Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex h-[34px] w-[34px] items-center justify-center rounded-[11px] bg-gradient-to-b from-[#4BA5C2] via-[#3A8EA8] to-[#2F6D56] shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_4px_10px_-3px_rgba(28,84,68,0.44)] ring-1 ring-[#18442A]/[0.12] dark:ring-[#8ED29E]/[0.20]">
              <GuardianSpirit
                mood={isSyncing ? 'scanning' : 'idle'}
                size={26}
                variant="mini"
                interactive
              />
            </div>

            <Link
              href="/"
              onClick={emitNavBreeze}
              className="rounded-[9px] px-1 py-0.5 text-[16px] font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC] hover:opacity-80 transition-opacity whitespace-nowrap"
              title="Latent Space — Tech Markets & Frontier AI Intelligence"
            >
              Latent Space
            </Link>
          </div>

          {/* Center: Silky Spring-Animated Frosted Sage-Glass Segmented Rail */}
          <nav aria-label="Primary Destinations" className="flex justify-center">
            <div
              ref={trackRef}
              className="relative inline-flex items-center rounded-[12px] border border-[#1A4B2E]/[0.08] dark:border-[#8ED29E]/[0.14] bg-[#D9EAE0]/[0.58] dark:bg-[#132B1F]/[0.82] p-[3px] shadow-[inset_0_1px_2px_rgba(18,52,32,0.04)]"
            >
              {/* Spring-sliding luminous porcelain active thumb */}
              <div
                aria-hidden="true"
                style={{
                  transform: `translate3d(${thumb.left}px, 0, 0)`,
                  width: `${thumb.width}px`,
                  opacity: thumb.ready ? 1 : 0,
                }}
                className="pointer-events-none absolute bottom-[3px] left-0 top-[3px] rounded-[9px] bg-white/[0.95] dark:bg-[#1F4B33] shadow-[0_1px_3px_rgba(18,52,32,0.08),0_2px_6px_-2px_rgba(18,52,32,0.06),inset_0_1px_0_#FFFFFF] dark:shadow-[0_1px_4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(180,232,188,0.18)] ring-1 ring-[#18442A]/[0.06] dark:ring-[#8ED29E]/[0.18] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              />

              {PRIMARY_TABS.map((tab) => {
                const isActive = normalizedActive === tab.id;
                return (
                  <Link
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    href={tab.href}
                    onClick={emitNavBreeze}
                    aria-current={isActive ? 'page' : undefined}
                    title={tab.title}
                    className={`relative z-10 inline-flex h-[30px] items-center rounded-[9px] px-3 lg:px-3.5 text-[13px] font-medium tracking-[-0.012em] transition-colors duration-200 whitespace-nowrap ${
                      isActive
                        ? 'text-[#14261B] dark:text-[#F2FAF4]'
                        : 'text-[#486253] dark:text-[#9BC0A8] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </div>
          </nav>

          {/* Right Utilities: Ceramic Dew-Stone Controls & Tabular Clock */}
          <div className="flex items-center gap-2 shrink-0">
            {onSync && (
              <div className="hidden xl:block shrink-0">
                <LastSyncedIndicator
                  lastSyncedTime={lastSyncedTime}
                  isSyncing={isSyncing}
                  onSync={onSync}
                />
              </div>
            )}

            {onToggleSearch ? (
              <button
                type="button"
                onClick={onToggleSearch}
                className={isSearchOpen ? 'veld-btn-primary veld-btn-sm' : 'veld-btn veld-btn-sm'}
                title="Toggle search filter (Shortcut: '/')"
              >
                {isSearchOpen ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Close</span>
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456]" />
                    <span>Search</span>
                  </>
                )}
              </button>
            ) : (
              <Link
                href="/?search=1"
                className="veld-btn veld-btn-sm"
                title="Search any stock ticker or company"
              >
                <Search className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456]" />
                <span>Search</span>
              </Link>
            )}

            <Link
              href="/saved"
              onClick={emitNavBreeze}
              aria-current={normalizedActive === 'saved' ? 'page' : undefined}
              className={
                normalizedActive === 'saved'
                  ? 'veld-btn-primary veld-btn-sm'
                  : 'veld-btn veld-btn-sm'
              }
              title="Open saved reading dossier"
            >
              <Bookmark
                className={`w-3.5 h-3.5 ${
                  normalizedActive === 'saved'
                    ? 'text-[#E7EA9E]'
                    : 'text-[#C47A1E] dark:text-[#E5B24C]'
                }`}
              />
              <span>Saved</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  normalizedActive === 'saved'
                    ? 'text-[#CBEAD3]'
                    : 'text-[#4D6B59] dark:text-[#8CB89C]'
                }`}
              >
                {savedCount}
              </span>
            </Link>

            <ThemeToggle />

            <div className="hidden xl:flex items-center pl-2.5 ml-0.5 border-l border-[#18442A]/[0.12] dark:border-[#8ED29E]/[0.16] font-mono text-[12px] font-medium tabular-nums text-[#3D5546] dark:text-[#A7C8B2] shrink-0">
              <LiveClock />
            </div>
          </div>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            2. MOBILE UNIFIED BAR (< md: under 768px)
        ───────────────────────────────────────────────────────────── */}
        <div className="md:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex h-[30px] w-[30px] items-center justify-center rounded-[10px] bg-gradient-to-b from-[#4BA5C2] via-[#3A8EA8] to-[#2F6D56] shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_3px_8px_-2px_rgba(28,84,68,0.42)] ring-1 ring-[#18442A]/[0.12]">
                <GuardianSpirit
                  mood={isSyncing ? 'scanning' : 'idle'}
                  size={22}
                  variant="mini"
                  interactive
                />
              </div>
              <Link
                href="/"
                onClick={emitNavBreeze}
                className="text-[15px] font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]"
              >
                Latent Space
              </Link>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleSearch ? (
                <button
                  type="button"
                  onClick={onToggleSearch}
                  className={
                    isSearchOpen
                      ? 'veld-btn-primary veld-btn-sm !px-2.5'
                      : 'veld-btn veld-btn-sm !px-2.5'
                  }
                  aria-label="Toggle search"
                >
                  {isSearchOpen ? <X className="w-3.5 h-3.5" /> : <Search className="w-3.5 h-3.5" />}
                </button>
              ) : (
                <Link
                  href="/?search=1"
                  className="veld-btn veld-btn-sm !px-2.5"
                  aria-label="Search tickers"
                >
                  <Search className="w-3.5 h-3.5" />
                </Link>
              )}

              <Link
                href="/saved"
                onClick={emitNavBreeze}
                aria-current={normalizedActive === 'saved' ? 'page' : undefined}
                className={
                  normalizedActive === 'saved'
                    ? 'veld-btn-primary veld-btn-sm !px-2.5'
                    : 'veld-btn veld-btn-sm !px-2.5'
                }
                title="Saved dossier"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#C47A1E] dark:text-[#E5B24C]" />
                <span className="font-mono text-[11px] tabular-nums">{savedCount}</span>
              </Link>

              <ThemeToggle />
            </div>
          </div>

          <nav
            aria-label="Mobile Navigation"
            className="grid grid-cols-4 gap-1 mt-2.5 rounded-[12px] border border-[#1A4B2E]/[0.08] dark:border-[#8ED29E]/[0.14] bg-[#D9EAE0]/[0.58] dark:bg-[#132B1F]/[0.82] p-[3px]"
          >
            {PRIMARY_TABS.map((tab) => {
              const isActive = normalizedActive === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  onClick={emitNavBreeze}
                  aria-current={isActive ? 'page' : undefined}
                  title={tab.title}
                  className={`h-8 flex items-center justify-center rounded-[9px] text-[12px] font-medium tracking-[-0.012em] transition-all ${
                    isActive
                      ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                      : 'text-[#486253] dark:text-[#9BC0A8]'
                  }`}
                >
                  {tab.mobileLabel}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            3. OPTIONAL INLINE SEARCH BAR (Frosted Dew Glass)
        ───────────────────────────────────────────────────────────── */}
        {isSearchOpen && onSearch && (
          <div className="mt-2.5 flex items-center justify-between gap-3 rounded-[12px] border border-[#18442A]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/[0.85] dark:bg-[#11271C]/[0.88] px-3.5 py-2 shadow-xs veld-view-enter">
            <Search className="w-4 h-4 text-[#4D6B59] dark:text-[#8CB89C] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Filter articles, papers, labs, or topics (Esc to close)..."
              className="w-full bg-transparent text-[13px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D] dark:placeholder-[#8CB89C]/70 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearch('')}
                className="veld-btn-ghost !h-7 !px-2 text-[11px]"
                title="Clear search"
              >
                Clear
              </button>
            )}
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────
            4. SUB-NAVIGATION CHILDREN (e.g. News Lab / Type Filters)
        ───────────────────────────────────────────────────────────── */}
        {children}
      </div>
    </header>
  );
}
