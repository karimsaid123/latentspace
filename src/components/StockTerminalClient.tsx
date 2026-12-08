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

  // Sync watchlist membership from localStorage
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
    router.push(`/stocks/${encodeURIComponent(cleaned)}`);
  };

  const stock = detail?.stock;
  const pred = stock?.prediction;

  // Filtered per-stock news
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

  // 52-week range position percentage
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

  // Display price (live scrub price overrides static price while scrubbing!)
  const displayPrice = hoverState?.price ?? stock?.currentPrice ?? 0;
  const displayChangeAmt = hoverState?.changeAmount ?? stock?.changeAmount ?? 0;
  const displayChangePct = hoverState?.changePercent ?? stock?.changePercent ?? 0;
  const isDisplayUp = displayChangeAmt >= 0;

  return (
    <div className="min-h-screen bg-[#faf9f6] text-black font-mono flex flex-col">
      <GlobalHeader active="investing" />

      <main className="flex-1 max-w-[1700px] mx-auto w-full px-4 sm:px-8 lg:px-12 py-6 space-y-6">
        {/* Top Breadcrumb + Quick Ticker Jump Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/15">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-black/75 hover:text-black transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>[← ALL TECH MARKETS]</span>
          </Link>

          <form onSubmit={handleQuickJump} className="flex items-center gap-1.5">
            <div className="flex items-center border border-black/40 bg-white px-2.5 py-1 focus-within:border-black">
              <Search className="w-3.5 h-3.5 text-black/50 mr-1.5" />
              <input
                type="text"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Jump to ticker (e.g. ANET, SAP)..."
                className="w-44 sm:w-56 bg-transparent text-xs font-mono text-black placeholder-black/40 focus:outline-none uppercase"
              />
            </div>
            <button
              type="submit"
              className="px-2.5 py-1 border border-black bg-black text-[#faf9f6] text-[10px] font-bold cursor-pointer hover:bg-[#ff8000] hover:border-[#ff8000] hover:text-black transition-colors"
            >
              [GO]
            </button>
          </form>
        </div>

        {/* Loading Skeleton */}
        {isLoading && (
          <div className="space-y-6 animate-pulse">
            <div className="h-24 border-2 border-black/15 bg-white p-5" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 h-[460px] border-2 border-black/15 bg-white" />
              <div className="lg:col-span-4 h-[460px] border-2 border-black/15 bg-white" />
            </div>
            <div className="h-32 border-2 border-black/15 bg-white" />
          </div>
        )}

        {/* Not Found / Error State */}
        {!isLoading && errorKind && (
          <div className="p-8 sm:p-12 border-2 border-black bg-white text-center space-y-4">
            <div className="text-xs font-bold uppercase tracking-widest text-[#d96c00] dark:text-[#ff9933]">
              {errorKind === 'not_found' ? '[TICKER NOT FOUND]' : '[TELEMETRY ERROR]'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-black">
              {errorKind === 'not_found'
                ? `Could not analyze $${normalizedSymbol}`
                : `Unable to load $${normalizedSymbol}`}
            </h1>
            <p className="font-sans text-sm text-black/70 max-w-lg mx-auto">{errorMessage}</p>

            <div className="flex items-center justify-center gap-2 flex-wrap pt-2">
              {errorKind === 'network' && (
                <button
                  type="button"
                  onClick={() => fetchDetail(true)}
                  className="px-4 py-2 border-2 border-black bg-black text-[#faf9f6] text-xs font-bold cursor-pointer"
                >
                  [RETRY ANALYSIS]
                </button>
              )}
              <Link
                href="/"
                className="px-4 py-2 border-2 border-black bg-white text-black text-xs font-bold hover:bg-black hover:text-[#faf9f6] transition-colors"
              >
                [BACK TO TECH SCREENER]
              </Link>
            </div>

            <div className="pt-4 border-t border-black/10">
              <div className="text-[10px] text-black/50 uppercase font-bold mb-2">
                JUMP TO POPULAR TECH LEADERS:
              </div>
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                {POPULAR_TICKERS.map((sym) => (
                  <Link
                    key={sym}
                    href={`/stocks/${sym}`}
                    className="px-2.5 py-1 border border-black/25 bg-[#faf9f6] text-xs font-bold hover:border-black hover:bg-black hover:text-[#faf9f6] transition-colors"
                  >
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
            {/* 1. HERO HEADER & KEY STATISTICS */}
            <section className="border-2 border-black bg-white p-5 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap text-[10px] font-bold uppercase tracking-wider">
                    <span className="px-2 py-0.5 border border-black/25 bg-black/5 text-black">
                      [{stock.category.replace(/_/g, ' ')}]
                    </span>
                    <span
                      className={`px-2 py-0.5 border ${
                        detail.isCurated
                          ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                          : 'border-[#ff8000]/50 bg-[#ff8000]/10 text-[#b85a00] dark:text-[#ff9933]'
                      }`}
                    >
                      {detail.isCurated ? 'CURATED TECH UNIVERSE' : 'ON-DEMAND LIVE ANALYSIS'}
                    </span>
                    {detail.exchange && (
                      <span className="text-black/55">{detail.exchange}</span>
                    )}
                    {detail.marketState && (
                      <span className="text-black/55">· {detail.marketState}</span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-3 flex-wrap">
                    <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-black leading-none">
                      ${stock.symbol}
                    </h1>
                    <span className="text-base sm:text-xl font-bold text-black/75">
                      {stock.companyName}
                    </span>
                  </div>
                  <p className="font-sans text-xs text-black/60">{stock.sectorLabel}</p>
                </div>

                {/* Live Price + Actions */}
                <div className="flex flex-col sm:flex-row lg:flex-col sm:items-center lg:items-end justify-between gap-3">
                  <div className="lg:text-right">
                    <div className="text-3xl sm:text-4xl font-black text-black leading-none">
                      ${displayPrice.toFixed(2)}
                      <span className="text-xs font-bold text-black/45 ml-1.5">
                        {stock.currency}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 inline-flex items-center gap-1 text-xs sm:text-sm font-black ${
                        isDisplayUp
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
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
                      <span className="text-[10px] text-black/50 font-normal ml-1">
                        {hoverState ? `· ${hoverState.dateLabel}` : '· 1D'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleWatchlist}
                      className={`px-3 py-1.5 border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isWatchlisted
                          ? 'border-[#ff8000] bg-[#ff8000]/15 text-black'
                          : 'border-black/35 bg-white text-black hover:border-black'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          isWatchlisted ? 'fill-[#ff8000] text-[#ff8000]' : ''
                        }`}
                      />
                      <span>{isWatchlisted ? 'WATCHLISTED' : 'WATCHLIST'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fetchDetail(true)}
                      disabled={isRefreshing}
                      className="px-3 py-1.5 border border-black bg-white text-xs font-bold hover:bg-black hover:text-[#faf9f6] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                      <span>REFRESH</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Yahoo Finance Key Stats Strip + 52-Week Range Bar */}
              <div className="pt-4 border-t border-black/15 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
                <div>
                  <span className="text-[9px] text-black/55 block uppercase">PREV CLOSE</span>
                  <span className="font-bold text-black">
                    {detail.previousClose ? `$${detail.previousClose.toFixed(2)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] text-black/55 block uppercase">OPEN</span>
                  <span className="font-bold text-black">
                    {detail.openPrice ? `$${detail.openPrice.toFixed(2)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] text-black/55 block uppercase">DAY RANGE</span>
                  <span className="font-bold text-black">
                    {detail.dayLow && detail.dayHigh
                      ? `$${detail.dayLow.toFixed(2)} – $${detail.dayHigh.toFixed(2)}`
                      : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] text-black/55 block uppercase">MARKET CAP</span>
                  <span className="font-bold text-black">{stock.marketCapFormatted}</span>
                </div>
                <div>
                  <span className="text-[9px] text-black/55 block uppercase">VOLUME</span>
                  <span className="font-bold text-black">
                    {stock.volumeFormatted}
                    {detail.avgVolumeFormatted ? (
                      <span className="text-[9px] text-black/50 block font-normal">
                        avg {detail.avgVolumeFormatted}
                      </span>
                    ) : null}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] text-black/55 block uppercase">P/E · BETA</span>
                  <span className="font-bold text-black">
                    {detail.peRatio ? detail.peRatio.toFixed(1) : '—'} ·{' '}
                    {detail.beta ? detail.beta.toFixed(2) : '—'}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-4 lg:col-span-1">
                  <div className="flex items-center justify-between text-[9px] text-black/55 uppercase">
                    <span>52W RANGE</span>
                    <span className="font-bold text-black">{range52wPct.toFixed(0)}%</span>
                  </div>
                  <div className="relative h-2 bg-black/10 my-1">
                    <div
                      className="h-full bg-black/30"
                      style={{ width: `${range52wPct}%` }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 w-2 h-3 bg-[#ff8000] border border-black"
                      style={{ left: `calc(${Math.min(96, Math.max(4, range52wPct))}% - 4px)` }}
                    />
                  </div>
                  <div className="flex justify-between text-[9px] font-bold text-black/70">
                    <span>${stock.low52w?.toFixed(0) ?? '—'}</span>
                    <span>${stock.high52w?.toFixed(0) ?? '—'}</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. MAIN SPLIT LAYOUT: Interactive Chart (8/12) + XGBoost Command Card (4/12) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8">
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

              {/* Right Column: XGBoost Quant Prediction Command Card */}
              <div className="lg:col-span-4 border-2 border-black bg-white p-5 space-y-4">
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
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-black/15">
                        <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                          <Cpu className="w-3.5 h-3.5 text-[#ff8000]" />
                          <span>XGBOOST v3 FORECAST</span>
                        </span>
                        <span className="px-2 py-0.5 border border-black bg-black text-[#faf9f6] text-[10px] font-black">
                          {pred.confidencePercent}% CERTAINTY
                        </span>
                      </div>

                      {/* Primary Direction Banner */}
                      <div
                        className={`p-3.5 border-2 ${
                          dir === 'UP'
                            ? 'border-emerald-600/55 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
                            : dir === 'DOWN'
                              ? 'border-rose-600/55 bg-rose-500/12 text-rose-800 dark:text-rose-300'
                              : 'border-blue-600/45 bg-blue-500/10 text-blue-800 dark:text-blue-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {dir === 'UP' ? (
                              <TrendingUp className="w-6 h-6 shrink-0" />
                            ) : dir === 'DOWN' ? (
                              <TrendingDown className="w-6 h-6 shrink-0" />
                            ) : (
                              <Minus className="w-6 h-6 shrink-0" />
                            )}
                            <div>
                              <div className="text-lg font-black leading-none">
                                {dir === 'UP'
                                  ? `↑ RISE ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`
                                  : dir === 'DOWN'
                                    ? `↓ DROP ${exp30d.toFixed(1)}%`
                                    : `↔ FLAT ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`}
                              </div>
                              <div className="text-[10px] text-black/70 font-bold mt-1">
                                30D EXPECTED · 5D: {exp5d >= 0 ? '+' : ''}
                                {exp5d.toFixed(1)}%
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="text-xl font-black leading-none">
                              {upProb.toFixed(1)}%
                            </div>
                            <div className="text-[9px] text-black/65 font-bold mt-1">
                              UP ODDS
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Calibrated Probability Gauge */}
                      <div>
                        <div className="relative h-3 w-full border border-black/30 bg-black/5 overflow-hidden">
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
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-black"
                            style={{ left: '50%' }}
                          />
                        </div>
                        <div className="flex justify-between text-[9px] text-black/55 font-bold mt-1">
                          <span>0% BEAR</span>
                          <span>50% NEUTRAL</span>
                          <span>100% BULL</span>
                        </div>
                      </div>

                      {/* 30-Day 80% Forecast Channel Bar */}
                      {ch && (
                        <div
                          className="p-3 border border-black/20 bg-black/[0.02] space-y-2"
                          title={TECHNICAL_INDICATOR_GLOSSARY['Forecast Cone (80%)']}
                        >
                          <div className="flex items-center justify-between text-[9px] font-bold uppercase text-black/60">
                            <span>30D 80% TARGET CHANNEL</span>
                            <span className="text-[#d96c00] dark:text-[#ff9933]">
                              BASE ${ch.base.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs font-black">
                            <span className="text-rose-700 dark:text-rose-400">
                              ${ch.low.toFixed(2)}
                            </span>
                            <span className="text-black">${stock.currentPrice.toFixed(2)}</span>
                            <span className="text-emerald-700 dark:text-emerald-400">
                              ${ch.high.toFixed(2)}
                            </span>
                          </div>
                          <div className="relative h-2 bg-black/10">
                            <div
                              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-3.5 bg-[#ff8000] border border-black"
                              style={{ left: `calc(${curPos}% - 5px)` }}
                            />
                          </div>
                          <div className="flex justify-between text-[8px] text-black/50 uppercase">
                            <span>BEAR BOUND</span>
                            <span>CURRENT</span>
                            <span>BULL BOUND</span>
                          </div>
                        </div>
                      )}

                      {/* Compact Quant Sub-Metrics */}
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <div className="p-2 border border-black/15 bg-white">
                          <span className="text-[8px] text-black/55 block">PEER ALPHA (5D)</span>
                          <span className="text-sm font-black text-black">
                            {(pred.peerOutperformProbPct ?? 50).toFixed(1)}%
                          </span>
                        </div>
                        <div className="p-2 border border-black/15 bg-white">
                          <span className="text-[8px] text-black/55 block">HIGH-VOL RISK</span>
                          <span className="text-sm font-black text-black">
                            {(pred.highVolRegimeProbPct ?? 30).toFixed(0)}%
                          </span>
                        </div>
                        <div className="p-2 border border-black/15 bg-white">
                          <span className="text-[8px] text-black/55 block">FORECAST VOL</span>
                          <span className="text-sm font-black text-black">
                            {(pred.forecastVolAnnualized ?? pred.volatilityAnnualized ?? 30).toFixed(0)}%/yr
                          </span>
                        </div>
                        <div className="p-2 border border-black/15 bg-white">
                          <span className="text-[8px] text-black/55 block">RISK REGIME</span>
                          <span className="text-sm font-black text-black">
                            {INVESTING_UI_COPY.riskLabels[pred.riskLevel] || pred.riskLevel}
                          </span>
                        </div>
                      </div>

                      {/* Plain-English Investment Thesis */}
                      <div className="pt-3 border-t border-black/15">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-black/55 mb-1">
                          PLAIN-ENGLISH MODEL THESIS
                        </div>
                        <p className="font-sans text-xs text-black/85 leading-relaxed">
                          {pred.thesis}
                        </p>
                      </div>

                      {/* Compact NFA Banner */}
                      <div className="p-2.5 border border-[#ff8000]/50 bg-[#ff8000]/10 text-[10px] font-sans text-black/80 flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#ff8000] shrink-0 mt-0.5" />
                        <span>{INVESTING_UI_COPY.nfaDisclaimer.short}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </section>

            {/* 3. TECHNICAL & HISTORICAL TREND TELEMETRY BAR (with Glossary Tooltips) */}
            <section className="border-2 border-black bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-black/15 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-black">
                  [TECHNICAL &amp; HISTORICAL TREND TELEMETRY]
                </span>
                <span className="text-[10px] text-black/55">
                  HOVER ANY INDICATOR FOR PLAIN-ENGLISH DEFINITION
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5 text-xs">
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
                        ? 'UPTREND ↑'
                        : pred.smaTrend === 'DOWNWARD_DRIFT'
                          ? 'DOWNTREND ↓'
                          : 'MIXED —',
                    sub: `20: $${pred.sma20?.toFixed(0) ?? '—'} · 50: $${pred.sma50?.toFixed(0) ?? '—'}`,
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                  },
                  {
                    label: 'DIST SMA-50',
                    value:
                      pred.distSma50 !== undefined
                        ? `${pred.distSma50 >= 0 ? '+' : ''}${(pred.distSma50 * 100).toFixed(1)}%`
                        : '—',
                    sub: 'vs 50-day avg',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                  },
                  {
                    label: 'DIST SMA-200',
                    value:
                      pred.distSma200 !== undefined
                        ? `${pred.distSma200 >= 0 ? '+' : ''}${(pred.distSma200 * 100).toFixed(1)}%`
                        : '—',
                    sub: `200D: $${pred.sma200?.toFixed(0) ?? '—'}`,
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                  },
                  {
                    label: 'BOLLINGER %B',
                    value:
                      pred.bbPctB !== undefined ? `${(pred.bbPctB * 100).toFixed(0)}%` : '—',
                    sub: 'Envelope pos',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['Bollinger %B'],
                  },
                  {
                    label: 'MACD HIST',
                    value:
                      pred.macdHistNorm !== undefined
                        ? `${pred.macdHistNorm >= 0 ? '+' : ''}${(pred.macdHistNorm * 100).toFixed(2)}%`
                        : '—',
                    sub: 'Normalized',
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
                    label: '52W POSITION',
                    value: `${range52wPct.toFixed(0)}%`,
                    sub: 'Low→High band',
                    tooltip: TECHNICAL_INDICATOR_GLOSSARY['52W Position'],
                  },
                  {
                    label: 'TREND STRENGTH',
                    value:
                      pred.trendStrength !== undefined
                        ? `${pred.trendStrength >= 0 ? '+' : ''}${(pred.trendStrength * 100).toFixed(0)}`
                        : '—',
                    sub: `63D: ${
                      pred.ret63d !== undefined
                        ? `${pred.ret63d >= 0 ? '+' : ''}${(pred.ret63d * 100).toFixed(1)}%`
                        : '—'
                    }`,
                    tooltip:
                      'Composite multi-horizon score combining 21D/63D returns and SMA-20/50/200 alignment.',
                  },
                  {
                    label: '21D RETURN',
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
                    className="p-2.5 border border-black/15 bg-black/[0.015] hover:border-black transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1 text-[9px] text-black/55 font-bold uppercase">
                      <span>{metric.label}</span>
                      <Info className="w-3 h-3 text-black/35 shrink-0" />
                    </div>
                    <div className="text-sm font-black text-black mt-0.5">{metric.value}</div>
                    <div className="text-[9px] text-black/55 mt-0.5 truncate">{metric.sub}</div>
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
            <section className="border-2 border-black bg-white p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/15">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-black uppercase tracking-wider text-black">
                  <Radio className="w-4 h-4 text-[#ff8000]" />
                  <span>
                    COMPANY NEWS &amp; CATALYSTS FOR ${stock.symbol} ({newsCounts.all})
                  </span>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: 'ALL', label: `ALL (${newsCounts.all})` },
                      { id: 'BULLISH', label: `BULLISH (${newsCounts.bullish})` },
                      { id: 'BEARISH', label: `BEARISH (${newsCounts.bearish})` },
                      { id: 'DIRECT', label: `DIRECT ONLY (${newsCounts.direct})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setNewsFilter(f.id)}
                      className={`px-2.5 py-1 border text-[10px] font-bold tracking-wider cursor-pointer transition-colors ${
                        newsFilter === f.id
                          ? 'border-black bg-black text-[#faf9f6]'
                          : 'border-black/25 bg-white text-black/70 hover:border-black'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredNews.length === 0 ? (
                <div className="p-8 border border-dashed border-black/20 text-center font-sans text-xs text-black/60">
                  {newsCounts.all === 0
                    ? INVESTING_UI_COPY.screenerEmptyStates.noCatalystsMessage
                    : 'No headlines match the selected sentiment/directness filter.'}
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
                        className="p-4 border border-black/20 bg-[#faf9f6]/40 hover:border-black transition-colors space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[9px] font-bold uppercase">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 border ${
                                sentiment === 'BULLISH'
                                  ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                  : sentiment === 'BEARISH'
                                    ? 'border-rose-600/40 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                                    : 'border-black/20 bg-black/5 text-black/70'
                              }`}
                            >
                              {sentiment}
                            </span>
                            <span className="px-1.5 py-0.5 border border-black/20 bg-white text-black">
                              {art.catalystType}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 border ${
                                art.stream === 'MARKET_NEWS'
                                  ? 'border-[#ff8000]/45 bg-[#ff8000]/10 text-[#b85a00] dark:text-[#ff9933]'
                                  : 'border-blue-600/35 bg-blue-500/10 text-blue-800 dark:text-blue-300'
                              }`}
                            >
                              {art.stream === 'MARKET_NEWS' ? 'LIVE MARKET' : 'AI RESEARCH'}
                            </span>
                            {art.matchType && (
                              <span className="px-1.5 py-0.5 border border-black/15 bg-black/5 text-black/65">
                                {art.matchType}
                              </span>
                            )}
                          </div>

                          <span
                            className={`font-black text-[10px] ${
                              pts > 0.05
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : pts < -0.05
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-black/60'
                            }`}
                          >
                            XGB IMPACT: {pts >= 0 ? '+' : ''}
                            {pts.toFixed(1)}% PTS
                          </span>
                        </div>

                        <div className="flex items-start justify-between gap-3">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-sans font-bold text-sm sm:text-base text-black hover:underline leading-snug"
                            >
                              {art.title}
                            </a>
                          ) : (
                            <h3 className="font-sans font-bold text-sm sm:text-base text-black leading-snug">
                              {art.title}
                            </h3>
                          )}
                          {safeUrl && (
                            <ExternalLink className="w-4 h-4 text-black/45 shrink-0 mt-0.5" />
                          )}
                        </div>

                        {art.summarySnippet && art.summarySnippet !== art.title && (
                          <p className="font-sans text-xs text-black/75 leading-relaxed line-clamp-2">
                            {art.summarySnippet}
                          </p>
                        )}

                        <div className="pt-2 border-t border-black/10 flex items-center justify-between gap-2 flex-wrap text-[10px]">
                          <div className="flex items-center gap-2 text-black/65">
                            <span className="font-bold text-black">{art.sourceName}</span>
                            {art.ageLabel && <span>· {art.ageLabel}</span>}
                          </div>

                          {art.sentimentDrivers && art.sentimentDrivers.length > 0 && (
                            <div className="flex items-center gap-1 flex-wrap">
                              {art.sentimentDrivers.slice(0, 4).map((drv, dIdx) => (
                                <span
                                  key={dIdx}
                                  className="px-1.5 py-0.5 border border-black/15 bg-white text-[9px] text-black/80"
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
