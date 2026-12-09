'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { CodexCategory, CodexLevel } from '@/types/codex';
import { searchCodex, getCodexEntryById, EnrichedCodexEntry } from '@/lib/codex-engine';
import articlesData from '../../../data/articles.json';
import CodexDetailModal from '@/components/CodexDetailModal';
import Footer from '@/components/Footer';
import GlobalHeader from '@/components/GlobalHeader';
import { triggerWindGust } from '@/lib/meadow-world';

const CATEGORIES: { id: CodexCategory | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All Categories' },
  { id: 'FOUNDATIONS', label: 'Foundations' },
  { id: 'ARCHITECTURES', label: 'Architectures' },
  { id: 'TRAINING_ALIGNMENT', label: 'Training & Alignment' },
  { id: 'INFERENCE_SYSTEMS', label: 'Inference & Systems' },
  { id: 'FRONTIER_REASONING', label: 'Frontier Reasoning' },
];

const CATEGORY_LABELS: Record<CodexCategory, string> = {
  FOUNDATIONS: 'Foundations',
  ARCHITECTURES: 'Architectures',
  TRAINING_ALIGNMENT: 'Training & Alignment',
  INFERENCE_SYSTEMS: 'Inference & Systems',
  FRONTIER_REASONING: 'Frontier Reasoning',
};

const LEVELS: { id: CodexLevel | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'BEGINNER', label: 'Intro' },
  { id: 'INTERMEDIATE', label: 'Core' },
  { id: 'FRONTIER', label: 'Deep' },
];

function CodexContent() {
  const searchParams = useSearchParams();
  const initialConcept = searchParams.get('concept') || searchParams.get('term') || null;

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CodexCategory | 'ALL'>('ALL');
  const [selectedLevel, setSelectedLevel] = useState<CodexLevel | 'ALL'>('ALL');
  const [selectedEntry, setSelectedEntry] = useState<EnrichedCodexEntry | null>(null);

  useEffect(() => {
    if (initialConcept) {
      const found = getCodexEntryById(initialConcept, articlesData);
      if (found) {
        setSelectedEntry(found);
      }
    }
  }, [initialConcept]);

  const results = useMemo(() => {
    return searchCodex(
      {
        query,
        category: selectedCategory,
        level: selectedLevel,
      },
      articlesData
    );
  }, [query, selectedCategory, selectedLevel]);

  const handleSelectRelated = (id: string) => {
    const target = getCodexEntryById(id, articlesData);
    if (target) {
      setSelectedEntry(target);
    }
  };

  return (
    <div className="min-h-screen bg-transparent text-[#14261B] dark:text-[#EAF6EC] flex flex-col">
      <GlobalHeader active="codex" />

      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-8 pt-5 sm:pt-7 pb-28 md:pb-24 veld-view-enter space-y-5 sm:space-y-6">
        {/* Compact Header */}
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]">
            AI Codex
          </h1>
          <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] mt-1">
            Plain-English guide to AI concepts, models, and math.
          </p>
        </div>

        {/* Single-Row Filter Bar (mobile-first touch targets + zero iOS auto-zoom) */}
        <div className="veld-glass p-2.5 sm:p-3 flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 flex items-center h-10 md:h-9 rounded-[10px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/85 dark:bg-[#0D2117]/80 focus-within:border-[#2F6140] dark:focus-within:border-[#6EA456] transition-colors">
            <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#647C6D] dark:text-[#8CB89C] ml-3 mr-2 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search concepts (Attention, MoE, DPO, KV Cache…)"
              className="w-full h-full bg-transparent text-base sm:text-sm text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D]/80 dark:placeholder-[#8CB89C]/70 focus:outline-none pr-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[7px] text-[#647C6D] hover:text-[#14261B] dark:hover:text-[#EAF6EC] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Single Category Dropdown */}
          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value as CodexCategory | 'ALL');
              triggerWindGust({ strength: 0.45, tint: 'emerald' });
            }}
            className="h-10 md:h-9 py-0 leading-normal rounded-[10px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/85 dark:bg-[#0D2117]/85 px-3 text-[13px] md:text-[12.5px] font-medium text-[#14261B] dark:text-[#EAF6EC] cursor-pointer focus:outline-none focus:border-[#2F6140] shrink-0"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>

          {/* Compact Level Segmented Switch */}
          <div
            role="tablist"
            aria-label="Filter by complexity level"
            className="grid grid-cols-4 w-full md:w-auto md:inline-flex items-center gap-0.5 rounded-[11px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.16] bg-[#D9EAE0]/[0.55] dark:bg-[#0D2117]/[0.70] p-[3px] shrink-0"
          >
            {LEVELS.map((lvl) => {
              const isSelected = selectedLevel === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setSelectedLevel(lvl.id);
                    triggerWindGust({ strength: 0.45, tint: 'emerald' });
                  }}
                  className={`min-h-[34px] md:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-[8px] text-[12.5px] font-medium transition-all cursor-pointer whitespace-nowrap text-center ${
                    isSelected
                      ? 'bg-white/95 dark:bg-[#1B422A] text-[#14261B] dark:text-[#EAF6EC] shadow-xs font-semibold'
                      : 'text-[#3D5546] dark:text-[#A4C2AF] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
                  }`}
                >
                  {lvl.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Airy 1-Col Mobile / 3-Col Desktop Concept Cards */}
        {results.length === 0 ? (
          <div className="veld-glass p-10 sm:p-12 text-center max-w-md mx-auto space-y-3">
            <p className="text-[14px] text-[#3D5546] dark:text-[#A4C2AF]">
              No concepts found matching &ldquo;{query}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedCategory('ALL');
                setSelectedLevel('ALL');
              }}
              className="veld-btn veld-btn-sm"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {results.map((entry) => {
              const categoryLabel =
                CATEGORY_LABELS[entry.category] ||
                entry.category
                  .toLowerCase()
                  .replace(/_/g, ' ')
                  .replace(/\b\w/g, (c) => c.toUpperCase());

              return (
                <article
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className="veld-glass p-4 sm:p-6 cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                >
                  <div className="text-[11.5px] font-medium text-[#4D6B59] dark:text-[#8CB89C] mb-1.5">
                    {categoryLabel}
                  </div>
                  <h2 className="text-[16.5px] sm:text-[17px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors break-words">
                    {entry.title}
                  </h2>
                  <p className="mt-2 text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed line-clamp-2 break-words">
                    {entry.summary}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {selectedEntry && (
        <CodexDetailModal
          entry={selectedEntry}
          onClose={() => setSelectedEntry(null)}
          onSelectRelated={handleSelectRelated}
        />
      )}

      <Footer />
    </div>
  );
}

export default function CodexPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-[1280px] mx-auto px-6 py-16 text-[13px] text-[#647C6D] dark:text-[#8CB89C]">
          Loading Codex…
        </div>
      }
    >
      <CodexContent />
    </Suspense>
  );
}
