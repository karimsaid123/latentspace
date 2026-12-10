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
  Search,
  Info,
  ChevronDown,
  Shield,
  Sparkles,
} from 'lucide-react';
import type { StockDetailResponse, NewsCatalyst } from '@/types/market';
import { TECHNICAL_INDICATOR_GLOSSARY } from '@/lib/investing-copy';
import { triggerWindGust } from '@/lib/meadow-world';
import GlobalHeader from '@/components/GlobalHeader';
import NFADisclaimerBanner from '@/components/NFADisclaimerBanner';
import Footer from '@/components/Footer';
import InteractiveStockChart, { ChartHoverState } from '@/components/InteractiveStockChart';
import OrderFlowDepthCard from '@/components/OrderFlowDepthCard';
import DecisionTreeVisualizer from '@/components/DecisionTreeVisualizer';

const WATCHLIST_STORAGE_KEY = 'latentspace_stock_watchlist_v1';
const POPULAR_TICKERS = ['NVDA', 'MSFT', 'AAPL', 'GOOGL', 'META', 'AMZN', 'TSM', 'ASML', 'AMD', 'PLTR'];

type NewsFilter = 'ALL' | 'POSITIVE' | 'NEGATIVE';

interface StockTerminalClientProps {
  symbol: string;
}

function getArticleTone(art: NewsCatalyst): 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' {
  if (art.sentimentLabel === 'BULLISH' || art.sentiment >= 0.15) return 'POSITIVE';
  if (art.sentimentLabel === 'BEARISH' || art.sentiment <= -0.15) return 'NEGATIVE';
  return 'NEUTRAL';
}

function formatRiskBadge(riskLevel: string): {
  label: 'Low Risk' | 'Moderate Risk' | 'High Risk';
  classes: string;
} {
  const upper = (riskLevel || '').toUpperCase();
  if (upper.includes('LOW')) {
    return {
      label: 'Low Risk',
      classes:
        'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/35 dark:bg-[#1B422A]/80 dark:text-[#7CE0A1]',
    };
  }
  if (upper.includes('HIGH') || upper.includes('ELEVATED')) {
    return {
      label: 'High Risk',
      classes:
        'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/35 dark:bg-[#3B1E17]/80 dark:text-[#F4A58E]',
    };
  }
  return {
    label: 'Moderate Risk',
    classes:
      'border-[#C47A1E]/25 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/35 dark:bg-[#362812]/80 dark:text-[#F7DF9F]',
  };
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
  const [showAdvanced, setShowAdvanced] = useState(false);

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
      strength: 0.5,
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
          strength: 0.9,
          direction: 1,
          tint: 'alpine',
        });
      } else {
        setIsLoading(true);
      }
      setErrorKind(null);
      setErrorMessage('');

      try {
        const baseUrl = `/api/stocks/${encodeURIComponent(normalizedSymbol)}?timeframe=1Y`;
        const firstUrl = forceFresh ? `${baseUrl}&fresh=1&t=${Date.now()}` : baseUrl;
        let res = await fetch(firstUrl, { signal, cache: forceFresh ? 'no-store' : 'default' });
        if (res.status >= 500 && !signal?.aborted) {
          await new Promise((r) => setTimeout(r, 600));
          if (!signal?.aborted) {
            res = await fetch(baseUrl, { signal, cache: 'default' });
          }
        }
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
        setErrorMessage('Could not load live stock data right now. Please try again.');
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
    setShowAdvanced(false);
    fetchDetail(false, controller.signal);
    return () => controller.abort();
  }, [fetchDetail]);

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = jumpInput.trim().toUpperCase().replace(/^\$/, '');
    if (!cleaned) return;
    setJumpInput('');
    triggerWindGust({ xNorm: 0.5, yNorm: 0.92, strength: 0.65, direction: 1, tint: 'emerald' });
    router.push(`/stocks/${encodeURIComponent(cleaned)}`);
  };

  const stock = detail?.stock;
  const pred = stock?.prediction;

  const newsCounts = useMemo(() => {
    const all = stock?.correlatedArticles || [];
    let positive = 0;
    let negative = 0;
    for (const a of all) {
      const t = getArticleTone(a);
      if (t === 'POSITIVE') positive++;
      if (t === 'NEGATIVE') negative++;
    }
    return { all: all.length, positive, negative };
  }, [stock]);

  const filteredNews = useMemo(() => {
    const all = stock?.correlatedArticles || [];
    if (newsFilter === 'POSITIVE') return all.filter((a) => getArticleTone(a) === 'POSITIVE');
    if (newsFilter === 'NEGATIVE') return all.filter((a) => getArticleTone(a) === 'NEGATIVE');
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

      <main className="flex-1 max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-28 md:pb-24 space-y-5 sm:space-y-6 veld-view-enter">
        {/* Top Row: Back Link + Quick Ticker Jump */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <Link href="/" className="veld-btn-ghost self-start">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Tech Markets</span>
          </Link>

          <form onSubmit={handleQuickJump} className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center flex-1 sm:flex-initial rounded-[11px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.16] bg-white/80 dark:bg-[#11271C]/80 backdrop-blur-md px-3 h-10 sm:h-9">
              <Search className="w-3.5 h-3.5 text-[#647C6D] dark:text-[#8CB89C] mr-2 shrink-0" />
              <input
                type="text"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Jump to ticker (NVDA, SAP)…"
                className="w-full sm:w-48 bg-transparent font-mono text-base sm:text-[12.5px] text-[#14261B] dark:text-[#EAF6EC] placeholder-[#647C6D] dark:placeholder-[#8CB89C]/70 focus:outline-none uppercase"
              />
            </div>
            <button type="submit" className="veld-btn-primary !h-10 sm:!h-9 !px-3.5 shrink-0">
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
            <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-[-0.028em] text-[#14261B] dark:text-[#EAF6EC]">
              {errorKind === 'not_found'
                ? `Could not find $${normalizedSymbol}`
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
                  Retry
                </button>
              )}
              <Link href="/" className="veld-btn">
                Back to Tech Markets
              </Link>
            </div>

            <div className="pt-5 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
              <p className="text-[12px] text-[#5B7465] dark:text-[#8CB89C] mb-2.5">Popular stocks</p>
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
            {/* 1. CLEAN HERO CARD */}
            <section className="veld-glass-strong p-4 sm:p-6 space-y-4 sm:space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-baseline gap-2.5 sm:gap-3 flex-wrap">
                    <h1 className="font-mono text-[28px] sm:text-[38px] font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC] leading-none">
                      ${stock.symbol}
                    </h1>
                    <span className="text-[16px] sm:text-[20px] font-medium text-[#3D5546] dark:text-[#B7D3BF] truncate">
                      {stock.companyName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[12.5px] text-[#5B7465] dark:text-[#8CB89C] flex-wrap">
                    <span>{stock.sectorLabel}</span>
                    {detail.exchange && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{detail.exchange}</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Live Price + Actions (full-width 2-button row on mobile) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-3.5 sm:gap-4">
                  <div className="lg:text-right font-mono tabular-nums">
                    <div className="text-[30px] sm:text-[36px] font-semibold tracking-[-0.025em] text-[#14261B] dark:text-[#EAF6EC] leading-none">
                      ${displayPrice.toFixed(2)}
                      <span className="text-[12px] font-medium text-[#647C6D] dark:text-[#8CB89C] ml-1.5">
                        {stock.currency}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 inline-flex items-center gap-1.5 text-[13.5px] font-semibold flex-wrap ${
                        isDisplayUp
                          ? 'text-[#2C734B] dark:text-[#5CC486]'
                          : 'text-[#C24B30] dark:text-[#E67658]'
                      }`}
                    >
                      {isDisplayUp ? (
                        <TrendingUp className="w-4 h-4 shrink-0" />
                      ) : (
                        <TrendingDown className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {isDisplayUp ? '+' : ''}
                        {displayChangeAmt.toFixed(2)} ({isDisplayUp ? '+' : ''}
                        {displayChangePct.toFixed(2)}%)
                      </span>
                      <span className="text-[11.5px] font-sans font-normal text-[#647C6D] dark:text-[#8CB89C]">
                        {hoverState ? `· ${hoverState.dateLabel}` : '· Today'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleWatchlist}
                      className="veld-btn !h-10 sm:!h-8 sm:!px-3 text-[13px] sm:text-[12.5px]"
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
                      className="veld-btn !h-10 sm:!h-8 sm:!px-2.5 text-[13px] sm:text-[12.5px]"
                      title="Refresh stock data"
                      aria-label="Refresh stock data"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] ${
                          isRefreshing ? 'animate-spin' : ''
                        }`}
                      />
                      <span className="sm:hidden">Refresh</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Clean 2x2 Mobile / 4-Col Desktop Key Stats Strip */}
              <div className="pt-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4 font-mono text-[13px] tabular-nums">
                <div>
                  <span className="font-sans text-[11.5px] text-[#5B7465] dark:text-[#8CB89C] block mb-0.5">
                    Open
                  </span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {detail.openPrice ? `$${detail.openPrice.toFixed(2)}` : `$${stock.currentPrice.toFixed(2)}`}
                  </span>
                </div>

                <div>
                  <span className="font-sans text-[11.5px] text-[#5B7465] dark:text-[#8CB89C] block mb-0.5">
                    Day Range
                  </span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {detail.dayLow && detail.dayHigh
                      ? `$${detail.dayLow.toFixed(2)} – $${detail.dayHigh.toFixed(2)}`
                      : `$${stock.currentPrice.toFixed(2)}`}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between font-sans text-[11.5px] text-[#5B7465] dark:text-[#8CB89C] mb-1">
                    <span>52W Range</span>
                    <span className="font-mono text-[11px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                      ${stock.low52w?.toFixed(0) ?? '—'} – ${stock.high52w?.toFixed(0) ?? '—'}
                    </span>
                  </div>
                  <div className="relative h-2 rounded-full bg-[#163E26]/[0.10] dark:bg-[#8ED29E]/[0.14]">
                    <div
                      className="h-full rounded-full bg-[#2F6140]/50 dark:bg-[#5CC486]/45"
                      style={{ width: `${range52wPct}%` }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 w-2.5 h-3.5 rounded-sm bg-[#C47A1E] dark:bg-[#E5B24C] border border-white dark:border-[#0B1B13]"
                      style={{ left: `calc(${Math.min(95, Math.max(5, range52wPct))}% - 5px)` }}
                    />
                  </div>
                </div>

                <div>
                  <span className="font-sans text-[11.5px] text-[#5B7465] dark:text-[#8CB89C] block mb-0.5">
                    Market Cap
                  </span>
                  <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {stock.marketCapFormatted}
                  </span>
                </div>
              </div>
            </section>

            {/* 2. MAIN SPLIT: Interactive Chart (8/12) + Simplified AI Outlook Card (4/12) */}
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

              {/* Right Column: Simplified Deep Velvet Pine AI Outlook Card */}
              <div className="lg:col-span-4 veld-instrument p-5 sm:p-6 flex flex-col justify-between gap-5 h-full">
                {(() => {
                  const upProb = pred.upProbabilityPct ?? 50;
                  const exp30d = pred.expectedReturn30dPct ?? 0;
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
                  const riskBadge = formatRiskBadge(pred.riskLevel);
                  const verdictLabel =
                    dir === 'UP' ? 'Likely Up' : dir === 'DOWN' ? 'Likely Down' : 'Neutral';

                  return (
                    <>
                      <div className="space-y-4">
                        {/* Header + Conviction & Risk Pills */}
                        <div className="flex items-center justify-between gap-2 flex-wrap pb-3 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
                          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#14261B] dark:text-[#EAF6EC]">
                            AI Outlook
                          </h2>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {pred.convictionTier === 'HIGH' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] border border-[#2C734B]/26 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#72C8A4]/40 dark:bg-[#1B4930]/85 dark:text-[#A4F0C0] text-[11px] font-semibold">
                                <Sparkles className="w-3 h-3 text-[#C47A1E] dark:text-[#E5B24C]" />
                                <span>High Conviction</span>
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] border text-[11.5px] font-medium ${riskBadge.classes}`}
                            >
                              <Shield className="w-3 h-3" />
                              <span>{riskBadge.label}</span>
                            </span>
                          </div>
                        </div>

                        {/* Plain-English Verdict */}
                        <div
                          className={`p-4 rounded-[14px] border ${
                            dir === 'UP'
                              ? 'border-[#2C734B]/22 bg-[#E9F7EE]/85 text-[#1B5736] dark:border-[#5CC486]/35 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                              : dir === 'DOWN'
                                ? 'border-[#C24B30]/22 bg-[#FDF2EE]/90 text-[#96341E] dark:border-[#E67658]/35 dark:bg-[#3B1E17]/75 dark:text-[#F4A58E]'
                                : 'border-[#297B9F]/22 bg-[#EAF5FA]/85 text-[#1D5A76] dark:border-[#58B4D4]/35 dark:bg-[#163442]/75 dark:text-[#9DD7EC]'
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
                                <div className="text-[19px] font-semibold leading-none tracking-[-0.02em]">
                                  {verdictLabel}
                                </div>
                                <div className="font-mono text-[12px] tabular-nums text-[#3D5546] dark:text-[#CBEAD3]/85 mt-1">
                                  {exp30d >= 0 ? '+' : ''}
                                  {exp30d.toFixed(1)}% expected in 30 days
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Simple Probability Bar */}
                          <div className="mt-3.5 space-y-1.5">
                            <div className="relative h-2 w-full rounded-full bg-[#163E26]/[0.11] dark:bg-[#08150E]/85 overflow-hidden">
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
                              <div
                                className="absolute top-0 bottom-0 w-0.5 bg-[#14261B]/30 dark:bg-[#EAF6EC]/50"
                                style={{ left: '50%' }}
                              />
                            </div>
                            <div className="flex justify-between font-mono text-[11px] tabular-nums text-[#3D5546] dark:text-[#CBEAD3]/85">
                              <span>{Math.round(upProb)}% up chance</span>
                              <span>{Math.round(100 - upProb)}% down</span>
                            </div>
                            {pred.upProbability5dPct !== undefined &&
                              pred.upProbability21dPct !== undefined && (
                                <div className="pt-1 text-[11px] text-[#4D6B59] dark:text-[#B5D6C0]/80 font-mono tabular-nums">
                                  Short-term (5d): {Math.round(pred.upProbability5dPct)}% up ·
                                  1-Month (21d): {Math.round(pred.upProbability21dPct)}% up
                                </div>
                              )}
                          </div>
                        </div>

                        {/* 30-Day Price Target */}
                        {ch && (
                          <div className="p-4 rounded-[14px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7]/90 dark:bg-[#0B1B13]/65 space-y-2.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-[12px] text-[#4D6B59] dark:text-[#9BC0A8]">
                                30-Day Price Target
                              </span>
                              <span className="font-mono text-[22px] font-semibold tabular-nums text-[#B86D14] dark:text-[#E5B24C]">
                                ${ch.base.toFixed(2)}
                              </span>
                            </div>

                            <div className="relative h-2 rounded-full bg-[#DCEAE1] dark:bg-[#1C3B2B]">
                              <div
                                className="absolute top-1/2 -translate-y-1/2 w-2.5 h-3.5 rounded-sm bg-[#C47A1E] dark:bg-[#E5B24C] border border-white dark:border-[#0B1B13]"
                                style={{ left: `calc(${curPos}% - 5px)` }}
                              />
                            </div>

                            <div className="flex justify-between font-mono text-[11.5px] tabular-nums">
                              <span className="text-[#C24B30] dark:text-[#E67658]">
                                Low ${ch.low.toFixed(0)}
                              </span>
                              <span className="text-[#14261B] dark:text-[#EAF6EC]">
                                Now ${stock.currentPrice.toFixed(0)}
                              </span>
                              <span className="text-[#2C734B] dark:text-[#5CC486]">
                                High ${ch.high.toFixed(0)}
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Plain-English Summary */}
                        <div className="pt-1">
                          <span className="text-[12px] font-medium text-[#4D6B59] dark:text-[#9BC0A8] block mb-1.5">
                            Summary
                          </span>
                          <p className="text-[13px] text-[#284031] dark:text-[#D7ECDC] leading-relaxed">
                            {pred.thesis}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setShowAdvanced(true);
                          document
                            .getElementById('advanced-model-details')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="w-full text-center text-[12px] font-medium text-[#4D6B59] hover:text-[#14261B] dark:text-[#8CB89C] dark:hover:text-[#EAF6EC] pt-3 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.12] transition-colors cursor-pointer"
                      >
                        See how the AI calculated this ↓
                      </button>
                    </>
                  );
                })()}
              </div>
            </section>

            {/* 3. ORDER FLOW & VOLUME DEPTH (Webull-style) */}
            <OrderFlowDepthCard symbol={stock.symbol} />

            {/* 4. COMPANY NEWS RIGHT BELOW DEPTH */}
            <section className="veld-glass p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
                <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
                  Latest News for ${stock.symbol}
                </h2>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All (${newsCounts.all})` },
                      { id: 'POSITIVE', label: `Positive (${newsCounts.positive})` },
                      { id: 'NEGATIVE', label: `Negative (${newsCounts.negative})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setNewsFilter(f.id)}
                      className={`px-3 py-1 rounded-[8px] text-[12px] font-medium transition-colors cursor-pointer ${
                        newsFilter === f.id
                          ? 'bg-[#2C6B46] text-[#F2FAF4]'
                          : 'text-[#486253] dark:text-[#9BC0A8] hover:bg-[#163E26]/[0.06] dark:hover:bg-[#8ED29E]/[0.10]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredNews.length === 0 ? (
                <div className="py-8 text-center text-[13.5px] text-[#5B7465] dark:text-[#8CB89C]">
                  {newsCounts.all === 0
                    ? `No recent headlines found for $${stock.symbol}.`
                    : 'No headlines match this filter.'}
                </div>
              ) : (
                <div className="divide-y divide-[#163E26]/[0.08] dark:divide-[#8ED29E]/[0.11]">
                  {filteredNews.map((art, idx) => {
                    const safeUrl =
                      art.url && /^https?:\/\//i.test(art.url) ? art.url : undefined;
                    const tone = getArticleTone(art);
                    const toneDot =
                      tone === 'POSITIVE'
                        ? 'bg-[#2C734B] dark:bg-[#5CC486]'
                        : tone === 'NEGATIVE'
                          ? 'bg-[#C24B30] dark:bg-[#E67658]'
                          : 'bg-[#8BA395]';
                    const toneLabel =
                      tone === 'POSITIVE'
                        ? 'Positive'
                        : tone === 'NEGATIVE'
                          ? 'Negative'
                          : 'Neutral';

                    return (
                      <article
                        key={`${art.articleId}-${idx}`}
                        className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[14.5px] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2C734B] dark:hover:text-[#7CE0A1] leading-snug transition-colors"
                            >
                              {art.title}
                            </a>
                          ) : (
                            <h3 className="font-semibold text-[14.5px] text-[#14261B] dark:text-[#EAF6EC] leading-snug">
                              {art.title}
                            </h3>
                          )}
                          {safeUrl && (
                            <ExternalLink className="w-3.5 h-3.5 text-[#7A9485] shrink-0 mt-1" />
                          )}
                        </div>

                        {art.summarySnippet && art.summarySnippet !== art.title && (
                          <p className="text-[13px] text-[#4D6B59] dark:text-[#A4C2AF] leading-relaxed line-clamp-1">
                            {art.summarySnippet}
                          </p>
                        )}

                        <div className="flex items-center justify-between gap-2 text-[12px] text-[#5B7465] dark:text-[#8CB89C]">
                          <span>
                            {art.sourceName}
                            {art.ageLabel ? ` · ${art.ageLabel}` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium">
                            <span className={`w-1.5 h-1.5 rounded-full ${toneDot}`} />
                            <span>{toneLabel}</span>
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 4. COLLAPSIBLE ADVANCED DRAWER (Collapsed by default!) */}
            <section id="advanced-model-details" className="veld-glass overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                aria-expanded={showAdvanced}
                className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3 sm:gap-4 text-left hover:bg-[#E7F4EB]/45 dark:hover:bg-[#173626]/45 transition-colors cursor-pointer"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[15px] font-semibold tracking-[-0.015em] text-[#14261B] dark:text-[#EAF6EC]">
                    Advanced: Decision Tree &amp; Model Details
                  </div>
                  <p className="text-[12.5px] text-[#5B7465] dark:text-[#8CB89C]">
                    XGBoost v4 · 38 alpha factors · 5-head ensemble · decision tree, RSI &amp; model
                    stats
                  </p>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#4D6B59] dark:text-[#8CB89C] shrink-0 transition-transform duration-200 ${
                    showAdvanced ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showAdvanced && (
                <div className="px-4 sm:px-6 pb-5 sm:pb-6 pt-4 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] space-y-6 min-w-0">
                  {/* Institutional Validation Scorecard (v4) */}
                  {detail.modelValidation && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                        <h3 className="text-[13px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                          Institutional Validation Scorecard
                        </h3>
                        <span className="font-mono text-[11px] tabular-nums text-[#647C6D] dark:text-[#8CB89C]">
                          {detail.modelValidation.modelVersion} ·{' '}
                          {detail.modelValidation.validationSamples.toLocaleString()} OOS rows
                        </span>
                      </div>
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono tabular-nums">
                        {[
                          {
                            label: '21D ROC-AUC',
                            value:
                              detail.modelValidation.direction21dRocAuc !== undefined
                                ? detail.modelValidation.direction21dRocAuc.toFixed(3)
                                : detail.modelValidation.oosRocAuc !== undefined
                                  ? detail.modelValidation.oosRocAuc.toFixed(3)
                                  : '—',
                            sub:
                              detail.modelValidation.direction21dOosAccuracyPct !== undefined
                                ? `21D Acc ${detail.modelValidation.direction21dOosAccuracyPct.toFixed(1)}%`
                                : `5D Acc ${detail.modelValidation.directionOosAccuracyPct.toFixed(1)}%`,
                          },
                          {
                            label: '21D Brier',
                            value: (
                              detail.modelValidation.direction21dBrierScore ??
                              detail.modelValidation.calibratedBrierScore ??
                              detail.modelValidation.brierScore
                            ).toFixed(4),
                            sub: `vs ${(
                              detail.modelValidation.direction21dBaselineBrierScore ??
                              detail.modelValidation.baselineBrierScore
                            ).toFixed(4)} base`,
                          },
                          {
                            label: '5D Calib. Error',
                            value:
                              detail.modelValidation.calibrationEce !== undefined
                                ? `ECE ${(detail.modelValidation.calibrationEce * 100).toFixed(1)}%`
                                : '—',
                            sub: `5D Brier ${(
                              detail.modelValidation.calibratedBrierScore ??
                              detail.modelValidation.brierScore
                            ).toFixed(4)}`,
                          },
                          {
                            label: 'Rank IC',
                            value: (() => {
                              const ic =
                                detail.modelValidation.oosInformationCoefficient21d ??
                                detail.modelValidation.oosInformationCoefficient;
                              return ic !== undefined
                                ? `${ic >= 0 ? '+' : ''}${ic.toFixed(3)}`
                                : '—';
                            })(),
                            sub: 'Spearman OOS rank',
                          },
                          {
                            label: 'Net L/S Sharpe',
                            value:
                              detail.modelValidation.oosSharpeLongShort !== undefined
                                ? `${detail.modelValidation.oosSharpeLongShort >= 0 ? '+' : ''}${detail.modelValidation.oosSharpeLongShort.toFixed(2)}`
                                : '—',
                            sub: 'Walk-forward net 5 bps',
                          },
                          {
                            label: '80% Target Hit Rate',
                            value: `${detail.modelValidation.channel80CoveragePct.toFixed(1)}%`,
                            sub: `vs ${detail.modelValidation.oldChannelCoveragePct.toFixed(1)}% legacy`,
                          },
                          {
                            label: 'Features',
                            value: `${detail.modelValidation.featureCount ?? 38} alpha / 5 heads`,
                            sub: `${detail.modelValidation.universeTickerCount ?? 64}-stock universe`,
                          },
                          {
                            label: 'Vol Forecast R²',
                            value: detail.modelValidation.volRegressorOosR2.toFixed(3),
                            sub: `Regime Acc ${detail.modelValidation.volRegimeOosAccuracyPct.toFixed(1)}%`,
                          },
                        ].map((stat) => (
                          <div key={stat.label} className="veld-well p-3 min-w-0">
                            <span className="font-sans text-[11px] text-[#5B7465] dark:text-[#8CB89C] block truncate">
                              {stat.label}
                            </span>
                            <div className="text-[14.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] mt-1 truncate">
                              {stat.value}
                            </div>
                            <div className="font-sans text-[10.5px] text-[#647C6D] dark:text-[#8CB89C] mt-0.5 truncate">
                              {stat.sub}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* V4 Microstructure, Alpha & Technical Indicators Grid */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                      <h3 className="text-[13px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                        Microstructure, Alpha &amp; Technical Telemetry
                      </h3>
                      <span className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C]">
                        Hover any indicator for definition
                      </span>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {[
                        {
                          label: 'Internal Bar Strength (IBS)',
                          value: pred.ibs !== undefined ? pred.ibs.toFixed(2) : '—',
                          sub:
                            pred.ibs !== undefined
                              ? pred.ibs < 0.25
                                ? 'Near session low'
                                : pred.ibs > 0.75
                                  ? 'Near session high'
                                  : 'Mid-bar close'
                              : 'Close in day range',
                          tooltip:
                            'Internal Bar Strength (Close - Low) / (High - Low): short-horizon mean-reversion microstructure signal.',
                        },
                        {
                          label: 'Money Flow (CMF-20)',
                          value:
                            pred.cmf20 !== undefined
                              ? `${pred.cmf20 >= 0 ? '+' : ''}${pred.cmf20.toFixed(2)}`
                              : '—',
                          sub:
                            pred.cmf20 !== undefined
                              ? pred.cmf20 > 0.08
                                ? 'Accumulation'
                                : pred.cmf20 < -0.08
                                  ? 'Distribution'
                                  : 'Balanced flow'
                              : '20D volume flow',
                          tooltip:
                            '20-day Chaikin Money Flow measuring volume-weighted accumulation vs distribution pressure.',
                        },
                        {
                          label: 'Vol Squeeze (5d/60d)',
                          value:
                            pred.volCompression !== undefined
                              ? `${pred.volCompression.toFixed(2)}x`
                              : '—',
                          sub:
                            pred.volCompression !== undefined
                              ? pred.volCompression < 0.85
                                ? 'Volatility squeeze'
                                : pred.volCompression > 1.25
                                  ? 'Expanding swing'
                                  : 'Normal regime'
                              : 'Short vs long vol',
                          tooltip:
                            'Ratio of 5-day realized volatility to 60-day baseline volatility. Below 0.85x signals compression.',
                        },
                        {
                          label: 'Beta-Adj Alpha (21d)',
                          value:
                            pred.betaAdjAlpha21d !== undefined
                              ? `${pred.betaAdjAlpha21d >= 0 ? '+' : ''}${pred.betaAdjAlpha21d.toFixed(1)}%`
                              : '—',
                          sub: 'Idiosyncratic vs QQQ',
                          tooltip:
                            '21-trading-day excess return after removing rolling 60-day NASDAQ-100 (QQQ) beta exposure.',
                        },
                        {
                          label: '63D Drawdown',
                          value:
                            pred.drawdown63d !== undefined
                              ? `${pred.drawdown63d.toFixed(1)}%`
                              : '—',
                          sub: 'From 3-month high',
                          tooltip: 'Distance below the trailing 63-trading-day peak price.',
                        },
                        {
                          label: 'Signal Agreement %',
                          value:
                            pred.signalAgreementScore !== undefined
                              ? `${Math.round(pred.signalAgreementScore)}%`
                              : '—',
                          sub: `Cert ${pred.confidencePercent}% · 5D/21D/α`,
                          tooltip:
                            'Agreement across the 5-day tactical head, 21-day swing head, and peer alpha model.',
                        },
                        {
                          label: 'Peer Alpha (5D)',
                          value: `${(pred.peerOutperformProbPct ?? 50).toFixed(1)}%`,
                          sub: 'Odds to beat peers',
                          tooltip:
                            'Market-neutral probability of outperforming the median tech peer over the next 5 days.',
                        },
                        {
                          label: 'Forecast Vol',
                          value: `${(pred.forecastVolAnnualized ?? pred.volatilityAnnualized ?? 30).toFixed(0)}%/yr`,
                          sub: `High-vol odds ${(pred.highVolRegimeProbPct ?? 30).toFixed(0)}%`,
                          tooltip:
                            'Annualized volatility forecast from the dedicated XGBoost volatility regressor head.',
                        },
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
                          label: 'Dist SMA-50 / 200',
                          value:
                            pred.distSma50 !== undefined
                              ? `${pred.distSma50 >= 0 ? '+' : ''}${pred.distSma50.toFixed(1)}%`
                              : '—',
                          sub:
                            pred.distSma200 !== undefined
                              ? `200D: ${pred.distSma200 >= 0 ? '+' : ''}${pred.distSma200.toFixed(1)}%`
                              : 'vs moving averages',
                          tooltip: TECHNICAL_INDICATOR_GLOSSARY['SMA 20/50/200'],
                        },
                        {
                          label: 'MACD Hist',
                          value:
                            pred.macdHistNorm !== undefined
                              ? `${pred.macdHistNorm >= 0 ? '+' : ''}${pred.macdHistNorm.toFixed(2)}σ`
                              : '—',
                          sub: `BB %B ${pred.bbPctB !== undefined ? `${(pred.bbPctB * 100).toFixed(0)}%` : '—'}`,
                          tooltip: TECHNICAL_INDICATOR_GLOSSARY['MACD'],
                        },
                        {
                          label: 'ATR-14 %',
                          value: pred.atr14Pct !== undefined ? `${pred.atr14Pct.toFixed(2)}%` : '—',
                          sub: `RVOL ${pred.rvol20 !== undefined ? `${pred.rvol20.toFixed(2)}x` : '—'}`,
                          tooltip: TECHNICAL_INDICATOR_GLOSSARY['ATR-14'],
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
                          label: '21D / 5D Return',
                          value:
                            pred.return21dPct !== undefined
                              ? `${pred.return21dPct >= 0 ? '+' : ''}${pred.return21dPct.toFixed(1)}%`
                              : '—',
                          sub: `5D: ${
                            pred.return5dPct !== undefined
                              ? `${pred.return5dPct >= 0 ? '+' : ''}${pred.return5dPct.toFixed(1)}%`
                              : '—'
                          }`,
                          tooltip:
                            'Trailing 21-trading-day (1-month) and 5-trading-day (1-week) price change.',
                        },
                      ].map((metric) => (
                        <div
                          key={metric.label}
                          title={metric.tooltip}
                          className="veld-well p-3 min-w-0 transition-colors hover:border-[#2F6140]/28 dark:hover:border-[#8ED29E]/28"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-sans text-[11px] font-medium text-[#5B7465] dark:text-[#8CB89C] truncate">
                              {metric.label}
                            </span>
                            <Info className="w-3 h-3 text-[#647C6D]/70 dark:text-[#8CB89C]/70 shrink-0" />
                          </div>
                          <div className="font-mono text-[14.5px] font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC] mt-1 truncate">
                            {metric.value}
                          </div>
                          <div className="font-mono text-[10.5px] tabular-nums text-[#647C6D] dark:text-[#8CB89C] mt-0.5 truncate">
                            {metric.sub}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Full Decision Tree Visualizer */}
                  <DecisionTreeVisualizer
                    key={stock.symbol}
                    stock={stock}
                    modelValidation={detail.modelValidation}
                  />
                </div>
              )}
            </section>

            {/* Slim 1-Line Disclaimer Note */}
            <NFADisclaimerBanner />
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
