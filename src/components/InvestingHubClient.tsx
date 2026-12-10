'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  RefreshCw,
  Star,
  ArrowUpRight,
  ChevronRight,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import type {
  StockAnalysis,
  MarketOverviewResponse,
  MarketCategory,
  StockSearchResult,
} from '@/types/market';
import { TECH_UNIVERSE } from '@/lib/tech-universe';
import { classifyArticleSignalTier } from '@/lib/stock-sentiment-nlp';
import { triggerWindGust } from '@/lib/meadow-world';
import GlobalHeader from '@/components/GlobalHeader';
import NFADisclaimerBanner from '@/components/NFADisclaimerBanner';
import Footer from '@/components/Footer';

type SortMode = 'DEFAULT' | 'BIGGEST_MOVERS' | 'MOST_BULLISH' | 'MOST_BEARISH' | 'MARKET_CAP';

type SectorFilter = 'ALL' | 'WATCHLIST' | 'CHIPS' | 'BIG_TECH' | 'AI_CLOUD' | 'CYBER' | 'CONSUMER';

type MobileTab = 'stocks' | 'headlines';

interface FeedNewsArticle {
  id: string;
  title: string;
  link?: string;
  pubDate?: string;
  source?: { name?: string };
}

interface UnifiedHeadline {
  id: string;
  title: string;
  url?: string;
  sourceName: string;
  publishedAtMs: number;
  ageLabel: string;
  symbols: string[];
}

const MARKETS_API_VERSION = '3';
const WATCHLIST_STORAGE_KEY = 'latentspace_stock_watchlist_v1';
const DEFAULT_VISIBLE_ROWS = 15;

const SECTOR_PILLS: { id: SectorFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'WATCHLIST', label: 'Watchlist' },
  { id: 'CHIPS', label: 'Chips' },
  { id: 'BIG_TECH', label: 'Big Tech' },
  { id: 'AI_CLOUD', label: 'AI & Cloud' },
  { id: 'CYBER', label: 'Cyber' },
  { id: 'CONSUMER', label: 'Consumer' },
];

const SORT_OPTIONS: { id: SortMode; label: string }[] = [
  { id: 'DEFAULT', label: 'Popular' },
  { id: 'BIGGEST_MOVERS', label: 'Top Movers' },
  { id: 'MOST_BULLISH', label: 'Likely Up' },
  { id: 'MOST_BEARISH', label: 'Likely Down' },
  { id: 'MARKET_CAP', label: 'Market Cap' },
];

function matchesSectorFilter(category: MarketCategory, filter: SectorFilter): boolean {
  switch (filter) {
    case 'CHIPS':
      return category === 'CHIPS_HARDWARE';
    case 'BIG_TECH':
      return category === 'HYPERSCALERS';
    case 'AI_CLOUD':
      return category === 'AI_ENTERPRISE' || category === 'AUTONOMOUS_ROBOTICS';
    case 'CYBER':
      return category === 'CLOUD_CYBER';
    case 'CONSUMER':
      return category === 'CONSUMER_PLATFORMS';
    default:
      return true;
  }
}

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

function formatRelativeAge(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '';
  const diffMin = Math.max(1, Math.floor((Date.now() - timestampMs) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function getMarketMood(vixLevel: number | undefined): {
  label: 'Calm' | 'Cautious' | 'Volatile';
  colorClass: string;
  dotClass: string;
} {
  const v = vixLevel ?? 18;
  if (v < 18) {
    return {
      label: 'Calm',
      colorClass: 'text-[#2C734B] dark:text-[#5CC486]',
      dotClass: 'bg-[#2C734B] dark:bg-[#5CC486]',
    };
  }
  if (v >= 25) {
    return {
      label: 'Volatile',
      colorClass: 'text-[#C24B30] dark:text-[#E67658]',
      dotClass: 'bg-[#C24B30] dark:bg-[#E67658]',
    };
  }
  return {
    label: 'Cautious',
    colorClass: 'text-[#B46B17] dark:text-[#E5B24C]',
    dotClass: 'bg-[#C47A1E] dark:bg-[#E5B24C]',
  };
}

function getPlainOutlook(stock: StockAnalysis): {
  label: 'Likely Up' | 'Likely Down' | 'Neutral';
  badgeClass: string;
  textClass: string;
  targetPrice: number | null;
} {
  const pred = stock.prediction;
  const upProb = pred.upProbabilityPct ?? 50;
  const exp30d = pred.expectedReturn30dPct ?? 0;
  const dir =
    pred.predictedDirection ??
    (exp30d >= 0.3 || upProb >= 52.5
      ? 'UP'
      : exp30d <= -0.3 || upProb <= 47.5
        ? 'DOWN'
        : 'FLAT');

  const targetPrice =
    pred.expected30dChannel?.base ??
    (Number.isFinite(exp30d) ? stock.currentPrice * (1 + exp30d / 100) : null);

  if (dir === 'UP') {
    return {
      label: 'Likely Up',
      badgeClass:
        'bg-[#E2F5E9] text-[#1B5736] border-[#2C734B]/20 dark:bg-[#193C27] dark:text-[#7CE0A1] dark:border-[#5CC486]/25',
      textClass: 'text-[#1B5736] dark:text-[#7CE0A1]',
      targetPrice,
    };
  }
  if (dir === 'DOWN') {
    return {
      label: 'Likely Down',
      badgeClass:
        'bg-[#FDF1EC] text-[#96341E] border-[#C24B30]/20 dark:bg-[#3A1D16] dark:text-[#F4A58E] dark:border-[#E67658]/25',
      textClass: 'text-[#96341E] dark:text-[#F4A58E]',
      targetPrice,
    };
  }
  return {
    label: 'Neutral',
    badgeClass:
      'bg-[#EDF3EF] text-[#486253] border-[#163E26]/12 dark:bg-[#173023] dark:text-[#A4C4B0] dark:border-[#8ED29E]/18',
    textClass: 'text-[#5B7465] dark:text-[#8CB89C]',
    targetPrice,
  };
}

function MiniSparkline({
  values,
  isUp,
  width = 68,
  height = 22,
}: {
  values: number[];
  isUp: boolean;
  width?: number;
  height?: number;
}) {
  const clean = Array.isArray(values) ? values.filter(Number.isFinite) : [];
  if (clean.length < 2) {
    return (
      <svg width={width} height={height} aria-hidden="true">
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#8CB89C" strokeWidth="1.5" />
      </svg>
    );
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const pts = clean
    .map((v, idx) => {
      const x = (idx / (clean.length - 1)) * width;
      const y = height - ((v - min) / span) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={width} height={height} className="overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={isUp ? '#2C734B' : '#C24B30'}
        strokeWidth="1.9"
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
  const [feedHeadlines, setFeedHeadlines] = useState<FeedNewsArticle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [sectorFilter, setSectorFilter] = useState<SectorFilter>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('DEFAULT');
  const [showAllStocks, setShowAllStocks] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('stocks');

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
      strength: 0.45,
      direction: 0,
      tint: 'sunlit',
    });
  }, []);

  const watchlistSet = useMemo(
    () => new Set(watchlistMounted ? watchlist : []),
    [watchlist, watchlistMounted]
  );

  const hasDataRef = useRef(false);

  // Hydrate instant last-good snapshot from localStorage so page never flashes empty on cold load
  useEffect(() => {
    try {
      const raw = localStorage.getItem('latentspace_markets_snapshot_v3');
      if (raw) {
        const parsed = JSON.parse(raw) as { savedAt?: number; data?: MarketOverviewResponse };
        if (
          parsed?.data &&
          Array.isArray(parsed.data.stocks) &&
          parsed.data.stocks.length > 0 &&
          typeof parsed.savedAt === 'number' &&
          Date.now() - parsed.savedAt < 30 * 60_000
        ) {
          setMarketData(parsed.data);
          hasDataRef.current = true;
          setIsLoading(false);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const fetchData = useCallback(async (forceFresh = false, signal?: AbortSignal) => {
    if (forceFresh) {
      setIsRefreshing(true);
      triggerWindGust({
        xNorm: 0.15,
        yNorm: 0.92,
        strength: 0.85,
        direction: 1,
        tint: 'alpine',
      });
    }
    setLoadError(null);

    const marketsUrl = forceFresh
      ? `/api/markets?v=${MARKETS_API_VERSION}&fresh=1&t=${Date.now()}`
      : `/api/markets?v=${MARKETS_API_VERSION}`;
    const newsUrl = forceFresh ? `/api/news?limit=16&_v=${Date.now()}` : '/api/news?limit=16';

    // 1. Fetch Top Headlines completely independently so a transient markets hiccup never blanks News
    const newsPromise = fetch(newsUrl, { signal, cache: forceFresh ? 'no-store' : 'default' })
      .then(async (res) => {
        if (!res.ok) return;
        const nJson = (await res.json()) as { articles?: FeedNewsArticle[] };
        if (Array.isArray(nJson.articles) && !signal?.aborted) {
          setFeedHeadlines(nJson.articles);
        }
      })
      .catch(() => {
        // Ignore transient news error
      });

    // 2. Fetch Markets with automatic silent retry (2 retries w/ short backoff) on transient 5xx/network hiccups
    const fetchMarketsWithRetry = async (): Promise<MarketOverviewResponse> => {
      const delays = [450, 1100];
      let lastErr: unknown;
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        try {
          // On retry after a fresh request fails, fall back to cached edge endpoint so recovery is instant
          const url = attempt > 0 ? `/api/markets?v=${MARKETS_API_VERSION}` : marketsUrl;
          const res = await fetch(url, {
            signal,
            cache: forceFresh && attempt === 0 ? 'no-store' : 'default',
          });
          if (res.ok) {
            return (await res.json()) as MarketOverviewResponse;
          }
          if (res.status >= 500 && attempt < delays.length) {
            lastErr = new Error(`Market API returned HTTP ${res.status}`);
          } else {
            throw new Error(`Market API returned HTTP ${res.status}`);
          }
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') throw err;
          lastErr = err;
          if (attempt >= delays.length) throw err;
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delays[attempt]);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve();
          }, { once: true });
        });
      }
      throw lastErr instanceof Error ? lastErr : new Error('Failed to load market data');
    };

    try {
      const [mData] = await Promise.all([fetchMarketsWithRetry(), newsPromise]);
      if (!signal?.aborted) {
        setMarketData(mData);
        hasDataRef.current = true;
        setLoadError(null);
        try {
          localStorage.setItem(
            'latentspace_markets_snapshot_v3',
            JSON.stringify({ savedAt: Date.now(), data: mData })
          );
        } catch {
          // Ignore storage quota errors
        }
      }
    } catch (err: unknown) {
      await newsPromise;
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (!hasDataRef.current) {
        setLoadError('Live market data is temporarily unavailable. Check your connection or retry.');
      }
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchData(false, controller.signal);
    return () => controller.abort();
  }, [fetchData]);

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
      return TECH_UNIVERSE.slice(0, 7).map((t) => ({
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
    return Array.from(map.values()).slice(0, 9);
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
      triggerWindGust({ xNorm: 0.5, yNorm: 0.9, strength: 0.65, direction: 1, tint: 'emerald' });
      router.push(`/stocks/${encodeURIComponent(clean)}`);
    },
    [router]
  );

  const stocks = useMemo(() => marketData?.stocks || [], [marketData]);

  const filteredStocks = useMemo(() => {
    const filtered = stocks.filter((stock) => {
      if (sectorFilter === 'WATCHLIST') {
        return watchlistSet.has(stock.symbol.toUpperCase());
      }
      if (sectorFilter !== 'ALL') {
        return matchesSectorFilter(stock.category, sectorFilter);
      }
      return true;
    });

    const list = [...filtered];
    if (sortMode === 'MOST_BULLISH') {
      list.sort(
        (a, b) => (b.prediction.upProbabilityPct ?? 50) - (a.prediction.upProbabilityPct ?? 50)
      );
    } else if (sortMode === 'MOST_BEARISH') {
      list.sort(
        (a, b) => (a.prediction.upProbabilityPct ?? 50) - (b.prediction.upProbabilityPct ?? 50)
      );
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
  }, [stocks, sectorFilter, watchlistSet, sortMode]);

  const visibleStocks = useMemo(() => {
    if (showAllStocks || sectorFilter !== 'ALL') {
      return filteredStocks;
    }
    return filteredStocks.slice(0, DEFAULT_VISIBLE_ROWS);
  }, [filteredStocks, showAllStocks, sectorFilter]);

  // Merge & dedupe freshest stock-correlated headlines + /api/news into 8 clean items
  const topHeadlines = useMemo<UnifiedHeadline[]>(() => {
    const map = new Map<string, UnifiedHeadline>();

    for (const stock of stocks) {
      for (const art of stock.correlatedArticles.slice(0, 3)) {
        const key = art.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
        if (!key) continue;
        const ts = Date.parse(art.publishedAt) || 0;
        const existing = map.get(key);
        if (existing) {
          if (!existing.symbols.includes(stock.symbol) && existing.symbols.length < 3) {
            existing.symbols.push(stock.symbol);
          }
        } else {
          map.set(key, {
            id: `stock-${art.articleId}-${stock.symbol}`,
            title: art.title,
            url: art.url && /^https?:\/\//i.test(art.url) ? art.url : undefined,
            sourceName: art.sourceName || 'Market News',
            publishedAtMs: ts,
            ageLabel: art.ageLabel || formatRelativeAge(ts),
            symbols: [stock.symbol],
          });
        }
      }
    }

    for (const art of feedHeadlines) {
      if (!art.title) continue;
      const key = art.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (!key || map.has(key)) continue;
      const ts = art.pubDate ? Date.parse(art.pubDate) || 0 : 0;

      const matchedSymbols: string[] = [];
      const lowerTitle = art.title.toLowerCase();
      for (const t of TECH_UNIVERSE) {
        const nameLower = t.companyName.toLowerCase().split(' ')[0];
        if (
          (nameLower.length >= 4 && lowerTitle.includes(nameLower)) ||
          new RegExp(`\\b${t.symbol}\\b`).test(art.title)
        ) {
          matchedSymbols.push(t.symbol);
          if (matchedSymbols.length >= 2) break;
        }
      }

      map.set(key, {
        id: `feed-${art.id}`,
        title: art.title,
        url: art.link && /^https?:\/\//i.test(art.link) ? art.link : undefined,
        sourceName: art.source?.name || 'Tech News',
        publishedAtMs: ts,
        ageLabel: formatRelativeAge(ts),
        symbols: matchedSymbols,
      });
    }

    const tierRank = (item: UnifiedHeadline): number => {
      const tier = classifyArticleSignalTier(item.title, item.sourceName);
      if (tier === 'HARD_CATALYST') return 0;
      if (tier === 'ANALYST_OR_SECTOR') return 1;
      return 2;
    };

    return Array.from(map.values())
      .sort((a, b) => {
        const diffTier = tierRank(a) - tierRank(b);
        if (diffTier !== 0) return diffTier;
        return b.publishedAtMs - a.publishedAtMs;
      })
      .slice(0, 16);
  }, [stocks, feedHeadlines]);

  const macro = marketData?.macroRegime;
  const mood = getMarketMood(macro?.vixLevel);
  const nasdaqPct = macro?.qqqChange1dPct ?? 0;
  const semisPct = macro?.smhChange1dPct ?? 0;

  return (
    <div className="min-h-screen lg:h-dvh lg:overflow-hidden bg-transparent text-[#14261B] dark:text-[#EAF6EC] flex flex-col">
      <div className="shrink-0">
        <GlobalHeader active="investing" isSyncing={isRefreshing} />
      </div>

      <main className="flex-1 lg:min-h-0 lg:overflow-hidden flex flex-col max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-28 lg:pb-4 gap-3.5 sm:gap-4 veld-view-enter">
        {/* 1. COMPACT TOP BAR: Heading + Slim Market Mood Strip + Refresh */}
        <section className="shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[24px] sm:text-3xl font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC] leading-none">
              Tech Markets
            </h1>

            <div className="flex items-center gap-3 text-[12.5px]">
              {/* Desktop/Tablet Inline Mood Strip */}
              {macro && (
                <div className="hidden sm:inline-flex items-center gap-4 px-3.5 py-1.5 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-white/65 dark:bg-[#11271C]/70 backdrop-blur-md font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-sans text-[12px] text-[#5B7465] dark:text-[#8CB89C]">
                      NASDAQ
                    </span>
                    <span
                      className={`font-semibold ${
                        nasdaqPct >= 0
                          ? 'text-[#2C734B] dark:text-[#5CC486]'
                          : 'text-[#C24B30] dark:text-[#E67658]'
                      }`}
                    >
                      {nasdaqPct >= 0 ? '+' : ''}
                      {nasdaqPct.toFixed(2)}%
                    </span>
                  </span>

                  <span className="h-3 w-px bg-[#163E26]/[0.12] dark:bg-[#8ED29E]/[0.18]" />

                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-sans text-[12px] text-[#5B7465] dark:text-[#8CB89C]">
                      Semis
                    </span>
                    <span
                      className={`font-semibold ${
                        semisPct >= 0
                          ? 'text-[#2C734B] dark:text-[#5CC486]'
                          : 'text-[#C24B30] dark:text-[#E67658]'
                      }`}
                    >
                      {semisPct >= 0 ? '+' : ''}
                      {semisPct.toFixed(2)}%
                    </span>
                  </span>

                  <span className="h-3 w-px bg-[#163E26]/[0.12] dark:bg-[#8ED29E]/[0.18]" />

                  <span className="inline-flex items-center gap-1.5 font-sans">
                    <span className="text-[12px] text-[#5B7465] dark:text-[#8CB89C]">Mood</span>
                    <span className={`inline-flex items-center gap-1.5 font-semibold ${mood.colorClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${mood.dotClass}`} />
                      {mood.label}
                    </span>
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => fetchData(true)}
                disabled={isRefreshing}
                className="veld-btn !h-9 !w-9 sm:!h-8 sm:!w-auto !p-0 sm:!px-2.5"
                title="Refresh prices and headlines"
                aria-label="Refresh prices and headlines"
              >
                <RefreshCw
                  className={`w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#2F6140] dark:text-[#6EA456] ${
                    isRefreshing ? 'animate-spin' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Compact 3-Column Mobile Mood Strip (< sm) */}
          {macro && (
            <div className="sm:hidden grid grid-cols-3 divide-x divide-[#163E26]/[0.09] dark:divide-[#8ED29E]/[0.14] rounded-[13px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-white/70 dark:bg-[#11271C]/75 backdrop-blur-md py-2 px-1 text-center">
              <div className="px-1.5">
                <span className="block text-[10.5px] text-[#5B7465] dark:text-[#8CB89C]">
                  NASDAQ
                </span>
                <span
                  className={`font-mono text-[13px] font-semibold tabular-nums ${
                    nasdaqPct >= 0
                      ? 'text-[#2C734B] dark:text-[#5CC486]'
                      : 'text-[#C24B30] dark:text-[#E67658]'
                  }`}
                >
                  {nasdaqPct >= 0 ? '+' : ''}
                  {nasdaqPct.toFixed(2)}%
                </span>
              </div>

              <div className="px-1.5">
                <span className="block text-[10.5px] text-[#5B7465] dark:text-[#8CB89C]">Semis</span>
                <span
                  className={`font-mono text-[13px] font-semibold tabular-nums ${
                    semisPct >= 0
                      ? 'text-[#2C734B] dark:text-[#5CC486]'
                      : 'text-[#C24B30] dark:text-[#E67658]'
                  }`}
                >
                  {semisPct >= 0 ? '+' : ''}
                  {semisPct.toFixed(2)}%
                </span>
              </div>

              <div className="px-1.5">
                <span className="block text-[10.5px] text-[#5B7465] dark:text-[#8CB89C]">Mood</span>
                <span
                  className={`inline-flex items-center justify-center gap-1 text-[13px] font-semibold ${mood.colorClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${mood.dotClass}`} />
                  {mood.label}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* 2. STATIC GLOBAL SEARCH BAR (sticky on mobile, fixed-viewport static on desktop) */}
        <section
          ref={searchBoxRef}
          className="shrink-0 sticky top-[57px] md:top-[64px] lg:static z-30 relative -mx-1 px-1 py-0.5 lg:py-0"
        >
          <div className="veld-glass-strong !rounded-[15px] backdrop-blur-xl shadow-dew h-11 sm:h-12 flex items-center px-3.5 sm:px-4 focus-within:ring-2 focus-within:ring-[#2F6140]/30 dark:focus-within:ring-[#6EA456]/35 transition-shadow">
            <Search className="w-4 h-4 text-[#5B7465] dark:text-[#8CB89C] mr-2.5 sm:mr-3 shrink-0" />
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
              placeholder="Search any stock or company (NVDA, AAPL, SAP)..."
              aria-label="Search any stock or company"
              className="w-full h-full bg-transparent text-base sm:text-sm text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D] dark:placeholder-[#8CB89C]/75 focus:outline-none"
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
                <span className="hidden sm:inline">Open </span>
                <span>${directTickerCandidate}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Autocomplete Dropdown */}
          {isDropdownOpen && (
            <div className="veld-glass-strong !rounded-[15px] absolute left-0 right-0 top-full mt-2 z-40 max-h-[360px] overflow-y-auto veld-scroll">
              <div className="px-4 py-2 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between text-[11px] text-[#5B7465] dark:text-[#8CB89C]">
                <span className="font-medium">
                  {globalQuery.trim()
                    ? isSearching
                      ? 'Searching exchanges…'
                      : `Results for "${globalQuery.trim().toUpperCase()}"`
                    : 'Popular Stocks'}
                </span>
                <span className="hidden sm:inline">Enter to open</span>
              </div>

              {directTickerCandidate && (
                <button
                  type="button"
                  onClick={() => navigateToSymbol(directTickerCandidate)}
                  className="w-full text-left px-4 py-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] bg-[#E2F5E9]/65 dark:bg-[#1B422A]/60 hover:bg-[#D5EEDF]/85 dark:hover:bg-[#245638]/75 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[#154027] dark:text-[#CBEAD3] min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] shrink-0" />
                    <span className="truncate">
                      View live chart &amp; outlook for <strong>${directTickerCandidate}</strong>
                    </span>
                  </div>
                  <span className="text-[11.5px] font-semibold text-[#2F6140] dark:text-[#7CE0A1] shrink-0">
                    Open →
                  </span>
                </button>
              )}

              {combinedSearchResults.length === 0 && !directTickerCandidate ? (
                <div className="p-4 text-[13px] text-[#647C6D] dark:text-[#8CB89C]">
                  No matching stocks found. Try a ticker symbol like NVDA, AAPL, or SAP.
                </div>
              ) : (
                <div className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                  {combinedSearchResults.map((item, idx) => (
                    <button
                      key={`${item.symbol}-${idx}`}
                      type="button"
                      onClick={() => navigateToSymbol(item.symbol)}
                      onMouseEnter={() => setActiveResultIdx(idx)}
                      className={`w-full text-left px-4 py-3 sm:py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        activeResultIdx === idx
                          ? 'bg-[#E2F2E3]/65 dark:bg-[#1B422A]/55'
                          : 'hover:bg-[#F0F8F1]/65 dark:hover:bg-[#153123]/55'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="font-mono font-semibold text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] w-14 shrink-0">
                          {item.symbol}
                        </span>
                        <span className="text-[13px] text-[#3D5546] dark:text-[#B7D3BF] truncate">
                          {item.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.exchange && (
                          <span className="font-mono text-[10.5px] text-[#647C6D] dark:text-[#8CB89C] uppercase">
                            {item.exchange}
                          </span>
                        )}
                        <ChevronRight className="w-3.5 h-3.5 text-[#647C6D] dark:text-[#8CB89C]" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Mobile/Tablet Segmented Switch: Stocks | Top Headlines (< lg) */}
        <div
          className="lg:hidden grid grid-cols-2 gap-1 rounded-[12px] border border-[#1A4B2E]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#D9EAE0]/[0.58] dark:bg-[#132B1F]/[0.82] p-[3px]"
          role="tablist"
          aria-label="Markets view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'stocks'}
            onClick={() => setMobileTab('stocks')}
            className={`h-9 rounded-[9px] text-[13px] font-medium transition-all cursor-pointer ${
              mobileTab === 'stocks'
                ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                : 'text-[#486253] dark:text-[#9BC0A8]'
            }`}
          >
            Stocks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'headlines'}
            onClick={() => setMobileTab('headlines')}
            className={`h-9 rounded-[9px] text-[13px] font-medium transition-all cursor-pointer ${
              mobileTab === 'headlines'
                ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                : 'text-[#486253] dark:text-[#9BC0A8]'
            }`}
          >
            Top Headlines
          </button>
        </div>

        {/* Error Banner */}
        {loadError && (
          <div className="shrink-0 p-4 rounded-[14px] border border-[#C24B30]/30 bg-[#FDF1EC]/90 dark:bg-[#371C15]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-[13px] font-medium text-[#96341E] dark:text-[#F4A58E]">
              {loadError}
            </div>
            <button
              type="button"
              onClick={() => fetchData(true)}
              className="veld-btn-alert veld-btn-sm self-start sm:self-auto"
            >
              Retry
            </button>
          </div>
        )}

        {/* 3. MAIN 2-COLUMN WORKSPACE: Locked-Viewport Independent Scroll Boxes on Desktop */}
        <section className="flex-1 lg:min-h-0 lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5 items-start lg:items-stretch">
          {/* LEFT: Clean Stocks Card (Internally Scrollable on Desktop, Dedicated Mobile List on < md) */}
          <div
            className={`${
              mobileTab === 'stocks' ? 'flex' : 'hidden lg:flex'
            } flex-col lg:col-span-8 lg:min-h-0 lg:h-full veld-glass overflow-hidden min-w-0`}
          >
            {/* Single-Row Toolbar: Horizontally Scrollable Sector Pills + Centered Sort Select */}
            <div className="shrink-0 px-3.5 sm:px-5 py-3 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap -mx-1 px-1 min-w-0 flex-1">
                {SECTOR_PILLS.map((pill) => {
                  const isActive = sectorFilter === pill.id;
                  const label =
                    pill.id === 'WATCHLIST' && watchlist.length > 0
                      ? `${pill.label} (${watchlist.length})`
                      : pill.label;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => {
                        setSectorFilter(pill.id);
                        setShowAllStocks(false);
                      }}
                      className={`shrink-0 px-3 py-1.5 rounded-[9px] text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#2C6B46] text-[#F2FAF4] shadow-xs'
                          : 'text-[#486253] dark:text-[#9BC0A8] hover:bg-[#163E26]/[0.06] dark:hover:bg-[#8ED29E]/[0.10] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <label className="inline-flex items-center gap-2 text-[12px] text-[#5B7465] dark:text-[#8CB89C] shrink-0">
                <span className="hidden sm:inline">Sort</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort stocks"
                  className="h-8 py-0 leading-normal rounded-[9px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.18] bg-white/85 dark:bg-[#11271C]/85 px-2.5 text-[12.5px] font-medium text-[#14261B] dark:text-[#EAF6EC] focus:outline-none focus:ring-2 focus:ring-[#2F6140]/30 cursor-pointer"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Loading State */}
            {isLoading ? (
              <div className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10] animate-pulse">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-16 rounded bg-[#163E26]/10 dark:bg-[#8ED29E]/15" />
                      <div className="h-3 w-32 rounded bg-[#163E26]/08 dark:bg-[#8ED29E]/10" />
                    </div>
                    <div className="h-5 w-14 rounded bg-[#163E26]/10 dark:bg-[#8ED29E]/15" />
                    <div className="space-y-1.5 flex flex-col items-end">
                      <div className="h-4 w-16 rounded bg-[#163E26]/10 dark:bg-[#8ED29E]/15" />
                      <div className="h-3 w-20 rounded bg-[#163E26]/08 dark:bg-[#8ED29E]/10" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleStocks.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-[14px] text-[#4D6B59] dark:text-[#9BC0A8]">
                  {sectorFilter === 'WATCHLIST'
                    ? 'Your watchlist is empty. Tap the star next to any stock to follow it here.'
                    : 'No stocks found in this category.'}
                </p>
                {sectorFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSectorFilter('ALL')}
                    className="veld-btn veld-btn-sm"
                  >
                    Show all stocks
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* DEDICATED TRADING212-STYLE MOBILE LIST (< md) */}
                <div className="md:hidden divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                  {visibleStocks.map((stock) => {
                    const isUp = stock.changePercent >= 0;
                    const isSaved = watchlistSet.has(stock.symbol.toUpperCase());
                    const outlook = getPlainOutlook(stock);
                    const sparkValues =
                      stock.sparkline && stock.sparkline.length >= 2
                        ? stock.sparkline.slice(-15)
                        : [];
                    const sparkUp =
                      sparkValues.length >= 2
                        ? sparkValues[sparkValues.length - 1] >= sparkValues[0]
                        : isUp;

                    return (
                      <div
                        key={stock.symbol}
                        onClick={() => navigateToSymbol(stock.symbol)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigateToSymbol(stock.symbol);
                          }
                        }}
                        tabIndex={0}
                        role="link"
                        aria-label={`Open ${stock.symbol} ${stock.companyName}`}
                        className="min-h-[68px] px-3.5 py-3 flex items-center justify-between gap-2.5 active:bg-[#E7F4EB]/75 dark:active:bg-[#173626]/75 transition-colors cursor-pointer"
                      >
                        {/* Left: Star + Symbol + 1-line Name */}
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWatchlist(stock.symbol);
                            }}
                            aria-label={
                              isSaved
                                ? `Remove ${stock.symbol} from watchlist`
                                : `Add ${stock.symbol} to watchlist`
                            }
                            className="w-8 h-8 -ml-1.5 flex items-center justify-center rounded-lg text-[#8BA395] active:text-[#C47A1E] dark:active:text-[#E5B24C] shrink-0"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                isSaved
                                  ? 'fill-[#C47A1E] text-[#C47A1E] dark:fill-[#E5B24C] dark:text-[#E5B24C]'
                                  : ''
                              }`}
                            />
                          </button>

                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-[14.5px] text-[#14261B] dark:text-[#EAF6EC] leading-tight">
                              {stock.symbol}
                            </div>
                            <div className="text-[12px] text-[#5B7465] dark:text-[#8CB89C] truncate mt-0.5">
                              {stock.companyName}
                            </div>
                          </div>
                        </div>

                        {/* Middle: Compact Sparkline */}
                        <div className="w-14 h-7 flex items-center justify-center shrink-0">
                          <MiniSparkline values={sparkValues} isUp={sparkUp} width={54} height={24} />
                        </div>

                        {/* Right: Price + Today Badge + Compact AI Outlook */}
                        <div className="text-right shrink-0 min-w-[92px]">
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="font-mono text-[14px] font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                              ${stock.currentPrice.toFixed(2)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-end gap-1.5">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded-[6px] font-mono text-[11px] font-semibold tabular-nums leading-none ${
                                isUp
                                  ? 'bg-[#E2F5E9] text-[#1B5736] dark:bg-[#193C27] dark:text-[#7CE0A1]'
                                  : 'bg-[#FDF1EC] text-[#96341E] dark:bg-[#3A1D16] dark:text-[#F4A58E]'
                              }`}
                            >
                              {isUp ? '+' : ''}
                              {stock.changePercent.toFixed(2)}%
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10.5px] font-medium tabular-nums truncate">
                            <span className={outlook.textClass}>{outlook.label}</span>
                            {outlook.targetPrice !== null && (
                              <span className="font-mono text-[#5B7465] dark:text-[#8CB89C]">
                                {' '}
                                · ${outlook.targetPrice.toFixed(0)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* CLEAN 5-COLUMN DESKTOP TABLE (md+, independently scrollable inside box on lg+) */}
                <div className="hidden md:block flex-1 lg:min-h-0 lg:overflow-y-auto veld-scroll overscroll-contain overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 z-10 bg-[#F4FAF5]/95 dark:bg-[#0E2218]/95 backdrop-blur-md">
                      <tr className="border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] text-[11.5px] font-medium text-[#5B7465] dark:text-[#8CB89C]">
                        <th className="py-2.5 pl-5 pr-3 font-medium">Stock</th>
                        <th className="py-2.5 px-3 text-right font-medium">Price</th>
                        <th className="py-2.5 px-3 text-right font-medium">Today</th>
                        <th className="py-2.5 px-3 text-center font-medium">15D</th>
                        <th className="py-2.5 pl-3 pr-5 text-right font-medium">AI Outlook</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                      {visibleStocks.map((stock) => {
                        const isUp = stock.changePercent >= 0;
                        const isSaved = watchlistSet.has(stock.symbol.toUpperCase());
                        const outlook = getPlainOutlook(stock);
                        const sparkValues =
                          stock.sparkline && stock.sparkline.length >= 2
                            ? stock.sparkline.slice(-15)
                            : [];
                        const sparkUp =
                          sparkValues.length >= 2
                            ? sparkValues[sparkValues.length - 1] >= sparkValues[0]
                            : isUp;

                        return (
                          <tr
                            key={stock.symbol}
                            onClick={() => navigateToSymbol(stock.symbol)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                navigateToSymbol(stock.symbol);
                              }
                            }}
                            tabIndex={0}
                            role="link"
                            aria-label={`Open ${stock.symbol} ${stock.companyName}`}
                            className="group cursor-pointer hover:bg-[#E7F4EB]/65 dark:hover:bg-[#173626]/65 transition-colors focus:outline-none focus-visible:bg-[#E7F4EB]/85 dark:focus-visible:bg-[#173626]/85"
                          >
                            {/* 1. Stock */}
                            <td className="py-3.5 pl-5 pr-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleWatchlist(stock.symbol);
                                  }}
                                  aria-label={
                                    isSaved
                                      ? `Remove ${stock.symbol} from watchlist`
                                      : `Add ${stock.symbol} to watchlist`
                                  }
                                  className="p-1 -ml-1 rounded-md text-[#8BA395] hover:text-[#C47A1E] dark:hover:text-[#E5B24C] transition-colors cursor-pointer shrink-0"
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      isSaved
                                        ? 'fill-[#C47A1E] text-[#C47A1E] dark:fill-[#E5B24C] dark:text-[#E5B24C]'
                                        : ''
                                    }`}
                                  />
                                </button>
                                <div className="min-w-0">
                                  <div className="font-mono font-semibold text-[14px] text-[#14261B] dark:text-[#EAF6EC] leading-tight">
                                    {stock.symbol}
                                  </div>
                                  <div className="text-[12px] text-[#5B7465] dark:text-[#8CB89C] truncate max-w-[230px] mt-0.5">
                                    {stock.companyName}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* 2. Price */}
                            <td className="py-3.5 px-3 text-right font-mono text-[14px] font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC] whitespace-nowrap">
                              ${stock.currentPrice.toFixed(2)}
                            </td>

                            {/* 3. Today */}
                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                              <span
                                className={`inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] font-mono text-[12px] font-semibold tabular-nums ${
                                  isUp
                                    ? 'bg-[#E2F5E9] text-[#1B5736] dark:bg-[#193C27] dark:text-[#7CE0A1]'
                                    : 'bg-[#FDF1EC] text-[#96341E] dark:bg-[#3A1D16] dark:text-[#F4A58E]'
                                }`}
                              >
                                {isUp ? '+' : ''}
                                {stock.changePercent.toFixed(2)}%
                              </span>
                            </td>

                            {/* 4. 15D Sparkline */}
                            <td className="py-3.5 px-3">
                              <div className="flex justify-center">
                                <MiniSparkline values={sparkValues} isUp={sparkUp} />
                              </div>
                            </td>

                            {/* 5. AI Outlook + subtle chevron */}
                            <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                <div className="text-right">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-[7px] border text-[11.5px] font-semibold ${outlook.badgeClass}`}
                                  >
                                    {outlook.label}
                                  </span>
                                  {outlook.targetPrice !== null && (
                                    <div className="font-mono text-[11px] tabular-nums text-[#5B7465] dark:text-[#8CB89C] mt-0.5">
                                      30d: ${outlook.targetPrice.toFixed(0)}
                                    </div>
                                  )}
                                </div>
                                <ChevronRight className="w-4 h-4 text-[#8BA395] group-hover:text-[#14261B] dark:group-hover:text-[#EAF6EC] group-hover:translate-x-0.5 transition-all shrink-0" />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Top 15 / Show All Toggle */}
                {sectorFilter === 'ALL' && filteredStocks.length > DEFAULT_VISIBLE_ROWS && (
                  <div className="shrink-0 px-4 sm:px-5 py-2.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllStocks((prev) => !prev)}
                      className="veld-btn veld-btn-sm text-[12.5px] font-medium"
                    >
                      {showAllStocks
                        ? `Show top ${DEFAULT_VISIBLE_ROWS} stocks`
                        : `Show all ${filteredStocks.length} tech stocks`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* RIGHT: Independently Scrollable Top Headlines Card (Matches Left Box Height) */}
          <aside
            className={`${
              mobileTab === 'headlines' ? 'flex' : 'hidden lg:flex'
            } flex-col lg:col-span-4 lg:min-h-0 lg:h-full veld-glass overflow-hidden min-w-0`}
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                Top Headlines
              </h2>
              <Link
                href="/news"
                className="text-[12.5px] font-medium text-[#2C734B] dark:text-[#7CE0A1] hover:underline whitespace-nowrap"
              >
                All news →
              </Link>
            </div>

            {isLoading && topHeadlines.length === 0 ? (
              <div className="p-4 sm:p-5 space-y-4 animate-pulse">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-3.5 w-full rounded bg-[#163E26]/10 dark:bg-[#8ED29E]/15" />
                    <div className="h-3.5 w-3/4 rounded bg-[#163E26]/08 dark:bg-[#8ED29E]/10" />
                    <div className="h-2.5 w-28 rounded bg-[#163E26]/08 dark:bg-[#8ED29E]/10" />
                  </div>
                ))}
              </div>
            ) : topHeadlines.length === 0 ? (
              <div className="p-6 text-[13px] text-[#5B7465] dark:text-[#8CB89C]">
                Headlines are refreshing. Check the{' '}
                <Link href="/news" className="underline font-medium">
                  News feed
                </Link>{' '}
                for the latest tech stories.
              </div>
            ) : (
              <div className="relative flex-1 min-h-0 overflow-y-auto veld-scroll overscroll-contain">
                <div className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                  {topHeadlines.map((item) => (
                    <article
                      key={item.id}
                      className="px-4 sm:px-5 py-3.5 hover:bg-[#E7F4EB]/45 dark:hover:bg-[#173626]/45 transition-colors space-y-1.5"
                    >
                      {item.url ? (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex items-start justify-between gap-2 text-[13.5px] font-medium leading-snug text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2C734B] dark:hover:text-[#7CE0A1] transition-colors"
                        >
                          <span className="line-clamp-2 break-words">{item.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-[#7A9485] opacity-60 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0 mt-0.5" />
                        </a>
                      ) : (
                        <h3 className="text-[13.5px] font-medium leading-snug text-[#14261B] dark:text-[#EAF6EC] line-clamp-2 break-words">
                          {item.title}
                        </h3>
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap text-[11.5px] text-[#5B7465] dark:text-[#8CB89C]">
                        <span className="truncate">
                          {item.sourceName}
                          {item.ageLabel ? ` · ${item.ageLabel}` : ''}
                        </span>

                        {item.symbols.length > 0 && (
                          <div className="flex items-center gap-1 shrink-0">
                            {item.symbols.slice(0, 2).map((sym) => (
                              <Link
                                key={sym}
                                href={`/stocks/${encodeURIComponent(sym)}`}
                                className="px-1.5 py-0.5 rounded-[6px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.16] bg-white/75 dark:bg-[#132B1F]/80 font-mono text-[10.5px] font-semibold text-[#1B5736] dark:text-[#7CE0A1] hover:border-[#2C734B]/40 transition-colors"
                              >
                                ${sym}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none hidden lg:block sticky bottom-0 h-7 bg-gradient-to-t from-[#F4FAF5]/95 dark:from-[#0E2218]/95 to-transparent"
                />
              </div>
            )}
          </aside>
        </section>

        {/* Slim 1-Line Disclaimer Note */}
        <div className="shrink-0">
          <NFADisclaimerBanner />
        </div>
      </main>

      <div className="lg:hidden">
        <Footer />
      </div>
    </div>
  );
}
