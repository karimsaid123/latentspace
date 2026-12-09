'use client';

import React, { useRef, useState, useEffect, memo } from 'react';
import { Activity, RefreshCw, Search, X } from 'lucide-react';
import GlobalHeader from './GlobalHeader';
import VectorPulse from './VectorPulse';
import type { VectorPulseSnapshot } from '@/types';

interface MinimalNavProps {
  selectedLab: string;
  onSelectLab: (lab: string) => void;
  selectedType: 'ALL' | 'DISPATCH' | 'RESEARCH_PAPER';
  onSelectType: (type: 'ALL' | 'DISPATCH' | 'RESEARCH_PAPER') => void;
  searchQuery: string;
  onSearch: (q: string) => void;
  onSync: () => void;
  isSyncing: boolean;
  totalArticles: number;
  lastSyncedTime?: number;
  lastSyncedText?: string;
  savedCount?: number;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  onOpenBenchmarks?: () => void;
  vectorPulse?: VectorPulseSnapshot;
  selectedVectorId?: string | null;
  onSelectVector?: (vectorId: string | null) => void;
}

export const LAB_FILTERS = [
  { id: 'All', label: 'All Sources' },
  { id: 'OpenAI', label: 'OpenAI' },
  { id: 'Anthropic', label: 'Anthropic' },
  { id: 'Google DeepMind', label: 'Google DeepMind' },
  { id: 'NVIDIA', label: 'NVIDIA' },
  { id: 'Meta AI', label: 'Meta AI' },
  { id: 'SpaceX & xAI', label: 'xAI' },
  { id: 'DeepSeek', label: 'DeepSeek' },
  { id: 'Mistral AI', label: 'Mistral' },
  { id: 'Moonshot AI', label: 'Moonshot' },
];

const MinimalNav = memo(function MinimalNav({
  selectedLab,
  onSelectLab,
  selectedType,
  onSelectType,
  searchQuery,
  onSearch,
  onSync,
  isSyncing,
  lastSyncedTime = 0,
  isSearchOpen,
  setIsSearchOpen,
  vectorPulse,
  selectedVectorId = null,
  onSelectVector,
}: MinimalNavProps) {
  const pulsePopoverRef = useRef<HTMLDivElement>(null);
  const pulseTriggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isPulseOpen, setIsPulseOpen] = useState(false);

  // Focus inline search when '/' keyboard shortcut sets isSearchOpen
  useEffect(() => {
    if (isSearchOpen) {
      searchInputRef.current?.focus();
    }
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isPulseOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (pulsePopoverRef.current?.contains(target)) return;
      if (pulseTriggerRef.current?.contains(target)) return;
      setIsPulseOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPulseOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPulseOpen]);

  const activeVector =
    selectedVectorId && vectorPulse
      ? vectorPulse.vectors.find((v) => v.id === selectedVectorId)
      : undefined;

  return (
    <>
      <GlobalHeader active="feed" />

      <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 pt-5 sm:pt-7 pb-2 relative">
        {/* Compact Page Header */}
        <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]">
            Tech &amp; AI News
          </h1>

          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="veld-btn veld-btn-sm min-h-[36px] shrink-0"
            title="Refresh latest news"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        </div>

        {/* Clean Mobile-First Single-Bar Toolbar */}
        <div className="veld-glass p-2.5 sm:p-3 flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {/* Segmented Type Switch (full-width 3-col on mobile, inline on desktop) */}
          <div
            role="tablist"
            aria-label="Filter news type"
            className="grid grid-cols-3 md:inline-flex items-center gap-0.5 rounded-[11px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.16] bg-[#D9EAE0]/[0.55] dark:bg-[#0D2117]/[0.70] p-[3px] shrink-0"
          >
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'DISPATCH', label: 'News' },
                { id: 'RESEARCH_PAPER', label: 'Research' },
              ] as const
            ).map((opt) => {
              const isSelected = selectedType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => onSelectType(opt.id)}
                  className={`min-h-[34px] md:min-h-0 px-3 py-1.5 rounded-[8px] text-[13px] md:text-[12.5px] font-medium transition-all cursor-pointer whitespace-nowrap text-center ${
                    isSelected
                      ? 'bg-white/95 dark:bg-[#1B422A] text-[#14261B] dark:text-[#EAF6EC] shadow-xs font-semibold'
                      : 'text-[#3D5546] dark:text-[#A4C2AF] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Search Input (text-base on mobile prevents iOS Safari auto-zoom) */}
          <div className="relative flex-1 flex items-center h-10 md:h-9 rounded-[10px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/85 dark:bg-[#0D2117]/80 focus-within:border-[#2F6140] dark:focus-within:border-[#6EA456] transition-colors">
            <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#647C6D] dark:text-[#8CB89C] ml-3 mr-2 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setIsSearchOpen(true)}
              onBlur={() => setIsSearchOpen(false)}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search headlines or topics…"
              className="w-full h-full bg-transparent text-base sm:text-sm text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D]/80 dark:placeholder-[#8CB89C]/70 focus:outline-none pr-9"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearch('')}
                className="absolute right-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[7px] text-[#647C6D] hover:text-[#14261B] dark:hover:text-[#EAF6EC] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Source Dropdown + Trends Trigger (paired cleanly on mobile, inline on desktop) */}
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Filter by lab or source"
              value={selectedLab === 'SAVED' ? 'All' : selectedLab}
              onChange={(e) => onSelectLab(e.target.value)}
              className="flex-1 md:flex-initial h-10 md:h-9 py-0 leading-normal rounded-[10px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/85 dark:bg-[#0D2117]/85 px-3 text-[13px] md:text-[12.5px] font-medium text-[#14261B] dark:text-[#EAF6EC] cursor-pointer focus:outline-none focus:border-[#2F6140] min-w-0"
            >
              {LAB_FILTERS.map((lab) => (
                <option key={lab.id} value={lab.id}>
                  {lab.label}
                </option>
              ))}
            </select>

            {vectorPulse && onSelectVector && (
              <button
                ref={pulseTriggerRef}
                type="button"
                aria-expanded={isPulseOpen}
                onClick={() => setIsPulseOpen((prev) => !prev)}
                className={`h-10 md:h-9 px-3 shrink-0 ${
                  activeVector || isPulseOpen ? 'veld-chip veld-chip-active' : 'veld-btn-ghost'
                }`}
                title="Trending research topics"
              >
                <Activity className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
                <span>{activeVector ? activeVector.label : 'Trends'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Floating Research Vector Pulse Popover */}
        {isPulseOpen && vectorPulse && onSelectVector && (
          <div
            ref={pulsePopoverRef}
            className="absolute right-4 sm:right-8 left-4 sm:left-auto sm:w-[520px] top-full mt-1 z-40"
          >
            <VectorPulse
              snapshot={vectorPulse}
              selectedVectorId={selectedVectorId}
              onSelectVector={onSelectVector}
              onClose={() => setIsPulseOpen(false)}
              lastSyncedTime={lastSyncedTime}
            />
          </div>
        )}
      </div>
    </>
  );
});

export default MinimalNav;
