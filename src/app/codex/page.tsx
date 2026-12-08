'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Search, ArrowRight, X } from 'lucide-react';
import { CodexCategory, CodexLevel } from '@/types/codex';
import { searchCodex, getCodexEntryById, EnrichedCodexEntry } from '@/lib/codex-engine';
import articlesData from '../../../data/articles.json';
import CodexDetailModal from '@/components/CodexDetailModal';
import Footer from '@/components/Footer';
import GlobalHeader from '@/components/GlobalHeader';
import ScrollReveal from '@/components/ScrollReveal';
import { triggerWindGust } from '@/lib/meadow-world';

const CATEGORIES: { id: CodexCategory | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All Concepts' },
  { id: 'FOUNDATIONS', label: 'Foundations' },
  { id: 'ARCHITECTURES', label: 'Architectures' },
  { id: 'TRAINING_ALIGNMENT', label: 'Training & Alignment' },
  { id: 'INFERENCE_SYSTEMS', label: 'Inference & Systems' },
  { id: 'FRONTIER_REASONING', label: 'Frontier Reasoning' },
];

const LEVELS: { id: CodexLevel | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All Levels' },
  { id: 'BEGINNER', label: 'Beginner' },
  { id: 'INTERMEDIATE', label: 'Intermediate' },
  { id: 'FRONTIER', label: 'Frontier' },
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

      <main className="flex-1 max-w-[1440px] mx-auto w-full px-5 sm:px-10 pt-8 pb-24 veld-view-enter space-y-8">
        {/* Frosted Header & Filter Panel */}
        <ScrollReveal yOffset={12}>
          <section className="veld-glass-strong veld-cloud-glow p-6 sm:p-8 space-y-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
              <div>
                <span className="veld-eyebrow block mb-1.5">Technical Reference</span>
                <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC]">
                  LatentSpace Codex
                </h1>
              </div>
              <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] max-w-xl leading-relaxed">
                Foundational mathematics, neural architectures, alignment protocols, and inference systems — linked directly to landmark arXiv papers.
              </p>
            </div>

            {/* Instant Search Bar */}
            <div className="relative flex items-center rounded-[13px] border border-[#163E26]/[0.14] dark:border-[#8ED29E]/[0.22] bg-white/85 dark:bg-[#0D2117]/80 shadow-xs focus-within:border-[#2F6140] dark:focus-within:border-[#6EA456] transition-colors">
              <div className="pl-4 pr-2.5 text-[#647C6D] dark:text-[#8CB89C]">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search concepts (e.g. Attention, MoE, DPO, KV Cache, FlashAttention)…"
                className="w-full py-3 pr-10 bg-transparent text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D]/80 dark:placeholder-[#8CB89C]/70 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="mr-2 veld-btn-ghost h-7 px-2 text-[11.5px]"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category & Complexity Filter Chips (wrap cleanly) */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="veld-eyebrow mr-1 shrink-0">Category</span>
                {CATEGORIES.map((cat) => {
                  const isSelected = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        triggerWindGust({
                          xNorm: 0.3,
                          yNorm: 0.92,
                          strength: 0.45,
                          direction: 1,
                          tint: 'emerald',
                        });
                      }}
                      className={isSelected ? 'veld-chip veld-chip-active' : 'veld-chip'}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="veld-eyebrow mr-1 shrink-0">Level</span>
                {LEVELS.map((lvl) => {
                  const isSelected = selectedLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => {
                        setSelectedLevel(lvl.id);
                        triggerWindGust({
                          xNorm: 0.45,
                          yNorm: 0.92,
                          strength: 0.45,
                          direction: 1,
                          tint: 'emerald',
                        });
                      }}
                      className={isSelected ? 'veld-chip veld-chip-active' : 'veld-chip'}
                    >
                      {lvl.label}
                    </button>
                  );
                })}

                <div className="ml-auto font-mono tabular-nums text-[11.5px] text-[#647C6D] dark:text-[#8CB89C] hidden md:block">
                  {results.length} {results.length === 1 ? 'specification' : 'specifications'}
                </div>
              </div>
            </div>
          </section>
        </ScrollReveal>

        {/* Results Grid */}
        <section>
          {results.length === 0 ? (
            <div className="veld-glass p-14 text-center max-w-lg mx-auto space-y-3">
              <span className="veld-eyebrow block">No Matches</span>
              <p className="text-[14px] text-[#3D5546] dark:text-[#A4C2AF]">
                No concepts found matching &ldquo;{query}&rdquo;.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedCategory('ALL');
                    setSelectedLevel('ALL');
                  }}
                  className="veld-btn"
                >
                  Reset all filters
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {results.map((entry) => {
                const levelColor = {
                  BEGINNER:
                    'bg-[#E2F5E9] dark:bg-[#1B422A]/85 text-[#2C734B] dark:text-[#72C8A4] border-[#2C734B]/22',
                  INTERMEDIATE:
                    'bg-[#E2F4FA] dark:bg-[#163442]/85 text-[#297B9F] dark:text-[#58B4D4] border-[#297B9F]/22',
                  FRONTIER:
                    'bg-[#FDF5E5] dark:bg-[#3A2B14]/80 text-[#8E540E] dark:text-[#E5B24C] border-[#C47A1E]/25',
                }[entry.level];

                const categoryLabel = entry.category
                  .toLowerCase()
                  .replace(/_/g, ' ')
                  .replace(/\b\w/g, (c) => c.toUpperCase());

                return (
                  <article
                    key={entry.id}
                    onClick={() => setSelectedEntry(entry)}
                    className="veld-glass p-5 sm:p-6 cursor-pointer flex flex-col justify-between group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
                        <span className="veld-eyebrow truncate">{categoryLabel}</span>
                        <span
                          className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-[7px] border shrink-0 ${levelColor}`}
                        >
                          {entry.level.charAt(0) + entry.level.slice(1).toLowerCase()}
                        </span>
                      </div>

                      <div className="pt-3.5 pb-1">
                        <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors">
                          {entry.title}
                        </h3>
                        {entry.acronym && (
                          <span className="font-mono text-[11px] text-[#647C6D] dark:text-[#8CB89C] block mt-0.5">
                            {entry.acronym}
                          </span>
                        )}
                        <p className="mt-2.5 text-[13px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed line-clamp-3">
                          {entry.summary}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] mt-4 flex items-center justify-between text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                      <div className="flex items-center gap-2 flex-wrap">
                        {entry.canonicalPaper && (
                          <span
                            className="font-mono tabular-nums text-[10.5px] px-2 py-0.5 rounded-[6px] bg-[#F0F8F1]/80 dark:bg-[#132B1F]/70 border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.15]"
                            title={entry.canonicalPaper.title}
                          >
                            arXiv:{entry.canonicalPaper.arxivId || 'Paper'}
                          </span>
                        )}
                        {entry.mentionsCount > 0 && (
                          <span className="font-mono tabular-nums text-[11px] font-medium text-[#C47A1E] dark:text-[#E5B24C]">
                            {entry.mentionsCount} mentions
                          </span>
                        )}
                      </div>

                      <span className="font-semibold text-[#1F5134] dark:text-[#72C8A4] inline-flex items-center gap-1 shrink-0">
                        <span>Inspect</span>
                        <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-1" />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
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
        <div className="max-w-[1440px] mx-auto px-6 py-16 veld-eyebrow">Loading Codex…</div>
      }
    >
      <CodexContent />
    </Suspense>
  );
}
