import type {
  ModelValidationMetrics,
  TrainedTreeNodeTrace,
  TrainedTreeTrace,
} from '@/types/market';

export interface OHLCVBar {
  t: number; // Unix day index (Math.floor(epochSec / 86400))
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface CrossSectionalRankInput {
  csMom5Rank?: number;
  csMom21Rank?: number;
  csMom63Rank?: number;
  csVolRank?: number;
  csRvolRank?: number;
}

export interface CrossSectionalQuantileReference {
  mom5: number[];
  mom21: number[];
  mom63: number[];
  vol20: number[];
  rvol20: number[];
}

export interface AsymmetricTailQuantiles {
  downsideZ: number; // Empirical 10th-percentile magnitude (left crash tail)
  upsideZ: number; // Empirical 90th-percentile magnitude (right rally tail)
}

export interface MacroContextInput {
  vixLevel: number;
  vixSma20: number;
  vixChange5dPct: number;
  qqqChange5dPct: number;
  smhChange5dPct: number;
  qqqChange1dPct?: number;
  smhChange1dPct?: number;
  qqqChange21dPct?: number;
  smhChange21dPct?: number;
  qqqTrend20vs50?: number;
  marketBreadthPct?: number;
  sectorBreadth20d?: number; // 0..1 fraction above SMA-20
  qqqBars?: OHLCVBar[]; // Optional aligned QQQ bars for rolling 60d OLS beta
}

export const CHANNEL_80_Z_MULTIPLIER = 1.38;

export const DIRECTION_FEATURE_KEYS = [
  // 0..11: Core tactical, stretch, volatility & macro
  'zRet5',
  'bbPctB',
  'rsi5',
  'distSma20',
  'relSector5d',
  'upVolRatio5d',
  'zRet1',
  'atr14Pct',
  'realizedVol20d',
  'vixLevel',
  'vixZScore',
  'rvol20',
  // 12..19: Multi-horizon trend & structure
  'distSma50',
  'distSma200',
  'sma20vs50',
  'ret21d',
  'ret63d',
  'macdHistNorm',
  'pos52w',
  'trendStrength',
  // 20..27: Institutional microstructure & price action
  'ibs',
  'ibs3d',
  'overnightGap',
  'intradayRet',
  'cmf20',
  'volCompression',
  'downsideVolRatio',
  'drawdown63d',
  // 28..32: Idiosyncratic beta-adjusted alpha & macro leadership
  'betaAdjAlpha21d',
  'smhVsQqq21d',
  'qqqTrend20vs50',
  'sectorBreadth20d',
  'vixChange5d',
  // 33..37: Cross-sectional peer-relative percentile ranks (0..1)
  'csMom5Rank',
  'csMom21Rank',
  'csMom63Rank',
  'csVolRank',
  'csRvolRank',
] as const;

export const VOL_FEATURE_KEYS = [
  'atr14Pct',
  'realizedVol5d',
  'realizedVol20d',
  'realizedVol60d',
  'vixLevel',
  'absRet5d',
  'absRet21d',
  'absRet63d',
  'rvol20',
  'distSma200',
  'vixZScore',
  'volCompression',
  'downsideVolRatio',
] as const;

export type DirectionFeatureKey = (typeof DIRECTION_FEATURE_KEYS)[number];
export type VolFeatureKey = (typeof VOL_FEATURE_KEYS)[number];

export interface FeatureMetaInfo {
  label: string;
  plainName: string;
  unit: string;
  format: (val: number) => string;
}

export const FEATURE_META: Record<string, FeatureMetaInfo> = {
  zRet5: {
    label: '5-Day Z-Return',
    plainName: '5-day price move vs normal volatility',
    unit: 'σ',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}σ`,
  },
  bbPctB: {
    label: 'Bollinger %B (20d)',
    plainName: 'Position inside 20-day price band',
    unit: '',
    format: (v) => `${(v * 100).toFixed(0)}%`,
  },
  rsi5: {
    label: 'Wilder RSI-5',
    plainName: '5-day short-term stretch (RSI-5)',
    unit: '',
    format: (v) => v.toFixed(1),
  },
  distSma20: {
    label: 'Dist vs SMA-20',
    plainName: 'Distance from 20-day average price',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  distSma50: {
    label: 'Dist vs SMA-50',
    plainName: 'Distance from 50-day intermediate trend',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  distSma200: {
    label: 'Dist vs SMA-200',
    plainName: 'Distance from 200-day long-term trend',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  sma20vs50: {
    label: 'SMA 20/50 Spread',
    plainName: 'Short-term vs medium-term trend slope',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  ret21d: {
    label: '21-Day Return',
    plainName: '1-month historical price momentum',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  ret63d: {
    label: '63-Day Return',
    plainName: '3-month quarterly price momentum',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  macdHistNorm: {
    label: 'MACD Histogram (Vol-Norm)',
    plainName: 'Volatility-adjusted trend acceleration',
    unit: 'σ',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  pos52w: {
    label: '52-Week Range Pos',
    plainName: 'Current price inside 52-week high/low range',
    unit: '%',
    format: (v) => `${(v * 100).toFixed(0)}%`,
  },
  trendStrength: {
    label: 'Multi-Horizon Trend Score',
    plainName: 'Composite alignment across 20/50/200d & 52W trends',
    unit: '',
    format: (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}`,
  },
  relSector5d: {
    label: '5d Sector Relative Alpha',
    plainName: '5-day performance vs tech sector peers',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  upVolRatio5d: {
    label: '5d Up-Volume Share',
    plainName: 'Share of 5-day volume on green days',
    unit: '%',
    format: (v) => `${(v * 100).toFixed(0)}%`,
  },
  zRet1: {
    label: '1-Day Z-Return',
    plainName: '24-hour move vs normal daily swing',
    unit: 'σ',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}σ`,
  },
  atr14Pct: {
    label: 'ATR-14 %',
    plainName: 'Average daily high-to-low swing',
    unit: '%',
    format: (v) => `${v.toFixed(2)}%`,
  },
  realizedVol20d: {
    label: '20d Realized Vol',
    plainName: '20-day annualized volatility',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
  vixLevel: {
    label: 'CBOE VIX Index',
    plainName: 'Wall Street fear gauge (VIX)',
    unit: '',
    format: (v) => v.toFixed(1),
  },
  vixZScore: {
    label: 'VIX Spike Ratio',
    plainName: 'VIX vs its 20-day baseline',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}%`,
  },
  vixChange5d: {
    label: '5d VIX Change',
    plainName: '5-day percentage change in VIX fear index',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  rvol20: {
    label: 'Relative Volume (20d)',
    plainName: 'Today trading volume vs prior 20-day avg',
    unit: 'x',
    format: (v) => `${v.toFixed(2)}x`,
  },
  ibs: {
    label: 'Internal Bar Strength (IBS)',
    plainName: 'Close position within daily high-low range',
    unit: '%',
    format: (v) => `${(v * 100).toFixed(0)}%`,
  },
  ibs3d: {
    label: '3-Day Mean IBS',
    plainName: '3-day average close location within daily range',
    unit: '%',
    format: (v) => `${(v * 100).toFixed(0)}%`,
  },
  overnightGap: {
    label: 'Overnight Gap',
    plainName: 'Open vs previous session close gap',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`,
  },
  intradayRet: {
    label: 'Intraday Return',
    plainName: 'Close vs session open move',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`,
  },
  cmf20: {
    label: 'Chaikin Money Flow (20d)',
    plainName: '20-day volume-weighted accumulation/distribution',
    unit: '',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  volCompression: {
    label: 'Volatility Compression',
    plainName: '5-day vs 60-day realized volatility squeeze ratio',
    unit: 'x',
    format: (v) => `${v.toFixed(2)}x`,
  },
  downsideVolRatio: {
    label: 'Downside Semivol Ratio',
    plainName: 'Downside panic volatility share vs total volatility',
    unit: 'x',
    format: (v) => `${v.toFixed(2)}x`,
  },
  drawdown63d: {
    label: '63-Day Drawdown',
    plainName: 'Distance below 3-month peak price',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
  betaAdjAlpha21d: {
    label: '21d Beta-Adj Alpha',
    plainName: 'Idiosyncratic 1-month return above QQQ beta expectation',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  smhVsQqq21d: {
    label: 'SMH vs QQQ 21d Leadership',
    plainName: 'Semiconductor sector risk-on leadership vs NASDAQ',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  qqqTrend20vs50: {
    label: 'NASDAQ 20/50d Trend',
    plainName: 'QQQ short-term vs medium-term trend slope',
    unit: '%',
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`,
  },
  sectorBreadth20d: {
    label: 'Tech Breadth (20d)',
    plainName: 'Share of tracked tech equities above 20-day average',
    unit: '%',
    format: (v) => `${(v * 100).toFixed(0)}%`,
  },
  csMom5Rank: {
    label: 'Peer 5d Momentum Rank',
    plainName: 'Cross-sectional 5-day return percentile vs tech peers',
    unit: '%',
    format: (v) => `${Math.round(v * 100)}th pct`,
  },
  csMom21Rank: {
    label: 'Peer 21d Momentum Rank',
    plainName: 'Cross-sectional 1-month return percentile vs tech peers',
    unit: '%',
    format: (v) => `${Math.round(v * 100)}th pct`,
  },
  csMom63Rank: {
    label: 'Peer 63d Momentum Rank',
    plainName: 'Cross-sectional 3-month return percentile vs tech peers',
    unit: '%',
    format: (v) => `${Math.round(v * 100)}th pct`,
  },
  csVolRank: {
    label: 'Peer Volatility Rank',
    plainName: 'Cross-sectional volatility percentile vs tech peers',
    unit: '%',
    format: (v) => `${Math.round(v * 100)}th pct`,
  },
  csRvolRank: {
    label: 'Peer Volume Activity Rank',
    plainName: 'Cross-sectional relative volume percentile vs tech peers',
    unit: '%',
    format: (v) => `${Math.round(v * 100)}th pct`,
  },
  realizedVol5d: {
    label: '5d Realized Vol',
    plainName: '5-day annualized volatility',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
  realizedVol60d: {
    label: '60d Realized Vol',
    plainName: '60-day annualized volatility',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
  absRet5d: {
    label: '|5d Return|',
    plainName: 'Magnitude of 5-day price swing',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
  absRet21d: {
    label: '|21d Return|',
    plainName: 'Magnitude of 21-day price swing',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
  absRet63d: {
    label: '|63d Return|',
    plainName: 'Magnitude of 3-month price swing',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
  },
};

export interface ProbabilityCalibrator {
  method: 'platt' | 'temperature';
  slope: number; // A in sigmoid(A * score + B), positive to preserve ranking
  intercept: number; // B in sigmoid(A * score + B); 0 for temperature scaling
}

export interface SerializedLinearModel {
  featureKeys: string[];
  means: number[];
  stds: number[];
  clipZ: number;
  intercept: number;
  weights: number[];
}

export interface MetaBlendConfig {
  gbdtWeight: number; // in [0, 1]
  linearWeight: number; // 1 - gbdtWeight
}

export interface SerializedTreeNode {
  f?: number;
  t?: number;
  l?: SerializedTreeNode;
  r?: SerializedTreeNode;
  v?: number;
  ev: number;
}

export interface SerializedGBDTEnsemble {
  objective: 'logistic' | 'regression';
  baseScore: number;
  learningRate: number;
  featureKeys: string[];
  trees: SerializedTreeNode[];
  calibration?: ProbabilityCalibrator;
  linearModel?: SerializedLinearModel;
  metaBlend?: MetaBlendConfig;
}

export interface TrainedXGBoostArtifact {
  modelVersion: string;
  trainedAt: string;
  tickerCount: number;
  validationMetrics: ModelValidationMetrics;
  directionModel: SerializedGBDTEnsemble;
  direction21dModel?: SerializedGBDTEnsemble;
  alphaModel: SerializedGBDTEnsemble;
  volatilityModel: SerializedGBDTEnsemble;
  volRegimeModel: SerializedGBDTEnsemble;
  crossSectionalReference?: CrossSectionalQuantileReference;
  tailQuantiles?: AsymmetricTailQuantiles;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function clamp(val: number, lo: number, hi: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.min(hi, Math.max(lo, val));
}

export function sigmoid(x: number): number {
  if (x >= 20) return 0.999999998;
  if (x <= -20) return 0.000000002;
  return 1 / (1 + Math.exp(-x));
}

export function logit(p: number): number {
  const clamped = Math.min(0.9999, Math.max(0.0001, p));
  return Math.log(clamped / (1 - clamped));
}

export function applyProbabilityCalibration(
  rawScore: number,
  calibration?: ProbabilityCalibrator
): number {
  if (!calibration) return rawScore;
  return calibration.slope * rawScore + calibration.intercept;
}

export function computeBrierScore(probs: number[], labels: number[]): number {
  const n = Math.min(probs.length, labels.length);
  if (n === 0) return 0.25;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const diff = probs[i] - labels[i];
    sum += diff * diff;
  }
  return sum / n;
}

/**
 * Computes Expected Calibration Error (ECE) over equal-width probability bins.
 */
export function computeECE(
  probs: number[],
  labels: number[],
  numBins = 10
): number {
  const n = Math.min(probs.length, labels.length);
  if (n === 0) return 0;
  const counts = new Array<number>(numBins).fill(0);
  const sumP = new Array<number>(numBins).fill(0);
  const sumY = new Array<number>(numBins).fill(0);

  for (let i = 0; i < n; i++) {
    const p = Math.max(0, Math.min(0.999999, probs[i]));
    const b = Math.min(numBins - 1, Math.floor(p * numBins));
    counts[b]++;
    sumP[b] += p;
    sumY[b] += labels[i];
  }

  let ece = 0;
  for (let b = 0; b < numBins; b++) {
    if (counts[b] === 0) continue;
    const avgP = sumP[b] / counts[b];
    const avgY = sumY[b] / counts[b];
    ece += (counts[b] / n) * Math.abs(avgP - avgY);
  }
  return ece;
}

/**
 * Computes tie-aware exact ROC-AUC via the Mann-Whitney U rank statistic.
 */
export function computeRocAuc(scores: number[], labels: number[]): number {
  const n = Math.min(scores.length, labels.length);
  if (n < 2) return 0.5;
  const pairs: { s: number; y: number }[] = [];
  let nPos = 0;
  for (let i = 0; i < n; i++) {
    const y = labels[i] > 0.5 ? 1 : 0;
    if (y === 1) nPos++;
    pairs.push({ s: scores[i], y });
  }
  const nNeg = n - nPos;
  if (nPos === 0 || nNeg === 0) return 0.5;

  pairs.sort((a, b) => a.s - b.s);
  let rankSumPos = 0;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && pairs[j + 1].s === pairs[i].s) j++;
    const avgRank = (i + j + 2) / 2; // 1-based average rank for ties
    for (let k = i; k <= j; k++) {
      if (pairs[k].y === 1) rankSumPos += avgRank;
    }
    i = j + 1;
  }

  return (rankSumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
}

function assignAverageRanks(values: number[]): number[] {
  const n = values.length;
  const indexed = values.map((v, idx) => ({ v, idx }));
  indexed.sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].idx] = avgRank;
    i = j + 1;
  }
  return ranks;
}

/**
 * Computes tie-aware Spearman Rank Information Coefficient (IC) in [-1, +1].
 */
export function computeSpearmanRankCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 3) return 0;
  const rx = assignAverageRanks(x.slice(0, n));
  const ry = assignAverageRanks(y.slice(0, n));
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += rx[i];
    my += ry[i];
  }
  mx /= n;
  my /= n;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - mx;
    const dy = ry[i] - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  const denom = Math.sqrt(vx * vy);
  return denom > 1e-10 ? cov / denom : 0;
}

/**
 * Maps a raw metric value to an approximate [0, 1] cross-sectional percentile rank
 * using stored reference quantile breakpoints (sorted ascending).
 */
export function lookupQuantileRank(value: number, sortedQuantiles?: number[]): number {
  if (!sortedQuantiles || sortedQuantiles.length < 2 || !Number.isFinite(value)) {
    return 0.5;
  }
  const m = sortedQuantiles.length;
  if (value <= sortedQuantiles[0]) return 0.02;
  if (value >= sortedQuantiles[m - 1]) return 0.98;
  let lo = 0;
  let hi = m - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedQuantiles[mid] <= value) lo = mid;
    else hi = mid;
  }
  const span = sortedQuantiles[hi] - sortedQuantiles[lo];
  const frac = span > 1e-9 ? (value - sortedQuantiles[lo]) / span : 0.5;
  const pLo = (lo + 1) / (m + 1);
  const pHi = (hi + 1) / (m + 1);
  return clamp(pLo + frac * (pHi - pLo), 0.01, 0.99);
}

/**
 * Builds compact quantile reference breakpoints (e.g. 19 quantiles: 5%, 10%, ..., 95%)
 * from a numeric array for single-ticker on-demand cross-sectional rank lookup.
 */
export function buildQuantileReference(values: number[], count = 19): number[] {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return [];
  const out: number[] = [];
  for (let k = 1; k <= count; k++) {
    const idx = Math.min(clean.length - 1, Math.floor((k / (count + 1)) * clean.length));
    out.push(round4(clean[idx]));
  }
  return out;
}

/**
 * Fits a mean-centered temperature scaling calibrator:
 *   calibratedLogit = slope * (rawScore - meanCalScore) + anchorLogit
 *                   = slope * rawScore + (anchorLogit - slope * meanCalScore)
 * Eliminates lagged bear/bull fold intercept drift while preserving exact affine
 * linearity in log-odds space so Saabas Tree-Path attributions remain zero-drift.
 */
export function fitMeanCenteredCalibration(
  rawScores: number[],
  labels: number[],
  anchorLogit?: number,
  opts?: { minSlope?: number; maxSlope?: number; step?: number }
): ProbabilityCalibrator {
  const n = Math.min(rawScores.length, labels.length);
  if (n < 20) {
    return { method: 'platt', slope: 1, intercept: 0 };
  }

  let meanScore = 0;
  for (let i = 0; i < n; i++) meanScore += rawScores[i];
  meanScore /= n;

  let anchor = anchorLogit;
  if (anchor === undefined || !Number.isFinite(anchor)) {
    let meanY = 0;
    for (let i = 0; i < n; i++) meanY += labels[i];
    meanY /= n;
    anchor = logit(Math.min(0.95, Math.max(0.05, meanY)));
  }

  const minSlope = opts?.minSlope ?? 0.25;
  const maxSlope = opts?.maxSlope ?? 1.4;
  const step = opts?.step ?? 0.025;

  let bestSlope = 0.6;
  let bestBrier = Infinity;

  for (let a = minSlope; a <= maxSlope + 1e-9; a += step) {
    const intercept = anchor - a * meanScore;
    let brier = 0;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(a * rawScores[i] + intercept);
      const diff = p - labels[i];
      brier += diff * diff;
    }
    brier /= n;
    if (brier < bestBrier) {
      bestBrier = brier;
      bestSlope = a;
    }
  }

  return {
    method: 'platt',
    slope: round4(bestSlope),
    intercept: round4(anchor - bestSlope * meanScore),
  };
}

/**
 * Fits a base-rate-centered temperature scaling calibrator:
 *   calibratedLogit = slope * (rawScore - anchorLogit) + anchorLogit
 *                   = slope * rawScore + (1 - slope) * anchorLogit
 * Preserves exact affine linearity for zero-drift Saabas attribution.
 */
export function fitCenteredTemperatureCalibration(
  rawScores: number[],
  labels: number[],
  anchorLogit?: number,
  opts?: { minSlope?: number; maxSlope?: number; step?: number }
): ProbabilityCalibrator {
  const n = Math.min(rawScores.length, labels.length);
  if (n < 20) {
    return { method: 'temperature', slope: 1, intercept: 0 };
  }

  let anchor = anchorLogit;
  if (anchor === undefined || !Number.isFinite(anchor)) {
    let meanY = 0;
    for (let i = 0; i < n; i++) meanY += labels[i];
    meanY /= n;
    anchor = logit(Math.min(0.95, Math.max(0.05, meanY)));
  }

  const minSlope = opts?.minSlope ?? 0.1;
  const maxSlope = opts?.maxSlope ?? 1.5;
  const step = opts?.step ?? 0.025;

  let bestSlope = 1.0;
  let bestBrier = Infinity;

  for (let a = minSlope; a <= maxSlope + 1e-9; a += step) {
    const intercept = (1 - a) * anchor;
    let brier = 0;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(a * rawScores[i] + intercept);
      const diff = p - labels[i];
      brier += diff * diff;
    }
    brier /= n;
    if (brier < bestBrier) {
      bestBrier = brier;
      bestSlope = a;
    }
  }

  return {
    method: 'platt',
    slope: round4(bestSlope),
    intercept: round4((1 - bestSlope) * anchor),
  };
}

/**
 * Fits a regularized Platt scaling or temperature scaling probability calibrator
 * on chronological held-out predictions using damped Newton-Raphson.
 */
export function fitPlattCalibration(
  rawScores: number[],
  labels: number[],
  opts?: { mode?: 'platt' | 'temperature'; l2?: number; maxIter?: number }
): ProbabilityCalibrator {
  const mode = opts?.mode ?? 'platt';
  const l2 = opts?.l2 ?? 1.0;
  const maxIter = opts?.maxIter ?? 40;
  const n = Math.min(rawScores.length, labels.length);
  if (n < 20) {
    return { method: mode, slope: 1, intercept: 0 };
  }

  let nPos = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] > 0.5) nPos++;
  }
  const nNeg = n - nPos;
  const tPos = (nPos + 1) / (nPos + 2);
  const tNeg = 1 / (nNeg + 2);

  let a = 1.0;
  let b = 0.0;

  const lossOf = (slope: number, intercept: number) => {
    let loss = 0.5 * l2 * ((slope - 1) * (slope - 1) + intercept * intercept);
    for (let i = 0; i < n; i++) {
      const target = labels[i] > 0.5 ? tPos : tNeg;
      const z = slope * rawScores[i] + intercept;
      const log1pExp = z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z));
      loss += log1pExp - target * z;
    }
    return loss;
  };

  let curLoss = lossOf(a, b);

  for (let iter = 0; iter < maxIter; iter++) {
    let gA = l2 * (a - 1);
    let gB = l2 * b;
    let hAA = l2;
    let hBB = l2;
    let hAB = 0;

    for (let i = 0; i < n; i++) {
      const s = rawScores[i];
      const target = labels[i] > 0.5 ? tPos : tNeg;
      const p = sigmoid(a * s + b);
      const diff = p - target;
      const w = Math.max(1e-6, p * (1 - p));
      gA += diff * s;
      gB += diff;
      hAA += w * s * s;
      hBB += w;
      hAB += w * s;
    }

    let stepA = 0;
    let stepB = 0;
    if (mode === 'temperature') {
      stepA = -gA / Math.max(1e-8, hAA);
      stepB = 0;
    } else {
      const det = hAA * hBB - hAB * hAB;
      if (Math.abs(det) < 1e-10) break;
      stepA = -(hBB * gA - hAB * gB) / det;
      stepB = -(-hAB * gA + hAA * gB) / det;
    }

    if (Math.abs(stepA) < 1e-6 && Math.abs(stepB) < 1e-6) break;

    let alpha = 1.0;
    let accepted = false;
    while (alpha >= 1e-4) {
      const nextA = Math.min(3.0, Math.max(0.05, a + alpha * stepA));
      const nextB = mode === 'temperature' ? 0 : Math.min(1.5, Math.max(-1.5, b + alpha * stepB));
      const nextLoss = lossOf(nextA, nextB);
      if (nextLoss < curLoss - 1e-10) {
        a = nextA;
        b = nextB;
        curLoss = nextLoss;
        accepted = true;
        break;
      }
      alpha *= 0.5;
    }
    if (!accepted) break;
  }

  return {
    method: mode,
    slope: round4(Math.min(3.0, Math.max(0.05, a))),
    intercept: mode === 'temperature' ? 0 : round4(Math.min(1.5, Math.max(-1.5, b))),
  };
}

/**
 * Predicts linear log-odds and exact per-feature additive contributions for an L2 logistic model.
 */
export function evaluateLinearModelWithAttribution(
  model: SerializedLinearModel,
  features: number[]
): { score: number; intercept: number; attributions: number[] } {
  const nf = model.weights.length;
  const attributions = new Array<number>(nf).fill(0);
  let score = model.intercept;
  const clipZ = model.clipZ || 3.5;

  for (let f = 0; f < nf; f++) {
    const raw = features[f] ?? 0;
    const mean = model.means[f] ?? 0;
    const std = model.stds[f] && model.stds[f] > 1e-8 ? model.stds[f] : 1;
    const z = clamp((raw - mean) / std, -clipZ, clipZ);
    const contrib = model.weights[f] * z;
    attributions[f] = contrib;
    score += contrib;
  }

  return { score, intercept: model.intercept, attributions };
}

export function predictLinearModelScore(
  model: SerializedLinearModel,
  features: number[]
): number {
  let score = model.intercept;
  const clipZ = model.clipZ || 3.5;
  for (let f = 0; f < model.weights.length; f++) {
    const raw = features[f] ?? 0;
    const mean = model.means[f] ?? 0;
    const std = model.stds[f] && model.stds[f] > 1e-8 ? model.stds[f] : 1;
    const z = clamp((raw - mean) / std, -clipZ, clipZ);
    score += model.weights[f] * z;
  }
  return score;
}

export interface TrainRegularizedLogisticOptions {
  featureKeys: string[];
  regLambda?: number; // L2 penalty strength (larger = stronger shrinkage)
  regAlpha?: number; // Optional L1 proximal sparsity threshold
  clipZ?: number;
  learningRate?: number;
  maxIter?: number;
  signConstraints?: number[]; // +1 enforces w >= 0, -1 enforces w <= 0, 0 unconstrained
  featureMask?: number[]; // 0 disables feature cleanly, 1 enables
  sampleWeights?: number[]; // Causal per-sample weights (e.g. exponential recency)
}

/**
 * Trains an L2/L1-regularized Logistic Regression (Linear Factor Model) on
 * standardized & winsorized features via accelerated proximal gradient descent,
 * supporting economic sign constraints, feature masking, and causal recency weighting.
 */
export function trainRegularizedLogisticModel(
  X: number[][],
  y: number[],
  opts: TrainRegularizedLogisticOptions
): SerializedLinearModel {
  const n = X.length;
  const nf = opts.featureKeys.length;
  const clipZ = opts.clipZ ?? 3.5;
  const regLambda = opts.regLambda ?? 150;
  const regAlpha = opts.regAlpha ?? 0;
  const maxIter = opts.maxIter ?? 160;
  const signConstraints = opts.signConstraints;
  const featureMask = opts.featureMask;
  const sampleWeights = opts.sampleWeights;

  const means = new Array<number>(nf).fill(0);
  const stds = new Array<number>(nf).fill(1);
  if (n === 0) {
    return {
      featureKeys: [...opts.featureKeys],
      means,
      stds,
      clipZ,
      intercept: 0,
      weights: new Array<number>(nf).fill(0),
    };
  }

  let totalWeight = 0;
  for (let i = 0; i < n; i++) totalWeight += sampleWeights ? sampleWeights[i] : 1;
  totalWeight = Math.max(1e-6, totalWeight);

  for (let f = 0; f < nf; f++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (X[i][f] ?? 0) * (sampleWeights ? sampleWeights[i] : 1);
    const mean = sum / totalWeight;
    means[f] = round4(mean);
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const d = (X[i][f] ?? 0) - mean;
      sq += d * d * (sampleWeights ? sampleWeights[i] : 1);
    }
    const sd = Math.sqrt(sq / totalWeight);
    stds[f] = round4(sd > 1e-6 ? sd : 1);
  }

  // Precompute standardized clipped matrix in flat Float64Array for speed
  const Z = new Float64Array(n * nf);
  for (let i = 0; i < n; i++) {
    const rowOff = i * nf;
    for (let f = 0; f < nf; f++) {
      Z[rowOff + f] =
        featureMask && featureMask[f] === 0
          ? 0
          : clamp(((X[i][f] ?? 0) - means[f]) / stds[f], -clipZ, clipZ);
    }
  }

  let meanY = 0;
  for (let i = 0; i < n; i++) meanY += y[i] * (sampleWeights ? sampleWeights[i] : 1);
  meanY /= totalWeight;
  let intercept = logit(clamp(meanY, 0.05, 0.95));
  const w = new Float64Array(nf);
  const wPrev = new Float64Array(nf);
  const wMom = new Float64Array(nf);
  const grad = new Float64Array(nf);

  const effLambda = regLambda / totalWeight;
  const effAlpha = regAlpha / totalWeight;
  const lr = opts.learningRate ?? Math.min(0.4, 1.0 / (0.25 * nf * 0.2 + effLambda + 1));

  let prevIntercept = intercept;
  for (let iter = 0; iter < maxIter; iter++) {
    const betaMom = iter > 0 ? (iter - 1) / (iter + 2) : 0;
    const momIntercept = intercept + betaMom * (intercept - prevIntercept);
    for (let f = 0; f < nf; f++) {
      wMom[f] = w[f] + betaMom * (w[f] - wPrev[f]);
      grad[f] = effLambda * wMom[f];
    }

    let gIntercept = 0;
    for (let i = 0; i < n; i++) {
      const rowOff = i * nf;
      const wi = (sampleWeights ? sampleWeights[i] : 1) / totalWeight;
      let zScore = momIntercept;
      for (let f = 0; f < nf; f++) zScore += wMom[f] * Z[rowOff + f];
      const diff = (sigmoid(zScore) - y[i]) * wi;
      gIntercept += diff;
      for (let f = 0; f < nf; f++) {
        grad[f] += diff * Z[rowOff + f];
      }
    }

    prevIntercept = intercept;
    intercept = momIntercept - lr * gIntercept;

    let maxDelta = Math.abs(intercept - prevIntercept);
    for (let f = 0; f < nf; f++) {
      wPrev[f] = w[f];
      if (featureMask && featureMask[f] === 0) {
        w[f] = 0;
        continue;
      }
      let nextW = wMom[f] - lr * grad[f];
      if (effAlpha > 0) {
        const thresh = lr * effAlpha;
        if (nextW > thresh) nextW -= thresh;
        else if (nextW < -thresh) nextW += thresh;
        else nextW = 0;
      }
      const sc = signConstraints?.[f] ?? 0;
      if (sc > 0 && nextW < 0) nextW = 0;
      if (sc < 0 && nextW > 0) nextW = 0;
      w[f] = nextW;
      const d = Math.abs(w[f] - wPrev[f]);
      if (d > maxDelta) maxDelta = d;
    }

    if (maxDelta < 1e-6) break;
  }

  return {
    featureKeys: [...opts.featureKeys],
    means,
    stds,
    clipZ,
    intercept: round4(intercept),
    weights: Array.from(w, (v) => round4(v)),
  };
}

/**
 * Fits optimal convex meta-blend weights (w_gbdt + w_linear = 1) on a chronological
 * out-of-sample calibration window by minimizing binary log-loss / Brier score.
 */
export function fitMetaBlendWeights(
  gbdtScores: number[],
  linearScores: number[],
  labels: number[],
  step = 0.05
): MetaBlendConfig {
  const n = Math.min(gbdtScores.length, linearScores.length, labels.length);
  if (n < 20) return { gbdtWeight: 0.7, linearWeight: 0.3 };

  let bestW = 0.7;
  let bestScore = Infinity;

  // Search convex weights in [0.20, 1.00] so GBDT nonlinear interactions always remain active
  for (let w = 0.2; w <= 1.0001; w += step) {
    const wG = Math.min(1, Math.max(0, w));
    const wL = 1 - wG;
    let brier = 0;
    let logLoss = 0;
    for (let i = 0; i < n; i++) {
      const z = wG * gbdtScores[i] + wL * linearScores[i];
      const p = sigmoid(z);
      const diff = p - labels[i];
      brier += diff * diff;
      const pSafe = clamp(p, 1e-6, 1 - 1e-6);
      logLoss -= labels[i] * Math.log(pSafe) + (1 - labels[i]) * Math.log(1 - pSafe);
    }
    const obj = brier / n + 0.05 * (logLoss / n);
    if (obj < bestScore) {
      bestScore = obj;
      bestW = wG;
    }
  }

  const gbdtWeight = round4(bestW);
  const linearWeight = round4(1 - gbdtWeight);
  return { gbdtWeight, linearWeight };
}

export function calculateSMAValue(values: number[], period: number, endIndex?: number): number {
  if (!values || values.length === 0) return 0;
  const end = endIndex ?? values.length - 1;
  const start = Math.max(0, end - period + 1);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= end; i++) {
    sum += values[i];
    count++;
  }
  return count > 0 ? sum / count : 0;
}

export function calculateWilderRSISeries(closes: number[], period = 14): number[] {
  const n = closes.length;
  const out = new Array<number>(n).fill(50.0);
  if (n < 4) return out;

  if (n <= period) {
    let gains = 0;
    let losses = 0;
    for (let i = 1; i < n; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff > 0) gains += diff;
      else losses += Math.abs(diff);
    }
    const rsi = losses === 0 ? (gains === 0 ? 50.0 : 100.0) : gains === 0 ? 0.0 : 100 - 100 / (1 + gains / losses);
    out[n - 1] = rsi;
    return out;
  }

  let initGain = 0;
  let initLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) initGain += diff;
    else initLoss += Math.abs(diff);
  }
  let avgGain = initGain / period;
  let avgLoss = initLoss / period;

  out[period] = avgLoss === 0 ? (avgGain === 0 ? 50.0 : 100.0) : avgGain === 0 ? 0.0 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < n; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    if (avgLoss === 0 && avgGain === 0) out[i] = 50.0;
    else if (avgLoss === 0) out[i] = 100.0;
    else if (avgGain === 0) out[i] = 0.0;
    else out[i] = 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calculateEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = new Array<number>(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

export function calculateMACDSeries(closes: number[]): {
  macd: number[];
  signal: number[];
  histogram: number[];
} {
  if (closes.length === 0) return { macd: [], signal: [], histogram: [] };
  const ema12 = calculateEMA(closes, 12);
  const ema26 = calculateEMA(closes, 26);
  const macd = closes.map((_, i) => ema12[i] - ema26[i]);
  const signal = calculateEMA(macd, 9);
  const histogram = macd.map((v, i) => v - signal[i]);
  return { macd, signal, histogram };
}

export function calculateRealizedVolAnnualized(
  closes: number[],
  endIndex: number,
  period: number
): number {
  const start = Math.max(1, endIndex - period + 1);
  if (endIndex - start < 1) return 31.7;
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = start; i <= endIndex; i++) {
    if (closes[i - 1] <= 0 || closes[i] <= 0) continue;
    const lr = Math.log(closes[i] / closes[i - 1]);
    sum += lr;
    sumSq += lr * lr;
    count++;
  }
  if (count < 2) return 31.7;
  const mean = sum / count;
  const variance = Math.max(1e-10, (sumSq - count * mean * mean) / (count - 1));
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

export function calculateDownsideSemivolAnnualized(
  closes: number[],
  endIndex: number,
  period: number
): number {
  const start = Math.max(1, endIndex - period + 1);
  if (endIndex - start < 1) return 22.0;
  let sumNegSq = 0;
  let count = 0;
  for (let i = start; i <= endIndex; i++) {
    if (closes[i - 1] <= 0 || closes[i] <= 0) continue;
    const lr = Math.log(closes[i] / closes[i - 1]);
    if (lr < 0) sumNegSq += lr * lr;
    count++;
  }
  if (count < 2) return 22.0;
  // Scale by sqrt(2) so symmetric Gaussian returns yield downsideVolRatio ≈ 1.0
  return Math.sqrt(Math.max(1e-10, (2 * sumNegSq) / count)) * Math.sqrt(252) * 100;
}

export function calculateATRPercent(
  bars: OHLCVBar[],
  endIndex: number,
  period = 14
): number {
  const start = Math.max(1, endIndex - period + 1);
  if (endIndex < 1 || bars[endIndex]?.c <= 0) return 2.5;
  let sumTR = 0;
  let count = 0;
  for (let i = start; i <= endIndex; i++) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const tr = Math.max(
      cur.h - cur.l,
      Math.abs(cur.h - prev.c),
      Math.abs(cur.l - prev.c)
    );
    sumTR += tr;
    count++;
  }
  const atr = count > 0 ? sumTR / count : 0;
  return (atr / bars[endIndex].c) * 100;
}

function computeBarIBS(bar: OHLCVBar): number {
  const range = bar.h - bar.l;
  if (!Number.isFinite(range) || range <= 1e-8) return 0.5;
  return clamp((bar.c - bar.l) / range, 0, 1);
}

function calculateRollingBetaVsBenchmark(
  bars: OHLCVBar[],
  endIndex: number,
  qqqBars: OHLCVBar[] | undefined,
  fallbackRealizedVol20d: number,
  lookback = 60
): number {
  if (!qqqBars || qqqBars.length < 25 || endIndex < 20) {
    // Smooth vol-ratio beta proxy when aligned QQQ bar history isn't supplied
    return clamp((fallbackRealizedVol20d / 20) * 0.65, 0.4, 2.2);
  }
  const qqqByDay = new Map<number, number>();
  for (let i = 1; i < qqqBars.length; i++) {
    if (qqqBars[i - 1].c > 0 && qqqBars[i].c > 0) {
      qqqByDay.set(qqqBars[i].t, Math.log(qqqBars[i].c / qqqBars[i - 1].c));
    }
  }
  const start = Math.max(1, endIndex - lookback + 1);
  const stockRets: number[] = [];
  const benchRets: number[] = [];
  for (let i = start; i <= endIndex; i++) {
    const br = qqqByDay.get(bars[i].t);
    if (br === undefined || bars[i - 1].c <= 0 || bars[i].c <= 0) continue;
    stockRets.push(Math.log(bars[i].c / bars[i - 1].c));
    benchRets.push(br);
  }
  const m = stockRets.length;
  if (m < 15) {
    return clamp((fallbackRealizedVol20d / 20) * 0.65, 0.4, 2.2);
  }
  let ms = 0;
  let mb = 0;
  for (let i = 0; i < m; i++) {
    ms += stockRets[i];
    mb += benchRets[i];
  }
  ms /= m;
  mb /= m;
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < m; i++) {
    const ds = stockRets[i] - ms;
    const db = benchRets[i] - mb;
    cov += ds * db;
    varB += db * db;
  }
  if (varB < 1e-10) return 1.0;
  // Shrink raw OLS beta gently toward 1.0 (Vasicek / Bloomberg adjustment)
  const rawBeta = cov / varB;
  return clamp(0.75 * rawBeta + 0.25 * 1.0, 0.3, 2.5);
}

export interface ExtractedQuantFeatures {
  directionVector: number[];
  volVector: number[];
  indicators: {
    rsi5: number;
    rsi14: number;
    sma5: number;
    sma15: number;
    sma20: number;
    sma50: number;
    sma200: number;
    bbPctB: number;
    atr14Pct: number;
    dailyVol: number;
    realizedVol5d: number;
    realizedVol20d: number;
    realizedVol60d: number;
    rvol20: number;
    upVolRatio5d: number;
    return1dPct: number;
    return5dPct: number;
    return21dPct: number;
    return63dPct: number;
    relSector5dPct: number;
    macdHistNorm: number;
    zRet1: number;
    zRet5: number;
    distSma20Pct: number;
    distSma50Pct: number;
    distSma200Pct: number;
    sma20vs50Pct: number;
    pos52w: number;
    trendStrength: number;
    vixLevel: number;
    vixZScore: number;
    vixChange5dPct: number;
    // v4 Institutional Microstructure, Idiosyncratic & Cross-Sectional Indicators
    ibs: number;
    ibs3d: number;
    overnightGapPct: number;
    intradayRetPct: number;
    cmf20: number;
    volCompression: number;
    downsideVolRatio: number;
    drawdown63dPct: number;
    betaVsQqq: number;
    betaAdjAlpha21dPct: number;
    smhVsQqq21dPct: number;
    qqqTrend20vs50Pct: number;
    sectorBreadth20d: number;
    csMom5Rank: number;
    csMom21Rank: number;
    csMom63Rank: number;
    csVolRank: number;
    csRvolRank: number;
  };
}

export function extractQuantFeatureVector(
  bars: OHLCVBar[],
  macro: MacroContextInput,
  isChipSector: boolean,
  explicitChangePct1d?: number,
  endIndex?: number,
  explicitTodayVolume?: number,
  crossSectional?: CrossSectionalRankInput,
  csReference?: CrossSectionalQuantileReference
): ExtractedQuantFeatures {
  const idx = endIndex ?? bars.length - 1;
  const safeIdx = Math.max(0, Math.min(bars.length - 1, idx));
  const closes = bars.slice(0, safeIdx + 1).map((b) => b.c);
  const c = closes[safeIdx] || 100;

  const ret = (lookback: number) => {
    const prevIdx = Math.max(0, safeIdx - lookback);
    const prev = closes[prevIdx];
    return prev > 0 ? ((c / prev) - 1) * 100 : 0;
  };

  const return1dPct = explicitChangePct1d !== undefined ? explicitChangePct1d : ret(1);
  const return5dPct = ret(5);
  const return21dPct = ret(21);
  const return63dPct = ret(63);

  const realizedVol5d = calculateRealizedVolAnnualized(closes, safeIdx, 5);
  const realizedVol20d = calculateRealizedVolAnnualized(closes, safeIdx, 20);
  const realizedVol60d = calculateRealizedVolAnnualized(closes, safeIdx, 60);
  const dailyVol = Math.max(0.005, realizedVol20d / 100 / Math.sqrt(252));

  const zRet1 = return1dPct / Math.max(0.5, dailyVol * 100);
  const zRet5 = return5dPct / Math.max(1.0, dailyVol * Math.sqrt(5) * 100);

  const sma5 = calculateSMAValue(closes, 5, safeIdx);
  const sma15 = calculateSMAValue(closes, 15, safeIdx);
  const sma20 = calculateSMAValue(closes, 20, safeIdx);
  const sma50 = calculateSMAValue(closes, 50, safeIdx);
  const sma200 = calculateSMAValue(closes, 200, safeIdx);

  const distSma20Pct = sma20 > 0 ? ((c - sma20) / sma20) * 100 : 0;
  const distSma50Pct = sma50 > 0 ? ((c - sma50) / sma50) * 100 : 0;
  const distSma200Pct = sma200 > 0 ? ((c - sma200) / sma200) * 100 : 0;
  const sma20vs50Pct = sma50 > 0 ? ((sma20 - sma50) / sma50) * 100 : 0;

  // 52-week (252 trading days) range position [0, 1]
  let high52 = c;
  let low52 = c;
  const posStart = Math.max(0, safeIdx - 251);
  for (let k = posStart; k <= safeIdx; k++) {
    const barHigh = bars[k].h > 0 ? bars[k].h : bars[k].c;
    const barLow = bars[k].l > 0 ? bars[k].l : bars[k].c;
    if (barHigh > high52) high52 = barHigh;
    if (barLow < low52) low52 = barLow;
  }
  const pos52w =
    high52 - low52 > 1e-6 ? clamp((c - low52) / (high52 - low52), 0, 1) : 0.5;

  // Composite multi-horizon trend alignment score in [-1, +1]
  const trendStrength = clamp(
    Math.tanh(distSma50Pct / 8) * 0.30 +
      Math.tanh(distSma200Pct / 15) * 0.25 +
      Math.tanh(sma20vs50Pct / 5) * 0.20 +
      Math.tanh(return63dPct / 18) * 0.15 +
      (pos52w * 2 - 1) * 0.10,
    -1,
    1
  );

  let sd20 = 0;
  const bbStart = Math.max(0, safeIdx - 19);
  const bbCount = safeIdx - bbStart + 1;
  for (let k = bbStart; k <= safeIdx; k++) {
    sd20 += Math.pow(closes[k] - sma20, 2);
  }
  sd20 = bbCount > 1 ? Math.sqrt(sd20 / bbCount) : c * 0.02;
  const bbPctB = sd20 > 1e-6 ? (c - (sma20 - 2 * sd20)) / (4 * sd20) : 0.5;

  const rsi5Series = calculateWilderRSISeries(closes, 5);
  const rsi14Series = calculateWilderRSISeries(closes, 14);
  const rsi5 = rsi5Series[safeIdx] ?? 50;
  const rsi14 = rsi14Series[safeIdx] ?? 50;

  const macdObj = calculateMACDSeries(closes);
  const macdHist = macdObj.histogram[safeIdx] ?? 0;
  const macdHistNorm = clamp(macdHist / Math.max(0.01, c * dailyVol), -5, 5);

  const atr14Pct = calculateATRPercent(bars, safeIdx, 14);

  // Exclude current bar `safeIdx` from trailing 20d average volume to prevent self-bias
  let avgVol = 0;
  let volCount = 0;
  const volEnd = Math.max(0, safeIdx - 1);
  const volStart = Math.max(0, volEnd - 19);
  if (safeIdx > 0) {
    for (let k = volStart; k <= volEnd; k++) {
      if (bars[k].v > 0) {
        avgVol += bars[k].v;
        volCount++;
      }
    }
  }
  avgVol = volCount > 0 ? avgVol / volCount : 0;
  const barVol = bars[safeIdx]?.v || 0;
  const curVol =
    typeof explicitTodayVolume === 'number' &&
    Number.isFinite(explicitTodayVolume) &&
    explicitTodayVolume > barVol
      ? explicitTodayVolume
      : barVol;
  const rvol20 = avgVol > 0 && curVol > 0 ? clamp(curVol / avgVol, 0.2, 4.0) : 1.0;

  let upVol = 0;
  let totVol = 0;
  const uvStart = Math.max(1, safeIdx - 4);
  for (let k = uvStart; k <= safeIdx; k++) {
    const vol = bars[k].v > 0 ? bars[k].v : 1;
    totVol += vol;
    if (bars[k].c >= bars[k - 1].c) upVol += vol;
  }
  const upVolRatio5d = totVol > 0 ? upVol / totVol : 0.5;

  const sectorRet5d = isChipSector ? macro.smhChange5dPct : macro.qqqChange5dPct;
  const relSector5dPct = return5dPct - sectorRet5d;

  const vixSma20 = macro.vixSma20 > 0 ? macro.vixSma20 : macro.vixLevel;
  const vixZScore = vixSma20 > 0 ? (macro.vixLevel - vixSma20) / vixSma20 : 0;
  const vixChange5dPct = clamp(macro.vixChange5dPct ?? 0, -60, 120);

  // --- v4 Institutional Microstructure & Price-Action Factors ---
  const curBar = bars[safeIdx];
  const ibs = computeBarIBS(curBar);
  let ibsSum = 0;
  let ibsCnt = 0;
  for (let k = Math.max(0, safeIdx - 2); k <= safeIdx; k++) {
    ibsSum += computeBarIBS(bars[k]);
    ibsCnt++;
  }
  const ibs3d = ibsCnt > 0 ? ibsSum / ibsCnt : 0.5;

  const prevClose = safeIdx >= 1 ? bars[safeIdx - 1].c : curBar.o;
  const overnightGapPct =
    prevClose > 0 && curBar.o > 0
      ? clamp(((curBar.o - prevClose) / prevClose) * 100, -15, 15)
      : 0;
  const intradayRetPct =
    curBar.o > 0 && curBar.c > 0
      ? clamp(((curBar.c - curBar.o) / curBar.o) * 100, -15, 15)
      : 0;

  // 20-day Chaikin Money Flow (CMF-20)
  let mfvSum = 0;
  let cmfVolSum = 0;
  const cmfStart = Math.max(0, safeIdx - 19);
  for (let k = cmfStart; k <= safeIdx; k++) {
    const b = bars[k];
    const range = b.h - b.l;
    const vol = b.v > 0 ? b.v : 1;
    if (range > 1e-8) {
      const mfm = ((b.c - b.l) - (b.h - b.c)) / range;
      mfvSum += mfm * vol;
    }
    cmfVolSum += vol;
  }
  const cmf20 = cmfVolSum > 0 ? clamp(mfvSum / cmfVolSum, -1, 1) : 0;

  const volCompression = clamp(realizedVol5d / Math.max(6, realizedVol60d), 0.2, 3.0);
  const downsideVol20d = calculateDownsideSemivolAnnualized(closes, safeIdx, 20);
  const downsideVolRatio = clamp(downsideVol20d / Math.max(6, realizedVol20d), 0.2, 1.8);

  let maxHigh63 = c;
  const ddStart = Math.max(0, safeIdx - 62);
  for (let k = ddStart; k <= safeIdx; k++) {
    const bh = bars[k].h > 0 ? bars[k].h : bars[k].c;
    if (bh > maxHigh63) maxHigh63 = bh;
  }
  const drawdown63dPct = maxHigh63 > 0 ? clamp(((c - maxHigh63) / maxHigh63) * 100, -60, 0) : 0;

  // --- v4 Idiosyncratic Beta-Adjusted Alpha & Macro Leadership ---
  const betaVsQqq = calculateRollingBetaVsBenchmark(bars, safeIdx, macro.qqqBars, realizedVol20d, 60);
  const qqqRet21d =
    macro.qqqChange21dPct !== undefined
      ? macro.qqqChange21dPct
      : clamp(macro.qqqChange5dPct * 1.4, -12, 12);
  const smhRet21d =
    macro.smhChange21dPct !== undefined
      ? macro.smhChange21dPct
      : clamp(macro.smhChange5dPct * 1.4, -15, 15);
  const betaAdjAlpha21dPct = clamp(return21dPct - betaVsQqq * qqqRet21d, -45, 45);
  const smhVsQqq21dPct = clamp(smhRet21d - qqqRet21d, -25, 25);
  const qqqTrend20vs50Pct =
    macro.qqqTrend20vs50 !== undefined
      ? clamp(macro.qqqTrend20vs50, -15, 15)
      : clamp(Math.tanh(macro.qqqChange5dPct / 4) * 2.5, -10, 10);
  const sectorBreadth20d = clamp(
    macro.sectorBreadth20d !== undefined
      ? macro.sectorBreadth20d
      : (macro.marketBreadthPct ?? 50) / 100,
    0,
    1
  );

  // --- v4 Cross-Sectional Peer-Relative Ranks (0..1) ---
  const csMom5Rank = clamp(
    crossSectional?.csMom5Rank ?? lookupQuantileRank(return5dPct, csReference?.mom5),
    0,
    1
  );
  const csMom21Rank = clamp(
    crossSectional?.csMom21Rank ?? lookupQuantileRank(return21dPct, csReference?.mom21),
    0,
    1
  );
  const csMom63Rank = clamp(
    crossSectional?.csMom63Rank ?? lookupQuantileRank(return63dPct, csReference?.mom63),
    0,
    1
  );
  const csVolRank = clamp(
    crossSectional?.csVolRank ?? lookupQuantileRank(realizedVol20d, csReference?.vol20),
    0,
    1
  );
  const csRvolRank = clamp(
    crossSectional?.csRvolRank ?? lookupQuantileRank(rvol20, csReference?.rvol20),
    0,
    1
  );

  // Order must match DIRECTION_FEATURE_KEYS (38 features)
  const directionVector = [
    zRet5,
    bbPctB,
    rsi5,
    distSma20Pct,
    relSector5dPct,
    upVolRatio5d,
    zRet1,
    atr14Pct,
    realizedVol20d,
    macro.vixLevel,
    vixZScore,
    rvol20,
    distSma50Pct,
    distSma200Pct,
    sma20vs50Pct,
    return21dPct,
    return63dPct,
    macdHistNorm,
    pos52w,
    trendStrength,
    ibs,
    ibs3d,
    overnightGapPct,
    intradayRetPct,
    cmf20,
    volCompression,
    downsideVolRatio,
    drawdown63dPct,
    betaAdjAlpha21dPct,
    smhVsQqq21dPct,
    qqqTrend20vs50Pct,
    sectorBreadth20d,
    vixChange5dPct,
    csMom5Rank,
    csMom21Rank,
    csMom63Rank,
    csVolRank,
    csRvolRank,
  ];

  // Order must match VOL_FEATURE_KEYS (13 features)
  const volVector = [
    atr14Pct,
    realizedVol5d,
    realizedVol20d,
    realizedVol60d,
    macro.vixLevel,
    Math.abs(return5dPct),
    Math.abs(return21dPct),
    Math.abs(return63dPct),
    rvol20,
    distSma200Pct,
    vixZScore,
    volCompression,
    downsideVolRatio,
  ];

  return {
    directionVector,
    volVector,
    indicators: {
      rsi5: Math.round(rsi5 * 10) / 10,
      rsi14: Math.round(rsi14 * 10) / 10,
      sma5: Math.round(sma5 * 100) / 100,
      sma15: Math.round(sma15 * 100) / 100,
      sma20: Math.round(sma20 * 100) / 100,
      sma50: Math.round(sma50 * 100) / 100,
      sma200: Math.round(sma200 * 100) / 100,
      bbPctB: Math.round(bbPctB * 1000) / 1000,
      atr14Pct: Math.round(atr14Pct * 100) / 100,
      dailyVol,
      realizedVol5d: Math.round(realizedVol5d * 10) / 10,
      realizedVol20d: Math.round(realizedVol20d * 10) / 10,
      realizedVol60d: Math.round(realizedVol60d * 10) / 10,
      rvol20: Math.round(rvol20 * 100) / 100,
      upVolRatio5d: Math.round(upVolRatio5d * 1000) / 1000,
      return1dPct: Math.round(return1dPct * 100) / 100,
      return5dPct: Math.round(return5dPct * 100) / 100,
      return21dPct: Math.round(return21dPct * 100) / 100,
      return63dPct: Math.round(return63dPct * 100) / 100,
      relSector5dPct: Math.round(relSector5dPct * 100) / 100,
      macdHistNorm: Math.round(macdHistNorm * 1000) / 1000,
      zRet1: Math.round(zRet1 * 100) / 100,
      zRet5: Math.round(zRet5 * 100) / 100,
      distSma20Pct: Math.round(distSma20Pct * 100) / 100,
      distSma50Pct: Math.round(distSma50Pct * 100) / 100,
      distSma200Pct: Math.round(distSma200Pct * 100) / 100,
      sma20vs50Pct: Math.round(sma20vs50Pct * 100) / 100,
      pos52w: Math.round(pos52w * 1000) / 1000,
      trendStrength: Math.round(trendStrength * 1000) / 1000,
      vixLevel: Math.round(macro.vixLevel * 100) / 100,
      vixZScore: Math.round(vixZScore * 1000) / 1000,
      vixChange5dPct: Math.round(vixChange5dPct * 100) / 100,
      ibs: Math.round(ibs * 1000) / 1000,
      ibs3d: Math.round(ibs3d * 1000) / 1000,
      overnightGapPct: Math.round(overnightGapPct * 100) / 100,
      intradayRetPct: Math.round(intradayRetPct * 100) / 100,
      cmf20: Math.round(cmf20 * 1000) / 1000,
      volCompression: Math.round(volCompression * 100) / 100,
      downsideVolRatio: Math.round(downsideVolRatio * 100) / 100,
      drawdown63dPct: Math.round(drawdown63dPct * 100) / 100,
      betaVsQqq: Math.round(betaVsQqq * 100) / 100,
      betaAdjAlpha21dPct: Math.round(betaAdjAlpha21dPct * 100) / 100,
      smhVsQqq21dPct: Math.round(smhVsQqq21dPct * 100) / 100,
      qqqTrend20vs50Pct: Math.round(qqqTrend20vs50Pct * 100) / 100,
      sectorBreadth20d: Math.round(sectorBreadth20d * 1000) / 1000,
      csMom5Rank: Math.round(csMom5Rank * 1000) / 1000,
      csMom21Rank: Math.round(csMom21Rank * 1000) / 1000,
      csMom63Rank: Math.round(csMom63Rank * 1000) / 1000,
      csVolRank: Math.round(csVolRank * 1000) / 1000,
      csRvolRank: Math.round(csRvolRank * 1000) / 1000,
    },
  };
}

/**
 * Patches live cross-sectional peer ranks (indices 33..37) directly onto an already-extracted
 * feature vector so Pass 2 of market-overview inference never recomputes 252-bar OHLCV indicators twice.
 */
export function applyCrossSectionalRanksToExtracted(
  extracted: ExtractedQuantFeatures,
  ranks: CrossSectionalRankInput
): ExtractedQuantFeatures {
  const vec = extracted.directionVector;
  const ind = extracted.indicators;
  if (typeof ranks.csMom5Rank === 'number' && Number.isFinite(ranks.csMom5Rank)) {
    vec[33] = ranks.csMom5Rank;
    ind.csMom5Rank = Math.round(ranks.csMom5Rank * 1000) / 1000;
  }
  if (typeof ranks.csMom21Rank === 'number' && Number.isFinite(ranks.csMom21Rank)) {
    vec[34] = ranks.csMom21Rank;
    ind.csMom21Rank = Math.round(ranks.csMom21Rank * 1000) / 1000;
  }
  if (typeof ranks.csMom63Rank === 'number' && Number.isFinite(ranks.csMom63Rank)) {
    vec[35] = ranks.csMom63Rank;
    ind.csMom63Rank = Math.round(ranks.csMom63Rank * 1000) / 1000;
  }
  if (typeof ranks.csVolRank === 'number' && Number.isFinite(ranks.csVolRank)) {
    vec[36] = ranks.csVolRank;
    ind.csVolRank = Math.round(ranks.csVolRank * 1000) / 1000;
  }
  if (typeof ranks.csRvolRank === 'number' && Number.isFinite(ranks.csRvolRank)) {
    vec[37] = ranks.csRvolRank;
    ind.csRvolRank = Math.round(ranks.csRvolRank * 1000) / 1000;
  }
  return extracted;
}

export function predictTreeLeaf(node: SerializedTreeNode, features: number[]): number {
  let cur = node;
  while (cur.f !== undefined && cur.t !== undefined && cur.l && cur.r) {
    cur = (features[cur.f] ?? 0) <= cur.t ? cur.l : cur.r;
  }
  return cur.v ?? cur.ev;
}

export function predictEnsembleScore(
  ensemble: SerializedGBDTEnsemble,
  features: number[]
): number {
  let score = ensemble.baseScore;
  for (const tree of ensemble.trees) {
    score += ensemble.learningRate * predictTreeLeaf(tree, features);
  }
  return score;
}

/**
 * Computes the blended raw log-odds combining GBDT and optional L2-Linear meta-stacker
 * before probability calibration.
 */
export function predictMetaStackedScore(
  ensemble: SerializedGBDTEnsemble,
  features: number[]
): number {
  const gbdtRaw = predictEnsembleScore(ensemble, features);
  if (ensemble.linearModel && ensemble.metaBlend) {
    const linRaw = predictLinearModelScore(ensemble.linearModel, features);
    return ensemble.metaBlend.gbdtWeight * gbdtRaw + ensemble.metaBlend.linearWeight * linRaw;
  }
  return gbdtRaw;
}

/**
 * Predicts calibrated probability for a logistic ensemble (applying optional meta-stacking
 * and Platt/temperature calibration if present).
 */
export function predictEnsembleProbability(
  ensemble: SerializedGBDTEnsemble,
  features: number[]
): number {
  const stacked = predictMetaStackedScore(ensemble, features);
  return sigmoid(applyProbabilityCalibration(stacked, ensemble.calibration));
}

function buildAnnotatedTreeTrace(
  node: SerializedTreeNode,
  features: number[],
  featureKeys: string[],
  onActivePath: boolean
): TrainedTreeNodeTrace {
  if (node.f === undefined || node.t === undefined || !node.l || !node.r) {
    return {
      leafValue: node.v ?? node.ev,
      expectedValue: node.ev,
    };
  }
  const fIdx = node.f;
  const fKey = featureKeys[fIdx] || `feature_${fIdx}`;
  const actualVal = features[fIdx] ?? 0;
  const wentLeft = actualVal <= node.t;
  return {
    featureKey: fKey,
    humanLabel: FEATURE_META[fKey]?.label || fKey,
    threshold: node.t,
    actualValue: Math.round(actualVal * 1000) / 1000,
    wentLeft: onActivePath ? wentLeft : undefined,
    expectedValue: node.ev,
    left: buildAnnotatedTreeTrace(node.l, features, featureKeys, onActivePath && wentLeft),
    right: buildAnnotatedTreeTrace(node.r, features, featureKeys, onActivePath && !wentLeft),
  };
}

const ensembleEffectiveBaseCache = new WeakMap<SerializedGBDTEnsemble, number>();

function getEnsembleEffectiveBase(ensemble: SerializedGBDTEnsemble): number {
  const cached = ensembleEffectiveBaseCache.get(ensemble);
  if (cached !== undefined) return cached;
  let effectiveBase = ensemble.baseScore;
  const lr = ensemble.learningRate;
  for (let i = 0; i < ensemble.trees.length; i++) {
    effectiveBase += lr * ensemble.trees[i].ev;
  }
  ensembleEffectiveBaseCache.set(ensemble, effectiveBase);
  return effectiveBase;
}

/**
 * Zero-allocation fast GBDT + L2-Linear meta-stacked evaluator producing bit-for-bit identical
 * `calibratedBaseScore`, `calibratedScore`, and `calibratedProbability` to `evaluateGBDTWithAttribution`
 * without constructing Saabas attribution arrays or annotated binary tree traces.
 * Used for Cloudflare-safe 64-stock overview inference.
 */
export function evaluateGBDTFast(
  ensemble: SerializedGBDTEnsemble,
  features: number[]
): {
  calibratedScore: number;
  calibratedBaseScore: number;
  calibratedProbability: number;
} {
  const effectiveBase = getEnsembleEffectiveBase(ensemble);
  const rawScore = predictEnsembleScore(ensemble, features);

  let stackedBase = effectiveBase;
  let stackedScore = rawScore;

  if (ensemble.linearModel && ensemble.metaBlend) {
    const linScore = predictLinearModelScore(ensemble.linearModel, features);
    const gbdtWeight = ensemble.metaBlend.gbdtWeight;
    const linWeight = ensemble.metaBlend.linearWeight;
    stackedBase = gbdtWeight * effectiveBase + linWeight * ensemble.linearModel.intercept;
    stackedScore = gbdtWeight * rawScore + linWeight * linScore;
  }

  const calSlope = ensemble.calibration?.slope ?? 1;
  const calIntercept = ensemble.calibration?.intercept ?? 0;
  const calibratedBaseScore = calSlope * stackedBase + calIntercept;
  const calibratedScore = calSlope * stackedScore + calIntercept;

  return {
    calibratedScore,
    calibratedBaseScore,
    calibratedProbability: sigmoid(calibratedScore),
  };
}

/**
 * Evaluates a trained GBDT (+ optional L2-Linear meta-stacker) ensemble and computes
 * exact Tree-Path (Saabas) + Linear per-feature attributions satisfying BOTH:
 *   1. baseScore + sum(attributions) === rawScore (exact pure-GBDT Saabas identity)
 *   2. calibratedBaseScore + sum(calibratedAttributions) === calibratedScore
 *      (exact meta-stacked + calibrated zero-drift identity!)
 */
export function evaluateGBDTWithAttribution(
  ensemble: SerializedGBDTEnsemble,
  features: number[],
  topK = 6
): {
  rawScore: number;
  baseScore: number;
  attributions: number[];
  linearScore?: number;
  stackedScore: number;
  calibratedScore: number;
  calibratedBaseScore: number;
  calibratedAttributions: number[];
  calibratedProbability: number;
  treeTraces: TrainedTreeTrace[];
} {
  const numFeatures = ensemble.featureKeys.length;
  const attributions = new Array<number>(numFeatures).fill(0);
  const lr = ensemble.learningRate;

  let rawScore = ensemble.baseScore;
  let effectiveBase = ensemble.baseScore;
  const treeEvaluations: {
    idx: number;
    root: SerializedTreeNode;
    leafVal: number;
    centeredDelta: number;
  }[] = [];

  for (let idx = 0; idx < ensemble.trees.length; idx++) {
    const root = ensemble.trees[idx];
    effectiveBase += lr * root.ev;

    let cur = root;
    while (cur.f !== undefined && cur.t !== undefined && cur.l && cur.r) {
      const fIdx = cur.f;
      const goLeft = (features[fIdx] ?? 0) <= cur.t;
      const child = goLeft ? cur.l : cur.r;
      attributions[fIdx] += lr * (child.ev - cur.ev);
      cur = child;
    }

    const leafVal = cur.v ?? cur.ev;
    rawScore += lr * leafVal;
    treeEvaluations.push({
      idx,
      root,
      leafVal,
      centeredDelta: lr * (leafVal - root.ev),
    });
  }

  // Exact zero-drift combination with optional L2-Linear meta-stacker
  let stackedBase = effectiveBase;
  let stackedScore = rawScore;
  let stackedAttributions = attributions;
  let linearScore: number | undefined;
  let gbdtWeight = 1;

  if (ensemble.linearModel && ensemble.metaBlend) {
    const linEval = evaluateLinearModelWithAttribution(ensemble.linearModel, features);
    linearScore = linEval.score;
    gbdtWeight = ensemble.metaBlend.gbdtWeight;
    const linWeight = ensemble.metaBlend.linearWeight;

    stackedBase = gbdtWeight * effectiveBase + linWeight * linEval.intercept;
    stackedScore = gbdtWeight * rawScore + linWeight * linEval.score;
    stackedAttributions = new Array<number>(numFeatures);
    for (let f = 0; f < numFeatures; f++) {
      stackedAttributions[f] =
        gbdtWeight * attributions[f] + linWeight * (linEval.attributions[f] ?? 0);
    }
  }

  const calSlope = ensemble.calibration?.slope ?? 1;
  const calIntercept = ensemble.calibration?.intercept ?? 0;
  const calibratedBaseScore = calSlope * stackedBase + calIntercept;
  const calibratedAttributions = stackedAttributions.map((a) => calSlope * a);
  const calibratedScore = calSlope * stackedScore + calIntercept;
  const calibratedProbability = sigmoid(calibratedScore);

  const baseProb = sigmoid(calibratedBaseScore);
  const rawTraces: TrainedTreeTrace[] = treeEvaluations.map(({ idx, root, leafVal, centeredDelta }) => {
    const contribLogOdds = calSlope * gbdtWeight * centeredDelta;
    const afterProb = sigmoid(calibratedBaseScore + contribLogOdds);
    return {
      treeIndex: idx + 1,
      contributionLogOdds: Math.round(contribLogOdds * 10000) / 10000,
      contributionPctPts: Math.round((afterProb - baseProb) * 1000) / 10,
      leafValue: Math.round(leafVal * 10000) / 10000,
      root: buildAnnotatedTreeTrace(root, features, ensemble.featureKeys, true),
    };
  });

  rawTraces.sort((a, b) => Math.abs(b.contributionLogOdds) - Math.abs(a.contributionLogOdds));

  return {
    rawScore,
    baseScore: effectiveBase,
    attributions,
    linearScore,
    stackedScore,
    calibratedScore,
    calibratedBaseScore,
    calibratedAttributions,
    calibratedProbability,
    treeTraces: rawTraces.slice(0, topK),
  };
}

export interface TrainHistogramXGBoostOptions {
  objective: 'logistic' | 'regression';
  featureKeys: string[];
  trees: number;
  depth: number;
  learningRate: number;
  lambda: number; // L2 leaf weight regularization
  regLambda?: number; // Alias for lambda
  regAlpha?: number; // L1 leaf weight soft-thresholding regularization
  minChildWeight: number;
  gamma: number;
  colsampleByTree: number;
  subsample: number;
  monotoneConstraints?: number[];
  featureMask?: number[]; // 0 excludes feature from split search, 1 allows
  sampleWeights?: number[]; // Optional causal sample weights
  bins?: number;
  seed?: number;
  // Optional purged early-stopping validation set
  evalX?: number[][];
  evalY?: number[];
  earlyStoppingRounds?: number;
  minTrees?: number;
}

function softThresholdL1(gradSum: number, alpha: number): number {
  if (alpha <= 0) return gradSum;
  if (gradSum > alpha) return gradSum - alpha;
  if (gradSum < -alpha) return gradSum + alpha;
  return 0;
}

/**
 * Trains a quantile-binned Histogram XGBoost ensemble with exact second-order
 * Newton splitting, L1 (`regAlpha`) + L2 (`regLambda`/`lambda`) leaf regularization,
 * per-tree column & row subsampling, monotonicity constraints, optional chronological
 * early stopping, and bottom-up expected-value (`ev`) calculation for exact zero-drift
 * Saabas attribution.
 */
export function trainHistogramXGBoost(
  X: number[][],
  y: number[],
  opts: TrainHistogramXGBoostOptions
): SerializedGBDTEnsemble {
  const n = X.length;
  const nf = opts.featureKeys.length;
  const B = opts.bins ?? 20;
  const regLambda = opts.regLambda ?? opts.lambda;
  const regAlpha = opts.regAlpha ?? 0;

  const edges: number[][] = [];
  const binned: Uint8Array[] = [];
  for (let f = 0; f < nf; f++) {
    const vals = new Float64Array(n);
    for (let i = 0; i < n; i++) vals[i] = X[i][f] ?? 0;
    vals.sort();
    const e: number[] = [];
    for (let q = 1; q < B; q++) {
      const v = round4(vals[Math.floor((q / B) * n)]);
      if (e.length === 0 || v > e[e.length - 1]) e.push(v);
    }
    edges.push(e);
    const col = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let lo = 0;
      let hi = e.length;
      const v = X[i][f] ?? 0;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (v <= e[m]) hi = m;
        else lo = m + 1;
      }
      col[i] = lo;
    }
    binned.push(col);
  }

  let meanY = 0;
  let sumSampleW = 0;
  for (let i = 0; i < n; i++) {
    const sw = opts.sampleWeights ? opts.sampleWeights[i] : 1;
    meanY += y[i] * sw;
    sumSampleW += sw;
  }
  meanY /= Math.max(1e-6, sumSampleW);

  const clampedP = Math.min(0.95, Math.max(0.05, meanY));
  const baseScore = round4(
    opts.objective === 'logistic' ? Math.log(clampedP / (1 - clampedP)) : meanY
  );
  const raw = new Float64Array(n).fill(baseScore);
  const g = new Float64Array(n);
  const h = new Float64Array(n);
  const trees: SerializedTreeNode[] = [];

  const hasEval = Boolean(
    opts.evalX &&
      opts.evalY &&
      opts.evalX.length > 0 &&
      opts.evalX.length === opts.evalY.length &&
      opts.earlyStoppingRounds &&
      opts.earlyStoppingRounds > 0
  );
  const evalN = hasEval ? opts.evalX!.length : 0;
  const evalRaw = hasEval ? new Float64Array(evalN).fill(baseScore) : null;
  let bestEvalLoss = Infinity;
  let bestTreeCount = opts.trees;
  let roundsSinceBest = 0;
  const minTrees = opts.minTrees ?? Math.min(8, opts.trees);

  let seed = (opts.seed ?? 42) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function calcEvalLoss(): number {
    if (!evalRaw || !opts.evalY) return Infinity;
    let loss = 0;
    if (opts.objective === 'logistic') {
      for (let i = 0; i < evalN; i++) {
        const z = evalRaw[i];
        const log1pExp = z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z));
        loss += log1pExp - opts.evalY[i] * z;
      }
    } else {
      for (let i = 0; i < evalN; i++) {
        const d = evalRaw[i] - opts.evalY[i];
        loss += d * d;
      }
    }
    return loss / Math.max(1, evalN);
  }

  function buildNode(
    idxs: number[],
    depth: number,
    loBound: number,
    hiBound: number,
    activeFeatures: number[]
  ): { node: SerializedTreeNode; count: number } {
    let G = 0;
    let H = 0;
    for (const i of idxs) {
      G += g[i];
      H += h[i];
    }
    const gAdj = softThresholdL1(G, regAlpha);
    const leafVal = round4(
      Math.min(hiBound, Math.max(loBound, -gAdj / (H + regLambda)))
    );
    if (depth >= opts.depth || H < opts.minChildWeight * 2 || idxs.length < 80) {
      return { node: { v: leafVal, ev: leafVal }, count: idxs.length };
    }

    const parentScore = (gAdj * gAdj) / (H + regLambda);
    let bestGain = opts.gamma;
    let bestF = -1;
    let bestBin = -1;
    let bestWL = 0;
    let bestWR = 0;

    for (const f of activeFeatures) {
      const mono = opts.monotoneConstraints?.[f] ?? 0;
      const e = edges[f];
      const nb = e.length + 1;
      const col = binned[f];
      const bG = new Float64Array(nb);
      const bH = new Float64Array(nb);
      for (const i of idxs) {
        const b = col[i];
        bG[b] += g[i];
        bH[b] += h[i];
      }

      let GL = 0;
      let HL = 0;
      for (let b = 0; b < e.length; b++) {
        GL += bG[b];
        HL += bH[b];
        const GR = G - GL;
        const HR = H - HL;
        if (HL < opts.minChildWeight || HR < opts.minChildWeight) continue;

        const gLAdj = softThresholdL1(GL, regAlpha);
        const gRAdj = softThresholdL1(GR, regAlpha);
        const wL = Math.min(hiBound, Math.max(loBound, -gLAdj / (HL + regLambda)));
        const wR = Math.min(hiBound, Math.max(loBound, -gRAdj / (HR + regLambda)));
        if (mono > 0 && wL > wR) continue;
        if (mono < 0 && wL < wR) continue;

        const gain =
          0.5 *
          ((gLAdj * gLAdj) / (HL + regLambda) +
            (gRAdj * gRAdj) / (HR + regLambda) -
            parentScore);
        if (gain > bestGain) {
          bestGain = gain;
          bestF = f;
          bestBin = b;
          bestWL = wL;
          bestWR = wR;
        }
      }
    }

    if (bestF === -1) {
      return { node: { v: leafVal, ev: leafVal }, count: idxs.length };
    }

    const thr = edges[bestF][bestBin];
    const col = binned[bestF];
    const leftIdxs: number[] = [];
    const rightIdxs: number[] = [];
    for (const i of idxs) {
      if (col[i] <= bestBin) leftIdxs.push(i);
      else rightIdxs.push(i);
    }

    const mono = opts.monotoneConstraints?.[bestF] ?? 0;
    const mid = 0.5 * (bestWL + bestWR);
    const leftHi = mono > 0 ? Math.min(hiBound, mid) : hiBound;
    const rightLo = mono > 0 ? Math.max(loBound, mid) : loBound;
    const leftLo = mono < 0 ? Math.max(loBound, mid) : loBound;
    const rightHi = mono < 0 ? Math.min(hiBound, mid) : hiBound;

    const leftRes = buildNode(leftIdxs, depth + 1, leftLo, leftHi, activeFeatures);
    const rightRes = buildNode(rightIdxs, depth + 1, rightLo, rightHi, activeFeatures);
    const totalCount = Math.max(1, leftRes.count + rightRes.count);
    const ev = round4(
      (leftRes.count * leftRes.node.ev + rightRes.count * rightRes.node.ev) /
        totalCount
    );

    return {
      node: {
        f: bestF,
        t: thr,
        l: leftRes.node,
        r: rightRes.node,
        ev,
      },
      count: totalCount,
    };
  }

  const allIdx = Array.from({ length: n }, (_, i) => i);
  const allFeat = Array.from({ length: nf }, (_, f) => f).filter(
    (f) => !opts.featureMask || opts.featureMask[f] !== 0
  );

  if (hasEval) {
    bestEvalLoss = calcEvalLoss();
    bestTreeCount = minTrees;
  }

  for (let t = 0; t < opts.trees; t++) {
    for (let i = 0; i < n; i++) {
      const sw = opts.sampleWeights ? opts.sampleWeights[i] : 1;
      if (opts.objective === 'logistic') {
        const p = sigmoid(raw[i]);
        g[i] = (p - y[i]) * sw;
        h[i] = Math.max(1e-6, p * (1 - p) * sw);
      } else {
        g[i] = (raw[i] - y[i]) * sw;
        h[i] = sw;
      }
    }

    // Per-tree deterministic row subsampling & column subsampling (true colsample_bytree)
    const subIdx = allIdx.filter(() => rand() < opts.subsample);
    const activeFeatures = allFeat.filter(() => rand() < opts.colsampleByTree);
    const featPool = activeFeatures.length > 0 ? activeFeatures : allFeat;

    const built = buildNode(
      subIdx.length >= 80 ? subIdx : allIdx,
      0,
      -10,
      10,
      featPool
    );
    trees.push(built.node);
    for (let i = 0; i < n; i++) {
      raw[i] += opts.learningRate * predictTreeLeaf(built.node, X[i]);
    }

    if (hasEval && evalRaw && opts.evalX) {
      for (let i = 0; i < evalN; i++) {
        evalRaw[i] += opts.learningRate * predictTreeLeaf(built.node, opts.evalX[i]);
      }
      if (t + 1 >= minTrees) {
        const curLoss = calcEvalLoss();
        if (curLoss + 1e-6 < bestEvalLoss) {
          bestEvalLoss = curLoss;
          bestTreeCount = t + 1;
          roundsSinceBest = 0;
        } else {
          roundsSinceBest++;
          if (roundsSinceBest >= (opts.earlyStoppingRounds ?? 10)) {
            break;
          }
        }
      }
    }
  }

  const finalTrees = hasEval ? trees.slice(0, Math.max(minTrees, bestTreeCount)) : trees;

  return {
    objective: opts.objective,
    baseScore,
    learningRate: opts.learningRate,
    featureKeys: opts.featureKeys,
    trees: finalTrees,
  };
}
