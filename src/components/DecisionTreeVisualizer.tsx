'use client';

import React, { useState } from 'react';
import {
  StockAnalysis,
  ModelValidationMetrics,
  TrainedTreeNodeTrace,
  NewsCatalyst,
} from '@/types/market';
import { FEATURE_META } from '@/lib/xgboost-gbdt';
import { INVESTING_UI_COPY, TECHNICAL_INDICATOR_GLOSSARY } from '@/lib/investing-copy';
import {
  GitBranch,
  CheckCircle2,
  CircleDashed,
  TrendingUp,
  TrendingDown,
  Newspaper,
  ExternalLink,
  Cpu,
  ShieldCheck,
  BarChart2,
  ArrowDown,
} from 'lucide-react';

interface DecisionTreeVisualizerProps {
  stock: StockAnalysis;
  modelValidation?: ModelValidationMetrics;
}

function formatImpactPts(pts: number): string {
  const rounded = Math.round(pts * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}% pts`;
}

function formatThresholdVal(featureKey: string | undefined, val: number | undefined): string {
  if (val === undefined) return '—';
  const meta = featureKey ? FEATURE_META[featureKey] : undefined;
  return meta ? meta.format(val) : val.toFixed(2);
}

function BinaryTreeNodeView({
  node,
  isRoot = false,
  onActivePath = true,
}: {
  node: TrainedTreeNodeTrace;
  isRoot?: boolean;
  onActivePath?: boolean;
}) {
  const isLeaf = !node.featureKey || !node.left || !node.right;

  if (isLeaf) {
    const val = node.leafValue ?? node.expectedValue;
    return (
      <div
        className={`p-2.5 rounded-[11px] border text-center font-mono text-[10.5px] tabular-nums transition-all ${
          onActivePath
            ? 'border-[#C47A1E]/45 bg-[#FDF5E5] text-[#8E540E] font-semibold ring-1 ring-[#C47A1E]/25 dark:border-[#E5B24C]/60 dark:bg-[#E5B24C]/18 dark:text-[#F8E7B4] dark:ring-[#E5B24C]/30'
            : 'border-[#163E26]/12 bg-[#F5FAF7] text-[#647C6D] opacity-65 dark:border-[#8ED29E]/14 dark:bg-[#0B1B13]/60 dark:text-[#7EA38D]'
        }`}
      >
        <div className="text-[9px] uppercase tracking-wider">
          {onActivePath ? '✓ Leaf Hit' : 'Leaf'}
        </div>
        <div className="text-[12px] font-bold mt-0.5">
          {val >= 0 ? '+' : ''}
          {val.toFixed(4)}
        </div>
      </div>
    );
  }

  const wentLeft = node.wentLeft === true;
  const wentRight = node.wentLeft === false;

  return (
    <div className="flex flex-col items-center w-full">
      <div
        className={`w-full max-w-[260px] p-2.5 rounded-[12px] border text-center font-mono text-[10.5px] tabular-nums ${
          onActivePath
            ? 'border-[#2C734B]/28 bg-white text-[#14261B] shadow-xs dark:border-[#8ED29E]/35 dark:bg-[#163626]/90 dark:text-[#EAF6EC]'
            : 'border-[#163E26]/10 bg-[#F5FAF7] text-[#647C6D] opacity-65 dark:border-[#8ED29E]/12 dark:bg-[#0B1B13]/60 dark:text-[#7EA38D]'
        }`}
      >
        {isRoot && (
          <span className="text-[8.5px] uppercase tracking-widest text-[#B86D14] dark:text-[#E5B24C] font-semibold block mb-0.5">
            Root Split
          </span>
        )}
        <div className="font-sans font-semibold text-[11.5px] truncate">
          {node.humanLabel || node.featureKey}
        </div>
        <div className="text-[10px] text-[#4D6B59] dark:text-[#9BC0A8] mt-0.5">
          Split ≤ {formatThresholdVal(node.featureKey, node.threshold)}
          {onActivePath && node.actualValue !== undefined && (
            <span className="block text-[9.5px] font-semibold text-[#B86D14] dark:text-[#E5B24C] mt-0.5">
              Actual: {formatThresholdVal(node.featureKey, node.actualValue)}
            </span>
          )}
        </div>
      </div>

      {/* Connector lines */}
      <div className="w-px h-3 bg-[#163E26]/20 dark:bg-[#8ED29E]/25" />
      <div className="w-3/4 h-px bg-[#163E26]/20 dark:bg-[#8ED29E]/25" />

      <div className="grid grid-cols-2 gap-2.5 w-full pt-2">
        <div className="flex flex-col items-center">
          <span
            className={`text-[8.5px] font-mono font-semibold px-2 py-0.5 mb-1.5 rounded-[6px] border ${
              onActivePath && wentLeft
                ? 'border-[#C47A1E]/45 bg-[#FDF5E5] text-[#8E540E] dark:border-[#E5B24C]/55 dark:bg-[#E5B24C]/18 dark:text-[#F8E7B4]'
                : 'border-[#163E26]/14 text-[#647C6D] dark:border-[#8ED29E]/15 dark:text-[#7EA38D]'
            }`}
          >
            YES (≤)
          </span>
          <BinaryTreeNodeView node={node.left!} onActivePath={onActivePath && wentLeft} />
        </div>

        <div className="flex flex-col items-center">
          <span
            className={`text-[8.5px] font-mono font-semibold px-2 py-0.5 mb-1.5 rounded-[6px] border ${
              onActivePath && wentRight
                ? 'border-[#C47A1E]/45 bg-[#FDF5E5] text-[#8E540E] dark:border-[#E5B24C]/55 dark:bg-[#E5B24C]/18 dark:text-[#F8E7B4]'
                : 'border-[#163E26]/14 text-[#647C6D] dark:border-[#8ED29E]/15 dark:text-[#7EA38D]'
            }`}
          >
            NO (&gt;)
          </span>
          <BinaryTreeNodeView node={node.right!} onActivePath={onActivePath && wentRight} />
        </div>
      </div>
    </div>
  );
}

function EmbeddedNewsEvidence({ articles }: { articles: NewsCatalyst[] }) {
  if (!articles || articles.length === 0) {
    return (
      <div className="mt-3 p-3 rounded-[11px] border border-dashed border-[#163E26]/[0.16] dark:border-[#8ED29E]/[0.18] bg-[#F0F8F1]/60 dark:bg-[#0E2218]/60 text-[12px] text-[#4D6B59] dark:text-[#9BC0A8]">
        No direct financial headlines or research papers matched this company today, so the News branch kept the probability unchanged (0.0% pts).
      </div>
    );
  }

  return (
    <div className="mt-3 pt-3 border-t border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.12] space-y-2">
      <div className="flex items-center justify-between">
        <span className="veld-eyebrow flex items-center gap-1.5">
          <Newspaper className="w-3.5 h-3.5 text-[#C47A1E] dark:text-[#E5B24C]" />
          <span>Exact News Behind This Step ({articles.length})</span>
        </span>
        <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C]">Click headline to read</span>
      </div>

      <div className="space-y-2">
        {articles.slice(0, 6).map((art, i) => {
          const pts = art.modelImpactPctPts ?? 0;
          const label =
            art.sentimentLabel ||
            (art.sentiment >= 0.15 ? 'BULLISH' : art.sentiment <= -0.15 ? 'BEARISH' : 'NEUTRAL');
          const isBull = label === 'BULLISH';
          const isBear = label === 'BEARISH';
          const badgeClasses = isBull
            ? 'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
            : isBear
              ? 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
              : 'border-[#163E26]/14 bg-[#F0F8F1]/75 text-[#4D6B59] dark:border-[#8ED29E]/16 dark:bg-[#132B1F]/70 dark:text-[#9BC0A8]';

          const safeHref = art.url && /^https?:\/\//i.test(art.url) ? art.url : undefined;

          return (
            <div
              key={`${art.articleId}-${i}`}
              className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.13] bg-white/78 dark:bg-[#11271C]/72 text-xs flex flex-col gap-1.5"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap mb-1 text-[10px] font-medium">
                    <span
                      className={`px-1.5 py-0.5 rounded-[6px] border ${
                        art.stream === 'MARKET_NEWS'
                          ? 'border-[#C47A1E]/26 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]'
                          : 'border-[#297B9F]/24 bg-[#E2F4FA]/85 text-[#1D5A76] dark:border-[#58B4D4]/30 dark:bg-[#163442]/75 dark:text-[#8CD2EC]'
                      }`}
                    >
                      {art.stream === 'MARKET_NEWS' ? 'Live Market' : 'AI Research'}
                    </span>
                    {art.matchType && (
                      <span className="px-1.5 py-0.5 rounded-[6px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#F0F8F1]/75 dark:bg-[#153123]/75 text-[#4D6B59] dark:text-[#9BC0A8]">
                        {art.matchType}
                      </span>
                    )}
                    <span className="text-[#647C6D] dark:text-[#8CB89C]">
                      {art.sourceName} {art.ageLabel ? `· ${art.ageLabel}` : ''}
                    </span>
                  </div>

                  {safeHref ? (
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[12.5px] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2F6140] dark:hover:text-[#7CE0A1] inline-flex items-start gap-1 leading-snug"
                    >
                      <span>{art.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-0.5 opacity-55" />
                    </a>
                  ) : (
                    <span className="font-medium text-[12.5px] text-[#14261B] dark:text-[#EAF6EC] leading-snug block">
                      {art.title}
                    </span>
                  )}
                </div>

                <div
                  className={`shrink-0 px-2 py-1 rounded-[8px] border font-mono text-[10px] font-semibold tabular-nums text-right ${badgeClasses}`}
                >
                  <div>{isBull ? 'Bullish' : isBear ? 'Bearish' : 'Neutral'}</div>
                  <div className="text-[11px]">{formatImpactPts(pts)}</div>
                </div>
              </div>

              {art.sentimentDrivers && art.sentimentDrivers.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] text-[#647C6D] dark:text-[#8CB89C]">Drivers:</span>
                  {art.sentimentDrivers.map((drv, dIdx) => (
                    <span
                      key={dIdx}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded-[6px] bg-[#F0F8F1]/80 dark:bg-[#153123]/75 border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] text-[#3D5546] dark:text-[#CBEAD3]"
                    >
                      {drv}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function DecisionTreeVisualizer({
  stock,
  modelValidation,
}: DecisionTreeVisualizerProps) {
  const [viewMode, setViewMode] = useState<'plain' | 'technical'>('plain');
  const [selectedTreeIdx, setSelectedTreeIdx] = useState(0);

  const tree = stock.prediction.decisionTree;
  if (!tree) return null;

  const pred = stock.prediction;
  const upProb = Math.min(
    99,
    Math.max(
      1,
      tree.finalProbabilityPct ??
        pred.upProbabilityPct ??
        Math.round(Math.min(95, Math.max(5, 50 + pred.signalScore * 28)) * 10) / 10
    )
  );
  const downProb = Math.round((100 - upProb) * 10) / 10;
  const targetPrice = pred.expected30dChannel?.base ?? stock.currentPrice;
  const derived30d =
    stock.currentPrice > 0
      ? Math.round(((targetPrice - stock.currentPrice) / stock.currentPrice) * 1000) / 10
      : 0;
  const exp30d = pred.expectedReturn30dPct ?? derived30d;
  const exp5d = pred.expectedReturn5dPct ?? Math.round(exp30d * Math.sqrt(5 / 21) * 10) / 10;
  const dir =
    pred.predictedDirection ??
    (exp30d >= 0.3 || upProb >= 52.5 ? 'UP' : exp30d <= -0.3 || upProb <= 47.5 ? 'DOWN' : 'FLAT');
  const isBullLean = dir === 'UP';
  const isBearLean = dir === 'DOWN';

  const selectedTree = tree.trainedTrees[selectedTreeIdx] || tree.trainedTrees[0];

  return (
    <div className="veld-glass p-4 sm:p-6 min-w-0 overflow-hidden">
      {/* Header + Segmented Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
        <div className="min-w-0">
          <div className="veld-eyebrow flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5 text-[#2F6140] dark:text-[#6EA456] shrink-0" />
            <span>Glass-Box Decision Tree</span>
          </div>
          <h2 className="text-[16.5px] sm:text-[18px] font-semibold tracking-[-0.025em] text-[#14261B] dark:text-[#EAF6EC] mt-0.5 break-words">
            How the forecast for ${stock.symbol} was built
          </h2>
        </div>

        <div
          className="grid grid-cols-2 sm:inline-flex items-center rounded-[11px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#D9EAE0]/[0.58] dark:bg-[#132B1F]/[0.82] p-[3px] w-full sm:w-auto shrink-0"
          role="tablist"
          aria-label="Decision tree view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'plain'}
            onClick={() => setViewMode('plain')}
            className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium transition-all cursor-pointer ${
              viewMode === 'plain'
                ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                : 'text-[#486253] dark:text-[#9BC0A8] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
            }`}
          >
            Plain English
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'technical'}
            onClick={() => setViewMode('technical')}
            className={`px-3 py-1.5 rounded-[8px] text-[12px] font-medium transition-all cursor-pointer ${
              viewMode === 'technical'
                ? 'bg-white/[0.95] dark:bg-[#1F4B33] text-[#14261B] dark:text-[#F2FAF4] shadow-xs'
                : 'text-[#486253] dark:text-[#9BC0A8] hover:text-[#14261B] dark:hover:text-[#EAF6EC]'
            }`}
          >
            Raw XGBoost Trees
          </button>
        </div>
      </div>

      {viewMode === 'plain' ? (
        <div className="pt-5 space-y-5 veld-view-enter">
          {/* 1. Calibrated Upside vs Downside Odds Meter */}
          <div className="veld-cloud-glow rounded-[16px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1.5">
                  <span className="veld-eyebrow">Model Verdict · {tree.horizonLabel}</span>
                  <span className="px-2 py-0.5 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] border border-[#2F6140]/20 dark:border-[#6EA456]/30 font-mono text-[10.5px] font-semibold tabular-nums text-[#154027] dark:text-[#CBEAD3]">
                    {pred.confidencePercent}% certainty
                  </span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    className={`px-2.5 py-1 rounded-[9px] border font-mono text-[12px] font-semibold tabular-nums ${
                      isBullLean
                        ? 'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]'
                        : isBearLean
                          ? 'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]'
                          : 'border-[#297B9F]/22 bg-[#E2F4FA]/85 text-[#1D5A76] dark:border-[#58B4D4]/30 dark:bg-[#163442]/75 dark:text-[#8CD2EC]'
                    }`}
                  >
                    {isBullLean
                      ? `↑ Rise ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}% (30D)`
                      : isBearLean
                        ? `↓ Drop ${exp30d.toFixed(1)}% (30D)`
                        : `↔ Sideways ${exp30d >= 0 ? '+' : ''}${exp30d.toFixed(1)}% (30D)`}
                  </span>
                  <span className="font-mono text-[12px] tabular-nums font-medium text-[#3D5546] dark:text-[#CBEAD3]">
                    Target ${targetPrice.toFixed(2)} · 5D {exp5d >= 0 ? '+' : ''}
                    {exp5d.toFixed(1)}%
                  </span>
                </div>
                <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[#14261B] dark:text-[#EAF6EC] mt-2">
                  {tree.verdictHeadline}
                </h3>
              </div>

              <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                <div className="text-right">
                  <span className="veld-eyebrow block">Upside</span>
                  <span
                    className={`text-[22px] font-semibold ${
                      isBullLean
                        ? 'text-[#2C734B] dark:text-[#5CC486]'
                        : isBearLean
                          ? 'text-[#C24B30] dark:text-[#E67658]'
                          : 'text-[#14261B] dark:text-[#EAF6EC]'
                    }`}
                  >
                    {upProb.toFixed(1)}%
                  </span>
                </div>
                <div className="h-8 w-px bg-[#163E26]/[0.12] dark:bg-[#8ED29E]/[0.16]" />
                <div className="text-right">
                  <span className="veld-eyebrow block">Downside</span>
                  <span className="text-[22px] font-semibold text-[#3D5546] dark:text-[#B7D3BF]">
                    {downProb.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Visual Odds Gauge Bar */}
            <div className="relative h-3 w-full rounded-full bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.14] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isBullLean
                    ? 'bg-[#2C734B] dark:bg-[#5CC486]'
                    : isBearLean
                      ? 'bg-[#C24B30] dark:bg-[#E67658]'
                      : 'bg-[#297B9F] dark:bg-[#58B4D4]'
                }`}
                style={{ width: `${upProb}%` }}
              />
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#14261B]/55 dark:bg-[#EAF6EC]/60 z-10"
                style={{ left: '50%' }}
                title="50% Neutral Baseline"
              />
            </div>
            <div className="flex justify-between font-mono text-[10px] text-[#647C6D] dark:text-[#8CB89C] mt-1.5">
              <span>0% Bearish</span>
              <span>50% Coin Flip</span>
              <span>100% Bullish</span>
            </div>

            <p className="mt-3 text-[13px] text-[#3D5546] dark:text-[#B7D3BF] leading-relaxed">
              {tree.verdictSummary}
            </p>
          </div>

          {/* 2. Bull vs Bear Tug-of-War Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-[16px] border border-[#2C734B]/22 bg-[#E2F5E9]/55 dark:border-[#5CC486]/24 dark:bg-[#163626]/65">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1B5736] dark:text-[#7CE0A1] pb-2 mb-2.5 border-b border-[#2C734B]/16 dark:border-[#5CC486]/18">
                <TrendingUp className="w-4 h-4" />
                <span>Pushing Odds Up</span>
              </div>
              {tree.bullishFactors.length === 0 ? (
                <p className="text-[12.5px] text-[#4D6B59] dark:text-[#9BC0A8]">
                  No major positive drivers are pushing odds upward right now.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {tree.bullishFactors.map((f) => (
                    <li key={f.id} className="flex items-start justify-between gap-2 text-[12.5px]">
                      <div>
                        <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC] block">
                          {f.label}
                        </span>
                        <span className="text-[11.5px] text-[#4D6B59] dark:text-[#9BC0A8]">
                          {f.plainExplanation}
                        </span>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-[7px] border border-[#2C734B]/24 bg-white/85 dark:bg-[#11271C]/85 font-mono text-[10.5px] font-semibold tabular-nums text-[#1B5736] dark:text-[#7CE0A1]">
                        {formatImpactPts(f.impactPctPts)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-4 rounded-[16px] border border-[#C24B30]/22 bg-[#FDF1EC]/65 dark:border-[#E67658]/24 dark:bg-[#331B15]/60">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#96341E] dark:text-[#F09A82] pb-2 mb-2.5 border-b border-[#C24B30]/16 dark:border-[#E67658]/18">
                <TrendingDown className="w-4 h-4" />
                <span>Pulling Odds Down</span>
              </div>
              {tree.bearishFactors.length === 0 ? (
                <p className="text-[12.5px] text-[#4D6B59] dark:text-[#9BC0A8]">
                  No major negative drivers are pulling odds downward right now.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {tree.bearishFactors.map((f) => (
                    <li key={f.id} className="flex items-start justify-between gap-2 text-[12.5px]">
                      <div>
                        <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC] block">
                          {f.label}
                        </span>
                        <span className="text-[11.5px] text-[#4D6B59] dark:text-[#9BC0A8]">
                          {f.plainExplanation}
                        </span>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-[7px] border border-[#C24B30]/24 bg-white/85 dark:bg-[#11271C]/85 font-mono text-[10.5px] font-semibold tabular-nums text-[#96341E] dark:text-[#F09A82]">
                        {formatImpactPts(f.impactPctPts)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* 3. Visual 5-Stage Branching Decision Tree */}
          <div>
            {/* Root Node */}
            <div className="max-w-xl mx-auto p-3.5 rounded-[14px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.16] bg-white/80 dark:bg-[#132B1F]/80 text-center shadow-soft">
              <span className="veld-eyebrow block">Decision Tree Root · Baseline</span>
              <span className="font-mono text-[14px] font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                Start at {tree.baseProbabilityPct.toFixed(1)}% baseline odds for ${stock.symbol}
              </span>
            </div>

            {tree.steps.map((step) => {
              const stepTone =
                step.sentiment === 'BULLISH'
                  ? {
                      border: 'border-[#2C734B]/35 dark:border-[#5CC486]/35',
                      bg: 'bg-[#E2F5E9]/55 dark:bg-[#163626]/65',
                      badge:
                        'border-[#2C734B]/24 bg-[#E2F5E9]/85 text-[#1B5736] dark:border-[#5CC486]/30 dark:bg-[#1B422A]/75 dark:text-[#7CE0A1]',
                    }
                  : step.sentiment === 'BEARISH'
                    ? {
                        border: 'border-[#C24B30]/35 dark:border-[#E67658]/35',
                        bg: 'bg-[#FDF1EC]/65 dark:bg-[#331B15]/60',
                        badge:
                          'border-[#C24B30]/24 bg-[#FDF1EC]/90 text-[#96341E] dark:border-[#E67658]/30 dark:bg-[#3A1D16]/75 dark:text-[#F09A82]',
                      }
                    : {
                        border: 'border-[#163E26]/[0.16] dark:border-[#8ED29E]/[0.20]',
                        bg: 'bg-[#F0F8F1]/65 dark:bg-[#132B1F]/65',
                        badge:
                          'border-[#163E26]/[0.14] bg-[#F0F8F1]/80 text-[#3D5546] dark:border-[#8ED29E]/[0.18] dark:bg-[#153123]/75 dark:text-[#CBEAD3]',
                      };

              return (
                <div key={step.id} className="flex flex-col items-center">
                  <div className="flex flex-col items-center py-1 text-[#4D6B59]/50 dark:text-[#8CB89C]/50">
                    <div className="w-0.5 h-3.5 bg-[#2F6140]/25 dark:bg-[#8ED29E]/25" />
                    <ArrowDown className="w-3.5 h-3.5 -mt-1" />
                  </div>

                  {/* Decision Node Card */}
                  <div className="w-full rounded-[16px] border border-[#163E26]/[0.11] dark:border-[#8ED29E]/[0.15] bg-white/82 dark:bg-[#11271C]/78 p-3.5 sm:p-4 shadow-soft min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
                      <div className="min-w-0">
                        <span className="veld-eyebrow !text-[#2F6140] dark:!text-[#7CE0A1]">
                          Checkpoint {step.stepNumber} of 5 · {step.title}
                        </span>
                        <h4 className="font-semibold text-[14px] text-[#14261B] dark:text-[#EAF6EC] mt-0.5 break-words">
                          {step.question}
                        </h4>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0 font-mono tabular-nums">
                        <span
                          className={`px-2 py-0.5 rounded-[7px] border text-[11px] font-semibold ${stepTone.badge}`}
                        >
                          {formatImpactPts(step.impactPctPts)}
                        </span>
                        <span className="px-2 py-0.5 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] border border-[#2F6140]/22 dark:border-[#6EA456]/30 text-[#154027] dark:text-[#CBEAD3] text-[11px] font-semibold">
                          → {step.runningProbabilityPct.toFixed(1)}% up
                        </span>
                      </div>
                    </div>

                    <div className="veld-well mt-2.5 px-3 py-2 text-[12px] text-[#3D5546] dark:text-[#B7D3BF] space-y-0.5">
                      <div>
                        <strong className="font-medium text-[#14261B] dark:text-[#EAF6EC]">
                          Measured:
                        </strong>{' '}
                        {step.measuredSummary}
                      </div>
                      {step.technicalDetail && (
                        <div className="font-mono text-[10.5px] tabular-nums text-[#647C6D] dark:text-[#8CB89C]">
                          {step.technicalDetail}
                        </div>
                      )}
                    </div>

                    {/* Active vs Alternative Branch */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                      <div className={`p-3 rounded-[12px] border ${stepTone.border} ${stepTone.bg}`}>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#14261B] dark:text-[#EAF6EC]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#2C734B] dark:text-[#5CC486]" />
                            <span>Active Path</span>
                          </span>
                          <span className="font-mono text-[10px] text-[#4D6B59] dark:text-[#9BC0A8]">
                            {step.chosenBranch.condition}
                          </span>
                        </div>
                        <div className="font-semibold text-[12.5px] text-[#14261B] dark:text-[#EAF6EC] mb-1">
                          {step.chosenBranch.label}
                        </div>
                        <p className="text-[12px] text-[#3D5546] dark:text-[#B7D3BF] leading-relaxed">
                          {step.chosenBranch.explanation}
                        </p>
                      </div>

                      <div className="p-3 rounded-[12px] border border-dashed border-[#163E26]/[0.14] dark:border-[#8ED29E]/[0.16] bg-[#F0F8F1]/40 dark:bg-[#0D2016]/45 opacity-70">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium uppercase tracking-wider text-[#647C6D] dark:text-[#8CB89C]">
                            <CircleDashed className="w-3.5 h-3.5" />
                            <span>Not Taken</span>
                          </span>
                          <span className="font-mono text-[10px] text-[#647C6D] dark:text-[#8CB89C]">
                            {step.alternativeBranch.condition}
                          </span>
                        </div>
                        <div className="font-medium text-[12.5px] text-[#3D5546] dark:text-[#9BC0A8] mb-1">
                          {step.alternativeBranch.label}
                        </div>
                        <p className="text-[12px] text-[#647C6D] dark:text-[#8CB89C] leading-relaxed">
                          {step.alternativeBranch.explanation}
                        </p>
                      </div>
                    </div>

                    {step.id === 'NEWS_CATALYSTS' && (
                      <EmbeddedNewsEvidence articles={step.evidenceArticles || []} />
                    )}
                  </div>
                </div>
              );
            })}

            <div className="flex flex-col items-center py-1 text-[#4D6B59]/50 dark:text-[#8CB89C]/50">
              <div className="w-0.5 h-3.5 bg-[#2F6140]/25 dark:bg-[#8ED29E]/25" />
              <ArrowDown className="w-3.5 h-3.5 -mt-1" />
            </div>

            {/* Final Leaf Node */}
            <div className="p-4 rounded-[16px] border border-[#2F6140]/22 dark:border-[#6EA456]/28 bg-white/85 dark:bg-[#132B1F]/85 text-center shadow-soft">
              <span className="veld-eyebrow block mb-2.5">Final Decision Leaf</span>
              <div className="flex items-center justify-center flex-wrap gap-1.5 font-mono text-[11px] tabular-nums">
                <span className="px-2 py-1 rounded-[8px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.16] bg-[#F0F8F1]/80 dark:bg-[#0F241A]/80 font-medium text-[#14261B] dark:text-[#EAF6EC]">
                  Base {tree.baseProbabilityPct.toFixed(1)}%
                </span>
                {tree.steps.map((s) => (
                  <React.Fragment key={s.id}>
                    <span className="text-[#647C6D] dark:text-[#8CB89C]">→</span>
                    <span className="px-2 py-1 rounded-[8px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-white/85 dark:bg-[#11271C]/85 font-medium text-[#14261B] dark:text-[#EAF6EC]">
                      S{s.stepNumber}: {s.impactPctPts >= 0 ? '+' : ''}
                      {s.impactPctPts.toFixed(1)}
                    </span>
                  </React.Fragment>
                ))}
                <span className="text-[#647C6D] dark:text-[#8CB89C]">=</span>
                <span className="px-3 py-1 rounded-[9px] bg-[#245838] text-[#F7FDF7] font-semibold text-[12px]">
                  {tree.finalProbabilityPct.toFixed(1)}% Upside (
                  {INVESTING_UI_COPY.trajectoryLabels[stock.prediction.trajectory] ||
                    stock.prediction.trajectory.replace(/_/g, ' ')}
                  )
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TECHNICAL VIEW: Clean Frosted White Instrument Panels (Dark Pine in Dark Mode) */
        <div className="pt-5 space-y-5 veld-view-enter">
          {/* 1. Out-of-Sample Walk-Forward Scorecard */}
          {modelValidation && (
            <div className="veld-instrument p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3.5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] flex-wrap">
                <span className="flex items-center gap-2 text-[13px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                  <ShieldCheck className="w-4 h-4 text-[#2C734B] dark:text-[#5CC486]" />
                  <span>4-Fold Purged Walk-Forward Validation ({modelValidation.modelVersion})</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#4D6B59] dark:text-[#8CB89C]">
                  {modelValidation.trainingSamples.toLocaleString()} train ·{' '}
                  {modelValidation.validationSamples.toLocaleString()} OOS rows
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 font-mono tabular-nums">
                <div className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0">
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    21D ROC-AUC
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {modelValidation.direction21dRocAuc !== undefined
                      ? modelValidation.direction21dRocAuc.toFixed(3)
                      : modelValidation.oosRocAuc !== undefined
                        ? modelValidation.oosRocAuc.toFixed(3)
                        : `${modelValidation.directionOosAccuracyPct.toFixed(1)}%`}
                  </span>
                  <span className="text-[10px] text-[#1E7A48] dark:text-[#5CC486] block truncate">
                    {modelValidation.direction21dOosAccuracyPct !== undefined
                      ? `21D Acc ${modelValidation.direction21dOosAccuracyPct.toFixed(1)}%`
                      : `vs ${modelValidation.oldHeuristicOosAccuracyPct.toFixed(1)}% legacy`}
                  </span>
                </div>

                <div
                  className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0"
                  title={TECHNICAL_INDICATOR_GLOSSARY['Brier Score']}
                >
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    21D Brier
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {(
                      modelValidation.direction21dBrierScore ??
                      modelValidation.calibratedBrierScore ??
                      modelValidation.brierScore
                    ).toFixed(4)}
                  </span>
                  <span className="text-[10px] text-[#4D6B59] dark:text-[#8CB89C] block truncate">
                    base{' '}
                    {(
                      modelValidation.direction21dBaselineBrierScore ??
                      modelValidation.baselineBrierScore
                    ).toFixed(4)}
                  </span>
                </div>

                <div className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0">
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    5D Calib. Error
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {modelValidation.calibrationEce !== undefined
                      ? `ECE ${(modelValidation.calibrationEce * 100).toFixed(1)}%`
                      : `${modelValidation.directionOosAccuracyPct.toFixed(1)}%`}
                  </span>
                  <span className="text-[10px] text-[#4D6B59] dark:text-[#8CB89C] block truncate">
                    5D Brier{' '}
                    {(modelValidation.calibratedBrierScore ?? modelValidation.brierScore).toFixed(4)}
                  </span>
                </div>

                <div className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0">
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    Rank IC
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {(() => {
                      const ic =
                        modelValidation.oosInformationCoefficient21d ??
                        modelValidation.oosInformationCoefficient;
                      return ic !== undefined
                        ? `${ic >= 0 ? '+' : ''}${ic.toFixed(3)}`
                        : `${modelValidation.alphaOosAccuracyPct.toFixed(1)}%`;
                    })()}
                  </span>
                  <span className="text-[10px] text-[#4D6B59] dark:text-[#8CB89C] block truncate">
                    Alpha {modelValidation.alphaOosAccuracyPct.toFixed(1)}%
                  </span>
                </div>

                <div className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0">
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    Net L/S Sharpe
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {modelValidation.oosSharpeLongShort !== undefined
                      ? `${modelValidation.oosSharpeLongShort >= 0 ? '+' : ''}${modelValidation.oosSharpeLongShort.toFixed(2)}`
                      : '—'}
                  </span>
                  <span className="text-[10px] text-[#4D6B59] dark:text-[#8CB89C] block truncate">
                    Net of 5 bps cost
                  </span>
                </div>

                <div
                  className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0"
                  title={TECHNICAL_INDICATOR_GLOSSARY['Forecast Cone (80%)']}
                >
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    80% Target Hit
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {modelValidation.channel80CoveragePct.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-[#1E7A48] dark:text-[#5CC486] block truncate">
                    vs {modelValidation.oldChannelCoveragePct.toFixed(1)}% legacy
                  </span>
                </div>

                <div className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0">
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    Vol Regime OOS
                  </span>
                  <span className="text-[17px] sm:text-[18px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {modelValidation.volRegimeOosAccuracyPct.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-[#4D6B59] dark:text-[#8CB89C] block truncate">
                    R² = {modelValidation.volRegressorOosR2.toFixed(3)}
                  </span>
                </div>

                <div className="p-3 rounded-[12px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-[#F5FAF7] dark:bg-[#0B1B13]/65 min-w-0">
                  <span className="text-[9.5px] text-[#4D6B59] dark:text-[#8CB89C] uppercase block truncate">
                    Architecture
                  </span>
                  <span className="text-[15px] sm:text-[16px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                    {modelValidation.featureCount ?? 38}α / 5 heads
                  </span>
                  <span className="text-[10px] text-[#4D6B59] dark:text-[#8CB89C] block truncate">
                    {modelValidation.universeTickerCount ?? 64}-ticker universe
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 2. Exact Calibrated Saabas Attribution Table */}
          <div className="veld-instrument p-4 sm:p-5">
            <div
              className="flex items-center justify-between pb-3 mb-3 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] flex-wrap gap-2"
              title={TECHNICAL_INDICATOR_GLOSSARY['Saabas Attribution']}
            >
              <span className="flex items-center gap-2 text-[13px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                <BarChart2 className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C]" />
                <span>Calibrated Saabas Tree-Path Attributions</span>
              </span>
              <span className="font-mono text-[10.5px] text-[#4D6B59] dark:text-[#8CB89C]">
                Zero-drift sum matches final probability
              </span>
            </div>

            <div className="overflow-x-auto veld-scroll">
              <table className="w-full text-left text-[12px] font-mono tabular-nums border-collapse">
                <thead>
                  <tr className="border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] text-[10px] text-[#5C7566] dark:text-[#8CB89C] uppercase">
                    <th className="py-2 pr-3 font-medium">Feature</th>
                    <th className="py-2 pr-3 font-medium">Measured</th>
                    <th className="py-2 pr-3 text-right font-medium">Log-Odds Δ</th>
                    <th className="py-2 text-right font-medium">Odds Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#163E26]/[0.07] dark:divide-[#8ED29E]/[0.10]">
                  {tree.featureAttributions.map((fa) => (
                    <tr
                      key={fa.key}
                      className="hover:bg-[#EDF6F0]/70 dark:hover:bg-[#1B422A]/35 transition-colors"
                    >
                      <td className="py-2 pr-3 font-sans font-medium text-[#14261B] dark:text-[#EAF6EC]">
                        {fa.label}
                      </td>
                      <td className="py-2 pr-3 text-[#4D6B59] dark:text-[#B7D3BF]">
                        {fa.valueFormatted}
                      </td>
                      <td className="py-2 pr-3 text-right text-[#284031] dark:text-[#CBEAD3]">
                        {fa.logOddsImpact >= 0 ? '+' : ''}
                        {fa.logOddsImpact.toFixed(4)}
                      </td>
                      <td
                        className={`py-2 text-right font-semibold ${
                          fa.pctPtsImpact > 0.05
                            ? 'text-[#1E7A48] dark:text-[#5CC486]'
                            : fa.pctPtsImpact < -0.05
                              ? 'text-[#C24B30] dark:text-[#E67658]'
                              : 'text-[#5C7566] dark:text-[#8CB89C]'
                        }`}
                      >
                        {formatImpactPts(fa.pctPtsImpact)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 3. Interactive Trained Binary XGBoost Tree Diagrams */}
          {tree.trainedTrees.length > 0 ? (
            <div className="veld-instrument p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 mb-4 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
                  <Cpu className="w-4 h-4 text-[#297B9F] dark:text-[#58B4D4]" />
                  <span>Top Contributing Trained XGBoost Trees (Depth 2)</span>
                </div>

                <div
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap sm:flex-wrap max-w-full"
                  role="tablist"
                  aria-label="Trained XGBoost trees"
                >
                  {tree.trainedTrees.map((tr, idx) => (
                    <button
                      key={tr.treeIndex}
                      type="button"
                      role="tab"
                      aria-selected={selectedTreeIdx === idx}
                      onClick={() => setSelectedTreeIdx(idx)}
                      className={`shrink-0 veld-btn-pine !h-8 sm:!h-7 !px-2.5 font-mono text-[10.5px] tabular-nums ${
                        selectedTreeIdx === idx
                          ? '!border-[#C47A1E]/45 !bg-[#FDF5E5] !text-[#8E540E] dark:!border-[#E5B24C]/55 dark:!bg-[#285E3E] dark:!text-[#F8E7B4]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      Tree #{tr.treeIndex} ({tr.contributionLogOdds >= 0 ? '+' : ''}
                      {tr.contributionLogOdds.toFixed(3)})
                    </button>
                  ))}
                </div>
              </div>

              {selectedTree && (
                <div>
                  <div className="mb-4 text-[11.5px] text-[#4D6B59] dark:text-[#9BC0A8] flex items-center justify-between flex-wrap gap-2">
                    <span>
                      Split thresholds learned over 5-year training for{' '}
                      <strong className="text-[#14261B] dark:text-[#EAF6EC]">
                        Tree #{selectedTree.treeIndex}
                      </strong>
                    </span>
                    <span className="font-mono tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                      Leaf {selectedTree.leafValue >= 0 ? '+' : ''}
                      {selectedTree.leafValue.toFixed(4)} →{' '}
                      {selectedTree.contributionLogOdds >= 0 ? '+' : ''}
                      {selectedTree.contributionLogOdds.toFixed(4)} log-odds (
                      {formatImpactPts(selectedTree.contributionPctPts)})
                    </span>
                  </div>

                  <div className="overflow-x-auto max-w-full pb-2 veld-scroll">
                    <div className="min-w-[460px]">
                      <BinaryTreeNodeView node={selectedTree.root} isRoot onActivePath />
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="veld-instrument p-4 text-[12.5px] text-[#4D6B59] dark:text-[#9BC0A8]">
              Trained binary decision tree traces require full 1-year OHLCV trading history. This ticker currently has limited history, so the model ran in lightweight fallback mode.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
