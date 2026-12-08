'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  RefreshCw,
  Star,
  TrendingUp,
  TrendingDown,
  Minus,
  ArrowUpRight,
  Radio,
  Table2,
  LayoutGrid,
  AlertTriangle,
  Newspaper,
  Sparkles,
} from 'lucide-react';
import type {
  StockAnalysis,
  MarketOverviewResponse,
  MarketCategory,
  StockSearchResult,
  NewsCatalyst,
} from '@/types/market';
import { INVESTING_UI_COPY, TECHNICAL_INDICATOR_GLOSSARY } from '@/lib/investing-copy';
import { TECH_UNIVERSE } from '@/lib/tech-universe';
import { triggerWindGust } from '@/lib/meadow-world';
import GlobalHeader from '@/components/GlobalHeader';
import StockCard from '@/components/StockCard';
import Footer from '@/components/Footer';

type SortMode =
  | 'DEFAULT'
  | 'MOST_BULLISH'
  | 'MOST_BEARISH'
  | 'MOST_NEWS'
  | 'BIGGEST_MOVERS'
  | 'MARKET_CAP';

type ViewMode = 'table' | 'cards';

const MARKETS_API_VERSION = '3';
const WATCHLIST_STORAGE_KEY = 'latentspace_stock_watchlist_v1';

const CATEGORY_TABS: { id: MarketCategory | 'ALL' | 'WATCHLIST'; label: string }[] = [
  { id: 'ALL', label: 'All Tech' },
  { id: 'WATCHLIST', label: '★ Watchlist' },
  { id: 'CHIPS_HARDWARE', label: 'Chips & Hardware' },
  { id: 'HYPERSCALERS', label: 'Hyperscalers' },
  { id: 'AI_ENTERPRISE', label: 'AI Enterprise' },
  { id: 'CLOUD_CYBER', label: 'Cloud & Cyber' },
  { id: 'AUTONOMOUS_ROBOTICS', label: 'Autonomous' },
  { id: 'CONSUMER_PLATFORMS', label: 'Consumer & Fintech' },
];

const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: 'DEFAULT', label: 'Default' },
  { id: 'MOST_BULLISH', label: 'Most Bullish' },
  { id: 'MOST_BEARISH', label: 'Most Bearish' },
  { id: 'MOST_NEWS', label: 'Most News' },
  { id: 'BIGGEST_MOVERS', label: '1D Movers' },
  { id: 'MARKET_CAP', label: 'Market Cap' },
];

function parseMarketCapToBillions(formatted: string | undefined): number {
  if (!formatted) return 0;
  const clean = formatted.replace(/[$,\s]/g, '').toUpperCase();
  const match = clean.match(/^([\d.]+)([TBMK])?$/);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  if (!Number.isFinite(val)) return 0;
  switch (match[2]) {
    case 'T':
      return val * 1000;
    case 'B':
      return val;
    case 'M':
      return val / 1000;
    case 'K':
      return val / 1_000_000;
    default:
      return val / 1_000_000_000;
  }
}

function isValidDirectTicker(raw: string): boolean {
  return /^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(raw.trim().toUpperCase());
}

function MiniSparkline({ values, isUp }: { values: number[]; isUp: boolean }) {
  const clean = Array.isArray(values) ? values.filter(Number.isFinite) : [];
  const w = 72;
  const h = 24;
  if (clean.length < 2) {
    return (
      <svg width={w} height={h} aria-hidden="true">
        <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="#8CB89C" strokeWidth="1.5" />
      </svg>
    );
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const pts = clean
    .map((v, idx) => {
      const x = (idx / (clean.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} className="overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={isUp ? '#2C734B' : '#C24B30'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export default function InvestingHubClient() {
  const router = useRouter();
  const [marketData, setMarketData] = useState<MarketOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<MarketCategory | 'ALL' | 'WATCHLIST'>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('DEFAULT');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [screenerFilter, setScreenerFilter] = useState('');

  // Persisted Watchlist
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [watchlistMounted, setWatchlistMounted] = useState(false);

  // Global Live Ticker Search State
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [activeResultIdx, setActiveResultIdx] = useState(0);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWatchlistMounted(true);
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setWatchlist(
            parsed
              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s) => s.toUpperCase())
          );
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('search') === '1') {
      searchInputRef.current?.focus();
    }
  }, []);

  const toggleWatchlist = useCallback((symbol: string) => {
    const sym = symbol.toUpperCase();
    setWatchlist((prev) => {
      const next = prev.includes(sym) ? prev.filter((s) => s !== sym) : [sym, ...prev];
      try {
        localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
    triggerWindGust({
      xNorm: 0.5,
      yNorm: 0.9,
      strength: 0.55,
      direction: 0,
      tint: 'sunlit',
    });
  }, []);

  const watchlistSet = useMemo(
    () => new Set(watchlistMounted ? watchlist : []),
    [watchlist, watchlistMounted]
  );

  const fetchMarkets = useCallback(async (forceFresh = false, signal?: AbortSignal) => {
    if (forceFresh) {
      setIsRefreshing(true);
      triggerWindGust({
        xNorm: 0.15,
        yNorm: 0.92,
        strength: 1.0,
        direction: 1,
        tint: 'alpine',
      });
    }
    setLoadError(null);
    try {
      const url = forceFresh
        ? `/api/markets?v=${MARKETS_API_VERSION}&fresh=1&t=${Date.now()}`
        : `/api/markets?v=${MARKETS_API_VERSION}`;
      const res = await fetch(url, { signal, cache: forceFresh ? 'no-store' : 'default' });
      if (!res.ok) {
        throw new Error(`Market API returned HTTP ${res.status}`);
      }
      const data: MarketOverviewResponse = await res.json();
      setMarketData(data);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setLoadError('Live market telemetry is temporarily unavailable. Check connection or retry.');
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchMarkets(false, controller.signal);
    return () => controller.abort();
  }, [fetchMarkets]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (!searchBoxRef.current?.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const instantLocalResults = useMemo<StockSearchResult[]>(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) {
      return TECH_UNIVERSE.slice(0, 8).map((t) => ({
        symbol: t.symbol,
        name: t.companyName,
        sector: t.sectorLabel,
        category: t.category,
        isCurated: true,
      }));
    }
    return TECH_UNIVERSE.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) ||
        t.companyName.toLowerCase().includes(q) ||
        t.sectorLabel.toLowerCase().includes(q)
    )
      .sort((a, b) => {
        const aExact =
          a.symbol.toLowerCase() === q ? 0 : a.symbol.toLowerCase().startsWith(q) ? 1 : 2;
        const bExact =
          b.symbol.toLowerCase() === q ? 0 : b.symbol.toLowerCase().startsWith(q) ? 1 : 2;
        return aExact - bExact;
      })
      .slice(0, 8)
      .map((t) => ({
        symbol: t.symbol,
        name: t.companyName,
        sector: t.sectorLabel,
        category: t.category,
        isCurated: true,
      }));
  }, [globalQuery]);

  useEffect(() => {
    const trimmed = globalQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/stocks/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const json: { results?: StockSearchResult[] } = await res.json();
          if (Array.isArray(json.results)) {
            setSearchResults(json.results);
          }
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          // Keep instant local matches
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [globalQuery]);

  const combinedSearchResults = useMemo(() => {
    const map = new Map<string, StockSearchResult>();
    for (const item of instantLocalResults) {
      map.set(item.symbol.toUpperCase(), item);
    }
    for (const item of searchResults) {
      const sym = item.symbol.toUpperCase();
      if (!map.has(sym)) {
        map.set(sym, item);
      } else {
        const prev = map.get(sym)!;
        map.set(sym, { ...prev, exchange: item.exchange || prev.exchange });
      }
    }
    return Array.from(map.values()).slice(0, 10);
  }, [instantLocalResults, searchResults]);

  const directTickerCandidate = useMemo(() => {
    const cleaned = globalQuery.trim().toUpperCase().replace(/^\$/, '');
    if (!cleaned || !isValidDirectTicker(cleaned)) return null;
    return cleaned;
  }, [globalQuery]);

  const navigateToSymbol = useCallback(
    (sym: string) => {
      const clean = sym.trim().toUpperCase().replace(/^\$/, '');
      if (!clean) return;
      setIsDropdownOpen(false);
      triggerWindGust({ xNorm: 0.5, yNorm: 0.9, strength: 0.75, direction: 1, tint: 'emerald' });
      router.push(`/stocks/${encodeURIComponent(clean)}`);
    },
    [router]
  );

  const stocks = useMemo(() => marketData?.stocks || [], [marketData]);

  const leaders = useMemo(() => {
    if (stocks.length === 0) {
      return {
        bullish: [] as StockAnalysis[],
        bearish: [] as StockAnalysis[],
        movers: [] as StockAnalysis[],
        newsVelocity: [] as StockAnalysis[],
      };
    }
    const bullish = [...stocks]
      .sort((a, b) => (b.prediction.upProbabilityPct ?? 50) - (a.prediction.upProbabilityPct ?? 50))
      .slice(0, 4);
    const bearish = [...stocks]
      .sort((a, b) => (a.prediction.upProbabilityPct ?? 50) - (b.prediction.upProbabilityPct ?? 50))
      .slice(0, 4);
    const movers = [...stocks]
      .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
      .slice(0, 4);
    const newsVelocity = [...stocks]
      .sort((a, b) => b.correlatedArticles.length - a.correlatedArticles.length)
      .slice(0, 4);

    return { bullish, bearish, movers, newsVelocity };
  }, [stocks]);

  const filteredStocks = useMemo(() => {
    const q = screenerFilter.trim().toLowerCase();
    const filtered = stocks.filter((stock) => {
      if (selectedCategory === 'WATCHLIST') {
        if (!watchlistSet.has(stock.symbol.toUpperCase())) return false;
      } else if (selectedCategory !== 'ALL' && stock.category !== selectedCategory) {
        return false;
      }
      if (q) {
        const hit =
          stock.symbol.toLowerCase().includes(q) ||
          stock.companyName.toLowerCase().includes(q) ||
          stock.sectorLabel.toLowerCase().includes(q) ||
          stock.correlatedArticles.some((a) => a.title.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });

    const list = [...filtered];
    if (sortMode === 'MOST_BULLISH') {
      list.sort((a, b) => (b.prediction.upProbabilityPct ?? 50) - (a.prediction.upProbabilityPct ?? 50));
    } else if (sortMode === 'MOST_BEARISH') {
      list.sort((a, b) => (a.prediction.upProbabilityPct ?? 50) - (b.prediction.upProbabilityPct ?? 50));
    } else if (sortMode === 'MOST_NEWS') {
      list.sort((a, b) => b.correlatedArticles.length - a.correlatedArticles.length);
    } else if (sortMode === 'BIGGEST_MOVERS') {
      list.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent));
    } else if (sortMode === 'MARKET_CAP') {
      list.sort(
        (a, b) =>
          parseMarketCapToBillions(b.marketCapFormatted) -
          parseMarketCapToBillions(a.marketCapFormatted)
      );
    }
    return list;
  }, [stocks, selectedCategory, watchlistSet, screenerFilter, sortMode]);

  const marketNewsRail = useMemo(() => {
    const seen = new Map<string, { article: NewsCatalyst; symbols: string[] }>();
    for (const stock of stocks) {
      for (const art of stock.correlatedArticles.slice(0, 4)) {
        const key = art.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
        if (!key) continue;
        const existing = seen.get(key);
        if (existing) {
          if (!existing.symbols.includes(stock.symbol)) {
            existing.symbols.push(stock.symbol);
          }
        } else {
          seen.set(key, { article: art, symbols: [stock.symbol] });
        }
      }
    }
    return Array.from(seen.values())
      .sort((a, b) => {
        const tA = Date.parse(a.article.publishedAt) || 0;
        const tB = Date.parse(b.article.publishedAt) || 0;
        return tB - tA;
      })
      .slice(0, 12);
  }, [stocks]);

  const macro = marketData?.macroRegime;
  const val = marketData?.modelValidation;

  return (
    <div className="min-h-screen bg-transparent text-[#14261B] dark:text-[#EAF6EC] flex flex-col">
      <GlobalHeader active="investing" isSyncing={isRefreshing} />

      <main className="flex-1 max-w-[1680px] mx-auto w-full px-4 sm:px-8 lg:px-10 pt-6 pb-24 space-y-6 veld-view-enter">
        {/* 1. COMPACT HEADER + GLOBAL LIVE TICKER SEARCH */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC] leading-none">
              Tech Markets
            </h1>

            <button
              type="button"
              onClick={() => fetchMarkets(true)}
              disabled={isRefreshing}
              className="veld-btn veld-btn-sm"
              title="Refresh market data"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              <span>{isRefreshing ? 'Syncing…' : 'Refresh'}</span>
            </button>
          </div>

          {/* Frosted Global Live Ticker Search */}
          <div ref={searchBoxRef} className="relative z-20">
            <div className="veld-glass-strong !rounded-[16px] flex items-center px-3.5 py-1.5 focus-within:ring-2 focus-within:ring-[#2F6140]/35 dark:focus-within:ring-[#6EA456]/40 transition-shadow">
              <Search className="w-4 h-4 text-[#4D6B59] dark:text-[#8CB89C] mr-2.5 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={globalQuery}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setIsDropdownOpen(true);
                  setActiveResultIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveResultIdx((prev) =>
                      Math.min(combinedSearchResults.length, prev + 1)
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveResultIdx((prev) => Math.max(0, prev - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (
                      combinedSearchResults.length > 0 &&
                      activeResultIdx < combinedSearchResults.length
                    ) {
                      navigateToSymbol(combinedSearchResults[activeResultIdx].symbol);
                    } else if (directTickerCandidate) {
                      navigateToSymbol(directTickerCandidate);
                    }
                  } else if (e.key === 'Escape') {
                    setIsDropdownOpen(false);
                  }
                }}
                placeholder={INVESTING_UI_COPY.searchPlaceholder}
                aria-label="Search any public stock ticker or company"
                className="w-full py-2 bg-transparent text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D] dark:placeholder-[#8CB89C]/75 focus:outline-none"
              />
              {globalQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setGlobalQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="veld-btn-ghost !h-7 !px-2 text-[11.5px] mr-1.5 shrink-0"
                >
                  Clear
                </button>
              )}
              {directTickerCandidate && (
                <button
                  type="button"
                  onClick={() => navigateToSymbol(directTickerCandidate)}
                  className="veld-btn-primary veld-btn-sm shrink-0"
                >
                  <span>Analyze ${directTickerCandidate}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Frosted Search Results Dropdown */}
            {isDropdownOpen && (
              <div className="veld-glass-strong !rounded-[16px] absolute left-0 right-0 top-full mt-2 z-40 max-h-[380px] overflow-y-auto veld-scroll">
                <div className="px-4 py-2 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between">
                  <span className="veld-eyebrow">
                    {globalQuery.trim()
                      ? isSearching
                        ? 'Searching global exchanges…'
                        : `Matches for "${globalQuery.trim().toUpperCase()}"`
                      : 'Popular Curated Tech Leaders'}
                  </span>
                  <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                    Enter to open
                  </span>
                </div>

                {directTickerCandidate && (
                  <button
                    type="button"
                    onClick={() => navigateToSymbol(directTickerCandidate)}
                    className="w-full text-left px-4 py-2.5 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] bg-[#E2F5E9]/65 dark:bg-[#1B422A]/60 hover:bg-[#D5EEDF]/85 dark:hover:bg-[#245638]/75 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#154027] dark:text-[#CBEAD3]">
                      <Sparkles className="w-4 h-4 text-[#2F6140] dark:text-[#6EA456]" />
                      <span>
                        Analyze <strong>${directTickerCandidate}</strong> with live XGBoost v3 &amp; news
                      </span>
                    </div>
                    <span className="text-[11.5px] font-semibold text-[#2F6140] dark:text-[#7CE0A1] shrink-0">
                      Open →
                    </span>
                  </button>
                )}

                {combinedSearchResults.length === 0 && !directTickerCandidate ? (
                  <div className="p-4 text-[13px] text-[#647C6D] dark:text-[#8CB89C]">
                    {INVESTING_UI_COPY.screenerEmptyStates.searchNoResultsMessage}
                  </div>
                ) : (
                  <div className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                    {combinedSearchResults.map((item, idx) => (
                      <button
                        key={`${item.symbol}-${idx}`}
                        type="button"
                        onClick={() => navigateToSymbol(item.symbol)}
                        onMouseEnter={() => setActiveResultIdx(idx)}
                        className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          activeResultIdx === idx
                            ? 'bg-[#E2F2E3]/65 dark:bg-[#1B422A]/55'
                            : 'hover:bg-[#F0F8F1]/65 dark:hover:bg-[#153123]/55'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-semibold text-[13.5px] text-[#14261B] dark:text-[#EAF6EC]">
                              ${item.symbol}
                            </span>
                            <span className="text-[13px] text-[#3D5546] dark:text-[#B7D3BF] truncate">
                              {item.name}
                            </span>
                            {item.exchange && (
                              <span className="font-mono text-[10px] text-[#647C6D] dark:text-[#8CB89C] uppercase">
                                {item.exchange}
                              </span>
                            )}
                          </div>
                          {item.sector && (
                            <div className="text-[11px] text-[#647C6D] dark:text-[#8CB89C] truncate mt-0.5">
                              {item.sector}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-[7px] border text-[10.5px] font-medium ${
                              item.isCurated
                                ? 'border-[#2C734B]/22 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                                : 'border-[#C47A1E]/24 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]'
                            }`}
                          >
                            {item.isCurated ? 'Curated' : 'Live Search'}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#647C6D] dark:text-[#8CB89C]" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Hairline Horizontal Macro Telemetry Strip */}
          <div className="veld-glass overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#163E26]/[0.08] dark:divide-[#8ED29E]/[0.12]">
              <div className="p-3.5 sm:px-4">
                <span className="veld-eyebrow block">QQQ · Nasdaq-100</span>
                <div className="flex items-baseline gap-2 mt-1 font-mono tabular-nums">
                  <span
                    className={`text-[18px] font-semibold ${
                      (macro?.qqqChange1dPct ?? 0) >= 0
                        ? 'text-[#2C734B] dark:text-[#5CC486]'
                        : 'text-[#C24B30] dark:text-[#E67658]'
                    }`}
                  >
                    {(macro?.qqqChange1dPct ?? 0) >= 0 ? '+' : ''}
                    {(macro?.qqqChange1dPct ?? 0).toFixed(2)}%
                  </span>
                  <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                    5D {(macro?.qqqChange5dPct ?? 0) >= 0 ? '+' : ''}
                    {(macro?.qqqChange5dPct ?? 0).toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="p-3.5 sm:px-4">
                <span className="veld-eyebrow block">SMH · Semis</span>
                <div className="flex items-baseline gap-2 mt-1 font-mono tabular-nums">
                  <span
                    className={`text-[18px] font-semibold ${
                      (macro?.smhChange1dPct ?? 0) >= 0
                        ? 'text-[#2C734B] dark:text-[#5CC486]'
                        : 'text-[#C24B30] dark:text-[#E67658]'
                    }`}
                  >
                    {(macro?.smhChange1dPct ?? 0) >= 0 ? '+' : ''}
                    {(macro?.smhChange1dPct ?? 0).toFixed(2)}%
                  </span>
                  <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                    5D {(macro?.smhChange5dPct ?? 0) >= 0 ? '+' : ''}
                    {(macro?.smhChange5dPct ?? 0).toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="p-3.5 sm:px-4">
                <span className="veld-eyebrow block">CBOE VIX</span>
                <div className="flex items-baseline gap-2 mt-1 font-mono tabular-nums">
                  <span
                    className={`text-[18px] font-semibold ${
                      (macro?.vixLevel ?? 18) >= 25
                        ? 'text-[#C24B30] dark:text-[#E67658]'
                        : (macro?.vixLevel ?? 18) < 18
                          ? 'text-[#2C734B] dark:text-[#5CC486]'
                          : 'text-[#14261B] dark:text-[#EAF6EC]'
                    }`}
                  >
                    {(macro?.vixLevel ?? 18).toFixed(1)}
                  </span>
                  <span className="text-[10.5px] font-sans text-[#647C6D] dark:text-[#8CB89C] truncate">
                    {macro?.regimeLabel?.replace(/_/g, ' ').toLowerCase() || 'calibrating'}
                  </span>
                </div>
              </div>

              <div className="p-3.5 sm:px-4">
                <span className="veld-eyebrow block">Tech Breadth</span>
                <div className="flex items-baseline gap-2 mt-1 font-mono tabular-nums">
                  <span className="text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {macro?.marketBreadthPct ?? 50}%
                  </span>
                  <span className="text-[11px] font-sans text-[#647C6D] dark:text-[#8CB89C]">
                    above 20D
                  </span>
                </div>
              </div>

              <div
                className="p-3.5 sm:px-4"
                title={TECHNICAL_INDICATOR_GLOSSARY['Brier Score']}
              >
                <span className="veld-eyebrow block">XGBoost v3 OOS</span>
                <div className="flex items-baseline gap-2 mt-1 font-mono tabular-nums">
                  <span className="text-[18px] font-semibold text-[#2C734B] dark:text-[#5CC486]">
                    {val ? `${val.directionOosAccuracyPct.toFixed(1)}%` : '—'}
                  </span>
                  <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                    Brier {val ? (val.calibratedBrierScore ?? val.brierScore).toFixed(4) : '—'}
                  </span>
                </div>
              </div>

              <div className="p-3.5 sm:px-4">
                <span className="veld-eyebrow block">Coverage</span>
                <div className="flex items-baseline gap-2 mt-1 font-mono tabular-nums">
                  <span className="text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {stocks.length || 64}
                  </span>
                  <span className="text-[11px] font-sans text-[#647C6D] dark:text-[#8CB89C]">
                    stocks · {marketData?.liveNewsCount ?? 0} live
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Error Banner */}
        {loadError && (
          <div className="p-4 rounded-[16px] border border-[#C24B30]/30 bg-[#FDF1EC]/90 dark:bg-[#371C15]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-[13px] font-medium text-[#96341E] dark:text-[#F4A58E]">
              {loadError}
            </div>
            <button
              type="button"
              onClick={() => fetchMarkets(true)}
              className="veld-btn-alert veld-btn-sm self-start sm:self-auto"
            >
              Retry Fetch
            </button>
          </div>
        )}

        {/* 2. MARKET MOVERS & QUANT LEADERS */}
        {!isLoading && stocks.length > 0 && (
          <section aria-label="Market Movers and Quant Signal Leaders">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                {
                  title: 'Bullish Signals',
                  accent: 'text-[#2C734B] dark:text-[#5CC486]',
                  dot: 'bg-[#2C734B] dark:bg-[#5CC486]',
                  items: leaders.bullish,
                  metric: (s: StockAnalysis) => `${(s.prediction.upProbabilityPct ?? 50).toFixed(1)}% up`,
                },
                {
                  title: 'Bearish Risk',
                  accent: 'text-[#C24B30] dark:text-[#E67658]',
                  dot: 'bg-[#C24B30] dark:bg-[#E67658]',
                  items: leaders.bearish,
                  metric: (s: StockAnalysis) =>
                    `${(100 - (s.prediction.upProbabilityPct ?? 50)).toFixed(1)}% dn`,
                },
                {
                  title: '1D Movers',
                  accent: 'text-[#C47A1E] dark:text-[#E5B24C]',
                  dot: 'bg-[#C47A1E] dark:bg-[#E5B24C]',
                  items: leaders.movers,
                  metric: (s: StockAnalysis) =>
                    `${s.changePercent >= 0 ? '+' : ''}${s.changePercent.toFixed(2)}%`,
                },
                {
                  title: 'Top News',
                  accent: 'text-[#297B9F] dark:text-[#58B4D4]',
                  dot: 'bg-[#297B9F] dark:bg-[#58B4D4]',
                  items: leaders.newsVelocity,
                  metric: (s: StockAnalysis) => `${s.correlatedArticles.length} stories`,
                },
              ].map((panel) => (
                <div key={panel.title} className="veld-glass p-4">
                  <div className="pb-2.5 mb-2 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[12px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                      <span className={`w-2 h-2 rounded-full ${panel.dot}`} />
                      <span>{panel.title}</span>
                    </span>
                    <span className="veld-eyebrow">Top 4</span>
                  </div>
                  <div className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                    {panel.items.map((s) => (
                      <Link
                        key={s.symbol}
                        href={`/stocks/${encodeURIComponent(s.symbol)}`}
                        className="py-2 flex items-center justify-between gap-2 hover:bg-[#E2F2E3]/50 dark:hover:bg-[#1B422A]/45 px-2 -mx-2 rounded-[9px] transition-colors"
                      >
                        <div className="min-w-0 flex items-baseline gap-1.5">
                          <span className="font-mono font-semibold text-[12.5px] text-[#14261B] dark:text-[#EAF6EC]">
                            ${s.symbol}
                          </span>
                          <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C] truncate max-w-[110px]">
                            {s.companyName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-[11.5px] tabular-nums">
                          <span className="text-[#4D6B59] dark:text-[#A4C2AF]">
                            ${s.currentPrice.toFixed(2)}
                          </span>
                          <span className={`font-semibold ${panel.accent}`}>{panel.metric(s)}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 3. FULL 64+ TECH STOCK SCREENER */}
        <section className="space-y-4">
          {/* Frosted Filter Bar (Zero black chips!) */}
          <div className="veld-glass p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORY_TABS.map((cat) => {
                  const active = selectedCategory === cat.id;
                  const count =
                    cat.id === 'ALL'
                      ? stocks.length
                      : cat.id === 'WATCHLIST'
                        ? watchlistSet.size
                        : stocks.filter((s) => s.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={active ? 'veld-chip veld-chip-active' : 'veld-chip'}
                    >
                      <span>{cat.label}</span>
                      <span className="font-mono text-[10.5px] tabular-nums opacity-75">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Segmented Table / Cards View Switch */}
              <div className="inline-flex items-center rounded-[11px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#D9EAE0]/[0.58] dark:bg-[#132B1F]/[0.82] p-[3px] shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                    viewMode === 'table'
                      ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                      : 'text-[#486253] dark:text-[#9BC0A8]'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                    viewMode === 'cards'
                      ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                      : 'text-[#486253] dark:text-[#9BC0A8]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="veld-eyebrow mr-1">Sort</span>
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortMode(opt.id)}
                    className={sortMode === opt.id ? 'veld-chip veld-chip-active !py-1 !text-[11.5px]' : 'veld-chip !py-1 !text-[11.5px]'}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-[10px] border border-[#163E26]/[0.11] dark:border-[#8ED29E]/[0.16] bg-white/75 dark:bg-[#0F241A]/75 px-2.5 py-1.5 w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#647C6D] dark:text-[#8CB89C] mr-2 shrink-0" />
                <input
                  type="text"
                  value={screenerFilter}
                  onChange={(e) => setScreenerFilter(e.target.value)}
                  placeholder="Filter table…"
                  className="w-full bg-transparent text-[12.5px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D] dark:placeholder-[#8CB89C]/70 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Screener Body */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="veld-glass h-56 p-5 animate-pulse space-y-3"
                >
                  <div className="h-5 w-28 rounded bg-[#2F6140]/12 dark:bg-[#8ED29E]/12" />
                  <div className="h-8 w-36 rounded bg-[#2F6140]/12 dark:bg-[#8ED29E]/12" />
                  <div className="h-16 w-full rounded-[12px] bg-[#2F6140]/[0.08] dark:bg-[#8ED29E]/[0.08]" />
                  <div className="h-4 w-3/4 rounded bg-[#2F6140]/10 dark:bg-[#8ED29E]/10" />
                </div>
              ))}
            </div>
          ) : filteredStocks.length === 0 ? (
            <div className="veld-glass p-12 text-center space-y-2.5">
              <p className="text-[15px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                {selectedCategory === 'WATCHLIST'
                  ? 'Your Watchlist is empty'
                  : INVESTING_UI_COPY.screenerEmptyStates.noMatchesTitle}
              </p>
              <p className="text-[13px] text-[#4D6B59] dark:text-[#9BC0A8] max-w-md mx-auto">
                {selectedCategory === 'WATCHLIST'
                  ? 'Click the star icon on any tech stock row or terminal header to pin it to your watchlist.'
                  : INVESTING_UI_COPY.screenerEmptyStates.noMatchesBody}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  setSortMode('DEFAULT');
                  setScreenerFilter('');
                }}
                className="veld-btn-primary veld-btn-sm mt-2"
              >
                Reset Filters
              </button>
            </div>
          ) : viewMode === 'table' ? (
            /* Yahoo Finance Pro Frosted Screener Table */
            <div className="veld-glass overflow-hidden">
              <div className="overflow-x-auto veld-scroll">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#F0F8F1]/60 dark:bg-[#11271C]/65">
                      <th className="py-3 pl-4 pr-1 w-9 veld-eyebrow">★</th>
                      <th className="py-3 px-2.5 veld-eyebrow">Ticker / Company</th>
                      <th className="py-3 px-2.5 text-right veld-eyebrow">Price</th>
                      <th className="py-3 px-2.5 text-right veld-eyebrow">1D %</th>
                      <th className="py-3 px-2.5 text-center hidden md:table-cell veld-eyebrow">15D</th>
                      <th className="py-3 px-2.5 veld-eyebrow">XGBoost v3</th>
                      <th className="py-3 px-2.5 text-right veld-eyebrow">30D Est / Target</th>
                      <th className="py-3 px-2.5 text-right hidden lg:table-cell veld-eyebrow">RSI-14</th>
                      <th className="py-3 px-2.5 text-right hidden xl:table-cell veld-eyebrow">MCap</th>
                      <th className="py-3 px-2.5 text-center hidden sm:table-cell veld-eyebrow">News</th>
                      <th className="py-3 pl-2 pr-4 text-right veld-eyebrow">Terminal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                    {filteredStocks.map((stock) => {
                      const isUp = stock.changeAmount >= 0;
                      const pred = stock.prediction;
                      const upProb = pred.upProbabilityPct ?? 50;
                      const exp30d = pred.expectedReturn30dPct ?? 0;
                      const target = pred.expected30dChannel?.base ?? stock.currentPrice;
                      const dir =
                        pred.predictedDirection ??
                        (exp30d >= 0.3 || upProb >= 52.5
                          ? 'UP'
                          : exp30d <= -0.3 || upProb <= 47.5
                            ? 'DOWN'
                            : 'FLAT');
                      const starred = watchlistSet.has(stock.symbol.toUpperCase());

                      return (
                        <tr
                          key={stock.symbol}
                          className="hover:bg-[#E2F2E3]/45 dark:hover:bg-[#1B422A]/40 transition-colors group"
                        >
                          <td className="py-2.5 pl-4 pr-1">
                            <button
                              type="button"
                              onClick={() => toggleWatchlist(stock.symbol)}
                              aria-label={
                                starred
                                  ? `Remove ${stock.symbol} from watchlist`
                                  : `Add ${stock.symbol} to watchlist`
                              }
                              className="cursor-pointer text-[#647C6D] hover:text-[#C47A1E] dark:text-[#8CB89C] dark:hover:text-[#E5B24C] transition-colors"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  starred
                                    ? 'fill-[#C47A1E] text-[#C47A1E] dark:fill-[#E5B24C] dark:text-[#E5B24C]'
                                    : ''
                                }`}
                              />
                            </button>
                          </td>

                          <td className="py-2.5 px-2.5">
                            <Link
                              href={`/stocks/${encodeURIComponent(stock.symbol)}`}
                              className="block"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] group-hover:text-[#2F6140] dark:group-hover:text-[#7CE0A1] transition-colors">
                                  ${stock.symbol}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-[6px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F0F8F1]/80 dark:bg-[#132B1F]/70 text-[#4D6B59] dark:text-[#8CB89C] hidden sm:inline">
                                  {stock.category.replace(/_/g, ' ')}
                                </span>
                              </div>
                              <div className="text-[12px] text-[#4D6B59] dark:text-[#9BC0A8] truncate max-w-[180px] sm:max-w-[230px]">
                                {stock.companyName}
                              </div>
                            </Link>
                          </td>

                          <td className="py-2.5 px-2.5 text-right font-mono font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC] whitespace-nowrap">
                            ${stock.currentPrice.toFixed(2)}
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-[7px] border font-mono text-[11.5px] font-semibold tabular-nums ${
                                isUp
                                  ? 'border-[#2C734B]/22 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                                  : 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
                              }`}
                            >
                              {isUp ? '+' : ''}
                              {stock.changePercent.toFixed(2)}%
                            </span>
                          </td>

                          <td className="py-2.5 px-2.5 hidden md:table-cell">
                            <div className="flex justify-center">
                              <MiniSparkline values={stock.sparkline} isUp={isUp} />
                            </div>
                          </td>

                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] border font-mono text-[11px] font-semibold ${
                                  dir === 'UP'
                                    ? 'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                                    : dir === 'DOWN'
                                      ? 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
                                      : 'border-[#297B9F]/22 bg-[#E2F4FA]/85 text-[#1D5A76] dark:border-[#58B4D4]/30 dark:bg-[#163442]/75 dark:text-[#8CD2EC]'
                                }`}
                              >
                                {dir === 'UP' ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : dir === 'DOWN' ? (
                                  <TrendingDown className="w-3 h-3" />
                                ) : (
                                  <Minus className="w-3 h-3" />
                                )}
                                <span>{dir}</span>
                              </span>
                              <div className="w-16 hidden sm:block">
                                <div className="font-mono text-[10.5px] font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                                  {upProb.toFixed(0)}% up
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.14] overflow-hidden mt-0.5">
                                  <div
                                    className={`h-full rounded-full ${
                                      dir === 'UP'
                                        ? 'bg-[#2C734B] dark:bg-[#5CC486]'
                                        : dir === 'DOWN'
                                          ? 'bg-[#C24B30] dark:bg-[#E67658]'
                                          : 'bg-[#297B9F] dark:bg-[#58B4D4]'
                                    }`}
                                    style={{ width: `${Math.min(98, Math.max(2, upProb))}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <div
                              className={`font-semibold text-[12.5px] ${
                                exp30d >= 0
                                  ? 'text-[#2C734B] dark:text-[#5CC486]'
                                  : 'text-[#C24B30] dark:text-[#E67658]'
                              }`}
                            >
                              {exp30d >= 0 ? '+' : ''}
                              {exp30d.toFixed(1)}%
                            </div>
                            <div className="text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                              ${target.toFixed(2)}
                            </div>
                          </td>

                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums hidden lg:table-cell">
                            <span
                              className={`font-semibold ${
                                (pred.rsi14 ?? 50) > 70
                                  ? 'text-[#C24B30] dark:text-[#E67658]'
                                  : (pred.rsi14 ?? 50) < 30
                                    ? 'text-[#C47A1E] dark:text-[#E5B24C]'
                                    : 'text-[#14261B] dark:text-[#EAF6EC]'
                              }`}
                            >
                              {(pred.rsi14 ?? 50).toFixed(1)}
                            </span>
                          </td>

                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#4D6B59] dark:text-[#9BC0A8] hidden xl:table-cell">
                            {stock.marketCapFormatted}
                          </td>

                          <td className="py-2.5 px-2.5 text-center hidden sm:table-cell">
                            <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F0F8F1]/75 dark:bg-[#132B1F]/70 font-mono text-[11px] font-semibold tabular-nums text-[#3D5546] dark:text-[#CBEAD3]">
                              {stock.correlatedArticles.length}
                            </span>
                          </td>

                          <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                            <Link
                              href={`/stocks/${encodeURIComponent(stock.symbol)}`}
                              className="veld-btn-ghost !h-7.5 !px-2.5 text-[11.5px]"
                            >
                              <span>Analyze</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* 3-Column Frosted Cards Grid */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredStocks.map((stock) => (
                <StockCard
                  key={stock.symbol}
                  stock={stock}
                  isWatchlisted={watchlistSet.has(stock.symbol.toUpperCase())}
                  onToggleWatchlist={toggleWatchlist}
                />
              ))}
            </div>
          )}
        </section>

        {/* 4. MARKET NEWS RAIL */}
        {marketNewsRail.length > 0 && (
          <section className="pt-2 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C]" />
                <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                  Market News
                </h2>
              </div>
              <Link
                href="/news"
                className="veld-btn-ghost !h-8 text-[12px]"
              >
                All AI News →
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {marketNewsRail.map(({ article, symbols }, idx) => {
                const safeUrl =
                  article.url && /^https?:\/\//i.test(article.url) ? article.url : undefined;
                const isBull =
                  article.sentimentLabel === 'BULLISH' || article.sentiment >= 0.15;
                const isBear =
                  article.sentimentLabel === 'BEARISH' || article.sentiment <= -0.15;

                return (
                  <article
                    key={`${article.articleId}-${idx}`}
                    className="veld-glass p-4 flex flex-col justify-between gap-3 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {symbols.slice(0, 4).map((sym) => (
                            <Link
                              key={sym}
                              href={`/stocks/${encodeURIComponent(sym)}`}
                              className="px-2 py-0.5 rounded-[7px] border border-[#2F6140]/22 bg-[#DFF0E4] dark:border-[#6EA456]/30 dark:bg-[#1B422A]/85 text-[#154027] dark:text-[#CBEAD3] font-mono text-[10.5px] font-semibold hover:bg-[#2F6140] hover:text-[#F7FDF7] transition-colors"
                            >
                              ${sym}
                            </Link>
                          ))}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-[7px] border text-[10px] font-semibold ${
                            isBull
                              ? 'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                              : isBear
                                ? 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
                                : 'border-[#163E26]/[0.12] bg-[#F0F8F1]/80 text-[#4D6B59] dark:border-[#8ED29E]/[0.16] dark:bg-[#132B1F]/70 dark:text-[#9BC0A8]'
                          }`}
                        >
                          {isBull ? 'Bullish' : isBear ? 'Bearish' : 'Neutral'}
                        </span>
                      </div>

                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2F6140] dark:hover:text-[#7CE0A1] leading-snug line-clamp-2 transition-colors"
                        >
                          {article.title}
                        </a>
                      ) : (
                        <div className="font-medium text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] leading-snug line-clamp-2">
                          {article.title}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#647C6D] dark:text-[#8CB89C] pt-2.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
                      <span className="font-medium text-[#3D5546] dark:text-[#B7D3BF] truncate flex items-center gap-1.5">
                        <Newspaper className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] shrink-0" />
                        {article.sourceName}
                      </span>
                      <span className="shrink-0">
                        {article.ageLabel || article.catalystType}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* 5. CALM WARM-AMBER NFA DISCLAIMER */}
        <section className="p-4 rounded-[18px] border border-[#C47A1E]/[0.24] dark:border-[#E5B24C]/[0.22] bg-[#FDF5E5]/[0.82] dark:bg-[#271F12]/[0.72] backdrop-blur-md">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C] shrink-0" />
            <span className="veld-eyebrow !text-[#8E540E] dark:!text-[#F0CA7B]">
              {INVESTING_UI_COPY.nfaDisclaimer.badge}
            </span>
          </div>
          <p className="text-[12.5px] text-[#5C3D18] dark:text-[#E8D5B0] leading-relaxed">
            {INVESTING_UI_COPY.nfaDisclaimer.body}
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
