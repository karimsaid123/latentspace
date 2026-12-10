import {
  ChartCandle,
  ChartTimeframe,
  ForecastConePoint,
  MacroRegimeSnapshot,
  MarketOverviewResponse,
  NewsCatalyst,
  NewsFusionInput,
  StockAnalysis,
  StockChartResponse,
  StockDetailResponse,
  StockSearchResult,
  TickerSymbol,
} from '@/types/market';
import type { FrontierLab } from '@/types';
import {
  CURATED_FALLBACK_SNAPSHOTS,
  CURATED_TICKER_SET,
  FallbackStockSnapshot,
  TECH_UNIVERSE,
  TickerMapping,
  buildDynamicTickerMapping,
  getFallbackSnapshot,
  getTickerDefinition,
  inferCategoryFromSector,
} from './tech-universe';
import {
  TRAINED_MODEL_ARTIFACT,
  correlateArticlesForTicker,
  generateForecastConePoints,
  runXGBoostQuantModel,
} from './xgboost-engine';
import {
  CrossSectionalQuantileReference,
  CrossSectionalRankInput,
  ExtractedQuantFeatures,
  MacroContextInput,
  OHLCVBar,
  buildQuantileReference,
  calculateSMAValue,
  extractQuantFeatureVector,
  lookupQuantileRank,
} from './xgboost-gbdt';
import {
  LocalArticleLike,
  RawFetchedStockNewsItem,
  fetchMultiSourceStockNews,
  getSourceAuthorityWeight,
} from './stock-news-fetcher';
import {
  MarketRegimeState,
  NewsArticleInput,
  RegimeAwareNewsDelta,
  StockNewsFusionSignal,
  computeRegimeAwareNewsDelta,
  computeStockNewsFusionSignal,
} from './stock-sentiment-nlp';
import {
  INVESTING_UI_COPY,
  composeStockInvestmentThesis,
} from './investing-copy';
import { getTopBenchmarkForLab } from './benchmark-client';
import { SingleFlight } from '@/core/services/single-flight';
import { container } from '@/core/container';
import { decodeHtmlEntities } from './sanitize';
import rawArticles from '../../data/articles.json';
import { logger } from './logger';

/**
 * Backwards-compatible verified fallback snapshot map backed by the full 64-ticker
 * CURATED_FALLBACK_SNAPSHOTS from `src/lib/tech-universe.ts`.
 */
export const VERIFIED_MARKET_SNAPSHOT: Record<TickerSymbol, FallbackStockSnapshot> =
  CURATED_FALLBACK_SNAPSHOTS;

export const VALID_CHART_TIMEFRAMES: readonly ChartTimeframe[] = [
  '1D',
  '1W',
  '1M',
  '3M',
  '6M',
  '1Y',
  '5Y',
] as const;

export interface YahooChartTimeframeConfig {
  range: string;
  interval: string;
  fallbackInterval?: string;
  cacheTtlMs: number;
  isIntraday: boolean;
}

export const TIMEFRAME_YAHOO_PARAMS: Record<ChartTimeframe, YahooChartTimeframeConfig> = {
  '1D': { range: '1d', interval: '5m', cacheTtlMs: 60_000, isIntraday: true },
  '1W': { range: '5d', interval: '15m', cacheTtlMs: 60_000, isIntraday: true },
  '1M': {
    range: '1mo',
    interval: '1h',
    fallbackInterval: '1d',
    cacheTtlMs: 5 * 60_000,
    isIntraday: true,
  },
  '3M': { range: '3mo', interval: '1d', cacheTtlMs: 5 * 60_000, isIntraday: false },
  '6M': { range: '6mo', interval: '1d', cacheTtlMs: 5 * 60_000, isIntraday: false },
  '1Y': { range: '1y', interval: '1d', cacheTtlMs: 5 * 60_000, isIntraday: false },
  '5Y': { range: '5y', interval: '1wk', cacheTtlMs: 5 * 60_000, isIntraday: false },
};

const STRICT_TICKER_REGEX = /^[A-Z0-9][A-Z0-9.\-]{0,9}$/;
const YAHOO_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

const OVERVIEW_CACHE_TTL_MS = 5 * 60_000;
const DEGRADED_CACHE_TTL_MS = 30_000;
const MACRO_CACHE_TTL_MS = 3 * 60_000;
const DETAIL_CACHE_TTL_MS = 2 * 60_000;
const SEARCH_CACHE_TTL_MS = 60_000;

const OVERVIEW_QUOTE_CONCURRENCY = 8;
const OVERVIEW_NEWS_CONCURRENCY = 5;
const SPARK_BATCH_SIZE = 15;

export const TOP_20_FULL_OHLCV_SYMBOLS: ReadonlySet<string> = new Set([
  'NVDA',
  'MSFT',
  'AAPL',
  'GOOGL',
  'AMZN',
  'META',
  'TSLA',
  'TSM',
  'AMD',
  'AVGO',
  'ASML',
  'ARM',
  'PLTR',
  'ORCL',
  'CRM',
  'CRWD',
  'PANW',
  'NFLX',
  'COIN',
  'SMCI',
]);

export const FLAGSHIP_LIVE_NEWS_SYMBOLS: ReadonlySet<string> = new Set([
  'NVDA',
  'MSFT',
  'AAPL',
  'GOOGL',
  'META',
]);

interface TtlEntry<T> {
  expiresAt: number;
  value: T;
}

class BoundedTtlCache<T> {
  private map = new Map<string, TtlEntry<T>>();

  constructor(private readonly maxEntries: number) {}

  public get(key: string, now = Date.now()): T | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (now >= entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  public set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (!this.map.has(key) && this.map.size >= this.maxEntries) {
      for (const [k, v] of this.map.entries()) {
        if (now >= v.expiresAt) {
          this.map.delete(k);
        }
      }
      if (this.map.size >= this.maxEntries) {
        const oldest = this.map.keys().next().value;
        if (oldest !== undefined) {
          this.map.delete(oldest);
        }
      }
    }
    this.map.set(key, { value, expiresAt: now + ttlMs });
  }

  public clear(): void {
    this.map.clear();
  }

  public size(): number {
    return this.map.size;
  }
}

interface CachedPeerDistribution {
  ref: CrossSectionalQuantileReference;
  marketBreadthPct: number;
}

const overviewCache = new BoundedTtlCache<MarketOverviewResponse>(2);
const macroCache = new BoundedTtlCache<MacroContextInput>(2);
const peerDistributionCache = new BoundedTtlCache<CachedPeerDistribution>(2);
const chartCache = new BoundedTtlCache<StockChartResponse>(128);
const detailCache = new BoundedTtlCache<StockDetailResponse>(64);
const searchCache = new BoundedTtlCache<StockSearchResult[]>(128);

const overviewSingleFlight = new SingleFlight();
const macroSingleFlight = new SingleFlight();
const chartSingleFlight = new SingleFlight();
const detailSingleFlight = new SingleFlight();

/**
 * Resets in-memory caches (intended for deterministic unit tests).
 */
export function clearStocksClientCaches(): void {
  overviewCache.clear();
  macroCache.clear();
  peerDistributionCache.clear();
  chartCache.clear();
  detailCache.clear();
  searchCache.clear();
}

export interface RawPeerMetrics {
  symbol: string;
  mom5: number;
  mom21: number;
  mom63: number;
  vol20: number;
  rvol20: number;
}

function clampRank(val: number): number {
  return Math.max(0.01, Math.min(0.99, Math.round(val * 10000) / 10000));
}

function computeEmpiricalPercentileRank(value: number, sortedAsc: readonly number[]): number {
  const n = sortedAsc.length;
  if (n === 0 || !Number.isFinite(value)) return 0.5;
  if (n === 1) return 0.5;
  let below = 0;
  let equal = 0;
  for (let i = 0; i < n; i++) {
    if (sortedAsc[i] < value) below++;
    else if (sortedAsc[i] === value) equal++;
    else break;
  }
  return clampRank((below + 0.5 * equal) / n);
}

/**
 * Computes real-time cross-sectional percentile ranks (0..1) across a universe of stocks
 * and builds a compact quantile reference table for single-ticker on-demand ranking.
 */
export function computeLiveCrossSectionalRanks(
  snapshots: readonly RawPeerMetrics[]
): {
  ranksBySymbol: Map<string, CrossSectionalRankInput>;
  peerRef: CrossSectionalQuantileReference;
} {
  const mom5Vals = snapshots.map((s) => s.mom5).filter(Number.isFinite).sort((a, b) => a - b);
  const mom21Vals = snapshots.map((s) => s.mom21).filter(Number.isFinite).sort((a, b) => a - b);
  const mom63Vals = snapshots.map((s) => s.mom63).filter(Number.isFinite).sort((a, b) => a - b);
  const vol20Vals = snapshots.map((s) => s.vol20).filter(Number.isFinite).sort((a, b) => a - b);
  const rvol20Vals = snapshots.map((s) => s.rvol20).filter(Number.isFinite).sort((a, b) => a - b);

  const peerRef: CrossSectionalQuantileReference = {
    mom5: buildQuantileReference(mom5Vals),
    mom21: buildQuantileReference(mom21Vals),
    mom63: buildQuantileReference(mom63Vals),
    vol20: buildQuantileReference(vol20Vals),
    rvol20: buildQuantileReference(rvol20Vals),
  };

  const ranksBySymbol = new Map<string, CrossSectionalRankInput>();
  for (const s of snapshots) {
    ranksBySymbol.set(s.symbol, {
      csMom5Rank: computeEmpiricalPercentileRank(s.mom5, mom5Vals),
      csMom21Rank: computeEmpiricalPercentileRank(s.mom21, mom21Vals),
      csMom63Rank: computeEmpiricalPercentileRank(s.mom63, mom63Vals),
      csVolRank: computeEmpiricalPercentileRank(s.vol20, vol20Vals),
      csRvolRank: computeEmpiricalPercentileRank(s.rvol20, rvol20Vals),
    });
  }

  return { ranksBySymbol, peerRef };
}

/**
 * Ranks a single stock's metrics against a cached live cross-sectional peer distribution.
 */
export function rankAgainstPeerDistribution(
  metrics: Omit<RawPeerMetrics, 'symbol'>,
  peerRef: CrossSectionalQuantileReference
): CrossSectionalRankInput {
  return {
    csMom5Rank: clampRank(lookupQuantileRank(metrics.mom5, peerRef.mom5)),
    csMom21Rank: clampRank(lookupQuantileRank(metrics.mom21, peerRef.mom21)),
    csMom63Rank: clampRank(lookupQuantileRank(metrics.mom63, peerRef.mom63)),
    csVolRank: clampRank(lookupQuantileRank(metrics.vol20, peerRef.vol20)),
    csRvolRank: clampRank(lookupQuantileRank(metrics.rvol20, peerRef.rvol20)),
  };
}

/**
 * Applies price-regime-aware scaling (`computeRegimeAwareNewsDelta`) onto a
 * `StockNewsFusionSignal` so breakout confirmation (1.15x) and sell-the-news /
 * capitulation damping (0.55x) flow directly into XGBoost v4 log-odds and per-article impacts.
 */
export function applyRegimeAwareNewsFusion(
  fusion: StockNewsFusionSignal,
  marketState?: MarketRegimeState
): {
  newsFusion: NewsFusionInput;
  regimeDelta: RegimeAwareNewsDelta;
  scaledArticleImpacts: Record<string, number>;
} {
  const regimeDelta = computeRegimeAwareNewsDelta(fusion, marketState);
  const multiplier = Number.isFinite(regimeDelta.multiplier) ? regimeDelta.multiplier : 1.0;

  const scaledArticleImpacts: Record<string, number> = {};
  for (const scored of fusion.scoredArticles) {
    const scaled = Math.max(-8.9, Math.min(8.9, Math.round(scored.modelImpactPctPts * multiplier * 100) / 100));
    scaledArticleImpacts[scored.id] = scaled;
  }

  const newsFusion: NewsFusionInput = {
    weightedSentiment: fusion.weightedSentiment,
    calibratedLogOddsDelta: regimeDelta.adjustedLogOddsDelta,
    estimatedImpactPctPts: regimeDelta.estimatedImpactPctPts,
    bullishCount: fusion.bullishCount,
    bearishCount: fusion.bearishCount,
    neutralCount: fusion.neutralCount,
    directCount: fusion.directCount,
    newsVelocityScore: fusion.newsVelocityScore,
    dominantCatalyst: fusion.dominantCatalyst,
    articleImpacts: scaledArticleImpacts,
  };

  return { newsFusion, regimeDelta, scaledArticleImpacts };
}

/**
 * Strict ticker normalization and validation preventing path traversal, query injection,
 * and SSRF payloads. Accepts uppercase symbols matching `^[A-Z0-9][A-Z0-9.\-]{0,9}$`.
 */
export function normalizeAndValidateSymbol(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase();
  if (!normalized || normalized.includes('..')) return null;
  if (!STRICT_TICKER_REGEX.test(normalized)) return null;
  return normalized;
}

export function isValidChartTimeframe(raw: string): raw is ChartTimeframe {
  return (VALID_CHART_TIMEFRAMES as readonly string[]).includes(raw);
}

export function getYahooChartParamsForTimeframe(
  timeframe: ChartTimeframe
): YahooChartTimeframeConfig {
  return TIMEFRAME_YAHOO_PARAMS[timeframe];
}

/**
 * Bounded concurrency worker pool helper safe for Cloudflare Workers subrequest bursts.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(items.length, Math.floor(concurrency)));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
  return results;
}

function roundPrice(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (Math.abs(value) < 1) return Math.round(value * 10000) / 10000;
  return Math.round(value * 100) / 100;
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatCompactVolume(vol: number | undefined, fallback = 'N/A'): string {
  if (typeof vol !== 'number' || !Number.isFinite(vol) || vol <= 0) return fallback;
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(1)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(0)}K`;
  return String(Math.round(vol));
}

function formatRelativeAgeLabel(publishedAt: string, nowMs = Date.now()): string {
  const ts = Date.parse(publishedAt);
  if (Number.isNaN(ts)) return 'Recent';
  const diffMin = Math.max(1, Math.round((nowMs - ts) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 48) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}

interface RawYahooChartPayload {
  price: number;
  changeAmount: number;
  changePercent: number;
  previousClose?: number;
  openPrice?: number;
  dayHigh?: number;
  dayLow?: number;
  bars: OHLCVBar[];
  candles: ChartCandle[];
  sparkline: number[];
  volume?: number;
  high52w?: number;
  low52w?: number;
  currency: string;
  exchange?: string;
  marketState?: string;
  companyName?: string;
  chartPreviousClose?: number;
}

async function fetchYahooChartRaw(
  yahooSymbol: string,
  range: string,
  interval: string,
  isIntraday: boolean,
  timeoutMs = 3000,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<RawYahooChartPayload | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;

    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const meta = result?.meta;
    const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
    const quote = result?.indicators?.quote?.[0] || {};

    if (!meta || typeof meta.regularMarketPrice !== 'number' || !Number.isFinite(meta.regularMarketPrice)) {
      return null;
    }

    const bars: OHLCVBar[] = [];
    const candles: ChartCandle[] = [];
    let lastTime = -1;

    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= lastTime) continue;

      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i] ?? 0;

      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        const openVal = typeof o === 'number' && Number.isFinite(o) && o > 0 ? o : c;
        const highVal = typeof h === 'number' && Number.isFinite(h) && h > 0 ? Math.max(h, openVal, c) : Math.max(openVal, c);
        const lowVal = typeof l === 'number' && Number.isFinite(l) && l > 0 ? Math.min(l, openVal, c) : Math.min(openVal, c);
        const volVal = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;

        bars.push({
          t: Math.floor(ts / 86400),
          o: openVal,
          h: highVal,
          l: lowVal,
          c,
          v: volVal,
        });

        const iso = new Date(ts * 1000).toISOString();
        candles.push({
          time: ts,
          date: isIntraday ? iso : iso.slice(0, 10),
          open: roundPrice(openVal),
          high: roundPrice(highVal),
          low: roundPrice(lowVal),
          close: roundPrice(c),
          volume: volVal,
        });
        lastTime = ts;
      }
    }

    const price = meta.regularMarketPrice;
    const closes = bars.map((b) => b.c);
    const prevDayClose =
      !isIntraday && closes.length >= 2
        ? closes[closes.length - 2]
        : typeof meta.previousClose === 'number' && Number.isFinite(meta.previousClose)
          ? meta.previousClose
          : typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
            ? meta.chartPreviousClose
            : price;

    const hasMetaChangePct =
      typeof meta.regularMarketChangePercent === 'number' &&
      Number.isFinite(meta.regularMarketChangePercent);
    const hasMetaChangeAmt =
      typeof meta.regularMarketChange === 'number' &&
      Number.isFinite(meta.regularMarketChange);

    const changePercent = hasMetaChangePct
      ? meta.regularMarketChangePercent
      : prevDayClose > 0
        ? ((price - prevDayClose) / prevDayClose) * 100
        : 0;

    const changeAmount = hasMetaChangeAmt
      ? meta.regularMarketChange
      : hasMetaChangePct && changePercent > -99.9
        ? price - price / (1 + changePercent / 100)
        : price - prevDayClose;

    const sparkline = closes.slice(-15).map((c) => roundPrice(c));
    const latestBar = bars[bars.length - 1];

    const resolvedPrevClose =
      typeof meta.previousClose === 'number' && Number.isFinite(meta.previousClose)
        ? roundPrice(meta.previousClose)
        : !isIntraday && closes.length >= 2
          ? roundPrice(prevDayClose)
          : typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
            ? roundPrice(meta.chartPreviousClose)
            : roundPrice(prevDayClose);

    return {
      price: roundPrice(price),
      changeAmount: roundPrice(changeAmount),
      changePercent: Math.round(changePercent * 100) / 100,
      previousClose: resolvedPrevClose,
      chartPreviousClose:
        typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
          ? roundPrice(meta.chartPreviousClose)
          : undefined,
      openPrice:
        typeof meta.regularMarketOpen === 'number' && Number.isFinite(meta.regularMarketOpen)
          ? roundPrice(meta.regularMarketOpen)
          : latestBar
            ? roundPrice(latestBar.o)
            : undefined,
      dayHigh:
        typeof meta.regularMarketDayHigh === 'number' && Number.isFinite(meta.regularMarketDayHigh)
          ? roundPrice(meta.regularMarketDayHigh)
          : latestBar
            ? roundPrice(latestBar.h)
            : undefined,
      dayLow:
        typeof meta.regularMarketDayLow === 'number' && Number.isFinite(meta.regularMarketDayLow)
          ? roundPrice(meta.regularMarketDayLow)
          : latestBar
            ? roundPrice(latestBar.l)
            : undefined,
      bars,
      candles,
      sparkline,
      volume:
        typeof meta.regularMarketVolume === 'number' && Number.isFinite(meta.regularMarketVolume)
          ? meta.regularMarketVolume
          : undefined,
      high52w:
        typeof meta.fiftyTwoWeekHigh === 'number' && Number.isFinite(meta.fiftyTwoWeekHigh)
          ? roundPrice(meta.fiftyTwoWeekHigh)
          : undefined,
      low52w:
        typeof meta.fiftyTwoWeekLow === 'number' && Number.isFinite(meta.fiftyTwoWeekLow)
          ? roundPrice(meta.fiftyTwoWeekLow)
          : undefined,
      currency: typeof meta.currency === 'string' && meta.currency ? meta.currency : 'USD',
      exchange:
        typeof meta.fullExchangeName === 'string' && meta.fullExchangeName
          ? meta.fullExchangeName
          : typeof meta.exchangeName === 'string' && meta.exchangeName
            ? meta.exchangeName
            : undefined,
      marketState: typeof meta.marketState === 'string' ? meta.marketState : undefined,
      companyName:
        typeof meta.longName === 'string' && meta.longName.trim()
          ? decodeHtmlEntities(meta.longName.trim())
          : typeof meta.shortName === 'string' && meta.shortName.trim()
            ? decodeHtmlEntities(meta.shortName.trim())
            : undefined,
    };
  } catch {
    return null;
  }
}

function buildFallbackBarsFromSnapshot(fallback: FallbackStockSnapshot): OHLCVBar[] {
  const todayDay = Math.floor(Date.now() / 86_400_000);
  const len = fallback.sparkline.length;
  return fallback.sparkline.map((c, idx) => ({
    t: todayDay - (len - 1 - idx),
    o: c,
    h: roundPrice(c * 1.01),
    l: roundPrice(c * 0.99),
    c,
    v: 1_000_000,
  }));
}

function buildFallbackCandlesFromSnapshot(fallback: FallbackStockSnapshot): ChartCandle[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const len = fallback.sparkline.length;
  return fallback.sparkline.map((c, idx) => {
    const time = nowSec - (len - 1 - idx) * 86_400;
    return {
      time,
      date: new Date(time * 1000).toISOString().slice(0, 10),
      open: roundPrice(c),
      high: roundPrice(c * 1.01),
      low: roundPrice(c * 0.99),
      close: roundPrice(c),
      volume: 1_000_000,
    };
  });
}

interface ParsedSparkQuote {
  symbol: string;
  price: number;
  changeAmount: number;
  changePercent: number;
  bars: OHLCVBar[];
  sparkline: number[];
  high52w?: number;
  low52w?: number;
  volume?: number;
  currency: string;
}

function buildSparkQuoteFromSeries(
  symbol: string,
  timestamps: readonly unknown[],
  closesRaw: readonly unknown[],
  meta?: {
    price?: unknown;
    changeAmount?: unknown;
    changePercent?: unknown;
    previousClose?: unknown;
    high52w?: unknown;
    low52w?: unknown;
    volume?: unknown;
    currency?: unknown;
  }
): ParsedSparkQuote | null {
  const validPoints: { ts: number; close: number }[] = [];
  let lastTs = -1;

  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const c = closesRaw[i];
    if (
      typeof ts === 'number' &&
      Number.isFinite(ts) &&
      ts > lastTs &&
      typeof c === 'number' &&
      Number.isFinite(c) &&
      c > 0
    ) {
      validPoints.push({ ts, close: c });
      lastTs = ts;
    }
  }

  if (validPoints.length < 2) return null;

  const bars: OHLCVBar[] = [];
  let maxClose = -Infinity;
  let minClose = Infinity;

  for (let i = 0; i < validPoints.length; i++) {
    const { ts, close: c } = validPoints[i];
    const prevClose = i > 0 ? validPoints[i - 1].close : c;
    const o = prevClose;
    const move = Math.abs(c - prevClose);
    const envelope = Math.max(c * 0.005, move * 0.35);
    const h = Math.max(o, c) + envelope;
    const l = Math.max(0.01, Math.min(o, c) - envelope);

    if (c > maxClose) maxClose = c;
    if (c < minClose) minClose = c;

    bars.push({
      t: Math.floor(ts / 86400),
      o,
      h,
      l,
      c,
      v: 1_000_000,
    });
  }

  const closes = validPoints.map((p) => p.close);
  const lastClose = closes[closes.length - 1];
  const prevDayClose =
    closes.length >= 2
      ? closes[closes.length - 2]
      : typeof meta?.previousClose === 'number' && Number.isFinite(meta.previousClose)
        ? meta.previousClose
        : lastClose;

  const price =
    typeof meta?.price === 'number' && Number.isFinite(meta.price) && meta.price > 0
      ? meta.price
      : lastClose;
  const changeAmount =
    typeof meta?.changeAmount === 'number' && Number.isFinite(meta.changeAmount)
      ? meta.changeAmount
      : price - prevDayClose;
  const changePercent =
    typeof meta?.changePercent === 'number' && Number.isFinite(meta.changePercent)
      ? meta.changePercent
      : prevDayClose > 0
        ? ((price - prevDayClose) / prevDayClose) * 100
        : 0;

  return {
    symbol,
    price: roundPrice(price),
    changeAmount: roundPrice(changeAmount),
    changePercent: Math.round(changePercent * 100) / 100,
    bars,
    sparkline: closes.slice(-15).map((c) => roundPrice(c)),
    high52w:
      typeof meta?.high52w === 'number' && Number.isFinite(meta.high52w)
        ? roundPrice(meta.high52w)
        : roundPrice(maxClose),
    low52w:
      typeof meta?.low52w === 'number' && Number.isFinite(meta.low52w)
        ? roundPrice(meta.low52w)
        : roundPrice(minClose),
    volume:
      typeof meta?.volume === 'number' && Number.isFinite(meta.volume)
        ? meta.volume
        : undefined,
    currency: typeof meta?.currency === 'string' && meta.currency ? meta.currency : 'USD',
  };
}

/**
 * Parses Yahoo Finance `/v8/finance/spark` JSON responses in both the live flat symbol-map
 * shape (`{ NVDA: { symbol, timestamp, close, fulldayPrice, ... } }`) and the wrapped
 * `spark.result[]` shape (`{ spark: { result: [{ symbol, response: [...] }] } }`).
 */
export function parseYahooSparkPayload(payload: unknown): Map<string, ParsedSparkQuote> {
  const results = new Map<string, ParsedSparkQuote>();
  if (!payload || typeof payload !== 'object') return results;

  const obj = payload as Record<string, unknown>;
  const sparkWrapped = (obj.spark as { result?: unknown } | undefined)?.result;

  if (Array.isArray(sparkWrapped)) {
    for (const entry of sparkWrapped) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as {
        symbol?: unknown;
        response?: Array<{
          meta?: Record<string, unknown>;
          timestamp?: unknown[];
          indicators?: { quote?: Array<{ close?: unknown[] }> };
        }>;
      };
      const resp0 = Array.isArray(rec.response) ? rec.response[0] : undefined;
      const sym = String(rec.symbol || resp0?.meta?.symbol || '').trim().toUpperCase();
      if (!sym || !resp0) continue;

      const timestamps = Array.isArray(resp0.timestamp) ? resp0.timestamp : [];
      const closes = Array.isArray(resp0.indicators?.quote?.[0]?.close)
        ? resp0.indicators!.quote![0].close!
        : [];
      const parsed = buildSparkQuoteFromSeries(sym, timestamps, closes, {
        price: resp0.meta?.regularMarketPrice,
        changeAmount: resp0.meta?.regularMarketChange,
        changePercent: resp0.meta?.regularMarketChangePercent,
        previousClose: resp0.meta?.previousClose ?? resp0.meta?.chartPreviousClose,
        high52w: resp0.meta?.fiftyTwoWeekHigh,
        low52w: resp0.meta?.fiftyTwoWeekLow,
        volume: resp0.meta?.regularMarketVolume,
        currency: resp0.meta?.currency,
      });
      if (parsed) {
        results.set(sym, parsed);
      }
    }
    return results;
  }

  for (const [key, rawVal] of Object.entries(obj)) {
    if (!rawVal || typeof rawVal !== 'object') continue;
    const item = rawVal as Record<string, unknown>;
    const sym = String(item.symbol || key).trim().toUpperCase();
    const timestamps = Array.isArray(item.timestamp) ? item.timestamp : [];
    const closes = Array.isArray(item.close) ? item.close : [];
    if (!sym || timestamps.length === 0 || closes.length === 0) continue;

    const parsed = buildSparkQuoteFromSeries(sym, timestamps, closes, {
      price: item.fulldayPrice,
      changeAmount: item.fulldayChange,
      changePercent: item.fulldayChangePercent,
      previousClose: item.previousClose ?? item.chartPreviousClose,
    });
    if (parsed) {
      results.set(sym, parsed);
    }
  }

  return results;
}

async function fetchYahooSparkBatch(
  symbols: readonly string[],
  range: '3mo' | '6mo' | '1y' = '1y',
  timeoutMs = 3000,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<Map<string, ParsedSparkQuote>> {
  if (symbols.length === 0) return new Map();
  try {
    const encodedSymbols = symbols.map((s) => encodeURIComponent(s)).join(',');
    const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${encodedSymbols}&range=${range}&interval=1d`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return new Map();
    const data = await res.json();
    return parseYahooSparkPayload(data);
  } catch {
    return new Map();
  }
}

interface ResolvedCuratedQuote {
  isLive: boolean;
  price: number;
  changeAmount: number;
  changePercent: number;
  sparkline: number[];
  bars: OHLCVBar[];
  volumeFormatted: string;
  todayVolume?: number;
  high52w?: number;
  low52w?: number;
  currency: string;
}

function buildFallbackCuratedQuote(symbol: TickerSymbol): ResolvedCuratedQuote {
  const fallback = getFallbackSnapshot(symbol) ?? VERIFIED_MARKET_SNAPSHOT[symbol];
  const safeFallback: FallbackStockSnapshot = fallback ?? {
    price: 100,
    changeAmount: 0,
    changePercent: 0,
    marketCap: 'N/A',
    volume: 'N/A',
    sparkline: [100, 100, 100, 100, 100, 100, 100, 100],
    high52w: 110,
    low52w: 90,
  };

  return {
    isLive: false,
    price: safeFallback.price,
    changeAmount: safeFallback.changeAmount,
    changePercent: safeFallback.changePercent,
    sparkline: safeFallback.sparkline,
    bars: buildFallbackBarsFromSnapshot(safeFallback),
    volumeFormatted: safeFallback.volume,
    high52w: safeFallback.high52w,
    low52w: safeFallback.low52w,
    currency: 'USD',
  };
}

function resolveSparkQuoteWithFallback(
  symbol: TickerSymbol,
  spark: ParsedSparkQuote | undefined
): ResolvedCuratedQuote {
  const fallback = getFallbackSnapshot(symbol) ?? VERIFIED_MARKET_SNAPSHOT[symbol];
  if (spark && spark.bars.length >= 5) {
    return {
      isLive: true,
      price: spark.price,
      changeAmount: spark.changeAmount,
      changePercent: spark.changePercent,
      sparkline: spark.sparkline.length >= 5 ? spark.sparkline : fallback?.sparkline || [spark.price],
      bars: spark.bars,
      volumeFormatted: formatCompactVolume(spark.volume, fallback?.volume || 'N/A'),
      todayVolume: spark.volume,
      high52w: spark.high52w || fallback?.high52w,
      low52w: spark.low52w || fallback?.low52w,
      currency: spark.currency,
    };
  }
  return buildFallbackCuratedQuote(symbol);
}

async function fetchCuratedQuoteWithFallback(
  symbol: TickerSymbol,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<ResolvedCuratedQuote> {
  const fallback = getFallbackSnapshot(symbol) ?? VERIFIED_MARKET_SNAPSHOT[symbol];
  const live = await fetchYahooChartRaw(symbol, '1y', '1d', false, 2600, fetchImpl);

  if (live && live.bars.length >= 5) {
    return {
      isLive: true,
      price: live.price,
      changeAmount: live.changeAmount,
      changePercent: live.changePercent,
      sparkline: live.sparkline.length >= 5 ? live.sparkline : fallback?.sparkline || [live.price],
      bars: live.bars,
      volumeFormatted: formatCompactVolume(live.volume, fallback?.volume || 'N/A'),
      todayVolume: live.volume,
      high52w: live.high52w || fallback?.high52w,
      low52w: live.low52w || fallback?.low52w,
      currency: live.currency,
    };
  }

  return buildFallbackCuratedQuote(symbol);
}

interface RawMarketArticle {
  id?: string;
  title?: string;
  sourceName?: string;
  source?: { name?: string };
  publisher?: string;
  publishedAt?: string;
  pubDate?: string;
  canonicalUrl?: string;
  link?: string;
  url?: string;
  contentSnippet?: string;
  description?: string;
  lab?: string;
  imageUrl?: string;
  relatedTickers?: string[];
  __isMarketNews?: boolean;
  stream?: string;
  summary?: { tldr?: string; takeaways?: string[]; impact?: string };
  aiSummary?: { tldr?: string; takeaways?: string[]; impact?: string };
}

interface YahooSearchQuoteItem {
  symbol?: string;
  shortname?: string;
  longname?: string;
  exchDisp?: string;
  exchange?: string;
  quoteType?: string;
  sector?: string;
  industry?: string;
}

interface YahooSearchNewsItem {
  uuid?: string;
  title?: string;
  link?: string;
  publisher?: string;
  providerPublishTime?: number;
  relatedTickers?: string[];
}

async function fetchLightweightYahooTickerNews(
  ticker: TickerMapping,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<RawMarketArticle[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(ticker.symbol)}&newsCount=6&quotesCount=0`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { news?: YahooSearchNewsItem[] };
    const rawNews: YahooSearchNewsItem[] = Array.isArray(json?.news) ? json.news : [];

    const firstCompanyWord = ticker.companyName.split(/[\s.,]/)[0].toLowerCase();
    const filtered: RawMarketArticle[] = [];

    for (const item of rawNews) {
      const title = decodeHtmlEntities(String(item?.title || '')).trim();
      const safeUrl = sanitizeHttpUrl(item?.link);
      if (!title || !safeUrl) continue;

      const relatedTickers: string[] = Array.isArray(item?.relatedTickers) ? item.relatedTickers : [];
      const titleMatchesEntity =
        ticker.strictPatterns.some((re) => re.test(title)) ||
        (firstCompanyWord.length >= 4 && new RegExp(`\\b${firstCompanyWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(title));
      const explicitlyTaggedAndRelevant =
        relatedTickers.includes(ticker.symbol) &&
        (titleMatchesEntity || ticker.ecosystemPatterns?.some((re) => re.test(title)));

      if (!titleMatchesEntity && !explicitlyTaggedAndRelevant) continue;

      const pubEpoch =
        typeof item?.providerPublishTime === 'number' ? item.providerPublishTime * 1000 : Date.now();
      filtered.push({
        id: `yf-${ticker.symbol}-${item?.uuid || pubEpoch}`,
        title,
        sourceName: decodeHtmlEntities(String(item?.publisher || 'Yahoo Finance')),
        publishedAt: new Date(pubEpoch).toISOString(),
        canonicalUrl: safeUrl,
        contentSnippet: '',
        relatedTickers,
        __isMarketNews: true,
      });
    }
    return filtered;
  } catch {
    return [];
  }
}

async function fetchYahooQuoteMetadata(
  symbol: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ name?: string; exchange?: string; sector?: string; quoteType?: string } | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=6&newsCount=0`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { quotes?: YahooSearchQuoteItem[] };
    const quotes = Array.isArray(json?.quotes) ? json.quotes : [];
    const exact = quotes.find(
      (q) => typeof q.symbol === 'string' && q.symbol.toUpperCase() === symbol.toUpperCase()
    );
    if (!exact) return null;
    return {
      name: exact.longname || exact.shortname,
      exchange: exact.exchDisp || exact.exchange,
      sector: exact.sector || exact.industry,
      quoteType: exact.quoteType,
    };
  } catch {
    return null;
  }
}

async function fetchMacroBenchmarks(
  forceFresh = false,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<MacroContextInput> {
  if (!forceFresh) {
    const cached = macroCache.get('macro');
    if (cached) return cached;
  }

  return macroSingleFlight.execute(forceFresh ? 'macro:fresh' : 'macro:cached', async () => {
    if (!forceFresh) {
      const doubleCheck = macroCache.get('macro');
      if (doubleCheck) return doubleCheck;
    }

    // Batch ^VIX, QQQ, SMH into 1 Cloudflare-safe /v8/finance/spark fetch (6mo gives ~125 bars
    // for rolling 60d OLS beta, 21d leadership returns, and QQQ SMA-20 vs SMA-50 trend),
    // falling back to individual /chart fetches only if the spark batch is empty.
    const sparkMacro = await fetchYahooSparkBatch(['^VIX', 'QQQ', 'SMH'], '6mo', 2400, fetchImpl);
    let vix: { price: number; changePercent: number; bars: OHLCVBar[] } | null =
      sparkMacro.get('^VIX') ?? null;
    let qqq: { price: number; changePercent: number; bars: OHLCVBar[] } | null =
      sparkMacro.get('QQQ') ?? null;
    let smh: { price: number; changePercent: number; bars: OHLCVBar[] } | null =
      sparkMacro.get('SMH') ?? null;

    if (!vix && !qqq && !smh) {
      const [vixChart, qqqChart, smhChart] = await Promise.all([
        fetchYahooChartRaw('^VIX', '6mo', '1d', false, 2400, fetchImpl),
        fetchYahooChartRaw('QQQ', '6mo', '1d', false, 2400, fetchImpl),
        fetchYahooChartRaw('SMH', '6mo', '1d', false, 2400, fetchImpl),
      ]);
      vix = vixChart;
      qqq = qqqChart;
      smh = smhChart;
    }

    const computeRet = (bars: OHLCVBar[] | undefined, lookback: number, fallback: number): number => {
      if (!bars || bars.length <= lookback) return fallback;
      const last = bars[bars.length - 1].c;
      const prev = bars[bars.length - 1 - lookback].c;
      return prev > 0 ? Math.round(((last / prev) - 1) * 10000) / 100 : fallback;
    };

    const vixLevel = vix?.price ?? 20.0;
    const vixCloses = vix?.bars.map((b) => b.c) ?? [vixLevel];
    const vixSma20 = calculateSMAValue(vixCloses, 20) || vixLevel;
    const vixChange5dPct = computeRet(vix?.bars, 5, 0);

    const qqqChange5dPct = computeRet(qqq?.bars, 5, 0);
    const smhChange5dPct = computeRet(smh?.bars, 5, 0);
    const qqqChange21dPct = qqq?.bars && qqq.bars.length > 21 ? computeRet(qqq.bars, 21, 0) : undefined;
    const smhChange21dPct = smh?.bars && smh.bars.length > 21 ? computeRet(smh.bars, 21, 0) : undefined;

    let qqqTrend20vs50: number | undefined;
    if (qqq?.bars && qqq.bars.length >= 20) {
      const qqqCloses = qqq.bars.map((b) => b.c);
      const qqqSma20 = calculateSMAValue(qqqCloses, 20);
      const qqqSma50 = calculateSMAValue(qqqCloses, Math.min(50, qqqCloses.length));
      if (qqqSma50 > 0) {
        qqqTrend20vs50 = Math.round(((qqqSma20 - qqqSma50) / qqqSma50) * 10000) / 100;
      }
    }

    const macro: MacroContextInput = {
      vixLevel,
      vixSma20,
      vixChange5dPct,
      qqqChange5dPct,
      smhChange5dPct,
      qqqChange1dPct: qqq?.changePercent ?? 0,
      smhChange1dPct: smh?.changePercent ?? 0,
      qqqChange21dPct,
      smhChange21dPct,
      qqqTrend20vs50,
      qqqBars: qqq?.bars && qqq.bars.length >= 10 ? qqq.bars : undefined,
    };

    const isHealthy = Boolean(vix || qqq || smh);
    macroCache.set('macro', macro, isHealthy ? MACRO_CACHE_TTL_MS : DEGRADED_CACHE_TTL_MS);
    return macro;
  });
}

function buildMacroRegimeSnapshot(
  macro: MacroContextInput,
  marketBreadthPct: number
): MacroRegimeSnapshot {
  return {
    vixLevel: Math.round(macro.vixLevel * 100) / 100,
    vixChange5dPct: macro.vixChange5dPct,
    qqqChange1dPct: Math.round((macro.qqqChange1dPct ?? 0) * 100) / 100,
    qqqChange5dPct: macro.qqqChange5dPct,
    smhChange1dPct: Math.round((macro.smhChange1dPct ?? 0) * 100) / 100,
    smhChange5dPct: macro.smhChange5dPct,
    marketBreadthPct,
    regimeLabel:
      macro.vixLevel >= 26
        ? 'HIGH_FEAR_STRESS'
        : macro.vixLevel >= 19
          ? 'ELEVATED_CAUTION'
          : 'CALM_RISK_ON',
  };
}

async function getLiveResearchArticles(limit = 400): Promise<RawMarketArticle[]> {
  try {
    await container.bootstrap();
    await container.syncEdgeState();
    const repoArticles = await container.articleRepo.list({ limit });
    if (repoArticles && repoArticles.length > 0) {
      return repoArticles as unknown as RawMarketArticle[];
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.warn('Falling back to static articles corpus for markets', { error: message });
  }
  return Array.isArray(rawArticles) ? (rawArticles as RawMarketArticle[]).slice(0, limit) : [];
}

function toLocalArticleLikeList(articles: readonly RawMarketArticle[]): LocalArticleLike[] {
  const result: LocalArticleLike[] = [];
  for (const a of articles) {
    if (!a?.title) continue;
    result.push({
      id: a.id,
      title: a.title,
      canonicalUrl: a.canonicalUrl || a.link || a.url,
      url: a.url || a.canonicalUrl || a.link,
      sourceName: a.sourceName || a.source?.name || a.publisher,
      publishedAt: a.publishedAt || a.pubDate,
      contentSnippet: a.contentSnippet || a.description || a.summary?.tldr || a.aiSummary?.tldr,
      summary: a.summary || a.aiSummary,
      lab: a.lab,
      imageUrl: a.imageUrl,
    });
  }
  return result;
}

function buildNewsFusionFromCatalysts(
  catalysts: readonly NewsCatalyst[],
  marketState?: MarketRegimeState,
  nowMs = Date.now()
): { newsFusion?: NewsFusionInput; enrichedCatalysts: NewsCatalyst[]; weightedSentiment: number; directCount: number } {
  if (!catalysts || catalysts.length === 0) {
    return { newsFusion: undefined, enrichedCatalysts: [], weightedSentiment: 0, directCount: 0 };
  }

  const inputs: NewsArticleInput[] = catalysts.map((c) => ({
    id: c.articleId,
    title: c.title,
    snippet: c.summarySnippet,
    sourceName: c.sourceName,
    publishedAt: c.publishedAt,
    url: c.url,
    authorityWeight: getSourceAuthorityWeight(c.sourceName, c.url),
    matchType: c.matchType === 'ECOSYSTEM' ? 'ECOSYSTEM' : 'DIRECT',
    stream: c.stream,
    impactLevel: c.impactLevel,
  }));

  const fusion = computeStockNewsFusionSignal(inputs, nowMs);
  const { newsFusion, scaledArticleImpacts } = applyRegimeAwareNewsFusion(fusion, marketState);
  const scoredById = new Map(fusion.scoredArticles.map((s) => [s.id, s]));

  const enrichedCatalysts: NewsCatalyst[] = catalysts.map((cat) => {
    const scored = scoredById.get(cat.articleId);
    if (!scored) return cat;
    const adjustedImpact = scaledArticleImpacts[cat.articleId] ?? scored.modelImpactPctPts;
    return {
      ...cat,
      sentiment: scored.sentiment,
      catalystType: scored.catalystCategory,
      sentimentLabel: scored.label,
      sentimentDrivers: scored.drivers.length > 0 ? scored.drivers : cat.sentimentDrivers,
      modelImpactPctPts: adjustedImpact,
      ageLabel: cat.ageLabel || formatRelativeAgeLabel(cat.publishedAt, nowMs),
    };
  });

  return {
    newsFusion,
    enrichedCatalysts,
    weightedSentiment: fusion.weightedSentiment,
    directCount: fusion.directCount,
  };
}

function buildNewsFusionFromFetchedItems(
  items: readonly RawFetchedStockNewsItem[],
  marketState?: MarketRegimeState,
  nowMs = Date.now()
): { newsFusion?: NewsFusionInput; catalysts: NewsCatalyst[]; weightedSentiment: number; directCount: number } {
  if (!items || items.length === 0) {
    return { newsFusion: undefined, catalysts: [], weightedSentiment: 0, directCount: 0 };
  }

  const inputs: NewsArticleInput[] = items.map((item) => ({
    id: item.id,
    title: item.title,
    snippet: item.snippet,
    sourceName: item.sourceName,
    publishedAt: item.publishedAt,
    url: item.url,
    authorityWeight: item.authorityWeight,
    matchType: item.matchType,
    stream: item.sourceOrigin === 'LOCAL_RSS' ? 'AI_RESEARCH' : 'MARKET_NEWS',
  }));

  const fusion = computeStockNewsFusionSignal(inputs, nowMs);
  const { newsFusion, scaledArticleImpacts } = applyRegimeAwareNewsFusion(fusion, marketState);

  const catalysts: NewsCatalyst[] = fusion.scoredArticles.map((scored) => {
    const adjustedImpact = scaledArticleImpacts[scored.id] ?? scored.modelImpactPctPts;
    return {
      articleId: scored.id,
      title: scored.title,
      sourceName: scored.sourceName,
      publishedAt: scored.publishedAt,
      sentiment: scored.sentiment,
      correlationWeight: Math.round(Math.min(1, Math.max(0.2, scored.effectiveWeight)) * 100) / 100,
      catalystType: scored.catalystCategory,
      summarySnippet: scored.snippet || scored.title,
      url: scored.url,
      stream: scored.stream || 'MARKET_NEWS',
      matchType: scored.matchType,
      sentimentLabel: scored.label,
      sentimentDrivers: scored.drivers,
      impactLevel: scored.magnitude === 'HIGH' ? 'High' : 'Notable',
      modelImpactPctPts: adjustedImpact,
      ageLabel: formatRelativeAgeLabel(scored.publishedAt, nowMs),
    };
  });

  return {
    newsFusion,
    catalysts,
    weightedSentiment: fusion.weightedSentiment,
    directCount: fusion.directCount,
  };
}

function composeUpgradedThesis(
  def: TickerMapping,
  currentPrice: number,
  changePercent: number,
  prediction: ReturnType<typeof runXGBoostQuantModel>,
  vixLevel: number,
  newsSentiment: number,
  directNewsCount: number,
  catalysts: readonly NewsCatalyst[]
): string {
  const topDirect =
    catalysts.find((c) => c.matchType !== 'ECOSYSTEM') ?? catalysts[0] ?? undefined;

  return composeStockInvestmentThesis({
    symbol: def.symbol,
    companyName: def.companyName,
    currentPrice,
    changePercent,
    predictedDirection: prediction.predictedDirection ?? 'FLAT',
    upProbabilityPct: prediction.upProbabilityPct ?? 50,
    expectedReturn5dPct: prediction.expectedReturn5dPct ?? 0,
    expectedReturn30dPct: prediction.expectedReturn30dPct ?? 0,
    smaAlignment: prediction.smaTrend ?? 'NEUTRAL_FLAT',
    rsi14: prediction.rsi14 ?? 50,
    pos52wPct:
      typeof prediction.pos52w === 'number' && Number.isFinite(prediction.pos52w)
        ? prediction.pos52w * 100
        : 50,
    vixLevel,
    newsSentiment,
    topCatalystHeadline: topDirect?.title ?? null,
    directNewsCount,
    riskLevel: prediction.riskLevel,
  });
}

function getBenchmarkRankForTicker(def: TickerMapping):
  | { modelName: string; rank: number; intelligenceIndex: number }
  | undefined {
  if (!def.benchmarkLab) return undefined;
  const topBench = getTopBenchmarkForLab(def.benchmarkLab as FrontierLab);
  if (!topBench) return undefined;
  return {
    modelName: topBench.name,
    rank: topBench.metrics.rank,
    intelligenceIndex: topBench.evaluations.intelligenceIndex,
  };
}

/**
 * Pure local instant search across the curated 64-ticker `TECH_UNIVERSE`,
 * ranked by exact ticker > ticker prefix > company prefix > word match > keyword/sector match.
 */
export function searchLocalTechUniverse(query: string, limit = 15): StockSearchResult[] {
  const trimmed = String(query || '').trim();
  if (!trimmed) {
    return TECH_UNIVERSE.slice(0, Math.min(limit, 12)).map((def) => ({
      symbol: def.symbol,
      name: def.companyName,
      type: 'EQUITY',
      sector: def.sectorLabel,
      category: def.category,
      isCurated: true,
    }));
  }

  const upper = trimmed.toUpperCase().replace(/^\$/, '');
  const lower = trimmed.toLowerCase().replace(/^\$/, '');
  const scored: { result: StockSearchResult; score: number; order: number }[] = [];

  for (let idx = 0; idx < TECH_UNIVERSE.length; idx++) {
    const def = TECH_UNIVERSE[idx];
    const symUpper = def.symbol.toUpperCase();
    const nameLower = def.companyName.toLowerCase();
    const sectorLower = def.sectorLabel.toLowerCase();

    let score = 0;
    if (symUpper === upper) {
      score = 1000;
    } else if (symUpper.startsWith(upper)) {
      score = 820 - symUpper.length;
    } else if (nameLower.startsWith(lower)) {
      score = 680;
    } else if (nameLower.split(/[\s.,-]+/).some((w) => w.startsWith(lower))) {
      score = 560;
    } else if (nameLower.includes(lower)) {
      score = 440;
    } else if (def.keywords.some((kw) => kw.toLowerCase().includes(lower))) {
      score = 340;
    } else if (sectorLower.includes(lower)) {
      score = 260;
    }

    if (score > 0) {
      scored.push({
        score,
        order: idx,
        result: {
          symbol: def.symbol,
          name: def.companyName,
          type: 'EQUITY',
          sector: def.sectorLabel,
          category: def.category,
          isCurated: true,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, limit).map((item) => item.result);
}

/**
 * Searches both the curated 64-ticker `TECH_UNIVERSE` and live Yahoo Finance equities/ETFs.
 * Curated tech tickers are always prioritized first and deduplicated cleanly by symbol.
 */
export async function searchStocks(
  query: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number; limit?: number }
): Promise<StockSearchResult[]> {
  const trimmed = String(query || '').trim().slice(0, 64);
  const maxResults = Math.max(1, Math.min(25, options?.limit ?? 15));

  if (!trimmed) {
    return searchLocalTechUniverse('', maxResults);
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = !options?.fetchImpl ? searchCache.get(cacheKey) : undefined;
  if (cached) {
    return cached.slice(0, maxResults);
  }

  const localResults = searchLocalTechUniverse(trimmed, maxResults);
  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options?.timeoutMs ?? 2500;

  let yahooQuotes: YahooSearchQuoteItem[] = [];
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(trimmed)}&quotesCount=10&newsCount=0`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) {
      const json = (await res.json()) as { quotes?: YahooSearchQuoteItem[] };
      if (Array.isArray(json?.quotes)) {
        yahooQuotes = json.quotes;
      }
    }
  } catch {
    // Graceful degradation: serve instant local tech matches if Yahoo search fails
  }

  const yahooBySymbol = new Map<string, YahooSearchQuoteItem>();
  for (const q of yahooQuotes) {
    const qType = String(q.quoteType || '').toUpperCase();
    if (qType !== 'EQUITY' && qType !== 'ETF') continue;
    const validSym = normalizeAndValidateSymbol(String(q.symbol || ''));
    if (!validSym) continue;
    if (!yahooBySymbol.has(validSym)) {
      yahooBySymbol.set(validSym, q);
    }
  }

  const merged: StockSearchResult[] = [];
  const seen = new Set<string>();

  // 1. Curated tech tickers first (enriched with Yahoo exchange if matched)
  for (const local of localResults) {
    const yf = yahooBySymbol.get(local.symbol);
    merged.push({
      ...local,
      exchange: yf?.exchDisp || yf?.exchange || local.exchange,
      isCurated: true,
    });
    seen.add(local.symbol);
  }

  // 2. Remaining Yahoo Finance matches (curated ones that didn't match locally first, then external)
  const yahooExtras: StockSearchResult[] = [];
  for (const [sym, q] of yahooBySymbol.entries()) {
    if (seen.has(sym)) continue;
    const curatedDef = getTickerDefinition(sym);
    const displayName = decodeHtmlEntities(
      String(curatedDef?.companyName || q.longname || q.shortname || sym)
    ).trim();
    const sector = curatedDef?.sectorLabel || q.sector || q.industry;
    const isCurated = CURATED_TICKER_SET.has(sym);

    yahooExtras.push({
      symbol: sym,
      name: displayName,
      exchange: q.exchDisp || q.exchange,
      type: String(q.quoteType || 'EQUITY').toUpperCase(),
      sector,
      category: curatedDef?.category ?? inferCategoryFromSector(sector, displayName),
      isCurated,
    });
    seen.add(sym);
  }

  yahooExtras.sort((a, b) => Number(b.isCurated) - Number(a.isCurated));
  const combined = [...merged, ...yahooExtras].slice(0, maxResults);

  if (!options?.fetchImpl) {
    searchCache.set(cacheKey, combined, SEARCH_CACHE_TTL_MS);
  }

  return combined;
}

/**
 * Fetches OHLCV candles for any valid ticker across all 7 timeframes (`1D`–`5Y`).
 * Uses `SingleFlight` coalescing, bounded TTL caching, `1M` `1h -> 1d` fallback,
 * curated snapshot fallback on upstream failure, and returns `null` for unknown tickers.
 */
export async function getStockChart(
  symbol: string,
  timeframe: ChartTimeframe = '1Y',
  options?: {
    forceFresh?: boolean;
    fetchImpl?: typeof fetch;
    forecastCone?: ForecastConePoint[];
  }
): Promise<StockChartResponse | null> {
  const validSymbol = normalizeAndValidateSymbol(symbol);
  if (!validSymbol || !isValidChartTimeframe(timeframe)) {
    return null;
  }

  const forceFresh = options?.forceFresh === true;
  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  const config = TIMEFRAME_YAHOO_PARAMS[timeframe];
  const cacheKey = `${validSymbol}:${timeframe}`;

  if (!forceFresh && !options?.fetchImpl) {
    const cached = chartCache.get(cacheKey);
    if (cached) {
      return options?.forecastCone ? { ...cached, forecastCone: options.forecastCone } : cached;
    }
  }

  const flightKey = `${cacheKey}:${forceFresh ? 'fresh' : 'cached'}`;
  const resolved = await chartSingleFlight.execute(flightKey, async () => {
    if (!forceFresh && !options?.fetchImpl) {
      const doubleCheck = chartCache.get(cacheKey);
      if (doubleCheck) return doubleCheck;
    }

    let live = await fetchYahooChartRaw(
      validSymbol,
      config.range,
      config.interval,
      config.isIntraday,
      3500,
      fetchImpl
    );

    // 1M fallback from 1h -> 1d if intraday hourly bars are unavailable/empty
    if ((!live || live.candles.length === 0) && config.fallbackInterval) {
      live = await fetchYahooChartRaw(
        validSymbol,
        config.range,
        config.fallbackInterval,
        false,
        3500,
        fetchImpl
      );
    }

    if (live && live.candles.length > 0) {
      const firstClose = live.candles[0].close;
      const lastClose = live.candles[live.candles.length - 1].close;
      const currentPrice = live.price || lastClose;

      let changeAmount: number;
      let changePercent: number;
      if (timeframe === '1D') {
        changeAmount = live.changeAmount;
        changePercent = live.changePercent;
      } else {
        const periodBase = live.chartPreviousClose || firstClose;
        changeAmount = roundPrice(currentPrice - periodBase);
        changePercent =
          periodBase > 0
            ? Math.round(((currentPrice - periodBase) / periodBase) * 10000) / 100
            : 0;
      }

      const response: StockChartResponse = {
        symbol: validSymbol,
        timeframe,
        currency: live.currency,
        currentPrice,
        previousClose: live.previousClose,
        changeAmount,
        changePercent,
        candles: live.candles,
        forecastCone: options?.forecastCone,
        fetchedAt: new Date().toISOString(),
      };

      if (!options?.fetchImpl) {
        chartCache.set(cacheKey, response, config.cacheTtlMs);
      }
      return response;
    }

    // Graceful curated fallback if Yahoo is temporarily unreachable
    const fallback = getFallbackSnapshot(validSymbol);
    if (!fallback) {
      return null;
    }

    const fallbackCandles = buildFallbackCandlesFromSnapshot(fallback);
    const fallbackResponse: StockChartResponse = {
      symbol: validSymbol,
      timeframe,
      currency: 'USD',
      currentPrice: fallback.price,
      previousClose: roundPrice(fallback.price - fallback.changeAmount),
      changeAmount: fallback.changeAmount,
      changePercent: fallback.changePercent,
      candles: fallbackCandles,
      forecastCone: options?.forecastCone,
      fetchedAt: new Date().toISOString(),
    };

    if (!options?.fetchImpl) {
      chartCache.set(cacheKey, fallbackResponse, DEGRADED_CACHE_TTL_MS);
    }
    return fallbackResponse;
  });

  if (!resolved) return null;
  return options?.forecastCone && !resolved.forecastCone
    ? { ...resolved, forecastCone: options.forecastCone }
    : resolved;
}

/**
 * Universal on-demand deep stock analyzer supporting ANY valid publicly traded ticker
 * (both the 64-ticker curated tech universe AND arbitrary searched stocks).
 */
export async function getStockDetail(
  symbol: string,
  timeframe: ChartTimeframe = '1Y',
  forceFresh = false,
  options?: { fetchImpl?: typeof fetch }
): Promise<StockDetailResponse | null> {
  const validSymbol = normalizeAndValidateSymbol(symbol);
  if (!validSymbol || !isValidChartTimeframe(timeframe)) {
    return null;
  }

  const cacheKey = `${validSymbol}:${timeframe}`;
  if (!forceFresh && !options?.fetchImpl) {
    const cached = detailCache.get(cacheKey);
    if (cached) return cached;
  }

  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  const flightKey = `${cacheKey}:${forceFresh ? 'fresh' : 'cached'}`;

  return detailSingleFlight.execute(flightKey, async () => {
    if (!forceFresh && !options?.fetchImpl) {
      const doubleCheck = detailCache.get(cacheKey);
      if (doubleCheck) return doubleCheck;
    }

    const curatedDef = getTickerDefinition(validSymbol);
    const fallback = getFallbackSnapshot(validSymbol);

    const [live1y, requestedChart, macroBase, localArticles, extraMeta] = await Promise.all([
      fetchYahooChartRaw(validSymbol, '1y', '1d', false, 3500, fetchImpl),
      timeframe === '1Y'
        ? Promise.resolve(null)
        : getStockChart(validSymbol, timeframe, { forceFresh, fetchImpl }),
      fetchMacroBenchmarks(forceFresh, fetchImpl),
      getLiveResearchArticles(),
      curatedDef ? Promise.resolve(null) : fetchYahooQuoteMetadata(validSymbol, fetchImpl),
    ]);

    // Unknown nonexistent ticker: not on Yahoo Finance AND not in curated universe
    if (!live1y && !curatedDef) {
      return null;
    }

    const companyName =
      curatedDef?.companyName ||
      extraMeta?.name ||
      live1y?.companyName ||
      validSymbol;
    const def: TickerMapping =
      curatedDef ?? buildDynamicTickerMapping(validSymbol, companyName, extraMeta?.sector);

    const bars1y: OHLCVBar[] =
      live1y && live1y.bars.length >= 5
        ? live1y.bars
        : fallback
          ? buildFallbackBarsFromSnapshot(fallback)
          : [];

    const currentPrice = live1y?.price ?? fallback?.price ?? 0;
    if (currentPrice <= 0) {
      return null;
    }

    const changeAmount = live1y?.changeAmount ?? fallback?.changeAmount ?? 0;
    const changePercent = live1y?.changePercent ?? fallback?.changePercent ?? 0;
    const sparkline =
      live1y && live1y.sparkline.length >= 5
        ? live1y.sparkline
        : fallback?.sparkline || [currentPrice];
    const high52w = live1y?.high52w ?? fallback?.high52w;
    const low52w = live1y?.low52w ?? fallback?.low52w;
    const currency = live1y?.currency ?? 'USD';
    const volumeFormatted = formatCompactVolume(live1y?.volume, fallback?.volume || 'N/A');

    // Compute 20-day average volume from 1Y bars
    const recentVolumes = bars1y
      .slice(-20)
      .map((b) => b.v)
      .filter((v) => Number.isFinite(v) && v > 0);
    const avgVol =
      recentVolumes.length > 0
        ? recentVolumes.reduce((sum, v) => sum + v, 0) / recentVolumes.length
        : undefined;
    const avgVolumeFormatted = avgVol ? formatCompactVolume(avgVol) : undefined;

    // Fetch accurate multi-source per-stock news (Local + Yahoo + Google News Finance RSS)
    const nowMs = Date.now();
    const extraStrictPatterns: RegExp[] = [...def.strictPatterns];
    if (!curatedDef && def.companyName && def.companyName.toUpperCase() !== def.symbol) {
      const cleanedBrand = def.companyName
        .replace(
          /\s*(?:&|and)?\s*\b(?:Inc\.?|Corp\.?|Corporation|Ltd\.?|Limited|PLC|N\.V\.|S\.A\.|SE|Holdings?|Group|Technologies?|Co\.?|Company|Class\s+[A-Z])\b\.?/gi,
          ''
        )
        .replace(/[&.,\s]+$/g, '')
        .trim();
      if (cleanedBrand.length >= 4 && cleanedBrand.toUpperCase() !== def.symbol) {
        const escaped = cleanedBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        extraStrictPatterns.push(new RegExp(`\\b${escaped}\\b`, 'i'));
      }
    }

    const newsFetch = await fetchMultiSourceStockNews({
      symbol: def.symbol,
      companyName: def.companyName,
      strictPatterns: extraStrictPatterns,
      ecosystemPatterns: def.ecosystemPatterns,
      labs: def.labs,
      localArticles: toLocalArticleLikeList(localArticles),
      maxResults: 18,
      maxAgeDays: 14,
      timeoutMs: 3000,
      fetchImpl,
      nowMs,
    });

    // Derive live macro breadth & peer distribution from cached overview if warm
    const cachedPeers = peerDistributionCache.get('peers');
    const cachedOverview = overviewCache.get('overview');
    const marketBreadthPct =
      cachedPeers?.marketBreadthPct ?? cachedOverview?.macroRegime?.marketBreadthPct ?? 50;
    const macro: MacroContextInput = {
      ...macroBase,
      marketBreadthPct,
      sectorBreadth20d: marketBreadthPct / 100,
    };

    // Extract pre-inference market state & live cross-sectional peer ranks for v4 regime-aware news fusion
    let marketState: MarketRegimeState | undefined;
    let crossSectionalStats: CrossSectionalRankInput | undefined;
    if (bars1y.length >= 5) {
      const preExtracted = extractQuantFeatureVector(
        bars1y,
        macro,
        def.category === 'CHIPS_HARDWARE',
        changePercent,
        undefined,
        live1y?.volume
      );
      const ind = preExtracted.indicators;
      marketState = {
        zRet5: ind.zRet5,
        bbPctB: ind.bbPctB,
        volCompression: ind.volCompression,
        rsi14: ind.rsi14,
      };
      if (cachedPeers?.ref) {
        crossSectionalStats = rankAgainstPeerDistribution(
          {
            mom5: ind.return5dPct,
            mom21: ind.return21dPct,
            mom63: ind.return63dPct,
            vol20: ind.realizedVol20d,
            rvol20: ind.rvol20,
          },
          cachedPeers.ref
        );
      }
    }

    const { newsFusion, catalysts, weightedSentiment, directCount } =
      buildNewsFusionFromFetchedItems(newsFetch.items, marketState, nowMs);

    const prediction = runXGBoostQuantModel(
      def.symbol,
      def.companyName,
      changePercent,
      catalysts,
      sparkline,
      macro.qqqChange1dPct ?? 0,
      currentPrice,
      {
        ohlcvBars: bars1y,
        macro,
        todayVolume: live1y?.volume,
        benchmarkRank: getBenchmarkRankForTicker(def),
        newsFusion,
        crossSectionalStats,
      }
    );

    const forecastCone =
      prediction.forecastCone && prediction.forecastCone.length > 0
        ? prediction.forecastCone
        : generateForecastConePoints(
            currentPrice,
            prediction.expectedReturn5dPct ?? 0,
            prediction.expectedReturn30dPct ?? 0,
            prediction.forecastVolAnnualized ?? prediction.volatilityAnnualized ?? 32
          );
    prediction.forecastCone = forecastCone;

    const attributedArticles =
      prediction.decisionTree?.steps.find((s) => s.id === 'NEWS_CATALYSTS')?.evidenceArticles ||
      catalysts;

    prediction.thesis = composeUpgradedThesis(
      def,
      currentPrice,
      changePercent,
      prediction,
      macro.vixLevel,
      weightedSentiment,
      directCount,
      attributedArticles
    );

    const candles: ChartCandle[] =
      timeframe === '1Y'
        ? live1y && live1y.candles.length > 0
          ? live1y.candles
          : fallback
            ? buildFallbackCandlesFromSnapshot(fallback)
            : []
        : requestedChart?.candles ?? live1y?.candles ?? [];

    const nowIso = new Date(nowMs).toISOString();
    const stock: StockAnalysis = {
      symbol: def.symbol,
      companyName: def.companyName,
      category: def.category,
      sectorLabel: def.sectorLabel,
      currentPrice,
      changeAmount,
      changePercent,
      currency,
      marketCapFormatted: fallback?.marketCap || 'N/A',
      volumeFormatted,
      sparkline,
      high52w,
      low52w,
      prediction,
      correlatedArticles: attributedArticles,
      lastModelRun: nowIso,
    };

    const detail: StockDetailResponse = {
      stock,
      isCurated: Boolean(curatedDef),
      exchange: extraMeta?.exchange || live1y?.exchange,
      marketState: live1y?.marketState,
      dayHigh: live1y?.dayHigh,
      dayLow: live1y?.dayLow,
      openPrice: live1y?.openPrice,
      previousClose: live1y?.previousClose,
      avgVolumeFormatted,
      candles,
      timeframe,
      forecastCone,
      macroRegime: buildMacroRegimeSnapshot(macro, marketBreadthPct),
      modelValidation: TRAINED_MODEL_ARTIFACT.validationMetrics,
      fetchedAt: nowIso,
    };

    if (!options?.fetchImpl) {
      detailCache.set(cacheKey, detail, live1y ? DETAIL_CACHE_TTL_MS : DEGRADED_CACHE_TTL_MS);
    }

    return detail;
  });
}

/**
 * Builds the complete 64-ticker Market Overview using Cloudflare-safe bounded concurrency,
 * SingleFlight request coalescing, short degraded TTL (30s) when >50% of live fetches fail,
 * and Wave 1 NLP fusion + institutional editorial theses.
 */
export async function getMarketOverview(
  forceFresh = false,
  options?: { fetchImpl?: typeof fetch }
): Promise<MarketOverviewResponse> {
  if (!forceFresh && !options?.fetchImpl) {
    const cached = overviewCache.get('overview');
    if (cached) return cached;
  }

  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  const flightKey = forceFresh ? 'overview:fresh' : 'overview:cached';

  return overviewSingleFlight.execute(flightKey, async () => {
    if (!forceFresh && !options?.fetchImpl) {
      const doubleCheck = overviewCache.get('overview');
      if (doubleCheck) return doubleCheck;
    }

    const flagshipDefs = TECH_UNIVERSE.filter((def) => FLAGSHIP_LIVE_NEWS_SYMBOLS.has(def.symbol));
    const top20Defs = TECH_UNIVERSE.filter((def) => TOP_20_FULL_OHLCV_SYMBOLS.has(def.symbol));
    const sparkDefs = TECH_UNIVERSE.filter((def) => !TOP_20_FULL_OHLCV_SYMBOLS.has(def.symbol));

    // Chunk remaining 44 tickers into 3 batched /v8/finance/spark requests (<=15 symbols each)
    const sparkBatches: string[][] = [];
    for (let i = 0; i < sparkDefs.length; i += SPARK_BATCH_SIZE) {
      sparkBatches.push(sparkDefs.slice(i, i + SPARK_BATCH_SIZE).map((d) => d.symbol));
    }

    const [articles, macroBase, top20Quotes, sparkBatchMaps, flagshipNewsList] = await Promise.all([
      getLiveResearchArticles(120),
      fetchMacroBenchmarks(forceFresh, fetchImpl),
      mapWithConcurrency(top20Defs, OVERVIEW_QUOTE_CONCURRENCY, async (def) => {
        const quoteData = await fetchCuratedQuoteWithFallback(def.symbol, fetchImpl);
        return { symbol: def.symbol, quoteData };
      }),
      Promise.all(
        sparkBatches.map((batch) => fetchYahooSparkBatch(batch, '1y', 3000, fetchImpl))
      ),
      mapWithConcurrency(flagshipDefs, OVERVIEW_NEWS_CONCURRENCY, async (def) => {
        const liveNews = await fetchLightweightYahooTickerNews(def, fetchImpl);
        return { symbol: def.symbol, liveNews };
      }),
    ]);

    const top20QuoteMap = new Map<string, ResolvedCuratedQuote>(
      top20Quotes.map((entry) => [entry.symbol, entry.quoteData])
    );
    const mergedSparkMap = new Map<string, ParsedSparkQuote>();
    for (const batchMap of sparkBatchMaps) {
      for (const [sym, parsed] of batchMap.entries()) {
        mergedSparkMap.set(sym, parsed);
      }
    }

    const quoteItems = TECH_UNIVERSE.map((def) => {
      const quoteData =
        top20QuoteMap.get(def.symbol) ??
        resolveSparkQuoteWithFallback(def.symbol, mergedSparkMap.get(def.symbol));
      const fallback = getFallbackSnapshot(def.symbol) ?? VERIFIED_MARKET_SNAPSHOT[def.symbol];
      return { def, quoteData, fallback };
    });

    const flagshipNewsMap = new Map<string, RawMarketArticle[]>(
      flagshipNewsList.map((entry) => [entry.symbol, entry.liveNews])
    );

    let liveFetchSuccessCount = 0;
    let aboveSma20Count = 0;
    let totalChange = 0;

    for (const item of quoteItems) {
      if (item.quoteData.isLive) liveFetchSuccessCount++;
      totalChange += item.quoteData.changePercent;

      const closes = item.quoteData.bars.map((b) => b.c);
      const sma20 = calculateSMAValue(closes, Math.min(20, closes.length));
      if (item.quoteData.price >= sma20) aboveSma20Count++;
    }

    const marketBreadthPct = Math.round((aboveSma20Count / Math.max(1, quoteItems.length)) * 100);
    const macro: MacroContextInput = {
      ...macroBase,
      marketBreadthPct,
      sectorBreadth20d: marketBreadthPct / 100,
    };
    const techSectorMeanChange = quoteItems.length > 0 ? totalChange / quoteItems.length : 0;

    // Pass 1: Extract live raw peer metrics & pre-inference market states across all 64 stocks
    // and retain the extracted vectors so Pass 2 avoids duplicate 252-bar OHLCV extraction on Edge Workers.
    const peerSnapshots: RawPeerMetrics[] = [];
    const marketStateBySymbol = new Map<string, MarketRegimeState>();
    const extractedBySymbol = new Map<string, ExtractedQuantFeatures>();

    for (const item of quoteItems) {
      const preExtracted = extractQuantFeatureVector(
        item.quoteData.bars,
        macro,
        item.def.category === 'CHIPS_HARDWARE',
        item.quoteData.changePercent,
        undefined,
        item.quoteData.todayVolume,
        undefined,
        TRAINED_MODEL_ARTIFACT.crossSectionalReference
      );
      extractedBySymbol.set(item.def.symbol, preExtracted);
      const ind = preExtracted.indicators;
      peerSnapshots.push({
        symbol: item.def.symbol,
        mom5: ind.return5dPct,
        mom21: ind.return21dPct,
        mom63: ind.return63dPct,
        vol20: ind.realizedVol20d,
        rvol20: ind.rvol20,
      });
      marketStateBySymbol.set(item.def.symbol, {
        zRet5: ind.zRet5,
        bbPctB: ind.bbPctB,
        volCompression: ind.volCompression,
        rsi14: ind.rsi14,
      });
    }

    const { ranksBySymbol, peerRef } = computeLiveCrossSectionalRanks(peerSnapshots);
    const isHealthy = liveFetchSuccessCount >= Math.ceil(TECH_UNIVERSE.length / 2);
    peerDistributionCache.set(
      'peers',
      { ref: peerRef, marketBreadthPct },
      isHealthy ? OVERVIEW_CACHE_TTL_MS : DEGRADED_CACHE_TTL_MS
    );

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const resolvedStocks: StockAnalysis[] = [];
    let aggregateSentiment = 0;
    let totalLiveNewsCount = 0;

    // Pass 2: Regime-aware news fusion + lightweight v4 multi-head XGBoost inference (exact same predictions, ~18x smaller payload)
    for (const item of quoteItems) {
      const liveNews = flagshipNewsMap.get(item.def.symbol) ?? [];
      totalLiveNewsCount += liveNews.length;

      const rawCorrelated = correlateArticlesForTicker(articles, item.def, liveNews);
      const marketState = marketStateBySymbol.get(item.def.symbol);
      const { newsFusion, enrichedCatalysts } = buildNewsFusionFromCatalysts(
        rawCorrelated,
        marketState,
        nowMs
      );

      const prediction = runXGBoostQuantModel(
        item.def.symbol,
        item.def.companyName,
        item.quoteData.changePercent,
        enrichedCatalysts,
        item.quoteData.sparkline,
        techSectorMeanChange,
        item.quoteData.price,
        {
          ohlcvBars: item.quoteData.bars,
          macro,
          todayVolume: item.quoteData.todayVolume,
          benchmarkRank: getBenchmarkRankForTicker(item.def),
          newsFusion,
          crossSectionalStats: ranksBySymbol.get(item.def.symbol),
          preExtracted: extractedBySymbol.get(item.def.symbol),
          lightweight: true,
        }
      );

      aggregateSentiment += prediction.signalScore;

      // Compact overview catalysts (top 4 headlines, drop verbose snippets to keep JSON fast & Cloudflare-safe)
      const compactCatalysts: NewsCatalyst[] = enrichedCatalysts.slice(0, 4).map((c) => ({
        articleId: c.articleId,
        title: c.title,
        sourceName: c.sourceName,
        publishedAt: c.publishedAt,
        sentiment: c.sentiment,
        correlationWeight: c.correlationWeight,
        catalystType: c.catalystType,
        summarySnippet: '',
        url: c.url,
        stream: c.stream,
        matchType: c.matchType,
        sentimentLabel: c.sentimentLabel,
        modelImpactPctPts: c.modelImpactPctPts,
        ageLabel: c.ageLabel,
      }));

      resolvedStocks.push({
        symbol: item.def.symbol,
        companyName: item.def.companyName,
        category: item.def.category,
        sectorLabel: item.def.sectorLabel,
        currentPrice: item.quoteData.price,
        changeAmount: item.quoteData.changeAmount,
        changePercent: item.quoteData.changePercent,
        currency: item.quoteData.currency,
        marketCapFormatted: item.fallback?.marketCap || 'N/A',
        volumeFormatted: item.quoteData.volumeFormatted,
        sparkline: item.quoteData.sparkline,
        high52w: item.quoteData.high52w,
        low52w: item.quoteData.low52w,
        prediction,
        correlatedArticles: compactCatalysts,
        lastModelRun: nowIso,
      });
    }

    const meanSentiment = resolvedStocks.length > 0 ? aggregateSentiment / resolvedStocks.length : 0;
    let macroSentimentLabel = 'NEUTRAL_EQUILIBRIUM';
    if (meanSentiment > 0.2) macroSentimentLabel = 'BULLISH_EXPANSION_PHASE';
    else if (meanSentiment < -0.2) macroSentimentLabel = 'BEARISH_CONTRACTION_PHASE';

    const overview: MarketOverviewResponse = {
      timestamp: nowIso,
      macroSentimentScore: Math.round(meanSentiment * 100) / 100,
      macroSentimentLabel,
      activeDispatchesCount: articles.length,
      stocks: resolvedStocks,
      disclaimer: `STRICTLY ${INVESTING_UI_COPY.nfaDisclaimer.badge}. ${INVESTING_UI_COPY.nfaDisclaimer.body}`,
      macroRegime: buildMacroRegimeSnapshot(macro, marketBreadthPct),
      modelValidation: TRAINED_MODEL_ARTIFACT.validationMetrics,
      liveNewsCount: totalLiveNewsCount,
    };

    if (!options?.fetchImpl) {
      overviewCache.set(
        'overview',
        overview,
        isHealthy ? OVERVIEW_CACHE_TTL_MS : DEGRADED_CACHE_TTL_MS
      );
    }

    return overview;
  });
}
