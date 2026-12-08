'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import type {
  ChartCandle,
  ChartTimeframe,
  ForecastConePoint,
  NewsCatalyst,
  StockChartResponse,
} from '@/types/market';
import { triggerWindGust } from '@/lib/meadow-world';
import { RefreshCw, TrendingUp, BarChart2, Newspaper, Sparkles } from 'lucide-react';

export interface ChartHoverState {
  price: number;
  changeAmount: number;
  changePercent: number;
  dateLabel: string;
  candle: ChartCandle;
}

interface InteractiveStockChartProps {
  symbol: string;
  initialCandles: ChartCandle[];
  initialTimeframe: ChartTimeframe;
  currentPrice: number;
  previousClose?: number;
  currency?: string;
  forecastCone?: ForecastConePoint[];
  correlatedArticles?: NewsCatalyst[];
  onHoverPriceChange?: (hover: ChartHoverState | null) => void;
  onTimeframeChange?: (timeframe: ChartTimeframe, data: StockChartResponse) => void;
}

const TIMEFRAMES: ChartTimeframe[] = ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y'];

type ChartMode = 'line' | 'candles';

function computeSmaSeries(candles: ChartCandle[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length < period) return out;
  let rolling = 0;
  for (let i = 0; i < candles.length; i++) {
    rolling += candles[i].close;
    if (i >= period) {
      rolling -= candles[i - period].close;
    }
    if (i >= period - 1) {
      out[i] = rolling / period;
    }
  }
  return out;
}

function computeBollinger(
  candles: ChartCandle[],
  period = 20,
  mult = 2
): { upper: (number | null)[]; lower: (number | null)[]; middle: (number | null)[] } {
  const upper: (number | null)[] = new Array(candles.length).fill(null);
  const lower: (number | null)[] = new Array(candles.length).fill(null);
  const middle = computeSmaSeries(candles, period);

  for (let i = period - 1; i < candles.length; i++) {
    const mean = middle[i];
    if (mean === null) continue;
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = candles[j].close - mean;
      sumSq += diff * diff;
    }
    const std = Math.sqrt(sumSq / period);
    upper[i] = mean + mult * std;
    lower[i] = mean - mult * std;
  }

  return { upper, lower, middle };
}

function formatAxisDate(candle: ChartCandle, timeframe: ChartTimeframe): string {
  const d = new Date(candle.time * 1000);
  if (Number.isNaN(d.getTime())) return candle.date.slice(0, 10);
  if (timeframe === '1D') {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (timeframe === '1W' || timeframe === '1M') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  if (timeframe === '5Y') {
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatFullDate(candle: ChartCandle, timeframe: ChartTimeframe): string {
  const d = new Date(candle.time * 1000);
  if (Number.isNaN(d.getTime())) return candle.date;
  if (timeframe === '1D' || timeframe === '1W') {
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatVolumeCompact(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(Math.round(v));
}

function buildPolylinePath(
  values: (number | null)[],
  xForIdx: (idx: number) => number,
  yForPrice: (p: number) => number
): string {
  let d = '';
  let started = false;
  for (let i = 0; i < values.length; i++) {
    const val = values[i];
    if (val === null || !Number.isFinite(val)) {
      started = false;
      continue;
    }
    const x = xForIdx(i);
    const y = yForPrice(val);
    d += `${started ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
    started = true;
  }
  return d.trim();
}

export default function InteractiveStockChart({
  symbol,
  initialCandles,
  initialTimeframe,
  currentPrice,
  previousClose,
  currency = 'USD',
  forecastCone = [],
  correlatedArticles = [],
  onHoverPriceChange,
  onTimeframeChange,
}: InteractiveStockChartProps) {
  const [activeTimeframe, setActiveTimeframe] = useState<ChartTimeframe>(initialTimeframe);
  const [chartCache, setChartCache] = useState<Partial<Record<ChartTimeframe, ChartCandle[]>>>(() => ({
    [initialTimeframe]: initialCandles,
  }));
  const [isLoadingTf, setIsLoadingTf] = useState(false);
  const [tfError, setTfError] = useState<string | null>(null);

  const [chartMode, setChartMode] = useState<ChartMode>('line');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(false);
  const [showSma200, setShowSma200] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showForecastCone, setShowForecastCone] = useState(forecastCone.length > 0);
  const [showNewsPins, setShowNewsPins] = useState(true);

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoveredNewsPin, setHoveredNewsPin] = useState<{
    candleIdx: number;
    articles: NewsCatalyst[];
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setChartCache({ [initialTimeframe]: initialCandles });
    setActiveTimeframe(initialTimeframe);
    setHoverIdx(null);
    setHoveredNewsPin(null);
    setTfError(null);
  }, [symbol, initialCandles, initialTimeframe]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleSelectTimeframe = useCallback(
    async (tf: ChartTimeframe) => {
      setActiveTimeframe(tf);
      setHoverIdx(null);
      setHoveredNewsPin(null);
      setTfError(null);
      onHoverPriceChange?.(null);

      triggerWindGust({
        xNorm: 0.35,
        yNorm: 0.92,
        strength: 0.5,
        direction: 1,
        tint: 'emerald',
      });

      if (chartCache[tf] && chartCache[tf]!.length > 0) {
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsLoadingTf(true);

      try {
        const res = await fetch(
          `/api/stocks/${encodeURIComponent(symbol)}/chart?timeframe=${encodeURIComponent(tf)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          throw new Error(`Failed to fetch ${tf} chart (${res.status})`);
        }
        const json: StockChartResponse = await res.json();
        const validCandles = Array.isArray(json.candles)
          ? json.candles.filter(
              (c) => Number.isFinite(c.close) && Number.isFinite(c.high) && Number.isFinite(c.low)
            )
          : [];
        setChartCache((prev) => ({ ...prev, [tf]: validCandles }));
        onTimeframeChange?.(tf, json);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setTfError(`Could not load ${tf} candles.`);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingTf(false);
        }
      }
    },
    [chartCache, symbol, onHoverPriceChange, onTimeframeChange]
  );

  const candles = useMemo(() => {
    const raw = chartCache[activeTimeframe] || initialCandles || [];
    return raw.filter((c) => Number.isFinite(c.close) && c.close > 0);
  }, [chartCache, activeTimeframe, initialCandles]);

  const periodBaseline = useMemo(() => {
    if (activeTimeframe === '1D' && previousClose && previousClose > 0) {
      return previousClose;
    }
    return candles[0]?.open || candles[0]?.close || currentPrice || 1;
  }, [activeTimeframe, previousClose, candles, currentPrice]);

  const latestClose = candles[candles.length - 1]?.close ?? currentPrice;
  const periodChangeAmt = latestClose - periodBaseline;
  const periodChangePct = periodBaseline > 0 ? (periodChangeAmt / periodBaseline) * 100 : 0;
  const isPeriodUp = periodChangeAmt >= 0;

  // Veld Deep Velvet Pine botanical LED colors
  const lineColor = isPeriodUp ? '#5CC486' : '#E67658';
  const gradientId = useMemo(
    () => `veld-chart-grad-${symbol.replace(/[^a-zA-Z0-9]/g, '')}-${activeTimeframe}`,
    [symbol, activeTimeframe]
  );

  const sma20 = useMemo(() => (showSma20 ? computeSmaSeries(candles, 20) : []), [candles, showSma20]);
  const sma50 = useMemo(() => (showSma50 ? computeSmaSeries(candles, 50) : []), [candles, showSma50]);
  const sma200 = useMemo(() => (showSma200 ? computeSmaSeries(candles, 200) : []), [candles, showSma200]);
  const bollinger = useMemo(
    () => (showBollinger ? computeBollinger(candles, 20, 2) : null),
    [candles, showBollinger]
  );

  const activeCone = useMemo(() => {
    if (!showForecastCone || !forecastCone || forecastCone.length < 2) return [];
    return forecastCone.filter(
      (pt) => Number.isFinite(pt.base) && Number.isFinite(pt.low) && Number.isFinite(pt.high)
    );
  }, [showForecastCone, forecastCone]);

  const newsMarkers = useMemo(() => {
    if (!showNewsPins || candles.length === 0 || correlatedArticles.length === 0) return [];
    const firstTime = candles[0].time;
    const lastTime = candles[candles.length - 1].time;
    const grouped = new Map<number, NewsCatalyst[]>();

    for (const art of correlatedArticles) {
      const ts = Math.floor(Date.parse(art.publishedAt) / 1000);
      if (!Number.isFinite(ts) || ts < firstTime - 86400 * 2 || ts > lastTime + 86400 * 2) {
        continue;
      }
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < candles.length; i++) {
        const diff = Math.abs(candles[i].time - ts);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      const existing = grouped.get(bestIdx) || [];
      existing.push(art);
      grouped.set(bestIdx, existing);
    }

    return Array.from(grouped.entries()).map(([candleIdx, articles]) => ({
      candleIdx,
      articles,
    }));
  }, [showNewsPins, candles, correlatedArticles]);

  const SVG_W = 900;
  const SVG_H = showVolume ? 410 : 340;
  const PAD_LEFT = 14;
  const PAD_RIGHT = 68;
  const PAD_TOP = 20;
  const PRICE_H = showVolume ? 275 : 285;
  const VOL_GAP = 16;
  const VOL_H = showVolume ? 64 : 0;
  const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT;

  const coneGapPx = activeCone.length > 0 ? 58 : 0;
  const coneWidthPx = activeCone.length > 0 ? Math.round(PLOT_W * 0.17) : 0;
  const candleAreaW = PLOT_W - coneWidthPx - coneGapPx;

  const { minY, maxY, maxVol } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;

    for (const c of candles) {
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
      if (c.volume > mv) mv = c.volume;
    }

    if (bollinger) {
      for (let i = 0; i < candles.length; i++) {
        const u = bollinger.upper[i];
        const l = bollinger.lower[i];
        if (u !== null && u > hi) hi = u;
        if (l !== null && l < lo) lo = l;
      }
    }

    for (const pt of activeCone) {
      if (pt.low < lo) lo = pt.low;
      if (pt.high > hi) hi = pt.high;
    }

    if (activeTimeframe === '1D' && previousClose && previousClose > 0) {
      if (previousClose < lo) lo = previousClose;
      if (previousClose > hi) hi = previousClose;
    }

    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = Math.max(0, currentPrice * 0.9);
      hi = currentPrice * 1.1 || 100;
    }

    const span = Math.max(hi - lo, hi * 0.02, 0.5);
    return {
      minY: Math.max(0, lo - span * 0.08),
      maxY: hi + span * 0.08,
      maxVol: mv,
    };
  }, [candles, bollinger, activeCone, activeTimeframe, previousClose, currentPrice]);

  const xForIdx = useCallback(
    (idx: number) => {
      if (candles.length <= 1) return PAD_LEFT + candleAreaW / 2;
      return PAD_LEFT + (idx / (candles.length - 1)) * candleAreaW;
    },
    [candles.length, candleAreaW]
  );

  const yForPrice = useCallback(
    (price: number) => {
      const span = Math.max(0.0001, maxY - minY);
      const ratio = (price - minY) / span;
      return PAD_TOP + PRICE_H - ratio * PRICE_H;
    },
    [maxY, minY, PRICE_H]
  );

  const { linePath, areaPath } = useMemo(() => {
    if (candles.length === 0) return { linePath: '', areaPath: '' };
    const pts = candles.map((c, i) => `${xForIdx(i).toFixed(1)},${yForPrice(c.close).toFixed(1)}`);
    const lp = `M${pts.join(' L')}`;
    const firstX = xForIdx(0).toFixed(1);
    const lastX = xForIdx(candles.length - 1).toFixed(1);
    const bottomY = (PAD_TOP + PRICE_H).toFixed(1);
    const ap = `${lp} L${lastX},${bottomY} L${firstX},${bottomY} Z`;
    return { linePath: lp, areaPath: ap };
  }, [candles, xForIdx, yForPrice, PRICE_H]);

  const coneGeometry = useMemo(() => {
    if (activeCone.length < 2 || candles.length === 0) return null;
    const startX = xForIdx(candles.length - 1);
    const maxDay = Math.max(1, activeCone[activeCone.length - 1].dayOffset || 30);
    const xForCone = (dayOffset: number) => startX + (dayOffset / maxDay) * coneWidthPx;

    const upperPts = activeCone.map(
      (pt) => `${xForCone(pt.dayOffset).toFixed(1)},${yForPrice(pt.high).toFixed(1)}`
    );
    const lowerPts = [...activeCone]
      .reverse()
      .map((pt) => `${xForCone(pt.dayOffset).toFixed(1)},${yForPrice(pt.low).toFixed(1)}`);
    const polygonPath = `M${upperPts.join(' L')} L${lowerPts.join(' L')} Z`;
    const basePath = `M${activeCone
      .map((pt) => `${xForCone(pt.dayOffset).toFixed(1)},${yForPrice(pt.base).toFixed(1)}`)
      .join(' L')}`;
    const upperLinePath = `M${upperPts.join(' L')}`;
    const lowerLinePath = `M${activeCone
      .map((pt) => `${xForCone(pt.dayOffset).toFixed(1)},${yForPrice(pt.low).toFixed(1)}`)
      .join(' L')}`;

    const lastPt = activeCone[activeCone.length - 1];
    return {
      polygonPath,
      basePath,
      upperLinePath,
      lowerLinePath,
      endX: xForCone(lastPt.dayOffset),
      highY: yForPrice(lastPt.high),
      baseY: yForPrice(lastPt.base),
      lowY: yForPrice(lastPt.low),
      lastPt,
    };
  }, [activeCone, candles.length, xForIdx, coneWidthPx, yForPrice]);

  const handlePointerScrub = useCallback(
    (clientX: number) => {
      if (!svgRef.current || candles.length === 0) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const relSvgX = ((clientX - rect.left) / rect.width) * SVG_W;
      const clampedX = Math.max(PAD_LEFT, Math.min(PAD_LEFT + candleAreaW, relSvgX));
      const ratio = candleAreaW > 0 ? (clampedX - PAD_LEFT) / candleAreaW : 0;
      const idx = Math.max(
        0,
        Math.min(candles.length - 1, Math.round(ratio * (candles.length - 1)))
      );
      setHoverIdx(idx);

      const c = candles[idx];
      const delta = c.close - periodBaseline;
      const pct = periodBaseline > 0 ? (delta / periodBaseline) * 100 : 0;
      onHoverPriceChange?.({
        price: c.close,
        changeAmount: delta,
        changePercent: pct,
        dateLabel: formatFullDate(c, activeTimeframe),
        candle: c,
      });
    },
    [candles, candleAreaW, periodBaseline, activeTimeframe, onHoverPriceChange]
  );

  const clearHover = useCallback(() => {
    setHoverIdx(null);
    onHoverPriceChange?.(null);
  }, [onHoverPriceChange]);

  const activeCandle = hoverIdx !== null ? candles[hoverIdx] : candles[candles.length - 1];
  const activeDelta = activeCandle ? activeCandle.close - periodBaseline : periodChangeAmt;
  const activeDeltaPct = periodBaseline > 0 ? (activeDelta / periodBaseline) * 100 : periodChangePct;

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      ticks.push(minY + ((maxY - minY) * i) / steps);
    }
    return ticks;
  }, [minY, maxY]);

  const xTickIndices = useMemo(() => {
    if (candles.length <= 1) return [0];
    const count = Math.min(6, candles.length);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      out.push(Math.round((i * (candles.length - 1)) / (count - 1)));
    }
    return Array.from(new Set(out));
  }, [candles.length]);

  const candleWidth = Math.max(
    2,
    Math.min(11, (candleAreaW / Math.max(1, candles.length)) * 0.65)
  );

  return (
    <div className="veld-instrument overflow-hidden h-full flex flex-col">
      {/* Top Bar: Timeframes + Chart Mode + Overlays + Live OHLCV HUD */}
      <div className="p-4 sm:p-5 border-b border-[#8ED29E]/[0.14] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Timeframe Selector Pills */}
          <div
            className="inline-flex items-center gap-1 rounded-[11px] bg-[#08150E]/70 p-1 border border-[#8ED29E]/[0.14]"
            role="tablist"
            aria-label="Chart timeframe"
          >
            {TIMEFRAMES.map((tf) => {
              const isSelected = activeTimeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectTimeframe(tf)}
                  className={`px-2.5 py-1 rounded-[8px] font-mono text-[11.5px] font-semibold tabular-nums transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#2C6B46] text-[#F2FAF4] shadow-[inset_0_1px_0_rgba(206,244,214,0.28)] ring-1 ring-[#8ED29E]/30'
                      : 'text-[#96BCA4] hover:text-[#EAF6EC] hover:bg-[#1A3929]/60'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
            {isLoadingTf && (
              <span className="inline-flex items-center gap-1 px-2 font-mono text-[10px] text-[#8CB89C]">
                <RefreshCw className="w-3 h-3 animate-spin text-[#58B4D4]" />
                Loading
              </span>
            )}
          </div>

          {/* Chart Mode Switch: Area vs Candles */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setChartMode('line')}
              className={`veld-btn-pine !h-8 !px-2.5 text-[11.5px] ${
                chartMode === 'line'
                  ? '!border-[#72C8A4]/45 !bg-[#285E3E]/90 !text-[#F7FDF7]'
                  : 'opacity-65 hover:opacity-100'
              }`}
              title="Trading212 Area Line Chart"
            >
              <TrendingUp className="w-3.5 h-3.5 text-[#5CC486]" />
              <span>Area</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('candles')}
              className={`veld-btn-pine !h-8 !px-2.5 text-[11.5px] ${
                chartMode === 'candles'
                  ? '!border-[#72C8A4]/45 !bg-[#285E3E]/90 !text-[#F7FDF7]'
                  : 'opacity-65 hover:opacity-100'
              }`}
              title="OHLC Candlestick Chart"
            >
              <BarChart2 className="w-3.5 h-3.5 text-[#58B4D4]" />
              <span>Candles</span>
            </button>
          </div>
        </div>

        {/* Overlay Toggles Row */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="veld-eyebrow !text-[#8CB89C] mr-1">Overlays</span>
          {[
            { label: 'SMA 20', active: showSma20, toggle: () => setShowSma20((v) => !v), dot: '#E5B24C' },
            { label: 'SMA 50', active: showSma50, toggle: () => setShowSma50((v) => !v), dot: '#58B4D4' },
            { label: 'SMA 200', active: showSma200, toggle: () => setShowSma200((v) => !v), dot: '#8CB0C4' },
            { label: 'BB (20,2σ)', active: showBollinger, toggle: () => setShowBollinger((v) => !v), dot: '#72C8A4' },
            { label: 'Volume', active: showVolume, toggle: () => setShowVolume((v) => !v), dot: '#5CC486' },
          ].map((ov) => (
            <button
              key={ov.label}
              type="button"
              onClick={ov.toggle}
              className={`px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                ov.active
                  ? 'border-[#8ED29E]/30 bg-[#1B422C]/75 text-[#EAF6EC]'
                  : 'border-[#8ED29E]/12 bg-[#0B1B13]/40 text-[#7EA38D] hover:text-[#CFE5D6] hover:border-[#8ED29E]/24'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: ov.active ? ov.dot : 'rgba(142, 210, 158, 0.28)' }}
              />
              <span>{ov.label}</span>
            </button>
          ))}

          {forecastCone.length > 0 && (
            <button
              type="button"
              onClick={() => setShowForecastCone((v) => !v)}
              className={`px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                showForecastCone
                  ? 'border-[#E5B24C]/45 bg-[#E5B24C]/18 text-[#F7DF9F]'
                  : 'border-[#8ED29E]/12 bg-[#0B1B13]/40 text-[#7EA38D] hover:text-[#CFE5D6]'
              }`}
            >
              <Sparkles className="w-3 h-3 text-[#E5B24C]" />
              <span>30D Cone</span>
            </button>
          )}

          {correlatedArticles.length > 0 && (
            <button
              type="button"
              onClick={() => setShowNewsPins((v) => !v)}
              className={`px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
                showNewsPins
                  ? 'border-[#8ED29E]/30 bg-[#1B422C]/75 text-[#EAF6EC]'
                  : 'border-[#8ED29E]/12 bg-[#0B1B13]/40 text-[#7EA38D] hover:text-[#CFE5D6]'
              }`}
            >
              <Newspaper className="w-3 h-3 text-[#E5B24C]" />
              <span>News Pins</span>
            </button>
          )}
        </div>

        {/* Live OHLCV Crosshair HUD */}
        {activeCandle && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#8ED29E]/[0.12] font-mono text-[11px] tabular-nums">
            <div className="flex items-center gap-3 flex-wrap text-[#9AC0A8]">
              <span className="font-semibold text-[#CBEAD3]">
                {hoverIdx !== null ? formatFullDate(activeCandle, activeTimeframe) : `${activeTimeframe} Latest`}
              </span>
              <span>
                O <strong className="text-[#EAF6EC]">${activeCandle.open.toFixed(2)}</strong>
              </span>
              <span>
                H <strong className="text-[#EAF6EC]">${activeCandle.high.toFixed(2)}</strong>
              </span>
              <span>
                L <strong className="text-[#EAF6EC]">${activeCandle.low.toFixed(2)}</strong>
              </span>
              <span>
                C <strong className="text-[#EAF6EC]">${activeCandle.close.toFixed(2)}</strong>
              </span>
              <span>
                Vol <strong className="text-[#EAF6EC]">{formatVolumeCompact(activeCandle.volume)}</strong>
              </span>
            </div>

            <div
              className={`font-semibold ${
                activeDelta >= 0 ? 'text-[#5CC486]' : 'text-[#E67658]'
              }`}
            >
              {activeDelta >= 0 ? '+' : ''}
              {activeDelta.toFixed(2)} ({activeDeltaPct >= 0 ? '+' : ''}
              {activeDeltaPct.toFixed(2)}% {activeTimeframe})
            </div>
          </div>
        )}
      </div>

      {/* Main SVG Interactive Plot on Deep Velvet Pine */}
      <div className="relative p-3 sm:p-4 bg-[#0B1912]/70 flex-1 flex flex-col justify-between">
        {tfError && (
          <div className="mb-3 px-3 py-2 rounded-[10px] border border-[#E67658]/35 bg-[#E67658]/15 text-[#FAD4C8] text-[12px] flex items-center justify-between">
            <span>{tfError}</span>
            <button
              type="button"
              onClick={() => handleSelectTimeframe(activeTimeframe)}
              className="underline font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {candles.length === 0 ? (
          <div className="h-[320px] flex items-center justify-center text-xs font-mono text-[#8CB89C]">
            No historical price candles available for {activeTimeframe}
          </div>
        ) : (
          <div className="relative select-none touch-none">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className="w-full h-auto block cursor-crosshair text-[#EAF6EC]"
              role="img"
              aria-label={`${symbol} ${activeTimeframe} interactive price chart`}
              onPointerMove={(e) => handlePointerScrub(e.clientX)}
              onPointerDown={(e) => handlePointerScrub(e.clientX)}
              onPointerLeave={clearHover}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineColor} stopOpacity="0.30" />
                  <stop offset="100%" stopColor={lineColor} stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Price Gridlines + Y-axis labels */}
              {yTicks.map((val, idx) => {
                const y = yForPrice(val);
                return (
                  <g key={idx}>
                    <line
                      x1={PAD_LEFT}
                      y1={y}
                      x2={SVG_W - PAD_RIGHT}
                      y2={y}
                      stroke="#8ED29E"
                      strokeOpacity="0.11"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={SVG_W - PAD_RIGHT + 8}
                      y={y + 3}
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                      fill="#9BC0A8"
                    >
                      ${val >= 1000 ? val.toFixed(0) : val.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* 1D Previous Close Reference Line */}
              {activeTimeframe === '1D' && previousClose && previousClose > 0 && (
                <line
                  x1={PAD_LEFT}
                  y1={yForPrice(previousClose)}
                  x2={PAD_LEFT + candleAreaW}
                  y2={yForPrice(previousClose)}
                  stroke="#E5B24C"
                  strokeOpacity="0.60"
                  strokeDasharray="4 4"
                  strokeWidth="1.2"
                />
              )}

              {/* Bollinger Band Envelope */}
              {bollinger && (
                <g>
                  <path
                    d={buildPolylinePath(bollinger.upper, xForIdx, yForPrice)}
                    fill="none"
                    stroke="#72C8A4"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    strokeOpacity="0.6"
                  />
                  <path
                    d={buildPolylinePath(bollinger.lower, xForIdx, yForPrice)}
                    fill="none"
                    stroke="#72C8A4"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    strokeOpacity="0.6"
                  />
                </g>
              )}

              {/* Primary Price Series: Area Line OR Candlesticks */}
              {chartMode === 'line' ? (
                <g>
                  <path d={areaPath} fill={`url(#${gradientId})`} />
                  <path
                    d={linePath}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth="2.3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              ) : (
                <g>
                  {candles.map((c, i) => {
                    const x = xForIdx(i);
                    const yHigh = yForPrice(c.high);
                    const yLow = yForPrice(c.low);
                    const yOpen = yForPrice(c.open);
                    const yClose = yForPrice(c.close);
                    const up = c.close >= c.open;
                    const color = up ? '#5CC486' : '#E67658';
                    const bodyTop = Math.min(yOpen, yClose);
                    const bodyH = Math.max(1.6, Math.abs(yClose - yOpen));
                    return (
                      <g key={c.time + '-' + i}>
                        <line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth="1.25" />
                        <rect
                          x={x - candleWidth / 2}
                          y={bodyTop}
                          width={candleWidth}
                          height={bodyH}
                          rx="1"
                          fill={color}
                          fillOpacity={up ? '0.9' : '0.92'}
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Moving Average Overlays */}
              {showSma20 && sma20.length > 0 && (
                <path
                  d={buildPolylinePath(sma20, xForIdx, yForPrice)}
                  fill="none"
                  stroke="#E5B24C"
                  strokeWidth="1.4"
                  strokeOpacity="0.9"
                />
              )}
              {showSma50 && sma50.length > 0 && (
                <path
                  d={buildPolylinePath(sma50, xForIdx, yForPrice)}
                  fill="none"
                  stroke="#58B4D4"
                  strokeWidth="1.4"
                  strokeOpacity="0.9"
                />
              )}
              {showSma200 && sma200.length > 0 && (
                <path
                  d={buildPolylinePath(sma200, xForIdx, yForPrice)}
                  fill="none"
                  stroke="#8CB0C4"
                  strokeWidth="1.5"
                  strokeOpacity="0.88"
                />
              )}

              {/* XGBoost 30-Day Forecast Cone */}
              {coneGeometry && (
                <g>
                  <line
                    x1={xForIdx(candles.length - 1)}
                    y1={PAD_TOP}
                    x2={xForIdx(candles.length - 1)}
                    y2={PAD_TOP + PRICE_H}
                    stroke="#E5B24C"
                    strokeOpacity="0.40"
                    strokeDasharray="2 3"
                  />
                  <path d={coneGeometry.polygonPath} fill="#E5B24C" fillOpacity="0.14" />
                  <path
                    d={coneGeometry.upperLinePath}
                    fill="none"
                    stroke="#72C8A4"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    strokeOpacity="0.82"
                  />
                  <path
                    d={coneGeometry.lowerLinePath}
                    fill="none"
                    stroke="#E67658"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    strokeOpacity="0.82"
                  />
                  <path
                    d={coneGeometry.basePath}
                    fill="none"
                    stroke="#E5B24C"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                  />

                  <circle cx={coneGeometry.endX} cy={coneGeometry.highY} r="3" fill="#72C8A4" />
                  <circle cx={coneGeometry.endX} cy={coneGeometry.baseY} r="3.5" fill="#E5B24C" />
                  <circle cx={coneGeometry.endX} cy={coneGeometry.lowY} r="3" fill="#E67658" />

                  <g>
                    <rect
                      x={coneGeometry.endX + 6}
                      y={coneGeometry.highY - 7.5}
                      width="46"
                      height="15"
                      rx="4"
                      fill="#2C734B"
                    />
                    <text
                      x={coneGeometry.endX + 10}
                      y={coneGeometry.highY + 3}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      fill="#EAF6EC"
                    >
                      ${coneGeometry.lastPt.high.toFixed(0)}
                    </text>
                  </g>

                  <g>
                    <rect
                      x={coneGeometry.endX + 6}
                      y={coneGeometry.baseY - 7.5}
                      width="46"
                      height="15"
                      rx="4"
                      fill="#E5B24C"
                    />
                    <text
                      x={coneGeometry.endX + 10}
                      y={coneGeometry.baseY + 3}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="800"
                      fill="#0B1B13"
                    >
                      ${coneGeometry.lastPt.base.toFixed(0)}
                    </text>
                  </g>

                  <g>
                    <rect
                      x={coneGeometry.endX + 6}
                      y={coneGeometry.lowY - 7.5}
                      width="46"
                      height="15"
                      rx="4"
                      fill="#C24B30"
                    />
                    <text
                      x={coneGeometry.endX + 10}
                      y={coneGeometry.lowY + 3}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      fill="#FFF8F5"
                    >
                      ${coneGeometry.lastPt.low.toFixed(0)}
                    </text>
                  </g>
                </g>
              )}

              {/* News Catalyst Pins */}
              {newsMarkers.map((pin) => {
                const x = xForIdx(pin.candleIdx);
                const y = PAD_TOP + PRICE_H - 6;
                const lead = pin.articles[0];
                const pinColor =
                  lead.sentimentLabel === 'BULLISH' || lead.sentiment >= 0.15
                    ? '#5CC486'
                    : lead.sentimentLabel === 'BEARISH' || lead.sentiment <= -0.15
                      ? '#E67658'
                      : '#E5B24C';
                return (
                  <g
                    key={pin.candleIdx}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNewsPin(pin)}
                    onMouseLeave={() => setHoveredNewsPin(null)}
                  >
                    <circle cx={x} cy={y} r="6" fill={pinColor} fillOpacity="0.25" />
                    <circle cx={x} cy={y} r="3" fill={pinColor} stroke="#0B1B13" strokeWidth="1" />
                  </g>
                );
              })}

              {/* Volume Histogram Sub-Panel */}
              {showVolume && (
                <g>
                  <line
                    x1={PAD_LEFT}
                    y1={PAD_TOP + PRICE_H + VOL_GAP - 4}
                    x2={SVG_W - PAD_RIGHT}
                    y2={PAD_TOP + PRICE_H + VOL_GAP - 4}
                    stroke="#8ED29E"
                    strokeOpacity="0.14"
                  />
                  {candles.map((c, i) => {
                    const x = xForIdx(i);
                    const h = maxVol > 0 ? Math.max(1, (c.volume / maxVol) * VOL_H) : 1;
                    const y = PAD_TOP + PRICE_H + VOL_GAP + (VOL_H - h);
                    const up = c.close >= c.open;
                    return (
                      <rect
                        key={`v-${c.time}-${i}`}
                        x={x - candleWidth / 2}
                        y={y}
                        width={candleWidth}
                        height={h}
                        rx="0.8"
                        fill={up ? '#5CC486' : '#E67658'}
                        fillOpacity="0.34"
                      />
                    );
                  })}
                  <text
                    x={SVG_W - PAD_RIGHT + 8}
                    y={PAD_TOP + PRICE_H + VOL_GAP + 10}
                    fontSize="9"
                    fontFamily="var(--font-mono)"
                    fill="#7EA38D"
                  >
                    VOL
                  </text>
                </g>
              )}

              {/* X-Axis Date Labels */}
              {xTickIndices.map((idx) => {
                const c = candles[idx];
                if (!c) return null;
                const x = xForIdx(idx);
                return (
                  <text
                    key={`xt-${idx}`}
                    x={x}
                    y={SVG_H - 6}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontFamily="var(--font-mono)"
                    fill="#8CB89C"
                  >
                    {formatAxisDate(c, activeTimeframe)}
                  </text>
                );
              })}

              {coneGeometry && (
                <text
                  x={coneGeometry.endX}
                  y={SVG_H - 6}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                  fontWeight="700"
                  fill="#E5B24C"
                >
                  +30D
                </text>
              )}

              {/* Interactive Crosshair Overlay */}
              {hoverIdx !== null && candles[hoverIdx] && (
                <g pointerEvents="none">
                  <line
                    x1={xForIdx(hoverIdx)}
                    y1={PAD_TOP}
                    x2={xForIdx(hoverIdx)}
                    y2={PAD_TOP + PRICE_H + (showVolume ? VOL_GAP + VOL_H : 0)}
                    stroke="#CBEAD3"
                    strokeOpacity="0.40"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={PAD_LEFT}
                    y1={yForPrice(candles[hoverIdx].close)}
                    x2={SVG_W - PAD_RIGHT}
                    y2={yForPrice(candles[hoverIdx].close)}
                    stroke="#CBEAD3"
                    strokeOpacity="0.30"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={xForIdx(hoverIdx)}
                    cy={yForPrice(candles[hoverIdx].close)}
                    r="5"
                    fill={lineColor}
                    stroke="#0B1B13"
                    strokeWidth="2"
                  />
                  <rect
                    x={SVG_W - PAD_RIGHT + 3}
                    y={yForPrice(candles[hoverIdx].close) - 9}
                    width={PAD_RIGHT - 6}
                    height="18"
                    rx="4"
                    fill="#2C6B46"
                  />
                  <text
                    x={SVG_W - PAD_RIGHT + 8}
                    y={yForPrice(candles[hoverIdx].close) + 3.5}
                    fontSize="9.5"
                    fontFamily="var(--font-mono)"
                    fontWeight="700"
                    fill="#F2FAF4"
                  >
                    ${candles[hoverIdx].close.toFixed(2)}
                  </text>
                </g>
              )}
            </svg>

            {/* Hovered News Catalyst Pin Preview Card */}
            {hoveredNewsPin && hoveredNewsPin.articles[0] && (
              <div className="mt-2.5 p-3 rounded-[12px] border border-[#E5B24C]/40 bg-[#142F21]/95 text-xs shadow-lg">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-semibold uppercase text-[#E5B24C]">
                  <span>
                    News Catalyst ({hoveredNewsPin.articles.length}) ·{' '}
                    {hoveredNewsPin.articles[0].sourceName}
                  </span>
                  {hoveredNewsPin.articles[0].modelImpactPctPts !== undefined && (
                    <span className="tabular-nums">
                      {hoveredNewsPin.articles[0].modelImpactPctPts >= 0 ? '+' : ''}
                      {hoveredNewsPin.articles[0].modelImpactPctPts.toFixed(1)}% pts
                    </span>
                  )}
                </div>
                <p className="font-sans font-medium text-[#EAF6EC] mt-1 line-clamp-2">
                  {hoveredNewsPin.articles[0].title}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Legend Footer */}
        <div className="mt-2.5 pt-2.5 border-t border-[#8ED29E]/[0.12] flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#8CB89C] tabular-nums">
          <span>Scrub chart to inspect OHLCV ({currency}) · Shaded gold cone = 30D 80% range</span>
          {activeCone.length > 0 && (
            <span className="font-semibold text-[#EAF6EC]">
              30D Range: ${activeCone[activeCone.length - 1].low.toFixed(2)} — $
              {activeCone[activeCone.length - 1].base.toFixed(2)} — $
              {activeCone[activeCone.length - 1].high.toFixed(2)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
