'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, Layers } from 'lucide-react';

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

interface OrderFlowDepthCardProps {
  symbol: string;
}

function formatCompactSize(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-US');
}

function formatExactSize(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Math.round(n).toLocaleString('en-US');
}

function formatPrice(p: number): string {
  if (!Number.isFinite(p)) return '—';
  return p >= 1000 ? p.toFixed(1) : p.toFixed(2);
}

export default function OrderFlowDepthCard({ symbol }: OrderFlowDepthCardProps) {
  const [data, setData] = useState<OrderFlowDepthResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maxRows, setMaxRows] = useState<8 | 12>(8);
  const [hoveredSide, setHoveredSide] = useState<{
    side: 'bid' | 'ask';
    level: DepthLevel;
    x: number;
    y: number;
  } | null>(null);

  const fetchDepth = useCallback(
    async (manual = false, signal?: AbortSignal) => {
      if (manual) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/stocks/${encodeURIComponent(symbol)}/depth${manual ? `?t=${Date.now()}` : ''}`,
          { signal, cache: manual ? 'no-store' : 'default' }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: OrderFlowDepthResponse = await res.json();
        setData(json);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError('Intraday order flow depth is currently unavailable.');
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [symbol]
  );

  useEffect(() => {
    const controller = new AbortController();
    setHoveredSide(null);
    fetchDepth(false, controller.signal);
    return () => controller.abort();
  }, [fetchDepth]);

  const cleanSym = symbol.replace(/[^a-zA-Z0-9]/g, '');
  const bidGradId = `veld-depth-bid-${cleanSym}`;
  const askGradId = `veld-depth-ask-${cleanSym}`;

  // Build pure-SVG cumulative depth mountain geometry
  const mountain = useMemo(() => {
    if (!data || (data.bids.length === 0 && data.asks.length === 0)) return null;

    const W = 640;
    const H = 136;
    const PAD_TOP = 16;
    const PAD_BOT = 24;
    const PAD_X = 8;
    const PLOT_H = H - PAD_TOP - PAD_BOT;
    const MID_X = W / 2;
    const HALF_W = MID_X - PAD_X - 4;

    const maxBidCum = data.bids.length > 0 ? data.bids[data.bids.length - 1].cumulativeSize : 0;
    const maxAskCum = data.asks.length > 0 ? data.asks[data.asks.length - 1].cumulativeSize : 0;
    const maxCum = Math.max(1, maxBidCum, maxAskCum);

    const yForCum = (cum: number) => PAD_TOP + PLOT_H - (cum / maxCum) * PLOT_H;
    const baseY = PAD_TOP + PLOT_H;

    // Bids: bids[0] is closest to midPrice (center), bids[n-1] is farthest left (minPrice)
    const bidCount = Math.max(1, data.bids.length);
    const bidPoints = [...data.bids].reverse().map((lvl, idx) => {
      // idx=0 -> far left (PAD_X), idx=n-1 -> near center (MID_X - 4)
      const ratio = bidCount > 1 ? idx / (bidCount - 1) : 1;
      const x = PAD_X + ratio * HALF_W;
      const y = yForCum(lvl.cumulativeSize);
      return { x, y, level: lvl };
    });

    // Asks: asks[0] is closest to midPrice (center), asks[n-1] is farthest right (maxPrice)
    const askCount = Math.max(1, data.asks.length);
    const askPoints = data.asks.map((lvl, idx) => {
      const ratio = askCount > 1 ? idx / (askCount - 1) : 0;
      const x = MID_X + 4 + ratio * HALF_W;
      const y = yForCum(lvl.cumulativeSize);
      return { x, y, level: lvl };
    });

    const bidLine =
      bidPoints.length > 0
        ? `M${bidPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L')}`
        : '';
    const bidArea =
      bidPoints.length > 0
        ? `${bidLine} L${bidPoints[bidPoints.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${bidPoints[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
        : '';

    const askLine =
      askPoints.length > 0
        ? `M${askPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L')}`
        : '';
    const askArea =
      askPoints.length > 0
        ? `${askLine} L${askPoints[askPoints.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${askPoints[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
        : '';

    return {
      W,
      H,
      MID_X,
      PAD_TOP,
      baseY,
      maxCum,
      bidPoints,
      askPoints,
      bidLine,
      bidArea,
      askLine,
      askArea,
    };
  }, [data]);

  const rowCount = useMemo(() => {
    if (!data) return 0;
    return Math.min(maxRows, Math.max(data.bids.length, data.asks.length));
  }, [data, maxRows]);

  return (
    <section className="veld-glass p-4 sm:p-6 space-y-4 min-w-0 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <Layers className="w-4 h-4 text-[#2C734B] dark:text-[#5CC486] shrink-0" />
          <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
            Order Flow &amp; Depth
          </h2>
          {data?.dataLabel && (
            <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.16] bg-white/75 dark:bg-[#132B1F]/75 font-mono text-[10.5px] text-[#4D6B59] dark:text-[#9BC0A8]">
              {data.dataLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="inline-flex items-center rounded-[9px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#D9EAE0]/[0.55] dark:bg-[#132B1F]/[0.80] p-[2px]"
            role="group"
            aria-label="Depth rows"
          >
            {([8, 12] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setMaxRows(n)}
                className={`px-2 py-1 rounded-[7px] text-[11px] font-medium transition-colors cursor-pointer ${
                  maxRows === n
                    ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                    : 'text-[#486253] dark:text-[#9BC0A8] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
                }`}
              >
                {n === 8 ? 'Top 8' : 'All 12'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => fetchDepth(true)}
            disabled={isRefreshing}
            className="veld-btn !h-8 !w-8 !p-0"
            title="Refresh order flow depth"
            aria-label="Refresh order flow depth"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] ${
                isRefreshing ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-7 rounded-lg bg-[#163E26]/08 dark:bg-[#8ED29E]/10" />
          <div className="h-32 rounded-[14px] bg-[#163E26]/08 dark:bg-[#8ED29E]/10" />
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-7 rounded bg-[#163E26]/06 dark:bg-[#8ED29E]/08" />
            ))}
          </div>
        </div>
      ) : error || !data || (data.bids.length === 0 && data.asks.length === 0) ? (
        <div className="veld-well p-6 text-center space-y-2">
          <p className="text-[13px] text-[#5B7465] dark:text-[#8CB89C]">
            {error || `No intraday volume depth available for $${symbol} right now.`}
          </p>
          <button
            type="button"
            onClick={() => fetchDepth(true)}
            className="veld-btn veld-btn-sm"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* 1. Buy vs. Sell Pressure Bar */}
          <div className="space-y-1.5 font-mono tabular-nums">
            <div className="flex items-center justify-between gap-2 text-[11.5px] sm:text-[12px]">
              <span className="font-semibold text-[#1B5736] dark:text-[#5CC486]">
                Buy Pressure {data.buyPressurePct.toFixed(1)}%
                <span className="font-normal text-[#5B7465] dark:text-[#8CB89C] ml-1.5 hidden sm:inline">
                  ({formatCompactSize(data.totalBuyVolume)})
                </span>
              </span>
              <span className="font-semibold text-[#96341E] dark:text-[#E67658]">
                <span className="font-normal text-[#5B7465] dark:text-[#8CB89C] mr-1.5 hidden sm:inline">
                  ({formatCompactSize(data.totalSellVolume)})
                </span>
                Sell Pressure {data.sellPressurePct.toFixed(1)}%
              </span>
            </div>

            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#163E26]/[0.08] dark:bg-[#8ED29E]/[0.12]">
              <div
                className="h-full bg-[#2C734B] dark:bg-[#5CC486] transition-all duration-300"
                style={{ width: `${Math.max(2, Math.min(98, data.buyPressurePct))}%` }}
              />
              <div className="w-[2px] h-full bg-white/80 dark:bg-[#0B1B13]" />
              <div
                className="h-full bg-[#C24B30] dark:bg-[#E67658] flex-1 transition-all duration-300"
              />
            </div>
          </div>

          {/* 2. Cumulative Depth Mountain Chart (Pure SVG) */}
          {mountain && (
            <div className="veld-well p-2.5 sm:p-3 relative">
              <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums text-[#5B7465] dark:text-[#8CB89C] mb-1">
                <span>Max Cum Vol: {formatCompactSize(mountain.maxCum)}</span>
                {hoveredSide ? (
                  <span
                    className={`font-semibold ${
                      hoveredSide.side === 'bid'
                        ? 'text-[#1B5736] dark:text-[#5CC486]'
                        : 'text-[#96341E] dark:text-[#E67658]'
                    }`}
                  >
                    {hoveredSide.side === 'bid' ? 'Buy' : 'Sell'} ${formatPrice(hoveredSide.level.price)} · Cum{' '}
                    {formatCompactSize(hoveredSide.level.cumulativeSize)}
                  </span>
                ) : (
                  <span>Mid ${formatPrice(data.midPrice)}</span>
                )}
              </div>

              <svg
                viewBox={`0 0 ${mountain.W} ${mountain.H}`}
                className="w-full h-[116px] sm:h-[136px] block select-none"
                role="img"
                aria-label={`${symbol} cumulative buy and sell volume depth chart`}
                onMouseLeave={() => setHoveredSide(null)}
              >
                <defs>
                  <linearGradient id={bidGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2C734B" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#2C734B" stopOpacity="0.03" />
                  </linearGradient>
                  <linearGradient id={askGradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C24B30" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#C24B30" stopOpacity="0.03" />
                  </linearGradient>
                </defs>

                {/* Center mid-price divider */}
                <line
                  x1={mountain.MID_X}
                  y1={mountain.PAD_TOP}
                  x2={mountain.MID_X}
                  y2={mountain.baseY}
                  stroke="currentColor"
                  strokeOpacity="0.18"
                  strokeDasharray="3 3"
                />

                {/* Bid mountain */}
                {mountain.bidArea && <path d={mountain.bidArea} fill={`url(#${bidGradId})`} />}
                {mountain.bidLine && (
                  <path
                    d={mountain.bidLine}
                    fill="none"
                    stroke="#2C734B"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                )}

                {/* Ask mountain */}
                {mountain.askArea && <path d={mountain.askArea} fill={`url(#${askGradId})`} />}
                {mountain.askLine && (
                  <path
                    d={mountain.askLine}
                    fill="none"
                    stroke="#C24B30"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                )}

                {/* Interactive hover nodes */}
                {mountain.bidPoints.map((pt) => (
                  <circle
                    key={`b-${pt.level.rank}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredSide?.side === 'bid' && hoveredSide.level.rank === pt.level.rank ? 4.5 : 3}
                    fill="#2C734B"
                    fillOpacity={hoveredSide?.side === 'bid' && hoveredSide.level.rank === pt.level.rank ? 1 : 0.01}
                    className="cursor-pointer"
                    onMouseEnter={() =>
                      setHoveredSide({ side: 'bid', level: pt.level, x: pt.x, y: pt.y })
                    }
                  />
                ))}
                {mountain.askPoints.map((pt) => (
                  <circle
                    key={`a-${pt.level.rank}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredSide?.side === 'ask' && hoveredSide.level.rank === pt.level.rank ? 4.5 : 3}
                    fill="#C24B30"
                    fillOpacity={hoveredSide?.side === 'ask' && hoveredSide.level.rank === pt.level.rank ? 1 : 0.01}
                    className="cursor-pointer"
                    onMouseEnter={() =>
                      setHoveredSide({ side: 'ask', level: pt.level, x: pt.x, y: pt.y })
                    }
                  />
                ))}

                {/* Bottom price labels */}
                <text
                  x="8"
                  y={mountain.H - 6}
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                  fill="currentColor"
                  fillOpacity="0.6"
                >
                  ${formatPrice(data.minPrice)}
                </text>
                <text
                  x={mountain.MID_X}
                  y={mountain.H - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                  fontWeight="600"
                  fill="currentColor"
                  fillOpacity="0.78"
                >
                  ${formatPrice(data.midPrice)}
                </text>
                <text
                  x={mountain.W - 8}
                  y={mountain.H - 6}
                  textAnchor="end"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                  fill="currentColor"
                  fillOpacity="0.6"
                >
                  ${formatPrice(data.maxPrice)}
                </text>
              </svg>
            </div>
          )}

          {/* 3. 2-Sided Bid/Ask Volume Ladder (Zero horizontal overflow at 390px) */}
          <div className="rounded-[14px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] overflow-hidden font-mono tabular-nums text-[12px]">
            {/* Ladder Column Headers */}
            <div className="grid grid-cols-2 divide-x divide-[#163E26]/[0.09] dark:divide-[#8ED29E]/[0.14] bg-[#F0F8F1]/80 dark:bg-[#0E2218]/80 text-[10.5px] font-sans font-medium text-[#5B7465] dark:text-[#8CB89C]">
              <div className="px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="hidden sm:inline w-5">#</span>
                  <span>Buy Size</span>
                </div>
                <span className="text-[#1B5736] dark:text-[#5CC486] font-semibold">Demand</span>
              </div>
              <div className="px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="text-[#96341E] dark:text-[#E67658] font-semibold">Supply</span>
                <div className="flex items-center gap-2.5">
                  <span>Sell Size</span>
                  <span className="hidden sm:inline w-5 text-right">#</span>
                </div>
              </div>
            </div>

            {/* Ladder Rows */}
            <div className="divide-y divide-[#163E26]/[0.06] dark:divide-[#8ED29E]/[0.09]">
              {Array.from({ length: rowCount }).map((_, idx) => {
                const bid = data.bids[idx];
                const ask = data.asks[idx];
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-2 divide-x divide-[#163E26]/[0.08] dark:divide-[#8ED29E]/[0.12]"
                  >
                    {/* Left: Bid / Demand (inward-growing emerald depth bar from right edge) */}
                    <div className="relative px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-1.5 overflow-hidden">
                      {bid && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 right-0 bg-[#2C734B]/[0.14] dark:bg-[#5CC486]/[0.18]"
                          style={{ width: `${Math.min(100, Math.max(2, bid.depthPct))}%` }}
                        />
                      )}
                      {bid ? (
                        <>
                          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                            <span className="hidden sm:inline w-5 text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                              {bid.rank}
                            </span>
                            <span className="text-[#14261B] dark:text-[#EAF6EC] truncate">
                              <span className="sm:hidden">{formatCompactSize(bid.size)}</span>
                              <span className="hidden sm:inline">{formatExactSize(bid.size)}</span>
                            </span>
                          </div>
                          <span className="relative z-10 font-semibold text-[#1B5736] dark:text-[#5CC486] shrink-0">
                            ${formatPrice(bid.price)}
                          </span>
                        </>
                      ) : (
                        <span className="text-[#8BA395]">—</span>
                      )}
                    </div>

                    {/* Right: Ask / Supply (outward-growing terracotta depth bar from left edge) */}
                    <div className="relative px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-1.5 overflow-hidden">
                      {ask && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 bg-[#C24B30]/[0.14] dark:bg-[#E67658]/[0.18]"
                          style={{ width: `${Math.min(100, Math.max(2, ask.depthPct))}%` }}
                        />
                      )}
                      {ask ? (
                        <>
                          <span className="relative z-10 font-semibold text-[#96341E] dark:text-[#E67658] shrink-0">
                            ${formatPrice(ask.price)}
                          </span>
                          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                            <span className="text-[#14261B] dark:text-[#EAF6EC] truncate">
                              <span className="sm:hidden">{formatCompactSize(ask.size)}</span>
                              <span className="hidden sm:inline">{formatExactSize(ask.size)}</span>
                            </span>
                            <span className="hidden sm:inline w-5 text-right text-[10.5px] text-[#647C6D] dark:text-[#8CB89C]">
                              {ask.rank}
                            </span>
                          </div>
                        </>
                      ) : (
                        <span className="text-[#8BA395]">—</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Honest 1-line footnote */}
          <p className="text-[11px] text-[#5B7465] dark:text-[#84A892]">
            Derived from real intraday traded volume (not exchange Level 2 order book).
          </p>
        </>
      )}
    </section>
  );
}
