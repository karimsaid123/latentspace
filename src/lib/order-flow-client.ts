import { SingleFlight } from '@/core/services/single-flight';
import { normalizeAndValidateSymbol } from './stocks-client';

export interface DepthLevel {
  rank: number;
  price: number;
  size: number;
  cumulativeSize: number;
  depthPct: number;
  cumPct: number;
}

export interface OrderFlowDepthResponse {
  symbol: string;
  currency: string;
  dataSource: 'YAHOO_INTRADAY_FLOW' | 'LEVEL2_FEED';
  dataLabel: string;
  midPrice: number;
  previousClose?: number;
  bidPrice?: number;
  askPrice?: number;
  spread?: number;
  spreadPct?: number;
  totalBuyVolume: number;
  totalSellVolume: number;
  buyPressurePct: number;
  sellPressurePct: number;
  bids: DepthLevel[];
  asks: DepthLevel[];
  minPrice: number;
  maxPrice: number;
  candlesAnalyzed: number;
  fetchedAt: string;
}

export interface OrderBookProvider {
  readonly name: string;
  readonly dataSource: 'YAHOO_INTRADAY_FLOW' | 'LEVEL2_FEED';
  getDepth(
    symbol: string,
    options?: { fetchImpl?: typeof fetch; forceFresh?: boolean }
  ): Promise<OrderFlowDepthResponse | null>;
}

export interface IntradayOHLCVBar {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface OrderFlowMeta {
  currency?: string;
  previousClose?: number;
  dataLabel?: string;
  dataSource?: 'YAHOO_INTRADAY_FLOW' | 'LEVEL2_FEED';
  fetchedAt?: string;
}

const YAHOO_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';
const DEPTH_CACHE_TTL_MS = 30_000;
const MAX_DEPTH_CACHE_ENTRIES = 128;
const MAX_LEVELS_PER_SIDE = 12;

interface CacheEntry {
  expiresAt: number;
  value: OrderFlowDepthResponse;
}

const depthCache = new Map<string, CacheEntry>();
const depthSingleFlight = new SingleFlight();

export function clearOrderFlowDepthCache(): void {
  depthCache.clear();
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundPrice(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (Math.abs(value) < 1) return Math.round(value * 10_000) / 10_000;
  return Math.round(value * 100) / 100;
}

const TICK_STEPS = [
  0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100,
] as const;

function chooseAdaptiveTick(midPrice: number, priceSpan: number): number {
  const safeMid = Math.max(0.01, midPrice);
  const targetStep =
    priceSpan > 0 ? priceSpan / (MAX_LEVELS_PER_SIDE * 2) : safeMid * 0.0025;
  const minStep = safeMid < 5 ? 0.01 : safeMid < 50 ? 0.05 : safeMid < 300 ? 0.1 : 0.25;
  const desired = Math.max(minStep, targetStep);

  for (const step of TICK_STEPS) {
    if (step >= desired) return step;
  }
  return TICK_STEPS[TICK_STEPS.length - 1];
}

function snapFloor(price: number, tick: number): number {
  return roundPrice(Math.floor(price / tick + 1e-9) * tick);
}

function snapCeil(price: number, tick: number): number {
  return roundPrice(Math.ceil(price / tick - 1e-9) * tick);
}

function snapNearest(price: number, tick: number): number {
  return roundPrice(Math.round(price / tick) * tick);
}

/**
 * Pure deterministic intraday order-flow depth model derived from OHLCV bars.
 * Estimates per-bar buy/sell volume via Close Location Value (CLV) and buckets traded
 * volume into up to 12 bid levels (<= midPrice, descending) and 12 ask levels (> midPrice, ascending).
 */
export function computeIntradayOrderFlowDepth(
  symbol: string,
  bars: readonly IntradayOHLCVBar[],
  midPrice: number,
  meta?: OrderFlowMeta
): OrderFlowDepthResponse {
  const cleanSymbol = symbol.trim().toUpperCase();
  const validBars = bars.filter(
    (b) =>
      b &&
      Number.isFinite(b.c) &&
      b.c > 0 &&
      Number.isFinite(b.o) &&
      Number.isFinite(b.h) &&
      Number.isFinite(b.l) &&
      Number.isFinite(b.v) &&
      b.v >= 0
  );

  const resolvedMid =
    Number.isFinite(midPrice) && midPrice > 0
      ? roundPrice(midPrice)
      : validBars.length > 0
        ? roundPrice(validBars[validBars.length - 1].c)
        : 0;

  let minObserved = Infinity;
  let maxObserved = -Infinity;
  for (const b of validBars) {
    if (b.v <= 0) continue;
    const lo = b.l > 0 ? Math.min(b.l, b.c) : b.c;
    const hi = b.h > 0 ? Math.max(b.h, b.c) : b.c;
    if (lo < minObserved) minObserved = lo;
    if (hi > maxObserved) maxObserved = hi;
  }

  const priceSpan =
    Number.isFinite(minObserved) && Number.isFinite(maxObserved) && maxObserved > minObserved
      ? maxObserved - minObserved
      : 0;
  const tick = chooseAdaptiveTick(resolvedMid || 1, priceSpan);
  const midTick = snapNearest(resolvedMid, tick);
  const minAskTick = roundPrice(midTick + tick);

  const bidMap = new Map<number, number>();
  const askMap = new Map<number, number>();

  let totalBuyVolume = 0;
  let totalSellVolume = 0;

  for (const b of validBars) {
    if (b.v <= 0) continue;

    const hi = b.h > 0 ? Math.max(b.h, b.o, b.c) : Math.max(b.o, b.c);
    const lo = b.l > 0 ? Math.min(b.l, b.o, b.c) : Math.min(b.o, b.c);

    const buyShare =
      hi > lo
        ? clamp((b.c - lo) / (hi - lo), 0.15, 0.85)
        : b.c >= b.o
          ? 0.65
          : 0.35;

    const buyVol = b.v * buyShare;
    const sellVol = b.v * (1 - buyShare);

    totalBuyVolume += buyVol;
    totalSellVolume += sellVol;

    const buyAnchor = clamp((lo + b.c) / 2, lo, hi);
    const sellAnchor = clamp((hi + b.c) / 2, lo, hi);

    if (buyAnchor <= resolvedMid) {
      const bucket = Math.min(midTick, snapFloor(buyAnchor, tick));
      if (bucket > 0) {
        bidMap.set(bucket, (bidMap.get(bucket) ?? 0) + buyVol);
      }
    } else {
      const bucket = Math.max(minAskTick, snapCeil(buyAnchor, tick));
      askMap.set(bucket, (askMap.get(bucket) ?? 0) + buyVol);
    }

    if (sellAnchor > resolvedMid) {
      const bucket = Math.max(minAskTick, snapCeil(sellAnchor, tick));
      askMap.set(bucket, (askMap.get(bucket) ?? 0) + sellVol);
    } else {
      const bucket = Math.min(midTick, snapFloor(sellAnchor, tick));
      if (bucket > 0) {
        bidMap.set(bucket, (bidMap.get(bucket) ?? 0) + sellVol);
      }
    }
  }

  const rawBids = Array.from(bidMap.entries())
    .filter(([, size]) => size > 0)
    .sort((a, b) => b[0] - a[0])
    .slice(0, MAX_LEVELS_PER_SIDE);

  const rawAsks = Array.from(askMap.entries())
    .filter(([, size]) => size > 0)
    .sort((a, b) => a[0] - b[0])
    .slice(0, MAX_LEVELS_PER_SIDE);

  const maxLevelSize = Math.max(
    1,
    ...rawBids.map(([, s]) => s),
    ...rawAsks.map(([, s]) => s)
  );

  let bidCum = 0;
  const bidsPending = rawBids.map(([price, size], idx) => {
    const roundedSize = Math.round(size);
    bidCum += roundedSize;
    return { rank: idx + 1, price, size: roundedSize, cumulativeSize: bidCum };
  });

  let askCum = 0;
  const asksPending = rawAsks.map(([price, size], idx) => {
    const roundedSize = Math.round(size);
    askCum += roundedSize;
    return { rank: idx + 1, price, size: roundedSize, cumulativeSize: askCum };
  });

  const maxCumSize = Math.max(1, bidCum, askCum);

  const bids: DepthLevel[] = bidsPending.map((lvl) => ({
    ...lvl,
    depthPct: Math.round(clamp((lvl.size / maxLevelSize) * 100, 0, 100) * 10) / 10,
    cumPct: Math.round(clamp((lvl.cumulativeSize / maxCumSize) * 100, 0, 100) * 10) / 10,
  }));

  const asks: DepthLevel[] = asksPending.map((lvl) => ({
    ...lvl,
    depthPct: Math.round(clamp((lvl.size / maxLevelSize) * 100, 0, 100) * 10) / 10,
    cumPct: Math.round(clamp((lvl.cumulativeSize / maxCumSize) * 100, 0, 100) * 10) / 10,
  }));

  const roundedBuyVol = Math.round(totalBuyVolume);
  const roundedSellVol = Math.round(totalSellVolume);
  const totalVol = totalBuyVolume + totalSellVolume;

  const buyPressurePct =
    totalVol > 0 ? Math.round((totalBuyVolume / totalVol) * 1000) / 10 : 50;
  const sellPressurePct = Math.round((100 - buyPressurePct) * 10) / 10;

  const bidPrice = bids[0]?.price;
  const askPrice = asks[0]?.price;
  const spread =
    bidPrice !== undefined && askPrice !== undefined
      ? roundPrice(Math.max(0, askPrice - bidPrice))
      : undefined;
  const spreadPct =
    spread !== undefined && resolvedMid > 0
      ? Math.round((spread / resolvedMid) * 10_000) / 100
      : undefined;

  const allPrices = [
    ...bids.map((b) => b.price),
    ...asks.map((a) => a.price),
    ...(resolvedMid > 0 ? [resolvedMid] : []),
  ];
  const minPrice = allPrices.length > 0 ? Math.min(...allPrices) : resolvedMid;
  const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : resolvedMid;

  return {
    symbol: cleanSymbol,
    currency: meta?.currency || 'USD',
    dataSource: meta?.dataSource || 'YAHOO_INTRADAY_FLOW',
    dataLabel: meta?.dataLabel || 'Intraday Depth · 5m',
    midPrice: resolvedMid,
    previousClose:
      typeof meta?.previousClose === 'number' && Number.isFinite(meta.previousClose)
        ? roundPrice(meta.previousClose)
        : undefined,
    bidPrice,
    askPrice,
    spread,
    spreadPct,
    totalBuyVolume: roundedBuyVol,
    totalSellVolume: roundedSellVol,
    buyPressurePct,
    sellPressurePct,
    bids,
    asks,
    minPrice,
    maxPrice,
    candlesAnalyzed: validBars.length,
    fetchedAt: meta?.fetchedAt || new Date().toISOString(),
  };
}

async function fetchYahooIntradayBars(
  symbol: string,
  range: '5d' | '1mo',
  interval: '5m' | '1h',
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{
  bars: IntradayOHLCVBar[];
  midPrice: number;
  previousClose?: number;
  currency: string;
} | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;

    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const meta = result?.meta;
    const timestamps: unknown[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
    const quote = result?.indicators?.quote?.[0] || {};

    if (!meta || typeof meta.regularMarketPrice !== 'number' || !Number.isFinite(meta.regularMarketPrice)) {
      return null;
    }

    const bars: IntradayOHLCVBar[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const c = quote.close?.[i];
      if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const v = quote.volume?.[i];

      bars.push({
        o: typeof o === 'number' && Number.isFinite(o) && o > 0 ? o : c,
        h: typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : c,
        l: typeof l === 'number' && Number.isFinite(l) && l > 0 ? l : c,
        c,
        v: typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0,
      });
    }

    return {
      bars,
      midPrice: meta.regularMarketPrice,
      previousClose:
        typeof meta.previousClose === 'number' && Number.isFinite(meta.previousClose)
          ? meta.previousClose
          : typeof meta.chartPreviousClose === 'number' && Number.isFinite(meta.chartPreviousClose)
            ? meta.chartPreviousClose
            : undefined,
      currency: typeof meta.currency === 'string' && meta.currency ? meta.currency : 'USD',
    };
  } catch {
    return null;
  }
}

function writeBoundedDepthCache(key: string, value: OrderFlowDepthResponse): void {
  const now = Date.now();
  if (!depthCache.has(key) && depthCache.size >= MAX_DEPTH_CACHE_ENTRIES) {
    for (const [k, entry] of depthCache.entries()) {
      if (now >= entry.expiresAt) depthCache.delete(k);
    }
    if (depthCache.size >= MAX_DEPTH_CACHE_ENTRIES) {
      const oldest = depthCache.keys().next().value;
      if (oldest !== undefined) depthCache.delete(oldest);
    }
  }
  depthCache.set(key, { value, expiresAt: now + DEPTH_CACHE_TTL_MS });
}

export const yahooIntradayOrderFlowProvider: OrderBookProvider = {
  name: 'Yahoo Intraday Volume Flow',
  dataSource: 'YAHOO_INTRADAY_FLOW',
  async getDepth(symbol, options) {
    return getStockOrderFlowDepth(symbol, options);
  },
};

/**
 * Fetches live intraday OHLCV bars from Yahoo Finance (`5d/5m`, falling back to `1mo/1h`)
 * and returns a structured Order Flow & Volume Depth response with `SingleFlight` coalescing
 * and a 30s bounded in-memory cache. Returns `null` for invalid or unknown tickers.
 */
export async function getStockOrderFlowDepth(
  symbol: string,
  options?: { fetchImpl?: typeof fetch; forceFresh?: boolean }
): Promise<OrderFlowDepthResponse | null> {
  const validSymbol = normalizeAndValidateSymbol(symbol);
  if (!validSymbol) return null;

  const forceFresh = options?.forceFresh === true;
  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;

  if (!forceFresh && !options?.fetchImpl) {
    const cached = depthCache.get(validSymbol);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.value;
    }
  }

  const flightKey = `${validSymbol}:${forceFresh ? 'fresh' : 'cached'}`;
  return depthSingleFlight.execute(flightKey, async () => {
    if (!forceFresh && !options?.fetchImpl) {
      const doubleCheck = depthCache.get(validSymbol);
      if (doubleCheck && Date.now() < doubleCheck.expiresAt) {
        return doubleCheck.value;
      }
    }

    let fetched = await fetchYahooIntradayBars(validSymbol, '5d', '5m', fetchImpl);
    let dataLabel = 'Intraday Depth · 5m';

    if (!fetched || fetched.bars.length === 0) {
      fetched = await fetchYahooIntradayBars(validSymbol, '1mo', '1h', fetchImpl);
      dataLabel = 'Intraday Depth · 1h';
    }

    if (!fetched || fetched.bars.length === 0) {
      return null;
    }

    const depth = computeIntradayOrderFlowDepth(validSymbol, fetched.bars, fetched.midPrice, {
      currency: fetched.currency,
      previousClose: fetched.previousClose,
      dataLabel,
      dataSource: 'YAHOO_INTRADAY_FLOW',
    });

    if (!options?.fetchImpl) {
      writeBoundedDepthCache(validSymbol, depth);
    }

    return depth;
  });
}
