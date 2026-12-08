'use client';

import React from 'react';
import Link from 'next/link';
import { StockAnalysis, ModelTrajectory } from '@/types/market';
import { INVESTING_UI_COPY } from '@/lib/investing-copy';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Zap,
  ArrowUpRight,
  Cpu,
  Radio,
  GitBranch,
  Star,
} from 'lucide-react';

interface StockCardProps {
  stock: StockAnalysis;
  onOpenDetails?: (stock: StockAnalysis) => void;
  isWatchlisted?: boolean;
  onToggleWatchlist?: (symbol: string) => void;
}

export default function StockCard({
  stock,
  onOpenDetails,
  isWatchlisted = false,
  onToggleWatchlist,
}: StockCardProps) {
  const isUp = stock.changeAmount >= 0;
  const terminalHref = `/stocks/${encodeURIComponent(stock.symbol)}`;

  const trajectoryConfig: Record<
    ModelTrajectory,
    { label: string; border: string; bg: string; text: string }
  > = {
    BULLISH_EXPANSION: {
      label: INVESTING_UI_COPY.trajectoryLabels.BULLISH_EXPANSION,
      border: 'border-emerald-600/40',
      bg: 'bg-emerald-500/10',
      text: 'text-emerald-800 dark:text-emerald-300',
    },
    BEARISH_CONTRACTION: {
      label: INVESTING_UI_COPY.trajectoryLabels.BEARISH_CONTRACTION,
      border: 'border-rose-600/40',
      bg: 'bg-rose-500/10',
      text: 'text-rose-800 dark:text-rose-300',
    },
    HIGH_VOLATILITY_CHURN: {
      label: INVESTING_UI_COPY.trajectoryLabels.HIGH_VOLATILITY_CHURN,
      border: 'border-[#ff8000]/40',
      bg: 'bg-[#ff8000]/10',
      text: 'text-[#d96c00] dark:text-[#ff9933]',
    },
    RANGE_BOUND_ACCUMULATION: {
      label: INVESTING_UI_COPY.trajectoryLabels.RANGE_BOUND_ACCUMULATION,
      border: 'border-blue-600/40',
      bg: 'bg-blue-500/10',
      text: 'text-blue-800 dark:text-blue-300',
    },
  };

  const pred = stock.prediction;
  const traj = trajectoryConfig[pred.trajectory] || trajectoryConfig.RANGE_BOUND_ACCUMULATION;
  const targetPrice = pred.expected30dChannel?.base ?? stock.currentPrice;
  const derived30d =
    stock.currentPrice > 0
      ? Math.round(((targetPrice - stock.currentPrice) / stock.currentPrice) * 1000) / 10
      : 0;
  const exp30d = pred.expectedReturn30dPct ?? derived30d;
  const exp5d = pred.expectedReturn5dPct ?? Math.round(exp30d * Math.sqrt(5 / 21) * 10) / 10;
  const upProb =
    pred.upProbabilityPct ??
    Math.round(Math.min(95, Math.max(5, 50 + pred.signalScore * 28)) * 10) / 10;
  const dir =
    pred.predictedDirection ??
    (exp30d >= 0.3 || upProb >= 52.5 ? 'UP' : exp30d <= -0.3 || upProb <= 47.5 ? 'DOWN' : 'FLAT');
  const isVolatile = pred.trajectory === 'HIGH_VOLATILITY_CHURN';

  const dirStyle =
    dir === 'UP'
      ? {
          border: 'border-emerald-600/50',
          bg: 'bg-emerald-500/12',
          text: 'text-emerald-800 dark:text-emerald-300',
          headline: `↑ RISE ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`,
          Icon: TrendingUp,
        }
      : dir === 'DOWN'
        ? {
            border: 'border-rose-600/50',
            bg: 'bg-rose-500/12',
            text: 'text-rose-800 dark:text-rose-300',
            headline: `↓ DROP ${exp30d.toFixed(1)}%`,
            Icon: TrendingDown,
          }
        : {
            border: 'border-blue-600/40',
            bg: 'bg-blue-500/10',
            text: 'text-blue-800 dark:text-blue-300',
            headline: `↔ FLAT ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`,
            Icon: Minus,
          };
  const DirIcon = dirStyle.Icon;

  const sparkline = Array.isArray(stock.sparkline) ? stock.sparkline.filter(Number.isFinite) : [];
  const hasSparkline = sparkline.length >= 2;
  const minPrice = hasSparkline ? Math.min(...sparkline) : 0;
  const maxPrice = hasSparkline ? Math.max(...sparkline) : 1;
  const range = maxPrice - minPrice || 1;
  const height = 36;
  const width = 120;

  const points = hasSparkline
    ? sparkline
        .map((val, idx) => {
          const x = (idx / Math.max(1, sparkline.length - 1)) * width;
          const y = height - ((val - minPrice) / range) * (height - 6) - 3;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    : `0,${height / 2} ${width},${height / 2}`;

  const sparklineColor = isUp ? '#059669' : '#e11d48';
  const topCatalyst = stock.correlatedArticles[0];

  return (
    <div className="relative border-2 border-black bg-white p-5 sm:p-6 font-mono flex flex-col justify-between hover:shadow-md transition-shadow">
      <div>
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-black/15">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={terminalHref}
                onClick={
                  onOpenDetails
                    ? (e) => {
                        e.preventDefault();
                        onOpenDetails(stock);
                      }
                    : undefined
                }
                className="text-xl sm:text-2xl font-black text-black tracking-tight hover:underline"
              >
                ${stock.symbol}
              </Link>
              <span className="text-[10px] px-1.5 py-0.5 border border-black/20 bg-black/5 text-black/70 uppercase">
                [{stock.category.replace(/_/g, ' ')}]
              </span>
              {onToggleWatchlist && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWatchlist(stock.symbol);
                  }}
                  aria-label={
                    isWatchlisted
                      ? `Remove ${stock.symbol} from watchlist`
                      : `Add ${stock.symbol} to watchlist`
                  }
                  aria-pressed={isWatchlisted}
                  title={isWatchlisted ? 'Remove from Watchlist' : 'Add to Watchlist'}
                  className={`p-1 border transition-colors cursor-pointer ${
                    isWatchlisted
                      ? 'border-[#ff8000] bg-[#ff8000]/15 text-[#ff8000]'
                      : 'border-black/20 text-black/40 hover:border-black hover:text-black'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-[#ff8000]' : ''}`} />
                </button>
              )}
            </div>
            <p className="text-xs text-black/60 truncate max-w-[200px] sm:max-w-[240px] mt-0.5 font-bold">
              {stock.companyName}
            </p>
          </div>

          <div className="flex flex-col items-end shrink-0">
            <svg
              width={width}
              height={height}
              className="overflow-visible"
              role="img"
              aria-label={`${stock.symbol} 15-day price trend`}
            >
              <polyline
                fill="none"
                stroke={sparklineColor}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
            </svg>
            <span className="text-[9px] text-black/40 mt-1 uppercase">15-Day Trajectory</span>
          </div>
        </div>

        {/* Current Price & 24h Delta */}
        <div className="py-4 flex items-baseline justify-between gap-2">
          <div>
            <div className="text-2xl sm:text-3xl font-black text-black">
              ${stock.currentPrice.toFixed(2)}
            </div>
            <div className="text-[11px] text-black/60 mt-0.5">
              MCAP: <span className="font-bold text-black">{stock.marketCapFormatted}</span> {'//'} VOL:{' '}
              {stock.volumeFormatted}
            </div>
          </div>

          <div
            className={`px-2.5 py-1 border text-xs sm:text-sm font-bold flex items-center gap-1 shrink-0 ${
              isUp
                ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                : 'border-rose-600/30 bg-rose-500/10 text-rose-800 dark:text-rose-300'
            }`}
          >
            {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            <span>
              {isUp ? '+' : ''}
              {stock.changePercent.toFixed(2)}%
            </span>
          </div>
        </div>

        {/* XGBoost Directional Prediction & Confidence Callout */}
        <div className="my-3 p-3 border border-black/25 bg-black/[0.02]">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] tracking-widest text-black/65 uppercase font-bold flex items-center gap-1">
              <Cpu className="w-3 h-3 text-black" />
              <span>[XGBOOST v3 FORECAST]</span>
            </span>
            <span className="px-1.5 py-0.5 border border-black bg-black text-[#faf9f6] text-[10px] font-black">
              {pred.confidencePercent}% CERTAINTY
            </span>
          </div>

          {/* Primary Hero Forecast Banner: Clear UP / DOWN + % Move + Target */}
          <div
            className={`p-2.5 border-2 ${dirStyle.border} ${dirStyle.bg} flex items-center justify-between gap-2`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <DirIcon className={`w-5 h-5 shrink-0 ${dirStyle.text}`} />
              <div className="min-w-0">
                <div className={`text-sm sm:text-base font-black tracking-tight leading-none ${dirStyle.text}`}>
                  {dirStyle.headline}
                </div>
                <div className="text-[9px] text-black/65 font-bold mt-1">
                  30D EST. · 5D: {exp5d >= 0 ? '+' : ''}
                  {exp5d.toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-xs font-black text-black leading-none">
                TARGET ${targetPrice.toFixed(2)}
              </div>
              <div className="text-[9px] font-bold text-black/65 mt-1">
                {upProb.toFixed(0)}% UP ODDS
              </div>
            </div>
          </div>

          {/* Secondary Phase + Volatility Warning Row */}
          <div className="mt-2 flex items-center justify-between gap-1.5 flex-wrap text-[9px] font-bold">
            <span className={`px-1.5 py-0.5 border uppercase tracking-wider ${traj.border} ${traj.bg} ${traj.text}`}>
              {isVolatile
                ? dir === 'UP'
                  ? 'UPSIDE LEAN'
                  : dir === 'DOWN'
                    ? 'DOWNSIDE LEAN'
                    : 'CHOPPY RANGE'
                : traj.label}
            </span>
            {isVolatile && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-[#ff8000]/50 bg-[#ff8000]/15 text-[#b85a00] dark:text-[#ff9933] uppercase">
                <Zap className="w-2.5 h-2.5" />
                <span>HIGH VOLATILITY</span>
              </span>
            )}
          </div>

          {/* Mini Calibrated Upside Gauge */}
          <div className="mt-2">
            <div className="relative h-2 w-full bg-black/10 overflow-hidden">
              <div
                className={`h-full ${
                  dir === 'UP' ? 'bg-emerald-600' : dir === 'DOWN' ? 'bg-rose-600' : 'bg-blue-600'
                }`}
                style={{ width: `${Math.min(98, Math.max(2, upProb))}%` }}
              />
              <div className="absolute top-0 bottom-0 w-px bg-black" style={{ left: '50%' }} />
            </div>
            <div className="flex justify-between text-[8px] text-black/50 font-bold mt-0.5">
              <span>0% DOWN</span>
              <span>50%</span>
              <span>100% UP</span>
            </div>
          </div>

          {/* Technical Telemetry Pill Row */}
          <div className="grid grid-cols-3 gap-1.5 my-2.5 font-mono text-[9px]">
            <div className="border border-black/15 bg-white p-1 text-center">
              <span className="text-black/50 block text-[8px]">RSI-14</span>
              <span
                className={`font-bold ${
                  (pred.rsi14 || 50) < 32
                    ? 'text-amber-700 dark:text-amber-400'
                    : (pred.rsi14 || 50) > 70
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-black'
                }`}
              >
                {pred.rsi14?.toFixed(1) || '50.0'}
              </span>
            </div>
            <div className="border border-black/15 bg-white p-1 text-center">
              <span className="text-black/50 block text-[8px]">SMA TREND</span>
              <span className="font-bold text-black truncate block">
                {pred.smaTrend === 'UPWARD_EXPANSION'
                  ? 'UPTREND ↑'
                  : pred.smaTrend === 'DOWNWARD_DRIFT'
                    ? 'DOWNTREND ↓'
                    : 'MIXED —'}
              </span>
            </div>
            <div className="border border-black/15 bg-white p-1 text-center">
              <span className="text-black/50 block text-[8px]">FORECAST VOL</span>
              <span className="font-bold text-black">
                {(pred.forecastVolAnnualized ?? pred.volatilityAnnualized ?? 30).toFixed(0)}%/yr
              </span>
            </div>
          </div>

          <p className="mt-1 text-[11px] font-sans font-semibold text-black/85 leading-snug line-clamp-2">
            {pred.decisionTree?.verdictHeadline || pred.thesis}
          </p>

          {pred.expected30dChannel && (
            <div className="mt-2 pt-2 border-t border-black/10 flex items-center justify-between text-[10px] font-mono">
              <span className="text-black/50">30D 80% RANGE:</span>
              <span className="font-bold text-black tracking-tight">
                ${pred.expected30dChannel.low.toFixed(2)} — ${pred.expected30dChannel.high.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* Top Correlated News / Research Catalyst */}
        <div className="my-3 pt-2.5 border-t border-black/10">
          <div className="flex items-center justify-between text-[10px] text-black/60 uppercase mb-1 font-bold">
            <span className="flex items-center gap-1">
              <Radio className="w-3 h-3 text-[#ff8000]" />
              <span>TOP CATALYST</span>
            </span>
            <span>{stock.correlatedArticles.length} LINKED</span>
          </div>

          {topCatalyst ? (
            <div className="text-[11px] font-sans">
              <div className="flex items-center gap-1.5 mb-1 font-mono text-[9px]">
                <span
                  className={`px-1 py-0.5 border font-bold ${
                    topCatalyst.stream === 'MARKET_NEWS'
                      ? 'border-[#ff8000]/50 bg-[#ff8000]/10 text-[#b85a00] dark:text-[#ff9933]'
                      : 'border-blue-600/35 bg-blue-500/10 text-blue-800 dark:text-blue-300'
                  }`}
                >
                  {topCatalyst.stream === 'MARKET_NEWS' ? 'LIVE MARKET' : 'AI RESEARCH'}
                </span>
                {topCatalyst.modelImpactPctPts !== undefined &&
                  Math.abs(topCatalyst.modelImpactPctPts) >= 0.1 && (
                    <span
                      className={`font-bold ${
                        topCatalyst.modelImpactPctPts >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {topCatalyst.modelImpactPctPts >= 0 ? '+' : ''}
                      {topCatalyst.modelImpactPctPts.toFixed(1)}% pts
                    </span>
                  )}
              </div>
              {onOpenDetails ? (
                <button
                  type="button"
                  className="text-left font-bold text-black line-clamp-2 hover:underline cursor-pointer"
                  onClick={() => onOpenDetails(stock)}
                >
                  &ldquo;{topCatalyst.title}&rdquo;
                </button>
              ) : (
                <Link
                  href={terminalHref}
                  className="block font-bold text-black line-clamp-2 hover:underline"
                >
                  &ldquo;{topCatalyst.title}&rdquo;
                </Link>
              )}
              <div className="flex items-center gap-2 mt-1 text-[10px] font-mono text-black/60">
                <span>{topCatalyst.sourceName}</span>
                <span>{'//'}</span>
                <span className="text-black font-semibold truncate">[{topCatalyst.catalystType}]</span>
              </div>
            </div>
          ) : (
            <p className="text-[11px] font-sans text-black/50 italic">
              {INVESTING_UI_COPY.screenerEmptyStates.noCatalystsMessage}
            </p>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="pt-4 mt-2 border-t border-black/15 flex items-center justify-end">
        {onOpenDetails ? (
          <button
            type="button"
            onClick={() => onOpenDetails(stock)}
            className="border border-black px-3 py-1.5 text-xs font-bold tracking-wider hover:bg-black hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <GitBranch className="w-3.5 h-3.5 text-[#ff8000]" />
            <span>[CHART &amp; DECISION TREE]</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <Link
            href={terminalHref}
            className="border border-black px-3 py-1.5 text-xs font-bold tracking-wider hover:bg-black hover:text-white transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <GitBranch className="w-3.5 h-3.5 text-[#ff8000]" />
            <span>[OPEN TERMINAL &amp; TREE]</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
