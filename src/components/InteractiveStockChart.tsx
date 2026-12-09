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
import {
  RefreshCw,
  TrendingUp,
  BarChart2,
  Newspaper,
  Sparkles,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';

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
  if (timeframe === '5Y') {
    const mon = d.toLocaleDateString('en-US', { month: 'short' });
    const yr = String(d.getFullYear()).slice(-2);
    return `${mon} '${yr}`;
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatFullDate(candle: ChartCandle, timeframe: ChartTimeframe): string {
  const d = new Date(candle.time * 1000);
  if (Number.isNaN(d.getTime())) return candle.date;
  if (timeframe === '1D') {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  if (timeframe === '1W' || timeframe === '1M') {
    const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const time = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${day} · ${time}`;
  }
  if (timeframe === '5Y') {
    const mon = d.toLocaleDateString('en-US', { month: 'short' });
    const yr = String(d.getFullYear()).slice(-2);
    return `${mon} '${yr}`;
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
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
  startIdx: number,
  endIdx: number,
  xForIdx: (idx: number) => number,
  yForPrice: (p: number) => number
): string {
  let d = '';
  let started = false;
  const from = Math.max(0, startIdx);
  const to = Math.min(values.length - 1, endIdx);
  for (let i = from; i <= to; i++) {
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
  const [selectedTimeframe, setSelectedTimeframe] = useState<ChartTimeframe>(initialTimeframe);
  const [displayedTimeframe, setDisplayedTimeframe] = useState<ChartTimeframe>(initialTimeframe);
  const [chartCache, setChartCache] = useState<Partial<Record<ChartTimeframe, ChartCandle[]>>>(() => ({
    [initialTimeframe]: initialCandles,
  }));
  const [loadingTimeframe, setLoadingTimeframe] = useState<ChartTimeframe | null>(null);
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

  const [viewRange, setViewRange] = useState<[number, number]>(() => [
    0,
    Math.max(0, initialCandles.length - 1),
  ]);
  const [isPanning, setIsPanning] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const plotContainerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const dragRef = useRef<{
    active: boolean;
    didDrag: boolean;
    startX: number;
    startY: number;
    lockAxis: 'none' | 'x' | 'y';
    startViewStart: number;
    startViewEnd: number;
  }>({
    active: false,
    didDrag: false,
    startX: 0,
    startY: 0,
    lockAxis: 'none',
    startViewStart: 0,
    startViewEnd: 0,
  });
  const pinchRef = useRef<{
    active: boolean;
    lastDist: number;
  }>({ active: false, lastDist: 0 });

  useEffect(() => {
    abortRef.current?.abort();
    requestSeqRef.current += 1;
    setChartCache({ [initialTimeframe]: initialCandles });
    setSelectedTimeframe(initialTimeframe);
    setDisplayedTimeframe(initialTimeframe);
    setLoadingTimeframe(null);
    setHoverIdx(null);
    setHoveredNewsPin(null);
    setTfError(null);
    setViewRange([0, Math.max(0, initialCandles.length - 1)]);
  }, [symbol, initialCandles, initialTimeframe]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleSelectTimeframe = useCallback(
    async (tf: ChartTimeframe) => {
      setSelectedTimeframe(tf);
      setTfError(null);

      triggerWindGust({
        xNorm: 0.35,
        yNorm: 0.92,
        strength: 0.5,
        direction: 1,
        tint: 'emerald',
      });

      const cached = chartCache[tf];
      if (cached && cached.length > 0) {
        abortRef.current?.abort();
        requestSeqRef.current += 1;
        setLoadingTimeframe(null);
        setDisplayedTimeframe(tf);
        setHoverIdx(null);
        setHoveredNewsPin(null);
        onHoverPriceChange?.(null);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const reqId = ++requestSeqRef.current;
      setLoadingTimeframe(tf);

      try {
        const res = await fetch(
          `/api/stocks/${encodeURIComponent(symbol)}/chart?timeframe=${encodeURIComponent(tf)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          throw new Error(`Failed to fetch ${tf} chart (${res.status})`);
        }
        const json: StockChartResponse = await res.json();
        if (reqId !== requestSeqRef.current || controller.signal.aborted) return;

        const validCandles = Array.isArray(json.candles)
          ? json.candles.filter(
              (c) => Number.isFinite(c.close) && Number.isFinite(c.high) && Number.isFinite(c.low)
            )
          : [];
        setChartCache((prev) => ({ ...prev, [tf]: validCandles }));
        setDisplayedTimeframe(tf);
        setHoverIdx(null);
        setHoveredNewsPin(null);
        onHoverPriceChange?.(null);
        onTimeframeChange?.(tf, json);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (reqId !== requestSeqRef.current) return;
        setTfError(`Could not load ${tf} candles.`);
      } finally {
        if (reqId === requestSeqRef.current && !controller.signal.aborted) {
          setLoadingTimeframe(null);
        }
      }
    },
    [chartCache, symbol, onHoverPriceChange, onTimeframeChange]
  );

  const candles = useMemo(() => {
    const raw = chartCache[displayedTimeframe] || initialCandles || [];
    return raw.filter((c) => Number.isFinite(c.close) && c.close > 0);
  }, [chartCache, displayedTimeframe, initialCandles]);

  // Reset visible window whenever symbol, displayed timeframe, or candle count changes
  useEffect(() => {
    setViewRange([0, Math.max(0, candles.length - 1)]);
  }, [symbol, displayedTimeframe, candles.length]);

  const maxIdx = Math.max(0, candles.length - 1);
  const viewStart = Math.max(0, Math.min(viewRange[0], maxIdx));
  const viewEnd = Math.max(viewStart, Math.min(viewRange[1], maxIdx));
  const visibleCount = Math.max(1, viewEnd - viewStart + 1);
  const minWindow = Math.min(12, Math.max(1, candles.length));
  const isZoomed = candles.length > 1 && (viewStart > 0 || viewEnd < maxIdx);
  const isAtRightEdge = candles.length === 0 || viewEnd >= maxIdx;

  // Sanity-guard 1D previousClose against stale/unadjusted split chartPreviousClose outliers
  const safePrevClose = useMemo(() => {
    if (displayedTimeframe !== '1D' || !previousClose || previousClose <= 0) return null;
    const refPrice = candles[0]?.open || candles[candles.length - 1]?.close || currentPrice;
    if (!refPrice || refPrice <= 0) return previousClose;
    const ratio = previousClose / refPrice;
    return ratio >= 0.5 && ratio <= 2.0 ? previousClose : null;
  }, [displayedTimeframe, previousClose, candles, currentPrice]);

  const periodBaseline = useMemo(() => {
    if (safePrevClose !== null) {
      return safePrevClose;
    }
    return candles[0]?.open || candles[0]?.close || currentPrice || 1;
  }, [safePrevClose, candles, currentPrice]);

  const latestClose = candles[candles.length - 1]?.close ?? currentPrice;
  const periodChangeAmt = latestClose - periodBaseline;
  const periodChangePct = periodBaseline > 0 ? (periodChangeAmt / periodBaseline) * 100 : 0;
  const isPeriodUp = periodChangeAmt >= 0;

  // Crisp botanical chart colors that stay high-contrast on both clean white and dark surfaces
  const lineColor = isPeriodUp ? '#248A53' : '#D64E34';
  const cleanSym = symbol.replace(/[^a-zA-Z0-9]/g, '');
  const gradientId = useMemo(
    () => `veld-chart-grad-${cleanSym}-${displayedTimeframe}`,
    [cleanSym, displayedTimeframe]
  );
  const clipId = useMemo(
    () => `veld-chart-clip-${cleanSym}-${displayedTimeframe}`,
    [cleanSym, displayedTimeframe]
  );

  const sma20 = useMemo(() => (showSma20 ? computeSmaSeries(candles, 20) : []), [candles, showSma20]);
  const sma50 = useMemo(() => (showSma50 ? computeSmaSeries(candles, 50) : []), [candles, showSma50]);
  const sma200 = useMemo(() => (showSma200 ? computeSmaSeries(candles, 200) : []), [candles, showSma200]);
  const bollinger = useMemo(
    () => (showBollinger ? computeBollinger(candles, 20, 2) : null),
    [candles, showBollinger]
  );

  const coneAllowedTimeframe = displayedTimeframe !== '1D' && displayedTimeframe !== '1W';
  const activeCone = useMemo(() => {
    if (
      !showForecastCone ||
      !coneAllowedTimeframe ||
      !isAtRightEdge ||
      !forecastCone ||
      forecastCone.length < 2
    ) {
      return [];
    }
    return forecastCone.filter(
      (pt) => Number.isFinite(pt.base) && Number.isFinite(pt.low) && Number.isFinite(pt.high)
    );
  }, [showForecastCone, coneAllowedTimeframe, isAtRightEdge, forecastCone]);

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

    return Array.from(grouped.entries())
      .filter(([candleIdx]) => candleIdx >= viewStart && candleIdx <= viewEnd)
      .map(([candleIdx, articles]) => ({
        candleIdx,
        articles,
      }));
  }, [showNewsPins, candles, correlatedArticles, viewStart, viewEnd]);

  const SVG_W = isCompactViewport ? 540 : 900;
  const SVG_H = isCompactViewport ? (showVolume ? 380 : 320) : showVolume ? 410 : 340;
  const PAD_LEFT = isCompactViewport ? 10 : 14;
  const PAD_RIGHT = isCompactViewport ? 58 : 68;
  const PAD_TOP = 20;
  const PRICE_H = isCompactViewport ? (showVolume ? 245 : 265) : showVolume ? 275 : 285;
  const VOL_GAP = 16;
  const VOL_H = showVolume ? (isCompactViewport ? 56 : 64) : 0;
  const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT;

  const coneGapPx = activeCone.length > 0 ? 58 : 0;
  const coneWidthPx = activeCone.length > 0 ? Math.round(PLOT_W * 0.17) : 0;
  const candleAreaW = PLOT_W - coneWidthPx - coneGapPx;

  // Dynamic Y-Axis Auto-Scale strictly from the currently visible slice
  const { minY, maxY, maxVol } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 1;

    for (let i = viewStart; i <= viewEnd && i < candles.length; i++) {
      const c = candles[i];
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
      if (c.volume > mv) mv = c.volume;

      if (bollinger) {
        const u = bollinger.upper[i];
        const l = bollinger.lower[i];
        if (u !== null && u > hi) hi = u;
        if (l !== null && l < lo) lo = l;
      }
      if (showSma20 && sma20[i] !== null && sma20[i] !== undefined) {
        const v = sma20[i]!;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (showSma50 && sma50[i] !== null && sma50[i] !== undefined) {
        const v = sma50[i]!;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (showSma200 && sma200[i] !== null && sma200[i] !== undefined) {
        const v = sma200[i]!;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }

    for (const pt of activeCone) {
      if (pt.low < lo) lo = pt.low;
      if (pt.high > hi) hi = pt.high;
    }

    if (safePrevClose !== null) {
      if (safePrevClose < lo) lo = safePrevClose;
      if (safePrevClose > hi) hi = safePrevClose;
    }

    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = Math.max(0, currentPrice * 0.9);
      hi = currentPrice * 1.1 || 100;
    }

    const span = Math.max(hi - lo, hi * 0.008, 0.005);
    return {
      minY: Math.max(0, lo - span * 0.08),
      maxY: hi + span * 0.08,
      maxVol: mv,
    };
  }, [
    candles,
    viewStart,
    viewEnd,
    bollinger,
    showSma20,
    sma20,
    showSma50,
    sma50,
    showSma200,
    sma200,
    activeCone,
    safePrevClose,
    currentPrice,
  ]);

  const xForIdx = useCallback(
    (idx: number) => {
      if (visibleCount <= 1) return PAD_LEFT + candleAreaW / 2;
      return PAD_LEFT + ((idx - viewStart) / (visibleCount - 1)) * candleAreaW;
    },
    [visibleCount, viewStart, candleAreaW, PAD_LEFT]
  );

  const yForPrice = useCallback(
    (price: number) => {
      const span = Math.max(0.0001, maxY - minY);
      const ratio = (price - minY) / span;
      return PAD_TOP + PRICE_H - ratio * PRICE_H;
    },
    [maxY, minY, PRICE_H]
  );

  const visibleCandles = useMemo(
    () => candles.slice(viewStart, viewEnd + 1),
    [candles, viewStart, viewEnd]
  );

  const { linePath, areaPath } = useMemo(() => {
    if (visibleCandles.length === 0) return { linePath: '', areaPath: '' };
    const pts = visibleCandles.map(
      (c, offset) => `${xForIdx(viewStart + offset).toFixed(1)},${yForPrice(c.close).toFixed(1)}`
    );
    const lp = `M${pts.join(' L')}`;
    const firstX = xForIdx(viewStart).toFixed(1);
    const lastX = xForIdx(viewStart + visibleCandles.length - 1).toFixed(1);
    const bottomY = (PAD_TOP + PRICE_H).toFixed(1);
    const ap = `${lp} L${lastX},${bottomY} L${firstX},${bottomY} Z`;
    return { linePath: lp, areaPath: ap };
  }, [visibleCandles, viewStart, xForIdx, yForPrice, PRICE_H]);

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

  // Apply cursor-anchored zoom
  const applyZoom = useCallback(
    (scaleFactor: number, anchorRatio = 0.5) => {
      if (candles.length <= minWindow) return;
      setViewRange(([curStart, curEnd]) => {
        const clampedStart = Math.max(0, Math.min(curStart, maxIdx));
        const clampedEnd = Math.max(clampedStart, Math.min(curEnd, maxIdx));
        const curSpan = clampedEnd - clampedStart + 1;
        const nextSpan = Math.max(
          minWindow,
          Math.min(candles.length, Math.round(curSpan * scaleFactor))
        );
        if (nextSpan === curSpan) {
          // Ensure single-notch zoom still steps when rounding stalls
          if (scaleFactor < 1 && curSpan > minWindow) {
            const stepped = Math.max(minWindow, curSpan - 2);
            const anchorIdx = clampedStart + anchorRatio * (curSpan - 1);
            let nextStart = Math.round(anchorIdx - anchorRatio * (stepped - 1));
            nextStart = Math.max(0, Math.min(candles.length - stepped, nextStart));
            return [nextStart, nextStart + stepped - 1];
          }
          if (scaleFactor > 1 && curSpan < candles.length) {
            const stepped = Math.min(candles.length, curSpan + 2);
            const anchorIdx = clampedStart + anchorRatio * (curSpan - 1);
            let nextStart = Math.round(anchorIdx - anchorRatio * (stepped - 1));
            nextStart = Math.max(0, Math.min(candles.length - stepped, nextStart));
            return [nextStart, nextStart + stepped - 1];
          }
          return [clampedStart, clampedEnd];
        }
        const anchorIdx = clampedStart + anchorRatio * (curSpan - 1);
        let nextStart = Math.round(anchorIdx - anchorRatio * (nextSpan - 1));
        nextStart = Math.max(0, Math.min(candles.length - nextSpan, nextStart));
        return [nextStart, nextStart + nextSpan - 1];
      });
    },
    [candles.length, maxIdx, minWindow]
  );

  const resetZoom = useCallback(() => {
    setViewRange([0, Math.max(0, candles.length - 1)]);
  }, [candles.length]);

  const getAnchorRatioFromClientX = useCallback(
    (clientX: number) => {
      if (!svgRef.current) return 0.5;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return 0.5;
      const relSvgX = ((clientX - rect.left) / rect.width) * SVG_W;
      const clampedX = Math.max(PAD_LEFT, Math.min(PAD_LEFT + candleAreaW, relSvgX));
      return candleAreaW > 0 ? (clampedX - PAD_LEFT) / candleAreaW : 0.5;
    },
    [candleAreaW, SVG_W, PAD_LEFT]
  );

  // Non-passive wheel listener for smooth cursor-anchored zoom (prevents page scroll)
  useEffect(() => {
    const el = plotContainerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (candles.length <= 2) return;
      e.preventDefault();

      // Horizontal two-finger swipe pans when zoomed in
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 2) {
        setViewRange(([curStart, curEnd]) => {
          const span = curEnd - curStart;
          if (span >= maxIdx) return [curStart, curEnd];
          const step = Math.max(1, Math.round((Math.abs(e.deltaX) / 40) * Math.max(1, span * 0.08)));
          const delta = e.deltaX > 0 ? step : -step;
          let nextStart = curStart + delta;
          nextStart = Math.max(0, Math.min(maxIdx - span, nextStart));
          return [nextStart, nextStart + span];
        });
        return;
      }

      if (Math.abs(e.deltaY) < 0.5) return;
      const anchorRatio = getAnchorRatioFromClientX(e.clientX);
      const factor = e.deltaY < 0 ? 0.9 : 1.12;
      applyZoom(factor, anchorRatio);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [candles.length, maxIdx, applyZoom, getAnchorRatioFromClientX]);

  const handlePointerScrub = useCallback(
    (clientX: number) => {
      if (!svgRef.current || candles.length === 0) return;
      const ratio = getAnchorRatioFromClientX(clientX);
      const idx = Math.max(
        viewStart,
        Math.min(viewEnd, viewStart + Math.round(ratio * Math.max(0, visibleCount - 1)))
      );
      setHoverIdx(idx);

      const c = candles[idx];
      if (!c) return;
      const delta = c.close - periodBaseline;
      const pct = periodBaseline > 0 ? (delta / periodBaseline) * 100 : 0;
      onHoverPriceChange?.({
        price: c.close,
        changeAmount: delta,
        changePercent: pct,
        dateLabel: formatFullDate(c, displayedTimeframe),
        candle: c,
      });
    },
    [
      candles,
      getAnchorRatioFromClientX,
      viewStart,
      viewEnd,
      visibleCount,
      periodBaseline,
      displayedTimeframe,
      onHoverPriceChange,
    ]
  );

  const clearHover = useCallback(() => {
    dragRef.current.active = false;
    setIsPanning(false);
    setHoverIdx(null);
    onHoverPriceChange?.(null);
  }, [onHoverPriceChange]);

  const handleSvgPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === 'touch') return; // handled by touch handlers
      if (isZoomed && e.button === 0) {
        dragRef.current = {
          active: true,
          didDrag: false,
          startX: e.clientX,
          startY: e.clientY,
          lockAxis: 'x',
          startViewStart: viewStart,
          startViewEnd: viewEnd,
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } else {
        handlePointerScrub(e.clientX);
      }
    },
    [isZoomed, viewStart, viewEnd, handlePointerScrub]
  );

  const handleSvgPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === 'touch') return;
      if (dragRef.current.active && svgRef.current) {
        const dx = e.clientX - dragRef.current.startX;
        if (!dragRef.current.didDrag && Math.abs(dx) > 3) {
          dragRef.current.didDrag = true;
          setIsPanning(true);
        }
        if (dragRef.current.didDrag) {
          const rect = svgRef.current.getBoundingClientRect();
          const plotPx = rect.width * (candleAreaW / SVG_W);
          if (plotPx > 0) {
            const span = dragRef.current.startViewEnd - dragRef.current.startViewStart;
            const shift = Math.round((-dx / plotPx) * span);
            let nextStart = dragRef.current.startViewStart + shift;
            nextStart = Math.max(0, Math.min(maxIdx - span, nextStart));
            setViewRange([nextStart, nextStart + span]);
          }
          return;
        }
      }
      handlePointerScrub(e.clientX);
    },
    [candleAreaW, SVG_W, maxIdx, handlePointerScrub]
  );

  const handleSvgPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (dragRef.current.active) {
        const wasDragging = dragRef.current.didDrag;
        dragRef.current.active = false;
        dragRef.current.didDrag = false;
        setIsPanning(false);
        try {
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        } catch {
          // ignore if not captured
        }
        if (!wasDragging) {
          handlePointerScrub(e.clientX);
        }
      }
    },
    [handlePointerScrub]
  );

  // Touch support: 2-finger pinch-to-zoom + 1-finger pan (when zoomed) or horizontal scrub (letting vertical scroll pass through smoothly)
  const handleTouchStart = useCallback(
    (e: React.TouchEvent<SVGSVGElement>) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchRef.current = { active: true, lastDist: Math.hypot(dx, dy) };
        dragRef.current.active = false;
      } else if (e.touches.length === 1) {
        pinchRef.current.active = false;
        dragRef.current = {
          active: true,
          didDrag: false,
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          lockAxis: isZoomed ? 'x' : 'none',
          startViewStart: viewStart,
          startViewEnd: viewEnd,
        };
      }
    },
    [isZoomed, viewStart, viewEnd]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<SVGSVGElement>) => {
      if (e.touches.length === 2 && pinchRef.current.active) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (pinchRef.current.lastDist > 0 && Math.abs(dist - pinchRef.current.lastDist) > 4) {
          const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          const anchorRatio = getAnchorRatioFromClientX(midX);
          const scaleFactor = pinchRef.current.lastDist / dist;
          applyZoom(scaleFactor, anchorRatio);
          pinchRef.current.lastDist = dist;
        }
      } else if (e.touches.length === 1 && dragRef.current.active) {
        const dx = e.touches[0].clientX - dragRef.current.startX;
        const dy = e.touches[0].clientY - dragRef.current.startY;

        if (dragRef.current.lockAxis === 'none') {
          if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) {
            dragRef.current.lockAxis = 'y';
            return;
          }
          if (Math.abs(dx) > 6) {
            dragRef.current.lockAxis = 'x';
          }
        }
        if (dragRef.current.lockAxis === 'y') return;

        if (isZoomed && svgRef.current) {
          if (!dragRef.current.didDrag && Math.abs(dx) > 4) {
            dragRef.current.didDrag = true;
            setIsPanning(true);
          }
          if (dragRef.current.didDrag) {
            const rect = svgRef.current.getBoundingClientRect();
            const plotPx = rect.width * (candleAreaW / SVG_W);
            if (plotPx > 0) {
              const span = dragRef.current.startViewEnd - dragRef.current.startViewStart;
              const shift = Math.round((-dx / plotPx) * span);
              let nextStart = dragRef.current.startViewStart + shift;
              nextStart = Math.max(0, Math.min(maxIdx - span, nextStart));
              setViewRange([nextStart, nextStart + span]);
            }
          }
        } else if (dragRef.current.lockAxis === 'x') {
          handlePointerScrub(e.touches[0].clientX);
        }
      }
    },
    [applyZoom, getAnchorRatioFromClientX, isZoomed, candleAreaW, SVG_W, maxIdx, handlePointerScrub]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<SVGSVGElement>) => {
      if (
        dragRef.current.active &&
        !dragRef.current.didDrag &&
        dragRef.current.lockAxis !== 'y' &&
        e.changedTouches.length === 1
      ) {
        handlePointerScrub(e.changedTouches[0].clientX);
      }
      pinchRef.current.active = false;
      dragRef.current.active = false;
      dragRef.current.didDrag = false;
      dragRef.current.lockAxis = 'none';
      setIsPanning(false);
    },
    [handlePointerScrub]
  );

  const activeCandle =
    hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : candles[candles.length - 1];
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
    if (visibleCount <= 1) return [viewStart];
    const count = Math.min(6, visibleCount);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      out.push(viewStart + Math.round((i * (visibleCount - 1)) / (count - 1)));
    }
    return Array.from(new Set(out));
  }, [viewStart, visibleCount]);

  const candleWidth = Math.max(2, Math.min(18, (candleAreaW / Math.max(1, visibleCount)) * 0.66));

  const svgCursorClass = isPanning
    ? 'cursor-grabbing'
    : isZoomed
      ? 'cursor-grab'
      : 'cursor-crosshair';

  return (
    <div className="veld-instrument overflow-hidden h-full flex flex-col">
      {/* Top Bar: Timeframes + Chart Mode + Zoom Controls + Overlays + Live OHLCV HUD */}
      <div className="p-3.5 sm:p-5 border-b border-[#163E26]/[0.09] dark:border-[#8ED29E]/[0.14] space-y-2.5 sm:space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
          {/* Timeframe Selector Pills (horizontally scrollable on small phones) */}
          <div
            className="flex items-center gap-1 rounded-[11px] bg-[#EDF4F0]/90 dark:bg-[#08150E]/70 p-1 border border-[#163E26]/[0.10] dark:border-[#8ED29E]/[0.14] overflow-x-auto no-scrollbar max-w-full"
            role="tablist"
            aria-label="Chart timeframe"
          >
            {TIMEFRAMES.map((tf) => {
              const isSelected = selectedTimeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectTimeframe(tf)}
                  className={`shrink-0 min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-[8px] font-mono text-[11.5px] font-semibold tabular-nums transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-white text-[#14261B] shadow-xs ring-1 ring-[#163E26]/[0.14] dark:bg-[#2C6B46] dark:text-[#F2FAF4] dark:shadow-[inset_0_1px_0_rgba(206,244,214,0.28)] dark:ring-[#8ED29E]/30'
                      : 'text-[#4D6B59] hover:text-[#14261B] hover:bg-white/60 dark:text-[#96BCA4] dark:hover:text-[#EAF6EC] dark:hover:bg-[#1A3929]/60'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          {/* Chart Mode Switch + Zoom Controls */}
          <div className="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setChartMode('line')}
                className={`veld-btn-pine !h-8 !px-2.5 text-[11.5px] ${
                  chartMode === 'line'
                    ? '!border-[#2C734B]/35 !bg-[#E6F4EB] !text-[#14261B] dark:!border-[#72C8A4]/45 dark:!bg-[#285E3E]/90 dark:!text-[#F7FDF7]'
                    : 'opacity-75 hover:opacity-100'
                }`}
                title="Trading212 Area Line Chart"
              >
                <TrendingUp className="w-3.5 h-3.5 text-[#2C734B] dark:text-[#5CC486]" />
                <span>Area</span>
              </button>
              <button
                type="button"
                onClick={() => setChartMode('candles')}
                className={`veld-btn-pine !h-8 !px-2.5 text-[11.5px] ${
                  chartMode === 'candles'
                    ? '!border-[#2C734B]/35 !bg-[#E6F4EB] !text-[#14261B] dark:!border-[#72C8A4]/45 dark:!bg-[#285E3E]/90 dark:!text-[#F7FDF7]'
                    : 'opacity-75 hover:opacity-100'
                }`}
                title="OHLC Candlestick Chart"
              >
                <BarChart2 className="w-3.5 h-3.5 text-[#297B9F] dark:text-[#58B4D4]" />
                <span>Candles</span>
              </button>
            </div>

            <div className="h-4 w-px bg-[#163E26]/12 dark:bg-[#8ED29E]/15 mx-0.5 hidden sm:block" />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyZoom(1.25, 0.5)}
                disabled={!isZoomed}
                className="veld-btn-pine !h-8 !px-2 text-[11.5px] disabled:opacity-35 disabled:cursor-not-allowed"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5 text-[#4D6B59] dark:text-[#96BCA4]" />
              </button>
              <button
                type="button"
                onClick={() => applyZoom(0.75, 0.5)}
                disabled={visibleCount <= minWindow}
                className="veld-btn-pine !h-8 !px-2 text-[11.5px] disabled:opacity-35 disabled:cursor-not-allowed"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5 text-[#4D6B59] dark:text-[#96BCA4]" />
              </button>
              {isZoomed && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="veld-btn-pine !h-8 !px-2.5 text-[11px] !border-[#C47A1E]/40 !text-[#8E540E] dark:!border-[#E5B24C]/40 dark:!text-[#F7DF9F]"
                  title="Reset zoom (or double-click chart)"
                >
                  <RotateCcw className="w-3 h-3 text-[#C47A1E] dark:text-[#E5B24C]" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Overlay Toggles Row (Single clean horizontally scrollable row on mobile) */}
        <div className="flex items-center gap-1.5 text-[11px] overflow-x-auto no-scrollbar flex-nowrap sm:flex-wrap -mx-1 px-1">
          <span className="veld-eyebrow !text-[#4D6B59] dark:!text-[#8CB89C] mr-1 shrink-0">
            Overlays
          </span>
          {[
            { label: 'SMA 20', active: showSma20, toggle: () => setShowSma20((v) => !v), dot: '#D99B26' },
            { label: 'SMA 50', active: showSma50, toggle: () => setShowSma50((v) => !v), dot: '#2990B8' },
            { label: 'SMA 200', active: showSma200, toggle: () => setShowSma200((v) => !v), dot: '#6D8EA3' },
            { label: 'BB (20,2σ)', active: showBollinger, toggle: () => setShowBollinger((v) => !v), dot: '#39A377' },
            { label: 'Volume', active: showVolume, toggle: () => setShowVolume((v) => !v), dot: '#248A53' },
          ].map((ov) => (
            <button
              key={ov.label}
              type="button"
              onClick={ov.toggle}
              className={`shrink-0 px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                ov.active
                  ? 'border-[#163E26]/20 bg-[#EDF6F0] text-[#14261B] dark:border-[#8ED29E]/30 dark:bg-[#1B422C]/75 dark:text-[#EAF6EC]'
                  : 'border-[#163E26]/[0.10] bg-white/75 text-[#5C7566] hover:text-[#14261B] hover:border-[#163E26]/22 dark:border-[#8ED29E]/12 dark:bg-[#0B1B13]/40 dark:text-[#7EA38D] dark:hover:text-[#CFE5D6] dark:hover:border-[#8ED29E]/24'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full inline-block shrink-0"
                style={{ backgroundColor: ov.active ? ov.dot : 'rgba(100, 124, 109, 0.30)' }}
              />
              <span>{ov.label}</span>
            </button>
          ))}

          {forecastCone.length > 0 && (
            <button
              type="button"
              disabled={!coneAllowedTimeframe}
              onClick={() => {
                if (coneAllowedTimeframe) setShowForecastCone((v) => !v);
              }}
              title={
                coneAllowedTimeframe
                  ? 'Toggle 30D ML Forecast Cone'
                  : '30D cone available on 1M–5Y'
              }
              className={`shrink-0 px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-medium flex items-center gap-1.5 transition-all whitespace-nowrap ${
                !coneAllowedTimeframe
                  ? 'border-[#163E26]/[0.08] bg-[#F4F8F5] text-[#7D9487] dark:border-[#8ED29E]/10 dark:bg-[#0B1B13]/30 dark:text-[#668574] opacity-55 cursor-not-allowed'
                  : showForecastCone
                    ? 'border-[#C47A1E]/38 bg-[#FDF5E5] text-[#8E540E] dark:border-[#E5B24C]/45 dark:bg-[#E5B24C]/18 dark:text-[#F7DF9F] cursor-pointer'
                    : 'border-[#163E26]/[0.10] bg-white/75 text-[#5C7566] hover:text-[#14261B] dark:border-[#8ED29E]/12 dark:bg-[#0B1B13]/40 dark:text-[#7EA38D] dark:hover:text-[#CFE5D6] cursor-pointer'
              }`}
            >
              <Sparkles className="w-3 h-3 text-[#C47A1E] dark:text-[#E5B24C]" />
              <span>30D Cone</span>
            </button>
          )}

          {correlatedArticles.length > 0 && (
            <button
              type="button"
              onClick={() => setShowNewsPins((v) => !v)}
              className={`shrink-0 px-2.5 py-1 rounded-[8px] border font-mono text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                showNewsPins
                  ? 'border-[#163E26]/20 bg-[#EDF6F0] text-[#14261B] dark:border-[#8ED29E]/30 dark:bg-[#1B422C]/75 dark:text-[#EAF6EC]'
                  : 'border-[#163E26]/[0.10] bg-white/75 text-[#5C7566] hover:text-[#14261B] dark:border-[#8ED29E]/12 dark:bg-[#0B1B13]/40 dark:text-[#7EA38D] dark:hover:text-[#CFE5D6]'
              }`}
            >
              <Newspaper className="w-3 h-3 text-[#C47A1E] dark:text-[#E5B24C]" />
              <span>News Pins</span>
            </button>
          )}
        </div>

        {/* Live OHLCV Crosshair HUD */}
        {activeCandle && (
          <div className="pt-2.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] font-mono text-[11px] tabular-nums space-y-1.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
            <div className="flex items-center justify-between gap-2 sm:contents">
              <span className="font-semibold text-[#14261B] dark:text-[#CBEAD3]">
                {hoverIdx !== null
                  ? formatFullDate(activeCandle, displayedTimeframe)
                  : `${displayedTimeframe} Latest`}
              </span>
              <span
                className={`font-semibold sm:order-last ${
                  activeDelta >= 0
                    ? 'text-[#1E7A48] dark:text-[#5CC486]'
                    : 'text-[#C24B30] dark:text-[#E67658]'
                }`}
              >
                {activeDelta >= 0 ? '+' : ''}
                {activeDelta.toFixed(2)} ({activeDeltaPct >= 0 ? '+' : ''}
                {activeDeltaPct.toFixed(2)}%)
              </span>
            </div>

            <div className="grid grid-cols-3 sm:flex sm:items-center gap-x-3 gap-y-1 text-[#5C7566] dark:text-[#9AC0A8]">
              <span>
                O <strong className="text-[#14261B] dark:text-[#EAF6EC]">${activeCandle.open.toFixed(2)}</strong>
              </span>
              <span>
                H <strong className="text-[#14261B] dark:text-[#EAF6EC]">${activeCandle.high.toFixed(2)}</strong>
              </span>
              <span>
                L <strong className="text-[#14261B] dark:text-[#EAF6EC]">${activeCandle.low.toFixed(2)}</strong>
              </span>
              <span>
                C <strong className="text-[#14261B] dark:text-[#EAF6EC]">${activeCandle.close.toFixed(2)}</strong>
              </span>
              <span className="col-span-2 sm:col-span-1">
                Vol <strong className="text-[#14261B] dark:text-[#EAF6EC]">{formatVolumeCompact(activeCandle.volume)}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main SVG Interactive Plot (Clean Frosted White in Light Mode, Deep Pine in Dark Mode) */}
      <div className="relative p-2.5 sm:p-4 bg-white/65 dark:bg-[#0B1912]/70 flex-1 flex flex-col justify-between">
        {tfError && (
          <div className="mb-3 px-3 py-2 rounded-[10px] border border-[#C24B30]/30 bg-[#FDF1EC] text-[#96341E] dark:border-[#E67658]/35 dark:bg-[#E67658]/15 dark:text-[#FAD4C8] text-[12px] flex items-center justify-between">
            <span>{tfError}</span>
            <button
              type="button"
              onClick={() => handleSelectTimeframe(selectedTimeframe)}
              className="underline font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {candles.length === 0 ? (
          <div className="h-[260px] sm:h-[320px] flex items-center justify-center text-xs font-mono text-[#5C7566] dark:text-[#8CB89C]">
            No historical price candles available for {displayedTimeframe}
          </div>
        ) : (
          <div
            ref={plotContainerRef}
            className={`relative select-none ${isZoomed ? 'touch-none' : 'touch-pan-y'}`}
          >
            {/* Subtle Zero-Flash Corner Loading Badge */}
            {loadingTimeframe && (
              <div className="absolute top-2 left-2 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] bg-white/95 dark:bg-[#0B1B13]/90 border border-[#297B9F]/30 dark:border-[#58B4D4]/35 font-mono text-[10.5px] font-semibold text-[#14261B] dark:text-[#CBEAD3] shadow-sm pointer-events-none">
                <RefreshCw className="w-3 h-3 animate-spin text-[#297B9F] dark:text-[#58B4D4]" />
                <span>Loading {loadingTimeframe}…</span>
              </div>
            )}

            <svg
              ref={svgRef}
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              className={`w-full h-auto block text-[#14261B] dark:text-[#EAF6EC] ${svgCursorClass}`}
              role="img"
              aria-label={`${symbol} ${displayedTimeframe} interactive price chart`}
              onPointerMove={handleSvgPointerMove}
              onPointerDown={handleSvgPointerDown}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              onPointerLeave={clearHover}
              onDoubleClick={resetZoom}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineColor} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={lineColor} stopOpacity="0.01" />
                </linearGradient>
                <clipPath id={clipId}>
                  <rect
                    x={PAD_LEFT - 2}
                    y={PAD_TOP - 4}
                    width={candleAreaW + 4}
                    height={PRICE_H + (showVolume ? VOL_GAP + VOL_H : 0) + 8}
                  />
                </clipPath>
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
                      className="stroke-[#163E26]/[0.10] dark:stroke-[#8ED29E]/[0.12]"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={SVG_W - PAD_RIGHT + 8}
                      y={y + 3}
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                      className="fill-[#5C7566] dark:fill-[#9BC0A8]"
                    >
                      ${val >= 1000 ? val.toFixed(0) : val.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* 1D Previous Close Reference Line */}
              {safePrevClose !== null && (
                <g>
                  <line
                    x1={PAD_LEFT}
                    y1={yForPrice(safePrevClose)}
                    x2={PAD_LEFT + candleAreaW}
                    y2={yForPrice(safePrevClose)}
                    stroke="#C47A1E"
                    strokeOpacity="0.68"
                    strokeDasharray="4 4"
                    strokeWidth="1.25"
                  />
                  <rect
                    x={PAD_LEFT + 4}
                    y={yForPrice(safePrevClose) - 16}
                    width="92"
                    height="14"
                    rx="3"
                    className="fill-[#FFFBF2] dark:fill-[#142F21] stroke-[#C47A1E]/55 dark:stroke-[#E5B24C]/45"
                    strokeWidth="0.75"
                  />
                  <text
                    x={PAD_LEFT + 9}
                    y={yForPrice(safePrevClose) - 6}
                    fontSize="8.5"
                    fontFamily="var(--font-mono)"
                    fontWeight="600"
                    className="fill-[#8E540E] dark:fill-[#F7DF9F]"
                  >
                    Prev ${safePrevClose.toFixed(2)}
                  </text>
                </g>
              )}

              {/* Clipped Price & Overlay Plot Area */}
              <g clipPath={`url(#${clipId})`}>
                {/* Bollinger Band Envelope */}
                {bollinger && (
                  <g>
                    <path
                      d={buildPolylinePath(bollinger.upper, viewStart, viewEnd, xForIdx, yForPrice)}
                      fill="none"
                      stroke="#39A377"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                      strokeOpacity="0.65"
                    />
                    <path
                      d={buildPolylinePath(bollinger.lower, viewStart, viewEnd, xForIdx, yForPrice)}
                      fill="none"
                      stroke="#39A377"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                      strokeOpacity="0.65"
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
                    {visibleCandles.map((c, offset) => {
                      const idx = viewStart + offset;
                      const x = xForIdx(idx);
                      const yHigh = yForPrice(c.high);
                      const yLow = yForPrice(c.low);
                      const yOpen = yForPrice(c.open);
                      const yClose = yForPrice(c.close);
                      const up = c.close >= c.open;
                      const color = up ? '#248A53' : '#D64E34';
                      const bodyTop = Math.min(yOpen, yClose);
                      const bodyH = Math.max(1.6, Math.abs(yClose - yOpen));
                      return (
                        <g key={`${c.time}-${idx}`}>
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
                    d={buildPolylinePath(sma20, viewStart, viewEnd, xForIdx, yForPrice)}
                    fill="none"
                    stroke="#D99B26"
                    strokeWidth="1.4"
                    strokeOpacity="0.92"
                  />
                )}
                {showSma50 && sma50.length > 0 && (
                  <path
                    d={buildPolylinePath(sma50, viewStart, viewEnd, xForIdx, yForPrice)}
                    fill="none"
                    stroke="#2990B8"
                    strokeWidth="1.4"
                    strokeOpacity="0.92"
                  />
                )}
                {showSma200 && sma200.length > 0 && (
                  <path
                    d={buildPolylinePath(sma200, viewStart, viewEnd, xForIdx, yForPrice)}
                    fill="none"
                    stroke="#6D8EA3"
                    strokeWidth="1.5"
                    strokeOpacity="0.88"
                  />
                )}

                {/* Volume Histogram Sub-Panel */}
                {showVolume && (
                  <g>
                    {visibleCandles.map((c, offset) => {
                      const idx = viewStart + offset;
                      const x = xForIdx(idx);
                      const h = maxVol > 0 ? Math.max(1, (c.volume / maxVol) * VOL_H) : 1;
                      const y = PAD_TOP + PRICE_H + VOL_GAP + (VOL_H - h);
                      const up = c.close >= c.open;
                      return (
                        <rect
                          key={`v-${c.time}-${idx}`}
                          x={x - candleWidth / 2}
                          y={y}
                          width={candleWidth}
                          height={h}
                          rx="0.8"
                          fill={up ? '#248A53' : '#D64E34'}
                          fillOpacity="0.32"
                        />
                      );
                    })}
                  </g>
                )}
              </g>

              {/* Volume Divider & Label */}
              {showVolume && (
                <g>
                  <line
                    x1={PAD_LEFT}
                    y1={PAD_TOP + PRICE_H + VOL_GAP - 4}
                    x2={SVG_W - PAD_RIGHT}
                    y2={PAD_TOP + PRICE_H + VOL_GAP - 4}
                    className="stroke-[#163E26]/[0.10] dark:stroke-[#8ED29E]/[0.14]"
                  />
                  <text
                    x={SVG_W - PAD_RIGHT + 8}
                    y={PAD_TOP + PRICE_H + VOL_GAP + 10}
                    fontSize="9"
                    fontFamily="var(--font-mono)"
                    className="fill-[#647C6D] dark:fill-[#7EA38D]"
                  >
                    VOL
                  </text>
                </g>
              )}

              {/* XGBoost 30-Day Forecast Cone (1M–5Y only, when right edge visible) */}
              {coneGeometry && (
                <g>
                  <line
                    x1={xForIdx(candles.length - 1)}
                    y1={PAD_TOP}
                    x2={xForIdx(candles.length - 1)}
                    y2={PAD_TOP + PRICE_H}
                    stroke="#D99B26"
                    strokeOpacity="0.45"
                    strokeDasharray="2 3"
                  />
                  <path d={coneGeometry.polygonPath} fill="#D99B26" fillOpacity="0.14" />
                  <path
                    d={coneGeometry.upperLinePath}
                    fill="none"
                    stroke="#248A53"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    strokeOpacity="0.80"
                  />
                  <path
                    d={coneGeometry.lowerLinePath}
                    fill="none"
                    stroke="#D64E34"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    strokeOpacity="0.80"
                  />
                  <path
                    d={coneGeometry.basePath}
                    fill="none"
                    stroke="#D99B26"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                  />

                  <circle cx={coneGeometry.endX} cy={coneGeometry.highY} r="3" fill="#248A53" />
                  <circle cx={coneGeometry.endX} cy={coneGeometry.baseY} r="3.5" fill="#D99B26" />
                  <circle cx={coneGeometry.endX} cy={coneGeometry.lowY} r="3" fill="#D64E34" />

                  <g>
                    <rect
                      x={coneGeometry.endX + 6}
                      y={coneGeometry.highY - 7.5}
                      width="46"
                      height="15"
                      rx="4"
                      fill="#248A53"
                    />
                    <text
                      x={coneGeometry.endX + 10}
                      y={coneGeometry.highY + 3}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      fill="#FFFFFF"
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
                      fill="#D99B26"
                    />
                    <text
                      x={coneGeometry.endX + 10}
                      y={coneGeometry.baseY + 3}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="800"
                      fill="#14261B"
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
                    ? '#248A53'
                    : lead.sentimentLabel === 'BEARISH' || lead.sentiment <= -0.15
                      ? '#D64E34'
                      : '#D99B26';
                return (
                  <g
                    key={pin.candleIdx}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredNewsPin(pin)}
                    onMouseLeave={() => setHoveredNewsPin(null)}
                  >
                    <circle cx={x} cy={y} r="6" fill={pinColor} fillOpacity="0.22" />
                    <circle
                      cx={x}
                      cy={y}
                      r="3"
                      fill={pinColor}
                      className="stroke-white dark:stroke-[#0B1B13]"
                      strokeWidth="1"
                    />
                  </g>
                );
              })}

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
                    className="fill-[#5C7566] dark:fill-[#8CB89C]"
                  >
                    {formatAxisDate(c, displayedTimeframe)}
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
                  className="fill-[#B86D14] dark:fill-[#E5B24C]"
                >
                  +30D
                </text>
              )}

              {/* Interactive Crosshair Overlay */}
              {hoverIdx !== null &&
                hoverIdx >= viewStart &&
                hoverIdx <= viewEnd &&
                candles[hoverIdx] && (
                  <g pointerEvents="none">
                    <line
                      x1={xForIdx(hoverIdx)}
                      y1={PAD_TOP}
                      x2={xForIdx(hoverIdx)}
                      y2={PAD_TOP + PRICE_H + (showVolume ? VOL_GAP + VOL_H : 0)}
                      className="stroke-[#14261B]/35 dark:stroke-[#CBEAD3]/40"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1={PAD_LEFT}
                      y1={yForPrice(candles[hoverIdx].close)}
                      x2={SVG_W - PAD_RIGHT}
                      y2={yForPrice(candles[hoverIdx].close)}
                      className="stroke-[#14261B]/25 dark:stroke-[#CBEAD3]/30"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={xForIdx(hoverIdx)}
                      cy={yForPrice(candles[hoverIdx].close)}
                      r="5"
                      fill={lineColor}
                      className="stroke-white dark:stroke-[#0B1B13]"
                      strokeWidth="2"
                    />
                    <rect
                      x={SVG_W - PAD_RIGHT + 3}
                      y={yForPrice(candles[hoverIdx].close) - 9}
                      width={PAD_RIGHT - 6}
                      height="18"
                      rx="4"
                      className="fill-[#14261B] dark:fill-[#2C6B46]"
                    />
                    <text
                      x={SVG_W - PAD_RIGHT + 8}
                      y={yForPrice(candles[hoverIdx].close) + 3.5}
                      fontSize="9.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      fill="#FFFFFF"
                    >
                      ${candles[hoverIdx].close.toFixed(2)}
                    </text>
                  </g>
                )}
            </svg>

            {/* Hovered News Catalyst Pin Preview Card */}
            {hoveredNewsPin && hoveredNewsPin.articles[0] && (
              <div className="mt-2.5 p-3 rounded-[12px] border border-[#C47A1E]/35 bg-[#FFFDF8] dark:border-[#E5B24C]/40 dark:bg-[#142F21]/95 text-xs shadow-lg">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-semibold uppercase text-[#B86D14] dark:text-[#E5B24C]">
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
                <p className="font-sans font-medium text-[#14261B] dark:text-[#EAF6EC] mt-1 line-clamp-2">
                  {hoveredNewsPin.articles[0].title}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Legend Footer */}
        <div className="mt-2.5 pt-2.5 border-t border-[#163E26]/[0.08] dark:border-[#8ED29E]/[0.12] flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#5C7566] dark:text-[#8CB89C] tabular-nums">
          <span>
            Scroll/pinch to zoom · Drag to pan · Double-click to reset ({currency})
          </span>
          {activeCone.length > 0 && (
            <span className="font-semibold text-[#14261B] dark:text-[#EAF6EC]">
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
