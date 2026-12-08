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
  Cpu,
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
import GlobalHeader from '@/components/GlobalHeader';
import TickerTape from '@/components/TickerTape';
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
  { id: 'ALL', label: 'ALL TECH' },
  { id: 'WATCHLIST', label: '★ WATCHLIST' },
  { id: 'CHIPS_HARDWARE', label: 'CHIPS & HARDWARE' },
  { id: 'HYPERSCALERS', label: 'HYPERSCALERS' },
  { id: 'AI_ENTERPRISE', label: 'AI ENTERPRISE' },
  { id: 'CLOUD_CYBER', label: 'CLOUD & CYBER' },
  { id: 'AUTONOMOUS_ROBOTICS', label: 'AUTONOMOUS & ROBOTICS' },
  { id: 'CONSUMER_PLATFORMS', label: 'CONSUMER & FINTECH' },
];

const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: 'DEFAULT', label: 'DEFAULT' },
  { id: 'MOST_BULLISH', label: 'MOST BULLISH' },
  { id: 'MOST_BEARISH', label: 'MOST BEARISH' },
  { id: 'MOST_NEWS', label: 'MOST NEWS' },
  { id: 'BIGGEST_MOVERS', label: 'BIGGEST MOVERS' },
  { id: 'MARKET_CAP', label: 'MARKET CAP' },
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
        <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="#9ca3af" strokeWidth="1.5" />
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
        stroke={isUp ? '#059669' : '#e11d48'}
        strokeWidth="1.8"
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

  // Hydrate watchlist from localStorage safely after mount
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

  // Auto-focus ticker search when routed via /?search=1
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
  }, []);

  const watchlistSet = useMemo(() => new Set(watchlistMounted ? watchlist : []), [watchlist, watchlistMounted]);

  const fetchMarkets = useCallback(async (forceFresh = false, signal?: AbortSignal) => {
    if (forceFresh) {
      setIsRefreshing(true);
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

  // Close search dropdown on outside click
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (!searchBoxRef.current?.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  // Instant local search across curated 64-ticker TECH_UNIVERSE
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
        const aExact = a.symbol.toLowerCase() === q ? 0 : a.symbol.toLowerCase().startsWith(q) ? 1 : 2;
        const bExact = b.symbol.toLowerCase() === q ? 0 : b.symbol.toLowerCase().startsWith(q) ? 1 : 2;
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

  // Debounced live search via /api/stocks/search?q=...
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
          // Keep instant local matches on network failure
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

  // Merged search dropdown results (deduped, curated first)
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
        // Enrich curated result with live exchange info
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
      router.push(`/stocks/${encodeURIComponent(clean)}`);
    },
    [router]
  );

  const stocks = useMemo(() => marketData?.stocks || [], [marketData]);

  // 4 Market Movers & Quant Signal Leaderboards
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

  // Filtered & sorted screener rows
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

  // Deduplicated Tech Market News Rail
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
    <div className="min-h-screen bg-[#faf9f6] text-black font-mono flex flex-col">
      <GlobalHeader active="investing" />

      {stocks.length > 0 && <TickerTape stocks={stocks} />}

      <main className="flex-1 max-w-[1700px] mx-auto w-full px-4 sm:px-8 lg:px-12 py-6 sm:py-8 space-y-8">
        {/* 1. HERO + GLOBAL LIVE TICKER SEARCH (Yahoo Finance × Trading212 Pro) */}
        <section className="border-b-2 border-black pb-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[10px] sm:text-xs text-black/60 uppercase tracking-widest mb-1.5 font-bold">
                <Cpu className="w-3.5 h-3.5 text-[#ff8000]" />
                <span>INVESTING-FIRST TECH TERMINAL // HISTOGRAM-XGBOOST v3 // GLASS-BOX TREES</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight text-black leading-none">
                {INVESTING_UI_COPY.heroTagline}
              </h1>
              <p className="mt-2.5 text-xs sm:text-sm font-sans text-black/75 max-w-3xl leading-relaxed">
                {INVESTING_UI_COPY.heroSubtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/news"
                className="px-3 py-1.5 border border-black/35 hover:border-black bg-white text-[11px] font-bold tracking-wider hover:bg-black hover:text-[#faf9f6] transition-colors"
              >
                [AI DISPATCHES →]
              </Link>
              <button
                type="button"
                onClick={() => fetchMarkets(true)}
                disabled={isRefreshing}
                className="px-3 py-1.5 border-2 border-black bg-white text-[11px] font-bold tracking-wider hover:bg-black hover:text-[#faf9f6] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                title="Force refresh live market telemetry"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'SYNCING...' : 'REFRESH TAPE'}</span>
              </button>
            </div>
          </div>

          {/* Global Live Ticker Search Box */}
          <div ref={searchBoxRef} className="relative">
            <div className="flex items-center border-2 border-black bg-white shadow-xs focus-within:ring-2 focus-within:ring-[#ff8000]">
              <div className="pl-3.5 pr-2 text-black">
                <Search className="w-5 h-5" />
              </div>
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
                className="w-full py-3.5 pr-3 bg-transparent font-mono text-xs sm:text-sm tracking-wide text-black placeholder-black/40 focus:outline-none"
              />
              {globalQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setGlobalQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="px-2.5 text-[10px] font-bold text-black/55 hover:text-black cursor-pointer shrink-0"
                >
                  [CLEAR]
                </button>
              )}
              {directTickerCandidate && (
                <button
                  type="button"
                  onClick={() => navigateToSymbol(directTickerCandidate)}
                  className="mr-1.5 px-3 py-2 border border-black bg-black text-[#faf9f6] text-[10px] sm:text-xs font-black tracking-wider hover:bg-[#ff8000] hover:border-[#ff8000] hover:text-black transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  ANALYZE ${directTickerCandidate} →
                </button>
              )}
            </div>

            {/* Search Results Dropdown */}
            {isDropdownOpen && (
              <div className="absolute left-0 right-0 top-full mt-1 z-40 border-2 border-black bg-white shadow-2xl max-h-[380px] overflow-y-auto">
                <div className="px-3 py-1.5 border-b border-black/10 bg-black/[0.03] flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-black/60">
                  <span>
                    {globalQuery.trim()
                      ? isSearching
                        ? 'SEARCHING GLOBAL EXCHANGES...'
                        : `MATCHES FOR "${globalQuery.trim().toUpperCase()}"`
                      : 'POPULAR CURATED TECH LEADERS'}
                  </span>
                  <span>PRESS ENTER TO OPEN TERMINAL</span>
                </div>

                {directTickerCandidate && (
                  <button
                    type="button"
                    onClick={() => navigateToSymbol(directTickerCandidate)}
                    className="w-full text-left px-3.5 py-2.5 border-b border-black/15 bg-[#ff8000]/10 hover:bg-[#ff8000]/20 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-black text-black">
                      <Sparkles className="w-4 h-4 text-[#ff8000]" />
                      <span>Analyze ${directTickerCandidate} with live XGBoost v3 &amp; multi-source news</span>
                    </div>
                    <span className="text-[10px] font-black text-[#d96c00] dark:text-[#ff9933] shrink-0">
                      OPEN TERMINAL →
                    </span>
                  </button>
                )}

                {combinedSearchResults.length === 0 && !directTickerCandidate ? (
                  <div className="p-4 text-xs font-sans text-black/60">
                    {INVESTING_UI_COPY.screenerEmptyStates.searchNoResultsMessage}
                  </div>
                ) : (
                  <div className="divide-y divide-black/10">
                    {combinedSearchResults.map((item, idx) => (
                      <button
                        key={`${item.symbol}-${idx}`}
                        type="button"
                        onClick={() => navigateToSymbol(item.symbol)}
                        onMouseEnter={() => setActiveResultIdx(idx)}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          activeResultIdx === idx ? 'bg-black/[0.06]' : 'hover:bg-black/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-sm text-black">${item.symbol}</span>
                            <span className="font-sans text-xs font-semibold text-black/80 truncate">
                              {item.name}
                            </span>
                            {item.exchange && (
                              <span className="text-[9px] text-black/50 uppercase">
                                {item.exchange}
                              </span>
                            )}
                          </div>
                          {item.sector && (
                            <div className="text-[10px] text-black/55 truncate mt-0.5">
                              {item.sector}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`px-1.5 py-0.5 border text-[9px] font-bold uppercase ${
                              item.isCurated
                                ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                : 'border-[#ff8000]/45 bg-[#ff8000]/10 text-[#b85a00] dark:text-[#ff9933]'
                            }`}
                          >
                            {item.isCurated ? 'CURATED TECH' : 'LIVE SEARCH'}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-black/50" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Macro Regime & Index Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="p-3 border border-black bg-white">
              <span className="text-[9px] text-black/55 block font-bold">QQQ (NASDAQ-100)</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span
                  className={`text-base font-black ${
                    (macro?.qqqChange1dPct ?? 0) >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {(macro?.qqqChange1dPct ?? 0) >= 0 ? '+' : ''}
                  {(macro?.qqqChange1dPct ?? 0).toFixed(2)}%
                </span>
                <span className="text-[10px] text-black/55">
                  5D: {(macro?.qqqChange5dPct ?? 0) >= 0 ? '+' : ''}
                  {(macro?.qqqChange5dPct ?? 0).toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="p-3 border border-black bg-white">
              <span className="text-[9px] text-black/55 block font-bold">SMH (SEMIS)</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span
                  className={`text-base font-black ${
                    (macro?.smhChange1dPct ?? 0) >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {(macro?.smhChange1dPct ?? 0) >= 0 ? '+' : ''}
                  {(macro?.smhChange1dPct ?? 0).toFixed(2)}%
                </span>
                <span className="text-[10px] text-black/55">
                  5D: {(macro?.smhChange5dPct ?? 0) >= 0 ? '+' : ''}
                  {(macro?.smhChange5dPct ?? 0).toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="p-3 border border-black bg-white">
              <span className="text-[9px] text-black/55 block font-bold">CBOE VIX FEAR</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span
                  className={`text-base font-black ${
                    (macro?.vixLevel ?? 18) >= 25
                      ? 'text-rose-700 dark:text-rose-400'
                      : (macro?.vixLevel ?? 18) < 18
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-black'
                  }`}
                >
                  {(macro?.vixLevel ?? 18).toFixed(1)}
                </span>
                <span className="text-[9px] text-black/55 uppercase truncate">
                  {macro?.regimeLabel?.replace(/_/g, ' ') || 'CALIBRATING'}
                </span>
              </div>
            </div>

            <div className="p-3 border border-black bg-white">
              <span className="text-[9px] text-black/55 block font-bold">TECH BREADTH</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-base font-black text-black">
                  {macro?.marketBreadthPct ?? 50}%
                </span>
                <span className="text-[10px] text-black/55">ABOVE 20D SMA</span>
              </div>
            </div>

            <div
              className="p-3 border border-black bg-white"
              title={TECHNICAL_INDICATOR_GLOSSARY['Brier Score']}
            >
              <span className="text-[9px] text-black/55 block font-bold">XGBOOST v3 OOS</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                  {val ? `${val.directionOosAccuracyPct.toFixed(1)}%` : '—'}
                </span>
                <span className="text-[10px] text-black/55">
                  BRIER {val ? (val.calibratedBrierScore ?? val.brierScore).toFixed(4) : '—'}
                </span>
              </div>
            </div>

            <div className="p-3 border border-black bg-white">
              <span className="text-[9px] text-black/55 block font-bold">UNIVERSE &amp; WIRE</span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-base font-black text-black">{stocks.length || 64}</span>
                <span className="text-[10px] text-black/55">
                  TECH · {marketData?.liveNewsCount ?? 0} LIVE
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Error Banner if /api/markets failed */}
        {loadError && (
          <div className="p-4 border-2 border-rose-600 bg-rose-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs font-bold text-rose-800 dark:text-rose-300">
              {loadError}
            </div>
            <button
              type="button"
              onClick={() => fetchMarkets(true)}
              className="px-3 py-1.5 border border-black bg-black text-[#faf9f6] text-xs font-bold cursor-pointer self-start sm:self-auto"
            >
              [RETRY FETCH]
            </button>
          </div>
        )}

        {/* 2. MARKET MOVERS & QUANT SIGNAL LEADERS (4 Compact Cards) */}
        {!isLoading && stocks.length > 0 && (
          <section aria-label="Market Movers and Quant Signal Leaders">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                {
                  title: 'STRONGEST BULLISH XGBOOST',
                  accent: 'text-emerald-700 dark:text-emerald-400',
                  items: leaders.bullish,
                  metric: (s: StockAnalysis) => `${(s.prediction.upProbabilityPct ?? 50).toFixed(1)}% UP`,
                },
                {
                  title: 'HIGHEST BEARISH RISK',
                  accent: 'text-rose-700 dark:text-rose-400',
                  items: leaders.bearish,
                  metric: (s: StockAnalysis) => `${(100 - (s.prediction.upProbabilityPct ?? 50)).toFixed(1)}% DN`,
                },
                {
                  title: 'BIGGEST 1D MOVERS',
                  accent: 'text-[#d96c00] dark:text-[#ff9933]',
                  items: leaders.movers,
                  metric: (s: StockAnalysis) =>
                    `${s.changePercent >= 0 ? '+' : ''}${s.changePercent.toFixed(2)}%`,
                },
                {
                  title: 'TOP NEWS VELOCITY',
                  accent: 'text-blue-700 dark:text-blue-400',
                  items: leaders.newsVelocity,
                  metric: (s: StockAnalysis) => `${s.correlatedArticles.length} NEWS`,
                },
              ].map((panel) => (
                <div key={panel.title} className="border-2 border-black bg-white p-3.5">
                  <div className="text-[10px] font-black uppercase tracking-wider pb-2 mb-2 border-b border-black/15 flex items-center justify-between">
                    <span className={panel.accent}>{panel.title}</span>
                    <span className="text-black/40">TOP 4</span>
                  </div>
                  <div className="divide-y divide-black/10">
                    {panel.items.map((s) => (
                      <Link
                        key={s.symbol}
                        href={`/stocks/${encodeURIComponent(s.symbol)}`}
                        className="py-1.5 flex items-center justify-between gap-2 hover:bg-black/[0.03] px-1 -mx-1 transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="font-black text-xs text-black">${s.symbol}</span>
                          <span className="text-[10px] text-black/55 ml-1.5 truncate inline-block max-w-[110px] align-bottom">
                            {s.companyName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[10px] font-bold">
                          <span className="text-black/75">${s.currentPrice.toFixed(2)}</span>
                          <span className={panel.accent}>{panel.metric(s)}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 3. FULL 64+ TECH STOCK SCREENER + NEWS RAIL */}
        <section className="space-y-4">
          {/* Screener Toolbar: Sector Tabs + Sort + View Mode + Inline Filter */}
          <div className="space-y-3 pb-3 border-b border-black/15">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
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
                      className={`h-8 px-2.5 border text-[10px] sm:text-[11px] font-bold tracking-wider shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'border-black bg-black text-[#faf9f6]'
                          : 'border-black/25 bg-white text-black/75 hover:border-black hover:text-black'
                      }`}
                    >
                      {cat.label} ({count})
                    </button>
                  );
                })}
              </div>

              {/* View Mode Switch (Table vs Cards) */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`h-8 px-2.5 border text-[10px] font-bold flex items-center gap-1.5 cursor-pointer ${
                    viewMode === 'table'
                      ? 'border-black bg-black text-[#faf9f6]'
                      : 'border-black/25 bg-white text-black/70 hover:border-black'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>TABLE</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`h-8 px-2.5 border text-[10px] font-bold flex items-center gap-1.5 cursor-pointer ${
                    viewMode === 'cards'
                      ? 'border-black bg-black text-[#faf9f6]'
                      : 'border-black/25 bg-white text-black/70 hover:border-black'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>CARDS</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <span className="text-[10px] text-black/55 font-bold shrink-0">SORT:</span>
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortMode(opt.id)}
                    className={`h-7 px-2 border text-[10px] font-bold tracking-wider shrink-0 cursor-pointer transition-colors ${
                      sortMode === opt.id
                        ? 'border-[#ff8000] bg-[#ff8000]/15 text-black'
                        : 'border-black/20 bg-white text-black/70 hover:border-black'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={screenerFilter}
                onChange={(e) => setScreenerFilter(e.target.value)}
                placeholder="Filter table by symbol, sector, or headline..."
                className="w-full sm:w-72 px-2.5 py-1.5 border border-black/30 bg-white text-[11px] font-mono text-black placeholder-black/40 focus:outline-none focus:border-black"
              />
            </div>
          </div>

          {/* Screener Body */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-56 border-2 border-black/15 bg-white p-5 animate-pulse space-y-3"
                >
                  <div className="h-5 w-28 bg-black/10" />
                  <div className="h-8 w-36 bg-black/10" />
                  <div className="h-16 w-full bg-black/[0.06]" />
                  <div className="h-4 w-3/4 bg-black/10" />
                </div>
              ))}
            </div>
          ) : filteredStocks.length === 0 ? (
            <div className="p-12 border-2 border-dashed border-black/25 bg-white text-center space-y-2">
              <p className="text-sm font-black uppercase text-black">
                {selectedCategory === 'WATCHLIST'
                  ? 'Your Watchlist is empty'
                  : INVESTING_UI_COPY.screenerEmptyStates.noMatchesTitle}
              </p>
              <p className="text-xs font-sans text-black/65 max-w-md mx-auto">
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
                className="mt-2 px-3 py-1.5 border border-black bg-black text-[#faf9f6] text-xs font-bold cursor-pointer"
              >
                [RESET SCREENER FILTERS]
              </button>
            </div>
          ) : viewMode === 'table' ? (
            /* Yahoo Finance Pro Compact Screener Table */
            <div className="border-2 border-black bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="border-b-2 border-black bg-black/[0.03] text-[10px] uppercase tracking-wider text-black/65">
                    <th className="py-2.5 pl-3 pr-1 w-8">★</th>
                    <th className="py-2.5 px-2">Ticker / Company</th>
                    <th className="py-2.5 px-2 text-right">Price</th>
                    <th className="py-2.5 px-2 text-right">1D %</th>
                    <th className="py-2.5 px-2 text-center hidden md:table-cell">15D Trend</th>
                    <th className="py-2.5 px-2">XGBoost v3 Signal</th>
                    <th className="py-2.5 px-2 text-right">30D Est / Target</th>
                    <th className="py-2.5 px-2 text-right hidden lg:table-cell">RSI-14</th>
                    <th className="py-2.5 px-2 text-right hidden xl:table-cell">MCap</th>
                    <th className="py-2.5 px-2 text-center hidden sm:table-cell">News</th>
                    <th className="py-2.5 pl-2 pr-3 text-right">Terminal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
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
                        className="hover:bg-black/[0.03] transition-colors group"
                      >
                        <td className="py-2.5 pl-3 pr-1">
                          <button
                            type="button"
                            onClick={() => toggleWatchlist(stock.symbol)}
                            aria-label={
                              starred
                                ? `Remove ${stock.symbol} from watchlist`
                                : `Add ${stock.symbol} to watchlist`
                            }
                            className="cursor-pointer text-black/40 hover:text-[#ff8000]"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                starred ? 'fill-[#ff8000] text-[#ff8000]' : ''
                              }`}
                            />
                          </button>
                        </td>

                        <td className="py-2.5 px-2">
                          <Link
                            href={`/stocks/${encodeURIComponent(stock.symbol)}`}
                            className="block"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-black text-sm text-black group-hover:underline">
                                ${stock.symbol}
                              </span>
                              <span className="text-[9px] px-1 border border-black/15 bg-black/[0.03] text-black/60 hidden sm:inline">
                                {stock.category.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="text-[11px] font-sans text-black/65 truncate max-w-[180px] sm:max-w-[230px]">
                              {stock.companyName}
                            </div>
                          </Link>
                        </td>

                        <td className="py-2.5 px-2 text-right font-black text-black whitespace-nowrap">
                          ${stock.currentPrice.toFixed(2)}
                        </td>

                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          <span
                            className={`inline-block px-1.5 py-0.5 border text-[11px] font-bold ${
                              isUp
                                ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                : 'border-rose-600/30 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            {isUp ? '+' : ''}
                            {stock.changePercent.toFixed(2)}%
                          </span>
                        </td>

                        <td className="py-2.5 px-2 hidden md:table-cell">
                          <div className="flex justify-center">
                            <MiniSparkline values={stock.sparkline} isUp={isUp} />
                          </div>
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-black ${
                                dir === 'UP'
                                  ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                  : dir === 'DOWN'
                                    ? 'border-rose-600/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                                    : 'border-blue-600/35 bg-blue-500/10 text-blue-800 dark:text-blue-300'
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
                              <div className="text-[10px] font-bold text-black">
                                {upProb.toFixed(0)}% UP
                              </div>
                              <div className="h-1.5 w-full bg-black/10 relative overflow-hidden">
                                <div
                                  className={`h-full ${
                                    dir === 'UP'
                                      ? 'bg-emerald-600'
                                      : dir === 'DOWN'
                                        ? 'bg-rose-600'
                                        : 'bg-blue-600'
                                  }`}
                                  style={{ width: `${Math.min(98, Math.max(2, upProb))}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          <div
                            className={`font-black text-xs ${
                              exp30d >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {exp30d >= 0 ? '+' : ''}
                            {exp30d.toFixed(1)}%
                          </div>
                          <div className="text-[10px] text-black/55">
                            Tgt ${target.toFixed(2)}
                          </div>
                        </td>

                        <td className="py-2.5 px-2 text-right hidden lg:table-cell">
                          <span
                            className={`font-bold ${
                              (pred.rsi14 ?? 50) > 70
                                ? 'text-rose-700 dark:text-rose-400'
                                : (pred.rsi14 ?? 50) < 30
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-black'
                            }`}
                          >
                            {(pred.rsi14 ?? 50).toFixed(1)}
                          </span>
                        </td>

                        <td className="py-2.5 px-2 text-right text-black/75 hidden xl:table-cell">
                          {stock.marketCapFormatted}
                        </td>

                        <td className="py-2.5 px-2 text-center hidden sm:table-cell">
                          <span className="px-1.5 py-0.5 border border-black/15 bg-black/[0.03] text-[10px] font-bold">
                            {stock.correlatedArticles.length}
                          </span>
                        </td>

                        <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">
                          <Link
                            href={`/stocks/${encodeURIComponent(stock.symbol)}`}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-black text-[10px] font-bold hover:bg-black hover:text-[#faf9f6] transition-colors"
                          >
                            <span>ANALYZE</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* 3-Column Cards Grid */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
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

        {/* 4. TECH MARKET NEWS RAIL */}
        {marketNewsRail.length > 0 && (
          <section className="pt-4 border-t-2 border-black space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black uppercase tracking-wider">
                <Radio className="w-4 h-4 text-[#ff8000]" />
                <span>TECH MARKET WIRE // STOCK-CORRELATED CATALYSTS</span>
              </div>
              <Link
                href="/news"
                className="text-[11px] font-bold underline hover:text-[#ff8000] transition-colors"
              >
                VIEW ALL FRONTIER AI NEWS →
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
                    className="p-4 border border-black/25 bg-white flex flex-col justify-between gap-2.5 hover:border-black transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                        <div className="flex items-center gap-1 flex-wrap">
                          {symbols.slice(0, 4).map((sym) => (
                            <Link
                              key={sym}
                              href={`/stocks/${encodeURIComponent(sym)}`}
                              className="px-1.5 py-0.5 border border-black bg-black text-[#faf9f6] text-[9px] font-black hover:bg-[#ff8000] hover:border-[#ff8000] hover:text-black transition-colors"
                            >
                              ${sym}
                            </Link>
                          ))}
                        </div>
                        <span
                          className={`px-1.5 py-0.5 border text-[9px] font-bold ${
                            isBull
                              ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                              : isBear
                                ? 'border-rose-600/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                                : 'border-black/20 bg-black/5 text-black/70'
                          }`}
                        >
                          {isBull ? 'BULLISH' : isBear ? 'BEARISH' : 'NEUTRAL'}
                        </span>
                      </div>

                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-sans font-bold text-xs sm:text-sm text-black hover:underline leading-snug line-clamp-2"
                        >
                          {article.title}
                        </a>
                      ) : (
                        <div className="font-sans font-bold text-xs sm:text-sm text-black leading-snug line-clamp-2">
                          {article.title}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-black/55 pt-2 border-t border-black/10">
                      <span className="font-bold text-black/80 truncate flex items-center gap-1">
                        <Newspaper className="w-3 h-3 text-[#ff8000] shrink-0" />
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

        {/* 5. PROMINENT NFA DISCLAIMER (from INVESTING_UI_COPY) */}
        <section className="p-4 border-2 border-[#ff8000]/60 bg-[#ff8000]/10 font-mono text-xs">
          <div className="flex items-center gap-2 font-black uppercase tracking-wider text-black mb-1">
            <AlertTriangle className="w-4 h-4 text-[#ff8000] shrink-0" />
            <span>[{INVESTING_UI_COPY.nfaDisclaimer.badge}]</span>
          </div>
          <p className="font-sans text-xs text-black/80 leading-relaxed">
            {INVESTING_UI_COPY.nfaDisclaimer.body}
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
