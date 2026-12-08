'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { Bookmark, BookmarkCheck, Search, ArrowRight, X } from 'lucide-react';
import { Article } from '@/types';
import { useSavedArticles } from '@/lib/saved-storage';
import EditorialModal from '@/components/EditorialModal';
import { getCompanyBrand, CompanyLogo } from '@/components/CompanyBrand';
import Footer from '@/components/Footer';
import GlobalHeader from '@/components/GlobalHeader';
import { triggerWindGust } from '@/lib/meadow-world';

type FormatFilter = 'ALL' | 'DISPATCH' | 'RESEARCH_PAPER';
type SortOption = 'NEWEST_SAVED' | 'OLDEST_SAVED' | 'PUBLISHED_DATE' | 'ALPHABETICAL';

const LAB_FILTER_OPTIONS = [
  'All Labs',
  'OpenAI',
  'Google DeepMind',
  'Anthropic',
  'SpaceX & xAI',
  'DeepSeek',
  'Mistral AI',
  'Moonshot AI',
  'Meta AI',
  'NVIDIA',
];

function formatSavedTime(timestamp: number): string {
  if (!timestamp) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatPubDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}

export default function SavedPage() {
  const { savedItems, removeSave, toggleSave, save, reconcile, count, isMounted } =
    useSavedArticles();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedFormat, setSelectedFormat] = useState<FormatFilter>('ALL');
  const [selectedLab, setSelectedLab] = useState<string>('All Labs');
  const [selectedSort, setSelectedSort] = useState<SortOption>('NEWEST_SAVED');
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);

  const savedItemsRef = useRef(savedItems);
  savedItemsRef.current = savedItems;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    async function loadArticlesForReconciliation() {
      try {
        const res = await fetch('/api/news');
        if (res.ok) {
          const data = await res.json();
          if (data.articles && data.articles.length > 0) {
            reconcile(data.articles);
          }
        }
      } catch (_) {}
    }
    loadArticlesForReconciliation();
  }, [reconcile]);

  const initialDeepLinkChecked = useRef(false);
  useEffect(() => {
    if (initialDeepLinkChecked.current || typeof window === 'undefined' || !savedItems.length)
      return;
    initialDeepLinkChecked.current = true;
    const params = new URLSearchParams(window.location.search);
    const articleId = params.get('article');
    if (articleId) {
      const found = savedItems.find((item) => item.id === articleId);
      if (found) {
        setSelectedArticle(found.article);
      }
    }
  }, [savedItems]);

  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const articleId = params.get('article');
      if (articleId) {
        const found = savedItemsRef.current.find((item) => item.id === articleId);
        setSelectedArticle(found?.article || null);
      } else {
        setSelectedArticle(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleOpenArticle = useCallback((article: Article) => {
    setSelectedArticle(article);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('article', article.id);
      window.history.pushState({ articleId: article.id }, '', url.toString());
    }
  }, []);

  const handleCloseArticle = useCallback(() => {
    setSelectedArticle(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('article')) {
        url.searchParams.delete('article');
        const newSearch = url.searchParams.toString();
        window.history.pushState({}, '', url.pathname + (newSearch ? `?${newSearch}` : ''));
      }
    }
  }, []);

  const filteredItems = useMemo(() => {
    let list = [...savedItems];

    if (selectedFormat === 'DISPATCH') {
      list = list.filter((i) => i.article.entryType !== 'RESEARCH_PAPER');
    } else if (selectedFormat === 'RESEARCH_PAPER') {
      list = list.filter((i) => i.article.entryType === 'RESEARCH_PAPER');
    }

    if (selectedLab !== 'All Labs') {
      list = list.filter((i) => i.article.lab === selectedLab);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((i) => {
        const art = i.article;
        const inTitle = (art.title || '').toLowerCase().includes(q);
        const inSnippet = (art.contentSnippet || '').toLowerCase().includes(q);
        const inTldr = (art.aiSummary?.tldr || '').toLowerCase().includes(q);
        const inLab = (art.lab || '').toLowerCase().includes(q);
        const inSource = (art.source?.name || '').toLowerCase().includes(q);
        const inAuthor = (art.author || '').toLowerCase().includes(q);
        const inCategory = (art.category || '').toLowerCase().includes(q);
        return inTitle || inSnippet || inTldr || inLab || inSource || inAuthor || inCategory;
      });
    }

    if (selectedSort === 'NEWEST_SAVED') {
      list.sort((a, b) => b.savedAt - a.savedAt);
    } else if (selectedSort === 'OLDEST_SAVED') {
      list.sort((a, b) => a.savedAt - b.savedAt);
    } else if (selectedSort === 'PUBLISHED_DATE') {
      list.sort(
        (a, b) => new Date(b.article.pubDate).getTime() - new Date(a.article.pubDate).getTime()
      );
    } else if (selectedSort === 'ALPHABETICAL') {
      list.sort((a, b) => a.article.title.localeCompare(b.article.title));
    }

    return list;
  }, [savedItems, selectedFormat, selectedLab, searchQuery, selectedSort]);

  const newsCount = useMemo(() => {
    return savedItems.filter((i) => i.article.entryType !== 'RESEARCH_PAPER').length;
  }, [savedItems]);

  const researchCount = useMemo(() => {
    return savedItems.filter((i) => i.article.entryType === 'RESEARCH_PAPER').length;
  }, [savedItems]);

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[#14261B] dark:text-[#EAF6EC]">
      <GlobalHeader active="saved" />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-10 pt-8 pb-24 veld-view-enter space-y-6">
        {/* Header & Stats Strip */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div>
            <span className="veld-eyebrow block mb-1.5">Personal Reading List</span>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC]">
              Saved Library
            </h1>
          </div>

          <div className="veld-glass inline-grid grid-cols-3 divide-x divide-[#163E26]/[0.09] dark:divide-[#8ED29E]/[0.14] self-start md:self-auto">
            <div className="px-4 py-2.5 text-center">
              <span className="veld-eyebrow block">Total</span>
              <span className="font-mono tabular-nums text-[17px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                {count}
              </span>
            </div>
            <div className="px-4 py-2.5 text-center">
              <span className="veld-eyebrow block">News</span>
              <span className="font-mono tabular-nums text-[17px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                {newsCount}
              </span>
            </div>
            <div className="px-4 py-2.5 text-center">
              <span className="veld-eyebrow block">Research</span>
              <span className="font-mono tabular-nums text-[17px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                {researchCount}
              </span>
            </div>
          </div>
        </section>

        {/* Search & Filter Panel */}
        <section className="veld-glass p-4 sm:p-5 select-none space-y-4">
          <div className="relative flex items-center rounded-[12px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.20] bg-white/85 dark:bg-[#0D2117]/80 focus-within:border-[#2F6140] dark:focus-within:border-[#6EA456] transition-colors">
            <div className="pl-3.5 pr-2 text-[#647C6D] dark:text-[#8CB89C]">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved stories by title, lab, abstract, or author…"
              className="w-full py-2.5 pr-10 bg-transparent text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D]/80 dark:placeholder-[#8CB89C]/70 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mr-2 veld-btn-ghost h-7 px-2 text-[11px]"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Format Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="veld-eyebrow mr-1">Format</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedFormat('ALL');
                  triggerWindGust({ strength: 0.45, tint: 'emerald' });
                }}
                className={selectedFormat === 'ALL' ? 'veld-chip veld-chip-active' : 'veld-chip'}
              >
                All <span className="font-mono tabular-nums opacity-75">({count})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedFormat('DISPATCH');
                  triggerWindGust({ strength: 0.45, tint: 'emerald' });
                }}
                className={
                  selectedFormat === 'DISPATCH' ? 'veld-chip veld-chip-active' : 'veld-chip'
                }
              >
                News <span className="font-mono tabular-nums opacity-75">({newsCount})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedFormat('RESEARCH_PAPER');
                  triggerWindGust({ strength: 0.45, tint: 'emerald' });
                }}
                className={
                  selectedFormat === 'RESEARCH_PAPER' ? 'veld-chip veld-chip-active' : 'veld-chip'
                }
              >
                Research{' '}
                <span className="font-mono tabular-nums opacity-75">({researchCount})</span>
              </button>
            </div>

            {/* Lab & Sort Selects */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-[12px]">
                <span className="veld-eyebrow">Lab</span>
                <select
                  value={selectedLab}
                  onChange={(e) => setSelectedLab(e.target.value)}
                  className="rounded-[9px] border border-[#163E26]/[0.14] dark:border-[#8ED29E]/[0.20] bg-white/85 dark:bg-[#0D2117]/85 px-2.5 py-1.5 text-[12px] font-medium text-[#14261B] dark:text-[#EAF6EC] cursor-pointer focus:outline-none focus:border-[#2F6140]"
                >
                  {LAB_FILTER_OPTIONS.map((lab) => (
                    <option key={lab} value={lab}>
                      {lab}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 text-[12px]">
                <span className="veld-eyebrow">Sort</span>
                <select
                  value={selectedSort}
                  onChange={(e) => setSelectedSort(e.target.value as SortOption)}
                  className="rounded-[9px] border border-[#163E26]/[0.14] dark:border-[#8ED29E]/[0.20] bg-white/85 dark:bg-[#0D2117]/85 px-2.5 py-1.5 text-[12px] font-medium text-[#14261B] dark:text-[#EAF6EC] cursor-pointer focus:outline-none focus:border-[#2F6140]"
                >
                  <option value="NEWEST_SAVED">Newest saved</option>
                  <option value="OLDEST_SAVED">Oldest saved</option>
                  <option value="PUBLISHED_DATE">Published date</option>
                  <option value="ALPHABETICAL">Title (A–Z)</option>
                </select>
              </label>
            </div>
          </div>
        </section>

        {/* Saved Items List / Empty States */}
        {savedItems.length === 0 ? (
          <div className="veld-glass p-12 sm:p-16 text-center max-w-xl mx-auto space-y-4">
            <div className="w-12 h-12 mx-auto rounded-[14px] veld-well flex items-center justify-center">
              <Bookmark className="w-5 h-5 text-[#2F6140] dark:text-[#72C8A4]" />
            </div>
            <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC]">
              No saved entries yet
            </h2>
            <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed">
              Bookmark any news briefing or research paper while reading to keep it in your personal library.
            </p>
            <div className="pt-2">
              <Link href="/news" className="veld-btn-primary">
                <span>Browse News &amp; Research</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="veld-glass p-12 text-center max-w-lg mx-auto space-y-3">
            <span className="veld-eyebrow block">No Matching Items</span>
            <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF]">
              No saved entries match &ldquo;{searchQuery}&rdquo; with your current filters.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedFormat('ALL');
                  setSelectedLab('All Labs');
                }}
                className="veld-btn"
              >
                Reset filters
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredItems.map(({ id, savedAt, article }, index) => {
              const isResearch = article.entryType === 'RESEARCH_PAPER';
              const labBrand = getCompanyBrand(article.lab || article.source?.name);
              const excerpt = (article.aiSummary?.tldr || article.contentSnippet || '')
                .split(/\n{2,}/)[0]
                .trim();

              return (
                <article
                  key={`${id}_${savedAt}_${index}`}
                  className="veld-glass p-5 sm:p-6 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="flex-1 min-w-0 md:pr-4">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-[#647C6D] dark:text-[#8CB89C] mb-2">
                      <span
                        className={`px-2 py-0.5 rounded-[7px] border font-semibold text-[11px] ${
                          isResearch
                            ? 'bg-[#DFF0E4] dark:bg-[#1B422A]/85 text-[#154027] dark:text-[#CBEAD3] border-[#2F6140]/22'
                            : 'bg-[#E2F4FA] dark:bg-[#163442]/80 text-[#297B9F] dark:text-[#58B4D4] border-[#297B9F]/22'
                        }`}
                      >
                        {isResearch ? 'Research' : 'News'}
                      </span>

                      {article.lab && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#14261B] dark:text-[#EAF6EC]">
                          <CompanyLogo brandId={labBrand.id} className="w-3 h-3 shrink-0" />
                          <span>{article.lab}</span>
                        </span>
                      )}

                      <span>·</span>
                      <span className="truncate max-w-[160px] sm:max-w-none">
                        {article.source?.name || 'LatentSpace'}
                      </span>

                      {article.arxivId && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums text-[11px] text-[#2B4736] dark:text-[#CBEAD3]">
                            {article.arxivId}
                          </span>
                        </>
                      )}

                      <span>·</span>
                      <span className="font-mono tabular-nums text-[11px]">
                        {formatPubDate(article.pubDate)}
                      </span>
                    </div>

                    <h2
                      onClick={() => handleOpenArticle(article)}
                      className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#1F5134] dark:hover:text-[#CBEAD3] cursor-pointer leading-snug mb-1.5 transition-colors"
                    >
                      {article.title}
                    </h2>

                    {excerpt && (
                      <p className="text-[13px] text-[#3D5546] dark:text-[#A4C2AF] line-clamp-2 leading-relaxed">
                        {excerpt}
                      </p>
                    )}
                  </div>

                  {/* Right Column: Saved Timestamp & Actions */}
                  <div className="flex md:flex-col items-center md:items-end justify-between shrink-0 gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
                    <div
                      className="text-left md:text-right"
                      title={`Archived: ${new Date(savedAt).toLocaleString()}`}
                    >
                      <div className="text-[11.5px] font-medium text-[#2F6140] dark:text-[#72C8A4] flex items-center gap-1.5 md:justify-end">
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        <span>Saved {formatSavedTime(savedAt)}</span>
                      </div>
                      <div className="font-mono tabular-nums text-[10.5px] text-[#647C6D] dark:text-[#8CB89C] hidden sm:block">
                        {new Date(savedAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenArticle(article)}
                        className="veld-btn-primary veld-btn-sm"
                        title="Read full briefing"
                      >
                        <span>Read</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => removeSave(article.id)}
                        className="veld-btn-ghost h-8 px-2.5 text-[12px] text-[#96341E] dark:text-[#E67658]"
                        title="Remove from saved library"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Remove</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <Footer />

      <EditorialModal
        article={selectedArticle}
        onClose={handleCloseArticle}
        isBookmarked={
          selectedArticle ? isMounted && savedItems.some((i) => i.id === selectedArticle.id) : false
        }
        onToggleBookmark={() => {
          if (selectedArticle) {
            toggleSave(selectedArticle);
          }
        }}
        onSummaryEnriched={(articleId, enrichedSummary) => {
          setSelectedArticle((prev) =>
            prev && prev.id === articleId ? { ...prev, aiSummary: enrichedSummary } : prev
          );
          const existing = savedItemsRef.current.find((i) => i.id === articleId);
          if (existing) {
            save({ ...existing.article, aiSummary: enrichedSummary });
          }
        }}
      />
    </div>
  );
}
