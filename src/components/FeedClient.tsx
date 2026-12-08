'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import MinimalNav, { LAB_FILTERS } from '@/components/MinimalNav';
import EditorialSpread from '@/components/EditorialSpread';
import EditorialModal from '@/components/EditorialModal';
import Footer from '@/components/Footer';
import { Article, AISummary, VectorPulseSnapshot } from '@/types';
import { RefreshCw, ArrowUp } from 'lucide-react';
import { useSavedArticles } from '@/lib/saved-storage';
import { articleMatchesVector, isValidVectorId } from '@/lib/vector-pulse';
import { triggerWindGust } from '@/lib/meadow-world';

interface FeedClientProps {
  initialArticles: Article[];
  initialVectorPulse?: VectorPulseSnapshot;
}

export default function FeedClient({ initialArticles, initialVectorPulse }: FeedClientProps) {
  const [articles, setArticles] = useState<Article[]>(initialArticles);
  const [vectorPulse, setVectorPulse] = useState<VectorPulseSnapshot | undefined>(
    initialVectorPulse
  );
  const [selectedLab, setSelectedLab] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<'ALL' | 'DISPATCH' | 'RESEARCH_PAPER'>('ALL');
  const [selectedVector, setSelectedVector] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);

  const [lastSyncedTime, setLastSyncedTime] = useState<number>(0);
  const { savedIds, count: savedCount, toggleSave, save, isSaved, reconcile } = useSavedArticles();
  const [incomingArticles, setIncomingArticles] = useState<Article[] | null>(null);
  const [showBackToTop, setShowBackToTop] = useState<boolean>(false);
  const hasFetchedLiveRef = useRef<boolean>(false);

  const articlesRef = useRef<Article[]>(articles);
  articlesRef.current = articles;
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);
  const selectedLabRef = useRef(selectedLab);
  selectedLabRef.current = selectedLab;
  const selectedTypeRef = useRef(selectedType);
  selectedTypeRef.current = selectedType;
  const selectedVectorRef = useRef<string | null>(selectedVector);
  selectedVectorRef.current = selectedVector;
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;

  const fetchArticles = useCallback(
    async (
      search: string,
      lab?: string,
      entryType?: 'ALL' | 'DISPATCH' | 'RESEARCH_PAPER',
      isSilent = false,
      bustCache = false,
      vectorId?: string | null
    ) => {
      const activeLab = lab !== undefined ? lab : selectedLabRef.current;
      const activeType = entryType !== undefined ? entryType : selectedTypeRef.current;
      const activeVector = vectorId !== undefined ? vectorId : selectedVectorRef.current;

      let controller: AbortController | null = null;
      let mySeq = requestSeqRef.current;

      if (!isSilent) {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
        controller = new AbortController();
        abortControllerRef.current = controller;
        mySeq = ++requestSeqRef.current;
        if (articlesRef.current.length === 0) {
          setIsLoading(true);
        }
      }

      const signal = controller?.signal;

      try {
        const params = new URLSearchParams();
        params.set('limit', '150');
        if (search.trim()) params.set('search', search.trim());
        if (activeLab && activeLab !== 'All' && activeLab !== 'SAVED') {
          params.set('lab', activeLab);
        }
        if (activeType && activeType !== 'ALL') {
          params.set('entryType', activeType);
        }
        if (activeVector) {
          params.set('vector', activeVector);
        }
        if (bustCache) {
          params.set('_v', String(Date.now()));
        }

        const res = await fetch(`/api/news?${params.toString()}`, { signal });
        if (!res.ok) {
          if (articlesRef.current.length === 0 && !isSilent && mySeq === requestSeqRef.current) {
            setTimeout(
              () => fetchArticles(search, activeLab, activeType, false, false, activeVector),
              1500
            );
          }
          return;
        }

        const data = await res.json();

        // Guard against out-of-order responses overwriting newer filter selections
        if (mySeq !== requestSeqRef.current) {
          return;
        }

        hasFetchedLiveRef.current = true;

        if (data.vectorPulse && Array.isArray(data.vectorPulse.vectors)) {
          setVectorPulse(data.vectorPulse);
        }

        if (data.articles && Array.isArray(data.articles)) {
          if (activeLab === 'All' && activeType === 'ALL' && !activeVector && !search.trim()) {
            try {
              sessionStorage.setItem(
                'latentspace_articles_cache',
                JSON.stringify(data.articles.slice(0, 80))
              );
            } catch {
              // Ignore quota errors
            }
          }

          if (
            isSilent &&
            typeof window !== 'undefined' &&
            window.scrollY > 150 &&
            articlesRef.current.length > 0
          ) {
            const currentIds = new Set(articlesRef.current.map((a) => a.id));
            const newItems = data.articles.filter((a: Article) => !currentIds.has(a.id));
            if (newItems.length > 0) {
              setIncomingArticles(data.articles);
            }
          } else {
            setArticles(data.articles);
            setIncomingArticles(null);
            reconcile(data.articles);
          }

          if (data.lastSyncedAt && data.lastSyncedAt > 0) {
            setLastSyncedTime(data.lastSyncedAt);
          } else {
            setLastSyncedTime(Date.now());
          }
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        console.error('Failed to load articles:', err);
      } finally {
        if (!signal || !signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [reconcile]
  );

  const handleSelectLab = useCallback(
    (lab: string) => {
      setSelectedLab(lab);
      selectedLabRef.current = lab;
      triggerWindGust({ xNorm: 0.2, yNorm: 0.92, strength: 0.45, direction: 1, tint: 'emerald' });
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (lab === 'All') {
          url.searchParams.delete('lab');
        } else {
          url.searchParams.set('lab', lab);
        }
        window.history.pushState({}, '', url.toString());
      }
      if (lab !== 'SAVED') {
        fetchArticles(searchQueryRef.current, lab, selectedTypeRef.current, false);
      }
    },
    [fetchArticles]
  );

  const handleSelectType = useCallback(
    (nextType: 'ALL' | 'DISPATCH' | 'RESEARCH_PAPER') => {
      setSelectedType(nextType);
      selectedTypeRef.current = nextType;
      triggerWindGust({ xNorm: 0.72, yNorm: 0.92, strength: 0.45, direction: 1, tint: 'emerald' });
      if (selectedLabRef.current !== 'SAVED') {
        fetchArticles(
          searchQueryRef.current,
          selectedLabRef.current,
          nextType,
          false,
          false,
          selectedVectorRef.current
        );
      }
    },
    [fetchArticles]
  );

  const handleSelectVector = useCallback(
    (nextVectorId: string | null) => {
      const normalized = isValidVectorId(nextVectorId) ? nextVectorId : null;
      setSelectedVector(normalized);
      selectedVectorRef.current = normalized;
      triggerWindGust({ xNorm: 0.85, yNorm: 0.92, strength: 0.55, direction: -1, tint: 'alpine' });

      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (!normalized) {
          url.searchParams.delete('vector');
        } else {
          url.searchParams.set('vector', normalized);
        }
        window.history.pushState({}, '', url.toString());
      }

      if (selectedLabRef.current !== 'SAVED') {
        fetchArticles(
          searchQueryRef.current,
          selectedLabRef.current,
          selectedTypeRef.current,
          false,
          false,
          normalized
        );
      }
    },
    [fetchArticles]
  );

  // Hydrate warm session cache & read ?lab= / ?vector= params once on mount
  useEffect(() => {
    queueMicrotask(() => {
      setLastSyncedTime(Date.now());

      const params = new URLSearchParams(window.location.search);
      const labParam = params.get('lab');
      const vectorParam = params.get('vector');
      const resolvedVector = isValidVectorId(vectorParam) ? vectorParam : null;

      if (resolvedVector) {
        setSelectedVector(resolvedVector);
        selectedVectorRef.current = resolvedVector;
      }

      if (!labParam && !resolvedVector) {
        try {
          const cached = sessionStorage.getItem('latentspace_articles_cache');
          if (cached && !hasFetchedLiveRef.current) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              const validCached = parsed.filter(
                (item): item is Article =>
                  Boolean(
                    item &&
                      typeof item === 'object' &&
                      typeof item.id === 'string' &&
                      typeof item.title === 'string' &&
                      typeof item.link === 'string' &&
                      /^https?:\/\//i.test(item.link)
                  )
              );
              if (validCached.length > 0) {
                setArticles(validCached);
              }
            }
          }
        } catch {
          // Fallback to network
        }
      }

      if (labParam && LAB_FILTERS.some((l) => l.id === labParam)) {
        setSelectedLab(labParam);
        selectedLabRef.current = labParam;
        fetchArticles('', labParam, 'ALL', false, false, resolvedVector);
      } else {
        fetchArticles('', 'All', 'ALL', false, false, resolvedVector);
      }
    });

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchArticles]);

  // Initial deep-link check (?article=...)
  const initialDeepLinkChecked = useRef(false);
  useEffect(() => {
    if (initialDeepLinkChecked.current || articles.length === 0) return;

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const articleId = params.get('article');
      if (!articleId) {
        initialDeepLinkChecked.current = true;
        return;
      }
      const found = articles.find((a) => a.id === articleId);
      if (found) {
        initialDeepLinkChecked.current = true;
        queueMicrotask(() => setSelectedArticle(found));
      } else if (hasFetchedLiveRef.current) {
        initialDeepLinkChecked.current = true;
      }
    }
  }, [articles]);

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

  const handleSummaryEnriched = useCallback(
    (articleId: string, enrichedSummary: AISummary) => {
      setArticles((prev) =>
        prev.map((a) => (a.id === articleId ? { ...a, aiSummary: enrichedSummary } : a))
      );
      setSelectedArticle((prev) =>
        prev && prev.id === articleId ? { ...prev, aiSummary: enrichedSummary } : prev
      );
      if (isSaved(articleId)) {
        const found = articlesRef.current.find((a) => a.id === articleId);
        if (found) {
          save({ ...found, aiSummary: enrichedSummary });
        }
      }
    },
    [isSaved, save]
  );

  // Browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const labParam = params.get('lab');
      const resolvedLab =
        labParam && LAB_FILTERS.some((l) => l.id === labParam) ? labParam : 'All';
      const vectorParam = params.get('vector');
      const resolvedVector = isValidVectorId(vectorParam) ? vectorParam : null;

      let shouldRefetch = false;
      if (resolvedLab !== selectedLabRef.current) {
        setSelectedLab(resolvedLab);
        selectedLabRef.current = resolvedLab;
        shouldRefetch = true;
      }
      if (resolvedVector !== selectedVectorRef.current) {
        setSelectedVector(resolvedVector);
        selectedVectorRef.current = resolvedVector;
        shouldRefetch = true;
      }
      if (shouldRefetch) {
        fetchArticles(
          searchQueryRef.current,
          resolvedLab,
          selectedTypeRef.current,
          false,
          false,
          resolvedVector
        );
      }

      const articleId = params.get('article');
      if (articleId) {
        const found = articlesRef.current.find((a) => a.id === articleId);
        setSelectedArticle(found || null);
      } else {
        setSelectedArticle(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [fetchArticles]);

  const toggleBookmark = useCallback(
    (id: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      const art = articlesRef.current.find((a) => a.id === id);
      if (art) {
        toggleSave(art);
      }
    },
    [toggleSave]
  );

  // Track window scroll for Back-To-Top button (rAF throttled)
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(() => {
          setShowBackToTop(window.scrollY > 400);
          ticking = false;
        });
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Global Keyboard Shortcuts ('/' to search, 'Esc' to close)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement).blur();
          setIsSearchOpen(false);
        }
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setIsSearchOpen(true);
      } else if (e.key === 'Escape') {
        handleCloseArticle();
        setIsSearchOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCloseArticle]);

  // Debounced search
  const isSearchMounted = useRef(false);
  useEffect(() => {
    if (!isSearchMounted.current) {
      isSearchMounted.current = true;
      return;
    }
    const timer = setTimeout(() => {
      fetchArticles(searchQuery, selectedLabRef.current, selectedTypeRef.current, false);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, fetchArticles]);

  // Rolling batch sync & background polling every 60s (only when document is visible)
  useEffect(() => {
    const pollInterval = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }

      let hasFresh = false;
      try {
        const syncRes = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'x-latentspace-client': '1' },
        });
        if (syncRes.ok) {
          const syncData = await syncRes.json();
          hasFresh = Boolean(
            (syncData?.articlesAdded || 0) > 0 || (syncData?.articlesModified || 0) > 0
          );
          if (syncData?.lastSyncedAt > 0) {
            setLastSyncedTime(syncData.lastSyncedAt);
          }
        }
      } catch {
        // Ignore background sync errors
      }

      fetchArticles(
        searchQueryRef.current,
        selectedLabRef.current,
        selectedTypeRef.current,
        true,
        hasFresh
      );
    }, 60_000);

    return () => clearInterval(pollInterval);
  }, [fetchArticles]);

  const handleSync = useCallback(async () => {
    setIsSyncing(true);
    triggerWindGust({ xNorm: 0.5, yNorm: 0.85, strength: 0.9, direction: 1, tint: 'alpine' });
    try {
      await fetch('/api/sync?force=1', {
        method: 'POST',
        headers: { 'x-latentspace-client': '1' },
      });
      setLastSyncedTime(Date.now());
      setIncomingArticles(null);
      await fetchArticles(
        searchQueryRef.current,
        selectedLabRef.current,
        selectedTypeRef.current,
        false,
        true
      );
    } catch (err) {
      console.error('Sync failed:', err);
    } finally {
      setIsSyncing(false);
    }
  }, [fetchArticles]);

  const applyIncomingArticles = useCallback(() => {
    if (incomingArticles) {
      setArticles(incomingArticles);
      setIncomingArticles(null);
      triggerWindGust({ xNorm: 0.5, yNorm: 0.9, strength: 0.7, direction: 1, tint: 'emerald' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [incomingArticles]);

  const savedIdSet = useMemo(() => new Set(savedIds), [savedIds]);
  const displayedArticles = useMemo(() => {
    let list = articles;
    if (selectedLab === 'SAVED') {
      list = list.filter((a) => savedIdSet.has(a.id));
    } else if (selectedLab !== 'All') {
      list = list.filter((a) => a.lab === selectedLab);
    }
    if (selectedType !== 'ALL') {
      list = list.filter((a) => a.entryType === selectedType);
    }
    if (selectedVector) {
      list = list.filter((a) => articleMatchesVector(a, selectedVector));
    }
    return list;
  }, [articles, selectedLab, selectedType, selectedVector, savedIdSet]);

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-[#14261B] dark:text-[#EAF6EC]">
      {incomingArticles && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 animate-fade-in select-none">
          <button
            onClick={applyIncomingArticles}
            className="veld-btn-primary shadow-dew-lg px-5"
          >
            <span className="w-2 h-2 rounded-full bg-[#B5D175] animate-pulse" />
            <span>New dispatches arrived — View latest</span>
          </button>
        </div>
      )}

      <MinimalNav
        selectedLab={selectedLab}
        onSelectLab={handleSelectLab}
        selectedType={selectedType}
        onSelectType={handleSelectType}
        searchQuery={searchQuery}
        onSearch={setSearchQuery}
        onSync={handleSync}
        isSyncing={isSyncing}
        totalArticles={displayedArticles.length}
        lastSyncedTime={lastSyncedTime}
        savedCount={savedCount}
        isSearchOpen={isSearchOpen}
        setIsSearchOpen={setIsSearchOpen}
        vectorPulse={vectorPulse}
        selectedVectorId={selectedVector}
        onSelectVector={handleSelectVector}
      />

      <main className="flex-1 w-full pb-24">
        {isLoading ? (
          <div className="max-w-[1440px] mx-auto px-5 sm:px-10 py-24">
            <div className="veld-glass p-12 flex flex-col items-center justify-center gap-3 text-center">
              <RefreshCw className="w-5 h-5 animate-spin text-[#2F6140] dark:text-[#72C8A4]" />
              <span className="veld-eyebrow">Syncing feeds &amp; research papers</span>
            </div>
          </div>
        ) : displayedArticles.length === 0 ? (
          <div className="max-w-[1440px] mx-auto px-5 sm:px-10 py-16">
            <div className="veld-glass p-12 sm:p-16 text-center max-w-xl mx-auto space-y-3">
              <span className="veld-eyebrow block">
                {selectedLab === 'SAVED' ? 'Saved Reading List' : 'No Matching Stories'}
              </span>
              <h2 className="text-xl font-semibold tracking-[-0.024em] text-[#14261B] dark:text-[#EAF6EC]">
                {selectedLab === 'SAVED'
                  ? 'No saved entries yet'
                  : 'No dispatches match your filters'}
              </h2>
              <p className="text-sm text-[#3D5546] dark:text-[#A4C2AF] leading-relaxed">
                {selectedLab === 'SAVED'
                  ? 'Bookmark any article or research paper while reading to collect it here.'
                  : 'Try adjusting your lab sector, research vector, publication type, or search query.'}
              </p>
              {(searchQuery || selectedLab !== 'All' || selectedType !== 'ALL' || selectedVector) && (
                <div className="pt-2">
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedType('ALL');
                      selectedTypeRef.current = 'ALL';
                      setSelectedVector(null);
                      selectedVectorRef.current = null;
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        url.searchParams.delete('vector');
                        window.history.replaceState({}, '', url.toString());
                      }
                      handleSelectLab('All');
                    }}
                    className="veld-btn"
                  >
                    Reset all filters
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div
            key={`${selectedLab}_${selectedType}_${selectedVector || 'ALL'}`}
            className="veld-view-enter"
          >
            <EditorialSpread
              articles={displayedArticles}
              onSelectArticle={handleOpenArticle}
              bookmarkedIds={savedIds}
              onToggleBookmark={toggleBookmark}
            />
          </div>
        )}
      </main>

      {showBackToTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-6 right-6 z-40 veld-btn veld-btn-sm shadow-dew-lg animate-fade-in"
          title="Back to top"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span>Top</span>
        </button>
      )}

      <Footer />

      <EditorialModal
        article={selectedArticle}
        onClose={handleCloseArticle}
        isBookmarked={selectedArticle ? isSaved(selectedArticle.id) : false}
        onToggleBookmark={(id) => toggleBookmark(id)}
        onSummaryEnriched={handleSummaryEnriched}
      />
    </div>
  );
}
