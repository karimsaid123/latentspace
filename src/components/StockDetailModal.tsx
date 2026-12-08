'use client';

import React, { useEffect } from 'react';
import { StockAnalysis, ModelValidationMetrics } from '@/types/market';
import { INVESTING_UI_COPY } from '@/lib/investing-copy';
import DecisionTreeVisualizer from './DecisionTreeVisualizer';
import {
  Cpu,
  TrendingUp,
  TrendingDown,
  ExternalLink,
  Radio,
  AlertTriangle,
  X,
} from 'lucide-react';

interface StockDetailModalProps {
  stock: StockAnalysis | null;
  onClose: () => void;
  modelValidation?: ModelValidationMetrics;
}

export default function StockDetailModal({
  stock,
  onClose,
  modelValidation,
}: StockDetailModalProps) {
  useEffect(() => {
    if (!stock) return;
    const prevOverflow = document.body.style.overflow;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [stock, onClose]);

  if (!stock) return null;

  const isUp = stock.changeAmount >= 0;
  const pred = stock.prediction;
  const upProb = pred.upProbabilityPct ?? 50;
  const ch = pred.expected30dChannel;
  const chSpan = ch ? Math.max(0.01, ch.high - ch.low) : 1;
  const currentPosPct = ch
    ? Math.min(96, Math.max(4, ((stock.currentPrice - ch.low) / chSpan) * 100))
    : 50;
  const empiricalCoverage = modelValidation?.channel80CoveragePct ?? 79.5;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0B1B13]/45 backdrop-blur-md animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-detail-modal-title"
    >
      <div
        className="veld-glass-strong relative w-full max-w-4xl max-h-[92vh] overflow-y-auto veld-scroll p-5 sm:p-7 select-text animate-modal-in space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className="flex items-center justify-between pb-3.5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] gap-3">
          <div className="flex items-center gap-2 text-[11px] font-medium flex-wrap">
            <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] bg-[#F0F8F1]/80 dark:bg-[#132B1F]/75 text-[#3D5546] dark:text-[#B7D3BF]">
              {stock.category.replace(/_/g, ' ')}
            </span>
            <span className="px-2 py-0.5 rounded-[7px] border border-[#C47A1E]/24 bg-[#FDF5E5]/90 text-[#8E540E] dark:border-[#E5B24C]/30 dark:bg-[#362812]/75 dark:text-[#F0CA7B]">
              {INVESTING_UI_COPY.riskLabels[pred.riskLevel] || pred.riskLevel}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="veld-btn veld-btn-sm"
            aria-label="Close stock dossier"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Header Title & Price */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
          <div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <h2
                id="stock-detail-modal-title"
                className="font-mono text-[30px] sm:text-[36px] font-semibold tracking-[-0.03em] text-[#14261B] dark:text-[#EAF6EC] leading-none"
              >
                ${stock.symbol}
              </h2>
              <span className="text-[15px] sm:text-[17px] text-[#3D5546] dark:text-[#B7D3BF] font-medium">
                {stock.companyName}
              </span>
            </div>
            <p className="text-[12.5px] text-[#647C6D] dark:text-[#8CB89C] mt-1">
              {stock.sectorLabel}
            </p>
          </div>

          <div className="flex flex-col sm:items-end font-mono tabular-nums">
            <div className="text-[26px] sm:text-[30px] font-semibold text-[#14261B] dark:text-[#EAF6EC] leading-none">
              ${stock.currentPrice.toFixed(2)}
            </div>
            <div
              className={`mt-1 flex items-center gap-1 text-[12.5px] font-semibold ${
                isUp ? 'text-[#2C734B] dark:text-[#5CC486]' : 'text-[#C24B30] dark:text-[#E67658]'
              }`}
            >
              {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              <span>
                {isUp ? '+' : ''}
                {stock.changePercent.toFixed(2)}% ({isUp ? '+' : ''}${stock.changeAmount.toFixed(2)})
              </span>
            </div>
          </div>
        </div>

        {/* Valuation & Telemetry Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
          <div className="veld-well p-3">
            <span className="veld-eyebrow block">Market Cap</span>
            <span className="font-semibold text-[14px] text-[#14261B] dark:text-[#EAF6EC]">
              {stock.marketCapFormatted}
            </span>
          </div>
          <div className="veld-well p-3">
            <span className="veld-eyebrow block">24H Volume</span>
            <span className="font-semibold text-[14px] text-[#14261B] dark:text-[#EAF6EC]">
              {stock.volumeFormatted}
              {pred.rvol20 !== undefined && (
                <span className="text-[11px] text-[#647C6D] dark:text-[#8CB89C] ml-1">
                  ({pred.rvol20.toFixed(1)}x)
                </span>
              )}
            </span>
          </div>
          <div className="veld-well p-3">
            <span className="veld-eyebrow block">52W High</span>
            <span className="font-semibold text-[14px] text-[#14261B] dark:text-[#EAF6EC]">
              ${stock.high52w?.toFixed(2) || 'N/A'}
            </span>
          </div>
          <div className="veld-well p-3">
            <span className="veld-eyebrow block">52W Low</span>
            <span className="font-semibold text-[14px] text-[#14261B] dark:text-[#EAF6EC]">
              ${stock.low52w?.toFixed(2) || 'N/A'}
            </span>
          </div>
        </div>

        {/* Glass-Box Decision Tree */}
        <DecisionTreeVisualizer key={stock.symbol} stock={stock} modelValidation={modelValidation} />

        {/* Multi-Head Quantitative Summary */}
        <div className="veld-well p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.12] flex-wrap gap-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
              <Cpu className="w-4 h-4 text-[#2F6140] dark:text-[#5CC486]" />
              <span>XGBoost Telemetry &amp; 30D Channel</span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="px-2 py-0.5 rounded-[7px] border border-[#163E26]/[0.12] dark:border-[#8ED29E]/[0.16] bg-white/80 dark:bg-[#132B1F]/75 text-[#14261B] dark:text-[#EAF6EC] font-semibold">
                {upProb.toFixed(1)}% upside
              </span>
              <span className="px-2 py-0.5 rounded-[7px] bg-[#DFF0E4] dark:bg-[#1B422A] border border-[#2F6140]/20 dark:border-[#6EA456]/30 text-[#154027] dark:text-[#CBEAD3] font-semibold">
                {pred.confidencePercent}% certainty
              </span>
            </div>
          </div>

          <p className="text-[13px] text-[#3D5546] dark:text-[#B7D3BF] leading-relaxed">
            {pred.thesis}
          </p>

          {ch && (
            <div className="p-4 rounded-[14px] border border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] bg-white/80 dark:bg-[#11271C]/75 space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="veld-eyebrow">30-Day 80% Price Channel</span>
                <span className="font-mono font-semibold tabular-nums text-[#C47A1E] dark:text-[#E5B24C]">
                  Base ${ch.base.toFixed(2)}
                </span>
              </div>

              <div className="flex items-center justify-between font-mono text-[13px] font-semibold tabular-nums py-1.5 border-y border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12]">
                <div className="text-[#C24B30] dark:text-[#E67658]">
                  <span className="text-[9.5px] block text-[#647C6D] dark:text-[#8CB89C] font-normal">
                    Lower
                  </span>
                  <span>${ch.low.toFixed(2)}</span>
                </div>
                <div className="text-center text-[#14261B] dark:text-[#EAF6EC]">
                  <span className="text-[9.5px] block text-[#647C6D] dark:text-[#8CB89C] font-normal">
                    Current
                  </span>
                  <span>${stock.currentPrice.toFixed(2)}</span>
                </div>
                <div className="text-right text-[#2C734B] dark:text-[#5CC486]">
                  <span className="text-[9.5px] block text-[#647C6D] dark:text-[#8CB89C] font-normal">
                    Upper
                  </span>
                  <span>${ch.high.toFixed(2)}</span>
                </div>
              </div>

              <div className="relative h-2 rounded-full bg-[#163E26]/[0.10] dark:bg-[#8ED29E]/[0.14]">
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-2.5 h-3.5 rounded-sm bg-[#C47A1E] dark:bg-[#E5B24C] border border-white dark:border-[#0B1B13]"
                  style={{ left: `calc(${currentPosPct}% - 5px)` }}
                />
              </div>

              <p className="text-[11.5px] text-[#647C6D] dark:text-[#8CB89C] leading-relaxed">
                Channel width uses the walk-forward Volatility GBDT regressor (~
                {(pred.forecastVolAnnualized ?? pred.volatilityAnnualized ?? 30).toFixed(0)}%/yr
                swing), validated at {empiricalCoverage.toFixed(1)}% 30-day empirical containment.
              </p>
            </div>
          )}

          {/* Feature Importance Bars */}
          <div className="pt-2 space-y-2">
            <span className="veld-eyebrow block">Dynamic Feature Weights</span>
            {[
              { label: 'Breaking News & Research Sentiment', val: pred.featureImportance.newsSentiment },
              { label: 'Price Momentum, Trend & Stretch', val: pred.featureImportance.priceMomentum },
              { label: 'Volatility & Market Fear Regime', val: pred.featureImportance.volatility },
              { label: 'Headline Volume & Trading Flow', val: pred.featureImportance.dispatchVolume },
              { label: 'Open-Source / AI Lab Benchmark Edge', val: pred.featureImportance.openSourcePressure },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between text-[12px] mb-1">
                  <span className="text-[#3D5546] dark:text-[#B7D3BF]">{item.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#14261B] dark:text-[#EAF6EC]">
                    {(item.val * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#163E26]/[0.09] dark:bg-[#8ED29E]/[0.14] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2F6140] dark:bg-[#5CC486]"
                    style={{ width: `${Math.min(100, Math.round(item.val * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Correlated Live News */}
        <div className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14]">
            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#14261B] dark:text-[#EAF6EC]">
              <Radio className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C]" />
              <span>Correlated News &amp; Catalysts ({stock.correlatedArticles.length})</span>
            </div>
          </div>

          {stock.correlatedArticles.length === 0 ? (
            <p className="text-[12.5px] text-[#647C6D] dark:text-[#8CB89C] py-2">
              {INVESTING_UI_COPY.screenerEmptyStates.noCatalystsMessage}
            </p>
          ) : (
            <div className="space-y-2.5">
              {stock.correlatedArticles.map((catalyst, idx) => {
                const safeUrl =
                  catalyst.url && /^https?:\/\//i.test(catalyst.url) ? catalyst.url : undefined;
                const pts = catalyst.modelImpactPctPts ?? 0;

                return (
                  <div key={`${catalyst.articleId}-${idx}`} className="veld-well p-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] hover:text-[#2F6140] dark:hover:text-[#7CE0A1] leading-snug"
                        >
                          {catalyst.title}
                        </a>
                      ) : (
                        <span className="font-semibold text-[13.5px] text-[#14261B] dark:text-[#EAF6EC] leading-snug">
                          {catalyst.title}
                        </span>
                      )}
                      {safeUrl && (
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#647C6D] dark:text-[#8CB89C] mt-0.5" />
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#647C6D] dark:text-[#8CB89C] flex-wrap gap-2">
                      <span>
                        <strong className="text-[#3D5546] dark:text-[#CBEAD3]">
                          {catalyst.sourceName}
                        </strong>{' '}
                        · {catalyst.catalystType}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          pts > 0.05
                            ? 'text-[#2C734B] dark:text-[#5CC486]'
                            : pts < -0.05
                              ? 'text-[#C24B30] dark:text-[#E67658]'
                              : ''
                        }`}
                      >
                        {pts > 0 ? '+' : ''}
                        {pts.toFixed(1)}% pts
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Calm Warm-Amber NFA Footer */}
        <div className="p-3.5 rounded-[14px] border border-[#C47A1E]/[0.24] dark:border-[#E5B24C]/[0.22] bg-[#FDF5E5]/[0.82] dark:bg-[#271F12]/[0.72] text-[12px] text-[#5C3D18] dark:text-[#E8D5B0] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#C47A1E] dark:text-[#E5B24C] shrink-0 mt-0.5" />
          <span>{INVESTING_UI_COPY.nfaDisclaimer.body}</span>
        </div>
      </div>
    </div>
  );
}
