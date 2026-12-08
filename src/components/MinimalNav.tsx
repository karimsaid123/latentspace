'use client';

import React, { useRef, useState, useEffect, memo } from 'react';
import { Activity } from 'lucide-react';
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
  { id: 'All', label: 'All Labs' },
  { id: 'OpenAI', label: 'OpenAI' },
  { id: 'Google DeepMind', label: 'DeepMind' },
  { id: 'Anthropic', label: 'Anthropic' },
  { id: 'SpaceX & xAI', label: 'xAI' },
  { id: 'DeepSeek', label: 'DeepSeek' },
  { id: 'Mistral AI', label: 'Mistral' },
  { id: 'Moonshot AI', label: 'Moonshot' },
  { id: 'Meta AI', label: 'Meta AI' },
  { id: 'NVIDIA', label: 'NVIDIA' },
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
  const [isPulseOpen, setIsPulseOpen] = useState(false);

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
    <GlobalHeader
      active="feed"
      onToggleSearch={() => setIsSearchOpen(!isSearchOpen)}
      isSearchOpen={isSearchOpen}
      searchQuery={searchQuery}
      onSearch={onSearch}
      isSyncing={isSyncing}
      lastSyncedTime={lastSyncedTime}
      onSync={onSync}
    >
      {/* Botanical Filter Row: Labs + Publication Format + Vector Pulse */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 mt-3 pt-3 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
        {/* Lab Sector Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="veld-eyebrow mr-1 shrink-0">Lab</span>
          {LAB_FILTERS.map((lab) => {
            const isSelected = selectedLab === lab.id;
            return (
              <button
                key={lab.id}
                type="button"
                onClick={() => onSelectLab(lab.id)}
                className={isSelected ? 'veld-chip veld-chip-active' : 'veld-chip'}
              >
                {lab.label}
              </button>
            );
          })}
        </div>

        {/* Publication Type Segmented Rail & Vector Pulse Trigger */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap pt-2 lg:pt-0 border-t lg:border-t-0 border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
          <div className="inline-flex items-center gap-0.5 rounded-[11px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.16] bg-[#D9EAE0]/[0.55] dark:bg-[#0D2117]/[0.70] p-[3px]">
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
                  onClick={() => onSelectType(opt.id)}
                  className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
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

          {vectorPulse && onSelectVector && (
            <button
              ref={pulseTriggerRef}
              type="button"
              aria-expanded={isPulseOpen}
              onClick={() => setIsPulseOpen((prev) => !prev)}
              className={activeVector || isPulseOpen ? 'veld-chip veld-chip-active' : 'veld-chip'}
              title="Research Vector Pulse"
            >
              <Activity className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#72C8A4]" />
              <span>{activeVector ? activeVector.label : 'Pulse'}</span>
              {activeVector && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#C47A1E] dark:bg-[#E5B24C]" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Floating Research Vector Pulse Popover */}
      {isPulseOpen && vectorPulse && onSelectVector && (
        <div
          ref={pulsePopoverRef}
          className="absolute right-4 sm:right-8 lg:right-10 left-4 sm:left-auto sm:w-[540px] lg:w-[580px] top-full mt-2 z-40"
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
    </GlobalHeader>
  );
});

export default MinimalNav;
