'use client';

import React from 'react';
import Link from 'next/link';
import { StockAnalysis, ModelTrajectory } from '@/types/market';
import { INVESTING_UI_COPY } from '@/lib/investing-copy';
import { triggerWindGust } from '@/lib/meadow-world';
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

  const trajectoryConfig: Record<ModelTrajectory, { label: string; badgeClass: string }> = {
    BULLISH_EXPANSION: {
      label: INVESTING_UI_COPY.trajectoryLabels.BULLISH_EXPANSION,
      badgeClass:
        'border-[#2C734B]/22 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/70 dark:text-[#9AE2B4]',
    },
    BEARISH_CONTRACTION: {
      label: INVESTING_UI_COPY.trajectoryLabels.BEARISH_CONTRACTION,
      badgeClass:
        'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F4A58E]',
    },
    HIGH_VOLATILITY_CHURN: {
      label: INVESTING_UI_COPY.trajectoryLabels.HIGH_VOLATILITY_CHURN,
      badgeClass:
        'border-[#C47A1E]/26 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]',
    },
    RANGE_BOUND_ACCUMULATION: {
      label: INVESTING_UI_COPY.trajectoryLabels.RANGE_BOUND_ACCUMULATION,
      badgeClass:
        'border-[#297B9F]/22 bg-[#E2F4FA]/85 text-[#1D5A76] dark:border-[#58B4D4]/30 dark:bg-[#163442]/75 dark:text-[#9DD7EC]',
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
          box: 'border-[#2C734B]/24 bg-[#E2F5E9]/70 dark:border-[#5CC486]/28 dark:bg-[#193B27]/75',
          text: 'text-[#1B5736] dark:text-[#7CE0A1]',
          bar: 'bg-[#2C734B] dark:bg-[#5CC486]',
          headline: `↑ Rise ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`,
          Icon: TrendingUp,
        }
      : dir === 'DOWN'
        ? {
            box: 'border-[#C24B30]/24 bg-[#FDF1EC]/75 dark:border-[#E67658]/28 dark:bg-[#371C15]/75',
            text: 'text-[#96341E] dark:text-[#F09A82]',
            bar: 'bg-[#C24B30] dark:bg-[#E67658]',
            headline: `↓ Drop ${exp30d.toFixed(1)}%`,
            Icon: TrendingDown,
          }
        : {
            box: 'border-[#297B9F]/22 bg-[#E2F4FA]/70 dark:border-[#58B4D4]/28 dark:bg-[#163442]/70',
            text: 'text-[#1D5A76] dark:text-[#8CD2EC]',
            bar: 'bg-[#297B9F] dark:bg-[#58B4D4]',
            headline: `↔ Flat ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}%`,
            Icon: Minus,
          };
  const DirIcon = dirStyle.Icon;

  const sparkline = Array.isArray(stock.sparkline) ? stock.sparkline.filter(Number.isFinite) : [];
  const hasSparkline = sparkline.length >= 2;
  const minPrice = hasSparkline ? Math.min(...sparkline) : 0;
  const maxPrice = hasSparkline ? Math.max(...sparkline) : 1;
  const range = maxPrice - minPrice || 1;
  const height = 34;
  const width = 108;

  const points = hasSparkline
    ? sparkline
        .map((val, idx) => {
          const x = (idx / Math.max(1, sparkline.length - 1)) * width;
          const y = height - ((val - minPrice) / range) * (height - 6) - 3;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    : `0,${height / 2} ${width},${height / 2}`;

  const sparklineColor = isUp ? '#2C734B' : '#C24B30';
  const topCatalyst = stock.correlatedArticles[0];

  const handleStarClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleWatchlist?.(stock.symbol);
    triggerWindGust({
      xNorm: 0.5,
      yNorm: 0.9,
      strength: 0.55,
      direction: 0,
      tint: 'sunlit',
    });
  };

  return (
    <div className="veld-glass p-5 flex flex-col justify-between transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:shadow-dew">
      <div>
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.12]">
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
                className="text-[20px] font-semibold tracking-[-0.025em] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2F6140] dark:hover:text-[#7CE0A1] transition-colors"
              >
                ${stock.symbol}
              </Link>
              <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#F0F8F1]/80 dark:bg-[#11271C]/70 text-[#4D6B59] dark:text-[#9BC0A8]">
                {stock.category.replace(/_/g, ' ')}
              </span>
              {onToggleWatchlist && (
                <button
                  type="button"
                  onClick={handleStarClick}
                  aria-label={
                    isWatchlisted
                      ? `Remove ${stock.symbol} from watchlist`
                      : `Add ${stock.symbol} to watchlist`
                  }
                  aria-pressed={isWatchlisted}
                  title={isWatchlisted ? 'Remove from Watchlist' : 'Add to Watchlist'}
                  className={`p-1.5 rounded-[8px] border transition-colors cursor-pointer ${
                    isWatchlisted
                      ? 'border-[#C47A1E]/35 bg-[#FDF5E5]/90 text-[#C47A1E] dark:border-[#E5B24C]/40 dark:bg-[#362812]/80 dark:text-[#E5B24C]'
                      : 'border-[#163E26]/[0.10] text-[#647C6D] hover:border-[#2F6140]/30 hover:text-[#14261B] dark:border-[#8ED29E]/[0.14] dark:text-[#8CB89C]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-current' : ''}`} />
                </button>
              )}
            </div>
            <p className="text-[12.5px] text-[#4D6B59] dark:text-[#9BC0A8] truncate max-w-[220px] mt-0.5 font-medium">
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
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
            </svg>
            <span className="text-[10px] text-[#647C6D] dark:text-[#8CB89C] mt-0.5">15D Trend</span>
          </div>
        </div>

        {/* Current Price & 1D Delta */}
        <div className="py-3.5 flex items-baseline justify-between gap-2">
          <div>
            <div className="font-mono text-[26px] font-semibold tabular-nums tracking-[-0.02em] text-[#14261B] dark:text-[#EAF6EC]">
              ${stock.currentPrice.toFixed(2)}
            </div>
            <div className="font-mono text-[11px] tabular-nums text-[#647C6D] dark:text-[#8CB89C] mt-0.5">
              MCap <span className="font-semibold text-[#3D5546] dark:text-[#CBEAD3]">{stock.marketCapFormatted}</span> · Vol{' '}
              {stock.volumeFormatted}
            </div>
          </div>

          <div
            className={`px-2.5 py-1 rounded-[9px] border font-mono text-[12px] font-semibold tabular-nums flex items-center gap-1 shrink-0 ${
              isUp
                ? 'border-[#2C734B]/22 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                : 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
            }`}
          >
            {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            <span>
              {isUp ? '+' : ''}
              {stock.changePercent.toFixed(2)}%
            </span>
          </div>
        </div>

        {/* XGBoost v3 Forecast Summary Well */}
        <div className="veld-well p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="veld-eyebrow flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456]" />
              <span>XGBoost v3</span>
            </span>
            <span className="px-2 py-0.5 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] border border-[#2F6140]/20 dark:border-[#6EA456]/30 font-mono text-[10.5px] font-semibold tabular-nums text-[#154027] dark:text-[#CBEAD3]">
              {pred.confidencePercent}% certainty
            </span>
          </div>

          {/* Primary Forecast Banner */}
          <div className={`p-2.5 rounded-[11px] border flex items-center justify-between gap-2 ${dirStyle.box}`}>
            <div className="flex items-center gap-2 min-w-0">
              <DirIcon className={`w-4 h-4 shrink-0 ${dirStyle.text}`} />
              <div className="min-w-0">
                <div className={`font-mono text-[14px] font-semibold tabular-nums leading-none ${dirStyle.text}`}>
                  {dirStyle.headline}
                </div>
                <div className="font-mono text-[10.5px] tabular-nums text-[#4D6B59] dark:text-[#9BC0A8] mt-1">
                  30D est · 5D {exp5d >= 0 ? '+' : ''}
                  {exp5d.toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="text-right shrink-0 font-mono tabular-nums">
              <div className="text-[12.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC] leading-none">
                ${targetPrice.toFixed(2)}
              </div>
              <div className="text-[10.5px] text-[#4D6B59] dark:text-[#9BC0A8] mt-1">
                {upProb.toFixed(0)}% up odds
              </div>
            </div>
          </div>

          {/* Phase + Volatility Pill */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap text-[10.5px] font-medium">
            <span className={`px-2 py-0.5 rounded-[7px] border ${traj.badgeClass}`}>
              {isVolatile
                ? dir === 'UP'
                  ? 'Upside Lean'
                  : dir === 'DOWN'
                    ? 'Downside Lean'
                    : 'Choppy Range'
                : traj.label}
            </span>
            {isVolatile && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] border border-[#C47A1E]/26 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]">
                <Zap className="w-3 h-3" />
                <span>High Volatility</span>
              </span>
            )}
          </div>

          {/* Calibrated Upside Gauge */}
          <div>
            <div className="relative h-2 w-full rounded-full bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.14] overflow-hidden">
              <div
                className={`h-full rounded-full ${dirStyle.bar}`}
                style={{ width: `${Math.min(98, Math.max(2, upProb))}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-px bg-[#14261B]/45 dark:bg-[#EAF6EC]/50"
                style={{ left: '50%' }}
              />
            </div>
          </div>

          {/* Compact Telemetry Grid */}
          <div className="grid grid-cols-3 gap-1.5 font-mono text-[10.5px] tabular-nums">
            <div className="rounded-[9px] border border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] bg-white/75 dark:bg-[#132B1F]/70 p-1.5 text-center">
              <span className="text-[#647C6D] dark:text-[#8CB89C] block text-[9px] uppercase">RSI-14</span>
              <span
                className={`font-semibold ${
                  (pred.rsi14 || 50) < 32
                    ? 'text-[#C47A1E] dark:text-[#E5B24C]'
                    : (pred.rsi14 || 50) > 70
                      ? 'text-[#C24B30] dark:text-[#E67658]'
                      : 'text-[#14261B] dark:text-[#EAF6EC]'
                }`}
              >
                {pred.rsi14?.toFixed(1) || '50.0'}
              </span>
            </div>
            <div className="rounded-[9px] border border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] bg-white/75 dark:bg-[#132B1F]/70 p-1.5 text-center">
              <span className="text-[#647C6D] dark:text-[#8CB89C] block text-[9px] uppercase">Trend</span>
              <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC] truncate block">
                {pred.smaTrend === 'UPWARD_EXPANSION'
                  ? 'Up ↑'
                  : pred.smaTrend === 'DOWNWARD_DRIFT'
                    ? 'Down ↓'
                    : 'Mixed'}
              </span>
            </div>
            <div className="rounded-[9px] border border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] bg-white/75 dark:bg-[#132B1F]/70 p-1.5 text-center">
              <span className="text-[#647C6D] dark:text-[#8CB89C] block text-[9px] uppercase">Vol</span>
              <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                {(pred.forecastVolAnnualized ?? pred.volatilityAnnualized ?? 30).toFixed(0)}%
              </span>
            </div>
          </div>

          {pred.expected30dChannel && (
            <div className="pt-2 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-between font-mono text-[10.5px] tabular-nums">
              <span className="text-[#647C6D] dark:text-[#8CB89C]">30D 80% Range</span>
              <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                ${pred.expected30dChannel.low.toFixed(2)} — ${pred.expected30dChannel.high.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* Top Correlated Catalyst */}
        <div className="mt-3.5 pt-3 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="veld-eyebrow flex items-center gap-1.5">
              <Radio className="w-3 h-3 text-[#C47A1E] dark:text-[#E5B24C]" />
              <span>Lead Catalyst</span>
            </span>
            <span className="font-mono text-[10.5px] tabular-nums text-[#647C6D] dark:text-[#8CB89C]">
              {stock.correlatedArticles.length} linked
            </span>
          </div>

          {topCatalyst ? (
            <div className="text-[12.5px]">
              {onOpenDetails ? (
                <button
                  type="button"
                  className="text-left font-medium text-[#14261B] dark:text-[#EAF6EC] line-clamp-2 hover:text-[#2F6140] dark:hover:text-[#7CE0A1] transition-colors cursor-pointer"
                  onClick={() => onOpenDetails(stock)}
                >
                  {topCatalyst.title}
                </button>
              ) : (
                <Link
                  href={terminalHref}
                  className="block font-medium text-[#14261B] dark:text-[#EAF6EC] line-clamp-2 hover:text-[#2F6140] dark:hover:text-[#7CE0A1] transition-colors"
                >
                  {topCatalyst.title}
                </Link>
              )}
              <div className="flex items-center gap-1.5 mt-1 text-[11px] text-[#647C6D] dark:text-[#8CB89C]">
                <span className="truncate">{topCatalyst.sourceName}</span>
                <span>·</span>
                <span className="truncate">{topCatalyst.catalystType}</span>
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-[#647C6D] dark:text-[#8CB89C]">
              {INVESTING_UI_COPY.screenerEmptyStates.noCatalystsMessage}
            </p>
          )}
        </div>
      </div>

      {/* Action Footer */}
      <div className="pt-4 mt-3 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex items-center justify-end">
        {onOpenDetails ? (
          <button
            type="button"
            onClick={() => onOpenDetails(stock)}
            className="veld-btn veld-btn-sm"
          >
            <GitBranch className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456]" />
            <span>Chart &amp; Tree</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <Link href={terminalHref} className="veld-btn veld-btn-sm">
            <GitBranch className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456]" />
            <span>Open Terminal</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
