'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  RefreshCw,
  Star,
  TrendingUp,
  TrendingDown,
  Minus,
  ExternalLink,
  AlertTriangle,
  Radio,
  Cpu,
  Search,
  Info,
} from 'lucide-react';
import type { StockDetailResponse, NewsCatalyst } from '@/types/market';
import { INVESTING_UI_COPY, TECHNICAL_INDICATOR_GLOSSARY } from '@/lib/investing-copy';
import { triggerWindGust } from '@/lib/meadow-world';
import GlobalHeader from '@/components/GlobalHeader';
import Footer from '@/components/Footer';
import InteractiveStockChart, { ChartHoverState } from '@/components/InteractiveStockChart';
import DecisionTreeVisualizer from '@/components/DecisionTreeVisualizer';

const WATCHLIST_STORAGE_KEY = 'latentspace_stock_watchlist_v1';
const POPULAR_TICKERS = ['NVDA', 'MSFT', 'AAPL', 'GOOGL', 'META', 'AMZN', 'TSM', 'ASML', 'AMD', 'PLTR'];

type NewsFilter = 'ALL' | 'BULLISH' | 'BEARISH' | 'DIRECT';

interface StockTerminalClientProps {
  symbol: string;
}

function getArticleSentiment(art: NewsCatalyst): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  if (art.sentimentLabel) return art.sentimentLabel;
  if (art.sentiment >= 0.15) return 'BULLISH';
  if (art.sentiment <= -0.15) return 'BEARISH';
  return 'NEUTRAL';
}

export default function StockTerminalClient({ symbol }: StockTerminalClientProps) {
  const router = useRouter();
  const normalizedSymbol = (symbol || '').trim().toUpperCase();

  const [detail, setDetail] = useState<StockDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorKind, setErrorKind] = useState<'not_found' | 'network' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const [hoverState, setHoverState] = useState<ChartHoverState | null>(null);
  const [newsFilter, setNewsFilter] = useState<NewsFilter>('ALL');
  const [jumpInput, setJumpInput] = useState('');
  const [isWatchlisted, setIsWatchlisted] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setIsWatchlisted(
            parsed.some((s) => typeof s === 'string' && s.toUpperCase() === normalizedSymbol)
          );
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [normalizedSymbol]);

  const toggleWatchlist = useCallback(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      const list: string[] = Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === 'string').map((s) => s.toUpperCase())
        : [];
      const exists = list.includes(normalizedSymbol);
      const next = exists
        ? list.filter((s) => s !== normalizedSymbol)
        : [normalizedSymbol, ...list];
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
      setIsWatchlisted(!exists);
    } catch {
      setIsWatchlisted((v) => !v);
    }
    triggerWindGust({
      xNorm: 0.82,
      yNorm: 0.9,
      strength: 0.55,
      direction: 0,
      tint: 'sunlit',
    });
  }, [normalizedSymbol]);

  const fetchDetail = useCallback(
    async (forceFresh = false, signal?: AbortSignal) => {
      if (!normalizedSymbol) {
        setErrorKind('not_found');
        setErrorMessage('No ticker symbol provided.');
        setIsLoading(false);
        return;
      }

      if (forceFresh) {
        setIsRefreshing(true);
        triggerWindGust({
          xNorm: 0.15,
          yNorm: 0.92,
          strength: 1.0,
          direction: 1,
          tint: 'alpine',
        });
      } else {
        setIsLoading(true);
      }
      setErrorKind(null);
      setErrorMessage('');

      try {
        const url = `/api/stocks/${encodeURIComponent(normalizedSymbol)}?timeframe=1Y${
          forceFresh ? `&fresh=1&t=${Date.now()}` : ''
        }`;
        const res = await fetch(url, { signal, cache: forceFresh ? 'no-store' : 'default' });
        if (res.status === 404 || res.status === 400) {
          setDetail(null);
          setErrorKind('not_found');
          setErrorMessage(
            `Ticker "${normalizedSymbol}" was not found on supported equity exchanges.`
          );
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: StockDetailResponse = await res.json();
        setDetail(json);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorKind('network');
        setErrorMessage('Could not load live stock analysis right now. Please try again.');
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [normalizedSymbol]
  );

  useEffect(() => {
    const controller = new AbortController();
    setHoverState(null);
    setNewsFilter('ALL');
    fetchDetail(false, controller.signal);
    return () => controller.abort();
  }, [fetchDetail]);

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = jumpInput.trim().toUpperCase().replace(/^\$/, '');
    if (!cleaned) return;
    setJumpInput('');
    triggerWindGust({ xNorm: 0.5, yNorm: 0.92, strength: 0.7, direction: 1, tint: 'emerald' });
    router.push(`/stocks/${encodeURIComponent(cleaned)}`);
  };

  const stock = detail?.stock;
  const pred = stock?.prediction;

  const newsCounts = useMemo(() => {
    const all = stock?.correlatedArticles || [];
    let bullish = 0;
    let bearish = 0;
    let direct = 0;
    for (const a of all) {
      const s = getArticleSentiment(a);
      if (s === 'BULLISH') bullish++;
      if (s === 'BEARISH') bearish++;
      if (a.matchType === 'DIRECT') direct++;
    }
    return { all: all.length, bullish, bearish, direct };
  }, [stock]);

  const filteredNews = useMemo(() => {
    const all = stock?.correlatedArticles || [];
    if (newsFilter === 'BULLISH') return all.filter((a) => getArticleSentiment(a) === 'BULLISH');
    if (newsFilter === 'BEARISH') return all.filter((a) => getArticleSentiment(a) === 'BEARISH');
    if (newsFilter === 'DIRECT') return all.filter((a) => a.matchType === 'DIRECT');
    return all;
  }, [stock, newsFilter]);

  const range52wPct = useMemo(() => {
    if (!stock) return 50;
    if (typeof pred?.pos52w === 'number' && Number.isFinite(pred.pos52w)) {
      const p = pred.pos52w <= 1 && pred.pos52w >= 0 ? pred.pos52w * 100 : pred.pos52w;
      return Math.min(100, Math.max(0, p));
    }
    const lo = stock.low52w;
    const hi = stock.high52w;
    if (lo && hi && hi > lo) {
      return Math.min(100, Math.max(0, ((stock.currentPrice - lo) / (hi - lo)) * 100));
    }
    return 50;
  }, [stock, pred]);

  const displayPrice = hoverState?.price ?? stock?.currentPrice ?? 0;
  const displayChangeAmt = hoverState?.changeAmount ?? stock?.changeAmount ?? 0;
  const displayChangePct = hoverState?.changePercent ?? stock?.changePercent ?? 0;
  const isDisplayUp = displayChangeAmt >= 0;

  return (
    <div className="min-h-screen bg-transparent text-[#14261B] dark:text-[#EAF6EC] flex flex-col">
      <GlobalHeader active="investing" isSyncing={isRefreshing} />

      <main className="flex-1 max-w-[1680px] mx-auto w-full px-4 sm:px-8 lg:px-10 pt-5 pb-24 space-y-6 veld-view-enter">
        {/* Top Breadcrumb + Quick Ticker Jump */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Link href="/" className="veld-btn-ghost self-start">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Tech Markets</span>
          </Link>

          <form onSubmit={handleQuickJump} className="flex items-center gap-2">
            <div className="flex items-center rounded-[11px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.16] bg-white/80 dark:bg-[#11271C]/80 backdrop-blur-md px-3 py-1.5">
              <Search className="w-3.5 h-3.5 text-[#647C6D] dark:text-[#8CB89C] mr-2 shrink-0" />
              <input
                type="text"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Jump to ticker (e.g. ANET, SAP)…"
                className="w-44 sm:w-52 bg-transparent font-mono text-[12.5px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D] dark:placeholder-[#8CB89C]/70 focus:outline-none uppercase"
              />
            </div>
            <button type="submit" className="veld-btn-primary veld-btn-sm">
              Go
            </button>
          </form>
        </div>

        {/* Loading Skeleton */}
        {isLoading && (
          <div className="space-y-6 animate-pulse">
            <div className="veld-glass h-28 p-6" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 veld-instrument h-[460px] opacity-80" />
              <div className="lg:col-span-4 veld-instrument h-[460px] opacity-80" />
            </div>
            <div className="veld-glass h-36" />
          </div>
        )}

        {/* Not Found / Error State */}
        {!isLoading && errorKind && (
          <div className="veld-glass-strong p-8 sm:p-12 text-center space-y-4">
            <span className="veld-eyebrow !text-[#C47A1E] dark:!text-[#E5B24C]">
              {errorKind === 'not_found' ? 'Ticker Not Found' : 'Telemetry Unavailable'}
            </span>
            <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]">
              {errorKind === 'not_found'
                ? `Could not analyze $${normalizedSymbol}`
                : `Unable to load $${normalizedSymbol}`}
            </h1>
            <p className="text-[14px] text-[#4D6B59] dark:text-[#9BC0A8] max-w-lg mx-auto">
              {errorMessage}
            </p>

            <div className="flex items-center justify-center gap-2.5 flex-wrap pt-2">
              {errorKind === 'network' && (
                <button
                  type="button"
                  onClick={() => fetchDetail(true)}
                  className="veld-btn-primary"
                >
                  Retry Analysis
                </button>
              )}
              <Link href="/" className="veld-btn">
                Back to Tech Markets
              </Link>
            </div>

            <div className="pt-5 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
              <span className="veld-eyebrow block mb-2.5">Popular Tech Leaders</span>
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                {POPULAR_TICKERS.map((sym) => (
                  <Link key={sym} href={`/stocks/${sym}`} className="veld-chip font-mono">
                    ${sym}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Loaded Stock Terminal */}
        {!isLoading && detail && stock && pred && (
          <>
            {/* 1. FROSTED HERO HEADER & KEY STATISTICS */}
            <section className="veld-glass-strong veld-cloud-glow p-5 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap text-[11px] font-medium">
                    <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-white/75 dark:bg-[#11271C]/75 text-[#3D5546] dark:text-[#B7D3BF]">
                      {stock.category.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-[7px] border ${
                        detail.isCurated
                          ? 'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                          : 'border-[#C47A1E]/26 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]'
                      }`}
                    >
                      {detail.isCurated ? 'Curated Tech' : 'On-Demand Live'}
                    </span>
                    {detail.exchange && (
                      <span className="font-mono text-[#647C6D] dark:text-[#8CB89C]">
                        {detail.exchange}
                      </span>
                    )}
                    {detail.marketState && (
                      <span className="font-mono text-[#647C6D] dark:text-[#8CB89C]">
                        · {detail.marketState}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-3 flex-wrap">
                    <h1 className="font-mono text-[32px] sm:text-[42px] font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC] leading-none">
                      ${stock.symbol}
                    </h1>
                    <span className="text-[17px] sm:text-[20px] font-medium text-[#3D5546] dark:text-[#B7D3BF]">
                      {stock.companyName}
                    </span>
                  </div>
                  <p className="text-[13px] text-[#647C6D] dark:text-[#8CB89C]">{stock.sectorLabel}</p>
                </div>

                {/* Live Price + Ceramic Actions */}
                <div className="flex flex-col sm:flex-row lg:flex-col sm:items-center lg:items-end justify-between gap-3">
                  <div className="lg:text-right font-mono tabular-nums">
                    <div className="text-[32px] sm:text-[38px] font-semibold tracking-[-0.025em] text-[#14261B] dark:text-[#EAF6EC] leading-none">
                      ${displayPrice.toFixed(2)}
                      <span className="text-[12px] font-medium text-[#647C6D] dark:text-[#8CB89C] ml-1.5">
                        {stock.currency}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 inline-flex items-center gap-1.5 text-[13.5px] font-semibold ${
                        isDisplayUp
                          ? 'text-[#2C734B] dark:text-[#5CC486]'
                          : 'text-[#C24B30] dark:text-[#E67658]'
                      }`}
                    >
                      {isDisplayUp ? (
                        <TrendingUp className="w-4 h-4" />
                      ) : (
                        <TrendingDown className="w-4 h-4" />
                      )}
                      <span>
                        {isDisplayUp ? '+' : ''}
                        {displayChangeAmt.toFixed(2)} ({isDisplayUp ? '+' : ''}
                        {displayChangePct.toFixed(2)}%)
                      </span>
                      <span className="text-[11px] font-sans font-normal text-[#647C6D] dark:text-[#8CB89C]">
                        {hoverState ? `· ${hoverState.dateLabel}` : '· 1D'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleWatchlist}
                      className="veld-btn veld-btn-sm"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          isWatchlisted
                            ? 'fill-[#C47A1E] text-[#C47A1E] dark:fill-[#E5B24C] dark:text-[#E5B24C]'
                            : 'text-[#4D6B59] dark:text-[#8CB89C]'
                        }`}
                      />
                      <span>{isWatchlisted ? 'Watchlisted' : 'Watchlist'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fetchDetail(true)}
                      disabled={isRefreshing}
                      className="veld-btn veld-btn-sm"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] ${
                          isRefreshing ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Hairline Key Stats Strip + 52-Week Range Bar */}
              <div className="pt-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 font-mono text-[12.5px] tabular-nums">
                <div>
                  <span className="veld-eyebrow block">Prev Close</span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {detail.previousClose ? `$${detail.previousClose.toFixed(2)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="veld-eyebrow block">Open</span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {detail.openPrice ? `$${detail.openPrice.toFixed(2)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="veld-eyebrow block">Day Range</span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {detail.dayLow && detail.dayHigh
                      ? `$${detail.dayLow.toFixed(2)} – $${detail.dayHigh.toFixed(2)}`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="veld-eyebrow block">Market Cap</span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {stock.marketCapFormatted}
                  </span>
                </div>
                <div>
                  <span className="veld-eyebrow block">Volume</span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {stock.volumeFormatted}
                    {detail.avgVolumeFormatted ? (
                      <span className="text-[10.5px] text-[#647C6D] dark:text-[#8CB89C] block font-normal">
                        avg {detail.avgVolumeFormatted}
                      </span>
                    ) : null}
                  </span>
                </div>
                <div>
                  <span className="veld-eyebrow block">P/E · Beta</span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {detail.peRatio ? detail.peRatio.toFixed(1) : '—'} ·{' '}
                    {detail.beta ? detail.beta.toFixed(2) : '—'}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-4 lg:col-span-1">
                  <div className="flex items-center justify-between">
                    <span className="veld-eyebrow">52W Range</span>
                    <span className="text-[11px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                      {range52wPct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="relative h-2 rounded-full bg-[#163E26]/[0.10] dark:bg-[#8ED29E]/[0.14] my-1.5">
                    <div
                      className="h-full rounded-full bg-[#2F6140]/50 dark:bg-[#5CC486]/45"
                      style={{ width: `${range52wPct}%` }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 w-2.5 h-3.5 rounded-sm bg-[#C47A1E] dark:bg-[#E5B24C] border border-white dark:border-[#0B1B13]"
                      style={{ left: `calc(${Math.min(95, Math.max(5, range52wPct))}% - 5px)` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-[#647C6D] dark:text-[#8CB89C]">
                    <span>${stock.low52w?.toFixed(0) ?? '—'}</span>
                    <span>${stock.high52w?.toFixed(0) ?? '—'}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. MAIN SPLIT LAYOUT: Deep Velvet Pine Chart (8/12) + Deep Velvet Pine XGBoost Card (4/12) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:items-stretch">
              <div className="lg:col-span-8 flex flex-col">
                <InteractiveStockChart
                  symbol={stock.symbol}
                  initialCandles={detail.candles}
                  initialTimeframe={detail.timeframe || '1Y'}
                  currentPrice={stock.currentPrice}
                  previousClose={detail.previousClose}
                  currency={stock.currency}
                  forecastCone={detail.forecastCone || pred.forecastCone || []}
                  correlatedArticles={stock.correlatedArticles}
                  onHoverPriceChange={setHoverState}
                />
              </div>

              {/* Right Column: Deep Velvet Pine XGBoost v3 Forecast Card */}
              <div className="lg:col-span-4 veld-instrument p-5 space-y-4 h-full flex flex-col justify-between">
                {(() => {
                  const upProb = pred.upProbabilityPct ?? 50;
                  const exp30d = pred.expectedReturn30dPct ?? 0;
                  const exp5d = pred.expectedReturn5dPct ?? 0;
                  const dir =
                    pred.predictedDirection ??
                    (exp30d >= 0.3 || upProb >= 52.5
                      ? 'UP'
                      : exp30d <= -0.3 || upProb <= 47.5
                        ? 'DOWN'
                        : 'FLAT');
                  const ch = pred.expected30dChannel;
                  const chSpan = ch ? Math.max(0.01, ch.high - ch.low) : 1;
                  const curPos = ch
                    ? Math.min(95, Math.max(5, ((stock.currentPrice - ch.low) / chSpan) * 100))
                    : 50;

                  return (
                    <>
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#8ED29E]/[0.14]">
                        <span className="veld-eyebrow !text-[#9BC0A8] flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-[#5CC486]" />
                          <span>XGBoost v3 Forecast</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-[7px] bg-[#1D462F] border border-[#8ED29E]/25 font-mono text-[10.5px] font-semibold tabular-nums text-[#CBEAD3]">
                          {pred.confidencePercent}% certainty
                        </span>
                      </div>

                      {/* Primary Direction Banner */}
                      <div
                        className={`p-3.5 rounded-[14px] border ${
                          dir === 'UP'
                            ? 'border-[#5CC486]/35 bg-[#1B422A]/75 text-[#7CE0A1]'
                            : dir === 'DOWN'
                              ? 'border-[#E67658]/35 bg-[#3B1E17]/75 text-[#F4A58E]'
                              : 'border-[#58B4D4]/35 bg-[#163442]/75 text-[#9DD7EC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {dir === 'UP' ? (
                              <TrendingUp className="w-5 h-5 shrink-0" />
                            ) : dir === 'DOWN' ? (
                              <TrendingDown className="w-5 h-5 shrink-0" />
                            ) : (
                              <Minus className="w-5 h-5 shrink-0" />
                            )}
                            <div>
                              <div className="font-mono text-[18px] font-semibold tabular-nums leading-none">
                                {dir === 'UP'
                                  ? `↑ Rise ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`
                                  : dir === 'DOWN'
                                    ? `↓ Drop ${exp30d.toFixed(1)}%`
                                    : `↔ Flat ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`}
                              </div>
                              <div className="font-mono text-[11px] tabular-nums text-[#CBEAD3]/80 mt-1">
                                30D est · 5D {exp5d >= 0 ? '+' : ''}
                                {exp5d.toFixed(1)}%
                              </div>
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums">
                            <div className="text-[20px] font-semibold leading-none">
                              {upProb.toFixed(1)}%
                            </div>
                            <div className="text-[10px] text-[#CBEAD3]/75 mt-1">up odds</div>
                          </div>
                        </div>
                      </div>

                      {/* Calibrated Probability Gauge */}
                      <div>
                        <div className="relative h-2.5 w-full rounded-full bg-[#08150E]/90 border border-[#8ED29E]/[0.16] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              dir === 'UP'
                                ? 'bg-[#5CC486]'
                                : dir === 'DOWN'
                                  ? 'bg-[#E67658]'
                                  : 'bg-[#58B4D4]'
                            }`}
                            style={{ width: `${Math.min(98, Math.max(2, upProb))}%` }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-[#EAF6EC]/60"
                            style={{ left: '50%' }}
                          />
                        </div>
                        <div className="flex justify-between font-mono text-[9.5px] text-[#8CB89C] mt-1">
                          <span>0% Bear</span>
                          <span>50% Neutral</span>
                          <span>100% Bull</span>
                        </div>
                      </div>

                      {/* 30-Day 80% Forecast Channel Bar */}
                      {ch && (
                        <div
                          className="p-3.5 rounded-[14px] border border-[#8ED29E]/[0.14] bg-[#0B1B13]/65 space-y-2"
                          title={TECHNICAL_INDICATOR_GLOSSARY['Forecast Cone (80%)']}
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className="text-[#8CB89C] uppercase">30D 80% Channel</span>
                            <span className="text-[#E5B24C] font-semibold tabular-nums">
                              Base ${ch.base.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex justify-between font-mono text-[13px] font-semibold tabular-nums">
                            <span className="text-[#E67658]">${ch.low.toFixed(2)}</span>
                            <span className="text-[#EAF6EC]">${stock.currentPrice.toFixed(2)}</span>
                            <span className="text-[#5CC486]">${ch.high.toFixed(2)}</span>
                          </div>
                          <div className="relative h-2 rounded-full bg-[#1C3B2B]">
                            <div
                              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-3.5 rounded-sm bg-[#E5B24C] border border-[#0B1B13]"
                              style={{ left: `calc(${curPos}% - 5px)` }}
                            />
                          </div>
                          <div className="flex justify-between font-mono text-[9px] text-[#8CB89C] uppercase">
                            <span>Bear</span>
                            <span>Current</span>
                            <span>Bull</span>
                          </div>
                        </div>
                      )}

                      {/* Compact Quant Sub-Metrics */}
                      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                        <div className="p-2.5 rounded-[11px] border border-[#8ED29E]/[0.12] bg-[#0B1B13]/60">
                          <span className="text-[9.5px] text-[#8CB89C] uppercase block">Peer Alpha (5D)</span>
                          <span className="text-[15px] font-semibold text-[#EAF6EC]">
                            {(pred.peerOutperformProbPct ?? 50).toFixed(1)}%
                          </span>
                        </div>
                        <div className="p-2.5 rounded-[11px] border border-[#8ED29E]/[0.12] bg-[#0B1B13]/60">
                          <span className="text-[9.5px] text-[#8CB89C] uppercase block">High-Vol Risk</span>
                          <span className="text-[15px] font-semibold text-[#EAF6EC]">
                            {(pred.highVolRegimeProbPct ?? 30).toFixed(0)}%
                          </span>
                        </div>
                        <div className="p-2.5 rounded-[11px] border border-[#8ED29E]/[0.12] bg-[#0B1B13]/60">
                          <span className="text-[9.5px] text-[#8CB89C] uppercase block">Forecast Vol</span>
                          <span className="text-[15px] font-semibold text-[#EAF6EC]">
                            {(pred.forecastVolAnnualized ?? pred.volatilityAnnualized ?? 30).toFixed(0)}%/yr
                          </span>
                        </div>
                        <div className="p-2.5 rounded-[11px] border border-[#8ED29E]/[0.12] bg-[#0B1B13]/60">
                          <span className="text-[9.5px] text-[#8CB89C] uppercase block">Risk Regime</span>
                          <span className="font-sans text-[13.5px] font-semibold text-[#EAF6EC]">
                            {INVESTING_UI_COPY.riskLabels[pred.riskLevel] || pred.riskLevel}
                          </span>
                        </div>
                      </div>

                      {/* Plain-English Investment Thesis */}
                      <div className="pt-3 border-t border-[#8ED29E]/[0.14]">
                        <span className="veld-eyebrow !text-[#8CB89C] block mb-1.5">Model Thesis</span>
                        <p className="text-[12.5px] text-[#D2E8D8] leading-relaxed">
                          {pred.thesis}
                        </p>
                      </div>

                      {/* Subtle Warm-Amber NFA Note */}
                      <div className="p-2.5 rounded-[11px] border border-[#E5B24C]/28 bg-[#E5B24C]/10 text-[11px] text-[#F0DFB6] flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#E5B24C] shrink-0 mt-0.5" />
                        <span>{INVESTING_UI_COPY.nfaDisclaimer.short}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </section>

            {/* 3. TECHNICAL & HISTORICAL TREND TELEMETRY */}
            <section className="veld-glass p-5">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3.5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] flex-wrap">
                <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                  Technical &amp; Trend Telemetry
                </h2>
                <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                  Hover any indicator for plain-English definition
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
                {[
                  {
                    label: 'RSI-14',
                    value: pred.rsi14 !== undefined ? pred.rsi14.toFixed(1) : '—',
                    sub:
                      (pred.rsi14 ?? 50) > 70
                        ? 'Overbought'
                        : (pred.rsi14 ?? 50) < 30
                          ? 'Oversold'
                          : 'Balanced',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['RSI-14'],
                  },
                  {
                    label: 'RSI-5',
                    value: pred.rsi5 !== undefined ? pred.rsi5.toFixed(1) : '—',
                    sub: 'Fast momentum',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['RSI-5'],
                  },
                  {
                    label: 'SMA 20/50/200',
                    value:
                      pred.smaTrend === 'UPWARD_EXPANSION'
                        ? 'Uptrend ↑'
                        : pred.smaTrend === 'DOWNWARD_DRIFT'
                          ? 'Downtrend ↓'
                          : 'Mixed',
                    sub: `20: $${pred.sma20?.toFixed(0) ?? '—'} · 50: $${pred.sma50?.toFixed(0) ?? '—'}`,
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                  },
                  {
                    label: 'Dist SMA-50',
                    value:
                      pred.distSma50 !== undefined
                        ? `${pred.distSma50 >= 0 ? '+' : ''}${pred.distSma50.toFixed(1)}%`
                        : '—',
                    sub: 'vs 50-day avg',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                  },
                  {
                    label: 'Dist SMA-200',
                    value:
                      pred.distSma200 !== undefined
                        ? `${pred.distSma200 >= 0 ? '+' : ''}${pred.distSma200.toFixed(1)}%`
                        : '—',
                    sub: `200D: $${pred.sma200?.toFixed(0) ?? '—'}`,
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                  },
                  {
                    label: 'Bollinger %B',
                    value:
                      pred.bbPctB !== undefined ? `${(pred.bbPctB * 100).toFixed(0)}%` : '—',
                    sub: 'Envelope pos',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['Bollinger %B'],
                  },
                  {
                    label: 'MACD Hist',
                    value:
                      pred.macdHistNorm !== undefined
                        ? `${pred.macdHistNorm >= 0 ? '+' : ''}${pred.macdHistNorm.toFixed(2)}σ`
                        : '—',
                    sub: 'Vol-normalized',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['MACD'],
                  },
                  {
                    label: 'ATR-14 %',
                    value: pred.atr14Pct !== undefined ? `${pred.atr14Pct.toFixed(2)}%` : '—',
                    sub: 'Avg daily swing',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['ATR-14'],
                  },
                  {
                    label: 'RVOL-20',
                    value: pred.rvol20 !== undefined ? `${pred.rvol20.toFixed(2)}x` : '—',
                    sub: 'vs 20D volume',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['RVOL-20'],
                  },
                  {
                    label: '52W Position',
                    value: `${range52wPct.toFixed(0)}%`,
                    sub: 'Low→High band',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['52W Position'],
                  },
                  {
                    label: 'Trend Strength',
                    value:
                      pred.trendStrength !== undefined
                        ? `${pred.trendStrength >= 0 ? '+' : ''}${(pred.trendStrength * 100).toFixed(0)}`
                        : '—',
                    sub: `63D: ${
                      pred.ret63d !== undefined
                        ? `${pred.ret63d >= 0 ? '+' : ''}${pred.ret63d.toFixed(1)}%`
                        : '—'
                    }`,
                    tooltip:
                      'Composite multi-horizon score combining 21D/63D returns and SMA-20/50/200 alignment.',
                  },
                  {
                    label: '21D Return',
                    value:
                      pred.return21dPct !== undefined
                        ? `${pred.return21dPct >= 0 ? '+' : ''}${pred.return21dPct.toFixed(1)}%`
                        : '—',
                    sub: `5D: ${
                      pred.return5dPct !== undefined
                        ? `${pred.return5dPct >= 0 ? '+' : ''}${pred.return5dPct.toFixed(1)}%`
                        : '—'
                    }`,
                    tooltip: 'Trailing 21-trading-day (1-month) and 5-trading-day (1-week) price change.',
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    title={metric.tooltip}
                    className="veld-well p-3 transition-colors hover:border-[#2F6140]/28 dark:hover:border-[#8ED29E]/28"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="veld-eyebrow">{metric.label}</span>
                      <Info className="w-3 h-3 text-[#647C6D]/70 dark:text-[#8CB89C]/70 shrink-0" />
                    </div>
                    <div className="font-mono text-[15px] font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC] mt-1">
                      {metric.value}
                    </div>
                    <div className="font-mono text-[10.5px] tabular-nums text-[#647C6D] dark:text-[#8CB89C] mt-0.5 truncate">
                      {metric.sub}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. FULL GLASS-BOX XGBOOST DECISION TREE */}
            <section>
              <DecisionTreeVisualizer
                key={stock.symbol}
                stock={stock}
                modelValidation={detail.modelValidation}
              />
            </section>

            {/* 5. PER-STOCK ACCURATE NEWS & CATALYSTS FEED */}
            <section className="veld-glass p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C]" />
                  <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                    News &amp; Catalysts for ${stock.symbol}
                  </h2>
                  <span className="font-mono text-[11.5px] tabular-nums text-[#647C6D] dark:text-[#8CB89C]">
                    ({newsCounts.all})
                  </span>
                </div>

                {/* Soft Botanical Filter Chips */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: 'ALL', label: `All (${newsCounts.all})` },
                      { id: 'BULLISH', label: `Bullish (${newsCounts.bullish})` },
                      { id: 'BEARISH', label: `Bearish (${newsCounts.bearish})` },
                      { id: 'DIRECT', label: `Direct (${newsCounts.direct})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setNewsFilter(f.id)}
                      className={
                        newsFilter === f.id
                          ? 'veld-chip veld-chip-active !py-1 !text-[11.5px]'
                          : 'veld-chip !py-1 !text-[11.5px]'
                      }
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredNews.length === 0 ? (
                <div className="veld-well p-8 text-center text-[13px] text-[#647C6D] dark:text-[#8CB89C]">
                  {newsCounts.all === 0
                    ? INVESTING_UI_COPY.screenerEmptyStates.noCatalystsMessage
                    : 'No headlines match the selected sentiment or directness filter.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredNews.map((art, idx) => {
                    const safeUrl =
                      art.url && /^https?:\/\//i.test(art.url) ? art.url : undefined;
                    const sentiment = getArticleSentiment(art);
                    const pts = art.modelImpactPctPts ?? 0;

                    return (
                      <article
                        key={`${art.articleId}-${idx}`}
                        className="veld-well p-4 hover:border-[#2F6140]/28 dark:hover:border-[#8ED29E]/28 transition-colors space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[10.5px] font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-[7px] border font-semibold ${
                                sentiment === 'BULLISH'
                                  ? 'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                                  : sentiment === 'BEARISH'
                                    ? 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
                                    : 'border-[#163E26]/[0.12] bg-white/75 text-[#4D6B59] dark:border-[#8ED29E]/[0.16] dark:bg-[#132B1F]/70 dark:text-[#9BC0A8]'
                              }`}
                            >
                              {sentiment === 'BULLISH'
                                ? 'Bullish'
                                : sentiment === 'BEARISH'
                                  ? 'Bearish'
                                  : 'Neutral'}
                            </span>
                            <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-white/80 dark:bg-[#132B1F]/75 text-[#14261B] dark:text-[#EAF6EC]">
                              {art.catalystType}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-[7px] border ${
                                art.stream === 'MARKET_NEWS'
                                  ? 'border-[#C47A1E]/24 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]'
                                  : 'border-[#297B9F]/22 bg-[#E2F4FA]/85 text-[#1D5A76] dark:border-[#58B4D4]/30 dark:bg-[#163442]/75 dark:text-[#8CD2EC]'
                              }`}
                            >
                              {art.stream === 'MARKET_NEWS' ? 'Live Market' : 'AI Research'}
                            </span>
                            {art.matchType && (
                              <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] text-[#647C6D] dark:text-[#8CB89C]">
                                {art.matchType}
                              </span>
                            )}
                          </div>

                          <span
                            className={`font-mono font-semibold tabular-nums text-[11px] ${
                              pts > 0.05
                                ? 'text-[#2C734B] dark:text-[#5CC486]'
                                : pts < -0.05
                                  ? 'text-[#C24B30] dark:text-[#E67658]'
                                  : 'text-[#647C6D] dark:text-[#8CB89C]'
                            }`}
                          >
                            Model {pts >= 0 ? '+' : ''}
                            {pts.toFixed(1)}% pts
                          </span>
                        </div>

                        <div className="flex items-start justify-between gap-3">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[14.5px] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2F6140] dark:hover:text-[#7CE0A1] leading-snug transition-colors"
                            >
                              {art.title}
                            </a>
                          ) : (
                            <h3 className="font-semibold text-[14.5px] text-[#14261B] dark:text-[#EAF6EC] leading-snug">
                              {art.title}
                            </h3>
                          )}
                          {safeUrl && (
                            <ExternalLink className="w-4 h-4 text-[#647C6D] dark:text-[#8CB89C] shrink-0 mt-0.5" />
                          )}
                        </div>

                        {art.summarySnippet && art.summarySnippet !== art.title && (
                          <p className="text-[13px] text-[#4D6B59] dark:text-[#A4C2AF] leading-relaxed line-clamp-2">
                            {art.summarySnippet}
                          </p>
                        )}

                        <div className="pt-2 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between gap-2 flex-wrap text-[11.5px]">
                          <div className="flex items-center gap-2 text-[#647C6D] dark:text-[#8CB89C]">
                            <span className="font-medium text-[#14261B] dark:text-[#EAF6EC]">
                              {art.sourceName}
                            </span>
                            {art.ageLabel && <span>· {art.ageLabel}</span>}
                          </div>

                          {art.sentimentDrivers && art.sentimentDrivers.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {art.sentimentDrivers.slice(0, 4).map((drv, dIdx) => (
                                <span
                                  key={dIdx}
                                  className="px-2 py-0.5 rounded-[6px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-white/75 dark:bg-[#132B1F]/75 font-mono text-[10px] text-[#3D5546] dark:text-[#CBEAD3]"
                                >
                                  {drv}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
