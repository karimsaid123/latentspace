'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { Bookmark, Search, X, ArrowRight } from 'lucide-react';
import { Article } from '@/types';
import { useSavedArticles } from '@/lib/saved-storage';
import EditorialModal from '@/components/EditorialModal';
import Footer from '@/components/Footer';
import GlobalHeader from '@/components/GlobalHeader';

function formatPubDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function SavedPage() {
  const { savedItems, removeSave, toggleSave, save, reconcile, count, isMounted } =
    useSavedArticles();
  const [searchQuery, setSearchQuery] = useState<string>('');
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
    let list = [...savedItems].sort((a, b) => b.savedAt - a.savedAt);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((i) => {
        const art = i.article;
        return (
          (art.title || '').toLowerCase().includes(q) ||
          (art.contentSnippet || '').toLowerCase().includes(q) ||
          (art.aiSummary?.tldr || '').toLowerCase().includes(q) ||
          (art.lab || '').toLowerCase().includes(q) ||
          (art.source?.name || '').toLowerCase().includes(q)
        );
      });
    }

    return list;
  }, [savedItems, searchQuery]);

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[#14261B] dark:text-[#EAF6EC]">
      <GlobalHeader active="saved" />

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 pt-5 sm:pt-7 pb-28 md:pb-24 veld-view-enter space-y-5 sm:space-y-6">
        {/* Clean Minimal Header + Inline Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]">
              Saved Articles
            </h1>
            {count > 0 && (
              <span className="font-mono tabular-nums text-[13px] text-[#647C6D] dark:text-[#8CB89C]">
                ({count})
              </span>
            )}
          </div>

          {savedItems.length > 0 && (
            <div className="relative flex items-center h-10 sm:h-9 w-full sm:w-72 rounded-[10px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/85 dark:bg-[#0D2117]/80 focus-within:border-[#2F6140] dark:focus-within:border-[#6EA456] transition-colors">
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#647C6D] dark:text-[#8CB89C] ml-3 mr-2 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved articles…"
                className="w-full h-full bg-transparent text-base sm:text-sm text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D]/80 dark:placeholder-[#8CB89C]/70 focus:outline-none pr-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-[7px] text-[#647C6D] hover:text-[#14261B] dark:hover:text-[#EAF6EC] cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Content */}
        {savedItems.length === 0 ? (
          <div className="veld-glass p-8 sm:p-16 text-center max-w-md mx-auto space-y-4">
            <div className="w-11 h-11 mx-auto rounded-[13px] veld-well flex items-center justify-center">
              <Bookmark className="w-5 h-5 text-[#2F6140] dark:text-[#72C8A4]" />
            </div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
              No saved articles yet
            </h2>
            <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed">
              Click the bookmark icon on any story in News to save it for later.
            </p>
            <div className="pt-1">
              <Link href="/news" className="veld-btn-primary veld-btn-sm min-h-[40px] sm:min-h-[32px]">
                <span>Browse News</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="veld-glass p-8 sm:p-10 text-center max-w-md mx-auto space-y-3">
            <p className="text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF]">
              No saved articles match &ldquo;{searchQuery}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="veld-btn veld-btn-sm min-h-[38px] sm:min-h-[32px]"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredItems.map(({ id, savedAt, article }, index) => {
              const excerpt = (article.aiSummary?.tldr || article.contentSnippet || '')
                .split(/\n{2,}/)[0]
                .trim();
              const pubDate = formatPubDate(article.pubDate);

              return (
                <article
                  key={`${id}_${savedAt}_${index}`}
                  onClick={() => handleOpenArticle(article)}
                  className="veld-glass p-4 sm:p-6 flex flex-col justify-between cursor-pointer group transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 text-[12px] text-[#647C6D] dark:text-[#8CB89C] min-w-0">
                        <span className="font-medium text-[#2B4736] dark:text-[#CBEAD3] truncate">
                          {article.source?.name || 'LatentSpace'}
                        </span>
                        {pubDate && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums shrink-0">{pubDate}</span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeSave(article.id);
                        }}
                        className="min-w-[36px] min-h-[36px] -mr-1.5 flex items-center justify-center rounded-[9px] text-[#647C6D] hover:text-[#C24B30] dark:text-[#8CB89C] dark:hover:text-[#E67658] hover:bg-[#FDF1EC]/80 dark:hover:bg-[#3B1E18]/60 transition-colors cursor-pointer shrink-0"
                        title="Remove from saved"
                        aria-label="Remove from saved"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <h2 className="text-[16px] sm:text-[16.5px] font-semibold tracking-[-0.02em] leading-snug text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#1F5134] dark:group-hover:text-[#CBEAD3] transition-colors line-clamp-2 break-words">
                      {article.title}
                    </h2>

                    {excerpt && (
                      <p className="mt-2 text-[13.5px] text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed line-clamp-2 break-words">
                        {excerpt}
                      </p>
                    )}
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
