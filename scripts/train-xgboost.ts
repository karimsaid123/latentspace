import fs from 'fs/promises';
import path from 'path';
import { TECH_UNIVERSE } from '../src/lib/tech-universe';
import {
  AsymmetricTailQuantiles,
  CHANNEL_80_Z_MULTIPLIER,
  CrossSectionalQuantileReference,
  DIRECTION_FEATURE_KEYS,
  VOL_FEATURE_KEYS,
  OHLCVBar,
  ProbabilityCalibrator,
  SerializedGBDTEnsemble,
  TrainedXGBoostArtifact,
  applyProbabilityCalibration,
  buildQuantileReference,
  calculateSMAValue,
  computeBrierScore,
  computeECE,
  computeRocAuc,
  computeSpearmanRankCorrelation,
  extractQuantFeatureVector,
  fitMeanCenteredCalibration,
  fitMetaBlendWeights,
  fitPlattCalibration,
  logit,
  predictEnsembleScore,
  predictLinearModelScore,
  sigmoid,
  trainHistogramXGBoost,
  trainRegularizedLogisticModel,
} from '../src/lib/xgboost-gbdt';
import { ModelValidationMetrics } from '../src/types/market';

async function fetch5yOHLCV(symbol: string, retries = 2): Promise<OHLCVBar[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        throw new Error(`Yahoo Finance returned ${res.status} for ${symbol}`);
      }
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      const timestamps: number[] = result?.timestamp || [];
      const quote = result?.indicators?.quote?.[0] || {};
      const bars: OHLCVBar[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i] ?? 0;
        if (
          typeof o === 'number' &&
          typeof h === 'number' &&
          typeof l === 'number' &&
          typeof c === 'number' &&
          c > 0 &&
          Number.isFinite(c)
        ) {
          bars.push({
            t: Math.floor(timestamps[i] / 86400),
            o,
            h,
            l,
            c,
            v: typeof v === 'number' && Number.isFinite(v) ? v : 0,
          });
        }
      }
      return bars;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`Failed to fetch ${symbol}`);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

interface MacroDayStats {
  c: number;
  s20: number;
  s50: number;
  r1: number;
  r5: number;
  r21: number;
  trend20vs50: number;
}

function buildMacroLookup(bars: OHLCVBar[]) {
  const closes = bars.map((b) => b.c);
  const map = new Map<number, MacroDayStats>();
  for (let i = 0; i < bars.length; i++) {
    const c = bars[i].c;
    const s20 = calculateSMAValue(closes, 20, i);
    const s50 = calculateSMAValue(closes, 50, i);
    const r1 = i >= 1 ? ((c / closes[i - 1]) - 1) * 100 : 0;
    const r5 = i >= 5 ? ((c / closes[i - 5]) - 1) * 100 : 0;
    const r21 = i >= 21 ? ((c / closes[i - 21]) - 1) * 100 : 0;
    const trend20vs50 = s50 > 0 ? ((s20 - s50) / s50) * 100 : 0;
    map.set(bars[i].t, { c, s20, s50, r1, r5, r21, trend20vs50 });
  }
  return map;
}

function realizedAnnVolSlice(closes: number[], endIndex: number, period: number): number {
  const start = Math.max(1, endIndex - period + 1);
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = start; i <= endIndex; i++) {
    const lr = Math.log(closes[i] / closes[i - 1]);
    sum += lr;
    sumSq += lr * lr;
    count++;
  }
  const mean = sum / Math.max(1, count);
  const v = Math.max(1e-10, (sumSq - count * mean * mean) / Math.max(1, count - 1));
  return Math.sqrt(v) * Math.sqrt(252) * 100;
}

function legacyHeuristicSignal(quotes15: number[], changePct1d: number, sectorMean1d: number): {
  signal: number;
  low: number;
  high: number;
} {
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < quotes15.length; i++) {
    const d = quotes15[i] - quotes15[i - 1];
    if (d > 0) gains += d;
    else losses += Math.abs(d);
  }
  const rsi14 = losses === 0 ? 100 : gains === 0 ? 0 : 100 - 100 / (1 + gains / losses);
  const sma5 = quotes15.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, quotes15.length);
  const sma15 = quotes15.reduce((a, b) => a + b, 0) / quotes15.length;

  let treeSum = 0;
  if (changePct1d >= 2.0) treeSum += 0.35;
  else if (changePct1d >= 0.5) treeSum += 0.25;
  else if (changePct1d < -2.0) treeSum -= 0.55;
  else if (changePct1d < -0.5) treeSum -= 0.30;

  if (rsi14 < 30) treeSum += 0.30;
  else if (rsi14 > 70) treeSum -= 0.30;

  if (sma5 > sma15 * 1.012) treeSum += 0.25;
  else if (sma5 < sma15 * 0.988) treeSum -= 0.25;

  const relAlpha = changePct1d - sectorMean1d;
  if (relAlpha > 2.0) treeSum += 0.25;
  else if (relAlpha < -2.0) treeSum -= 0.25;
  else treeSum += relAlpha * 0.05;

  treeSum += changePct1d >= 0 ? 0.12 : -0.10;
  const sig = Math.tanh(treeSum);

  const rets: number[] = [];
  for (let i = 1; i < quotes15.length; i++) rets.push((quotes15[i] - quotes15[i - 1]) / quotes15[i - 1]);
  const meanR = rets.reduce((a, b) => a + b, 0) / Math.max(1, rets.length);
  const varR = rets.reduce((a, b) => a + (b - meanR) ** 2, 0) / Math.max(1, rets.length - 1);
  const dailyVol = Math.sqrt(varR);
  const cur = quotes15[quotes15.length - 1];
  const drift = cur * (sig * 0.07);
  const spread = Math.max(cur * 0.035, cur * (dailyVol * Math.sqrt(21) * 1.25));
  return {
    signal: sig,
    low: cur + drift - spread,
    high: cur + drift + spread,
  };
}

function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length)));
  return sorted[idx];
}

function computeCrossSectionalPercentiles(values: number[]): number[] {
  const n = values.length;
  if (n <= 1) return values.map(() => 0.5);
  const indexed = values.map((v, idx) => ({ v, idx }));
  indexed.sort((a, b) => a.v - b.v);
  const out = new Array<number>(n);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2;
    const pct = Math.round(((avgRank + 0.5) / n) * 10000) / 10000;
    for (let k = i; k <= j; k++) out[indexed[k].idx] = pct;
    i = j + 1;
  }
  return out;
}

function fitAsymmetricTailQuantiles(stdResiduals: number[]): AsymmetricTailQuantiles {
  if (stdResiduals.length < 50) {
    return { downsideZ: CHANNEL_80_Z_MULTIPLIER, upsideZ: CHANNEL_80_Z_MULTIPLIER };
  }
  const sorted = [...stdResiduals].sort((a, b) => a - b);
  const q10 = percentileSorted(sorted, 0.10);
  const q90 = percentileSorted(sorted, 0.90);
  const downsideZ = Math.round(Math.min(2.1, Math.max(1.0, Math.abs(q10))) * 1000) / 1000;
  const upsideZ = Math.round(Math.min(2.1, Math.max(1.0, Math.max(0, q90))) * 1000) / 1000;
  return { downsideZ, upsideZ };
}

interface RawPanelRow {
  day: number;
  symbol: string;
  xDir: number[];
  xVol: number[];
  yDir5: number;
  yDir21: number;
  fwd5: number;
  fwd21: number;
  yLogVol21: number;
  yHiVol21: number;
  price: number;
  fwd21Close: number;
  oldSig: number;
  oldInCh: number;
  mom5: number;
  mom21: number;
  mom63: number;
  vol20: number;
  rvol20: number;
  aboveSma20: number;
}

interface TrainingRow extends RawPanelRow {
  yAlpha5: number;
}

// Feature index map (38 direction features):
//  0:zRet5 1:bbPctB 2:rsi5 3:distSma20 4:relSector5d 5:upVolRatio5d 6:zRet1
//  7:atr14Pct 8:realizedVol20d 9:vixLevel 10:vixZScore 11:rvol20
// 12:distSma50 13:distSma200 14:sma20vs50 15:ret21d 16:ret63d 17:macdHistNorm 18:pos52w 19:trendStrength
// 20:ibs 21:ibs3d 22:overnightGap 23:intradayRet 24:cmf20 25:volCompression 26:downsideVolRatio 27:drawdown63d
// 28:betaAdjAlpha21d 29:smhVsQqq21d 30:qqqTrend20vs50 31:sectorBreadth20d 32:vixChange5d
// 33:csMom5Rank 34:csMom21Rank 35:csMom63Rank 36:csVolRank 37:csRvolRank

// Separated Institutional Factor Masks:
// - Exclude date-memorizing macro derivatives (10,29,30,31,32) from tree splits while retaining vixLevel (9, +1)
// - Exclude pro-cyclical market-top level indicators (12,14,15,26) from 21d timing in favor of cross-sectional & beta-adjusted momentum
// - Exclude all date-constant macro features (9,10,29,30,31,32) from market-neutral peer alpha
const MASK_5D = Array.from({ length: 38 }, (_, f) => ([10, 29, 30, 31, 32].includes(f) ? 0 : 1));
const MASK_21D = Array.from({ length: 38 }, (_, f) =>
  [10, 29, 30, 31, 32, 12, 14, 15, 26].includes(f) ? 0 : 1
);
const MASK_ALPHA = Array.from({ length: 38 }, (_, f) =>
  [9, 10, 29, 30, 31, 32].includes(f) ? 0 : 1
);

// Economically grounded monotonicity / sign priors (shared across GBDT and L2-Linear meta-stacker!)
// 5d Tactical: short-term stretch/IBS reversal (-1), VIX variance risk premium (+1), cross-sectional 21/63d + CMF + beta-adj alpha (+1)
const SIGN_5D = [
  -1, -1, -1, -1, -1, -1, -1,
  1, 1, 1, 0, 0,
  0, 0, 0, -1, 0, -1, 0, 0,
  -1, -1, -1, -1, 1, 0, 0, 0,
  1, 0, 0, 0, 0,
  -1, 1, 1, 1, 0,
];

// 21d Swing/Trend: VIX fear risk premium (+1), short-term entry stretch (-1), cross-sectional/idiosyncratic momentum & accumulation (+1)
const SIGN_21D = [
  -1, -1, -1, -1, 0, 0, -1,
  1, 1, 1, 0, 1,
  0, 0, 0, 0, 0, 0, 1, 0,
  -1, -1, -1, 0, 1, 0, 0, 0,
  1, 0, 0, 0, 0,
  -1, 1, 1, 1, 1,
];

// Market-Neutral Peer Alpha: 1-5d peer liquidity reversal (-1) + medium-term peer leadership/CMF/beta-alpha (+1)
const SIGN_ALPHA = [
  -1, -1, -1, -1, -1, -1, -1,
  1, 1, 0, 0, -1,
  1, 1, 1, 1, 1, -1, 1, 1,
  -1, -1, -1, -1, 1, 0, 0, 1,
  1, 0, 0, 0, 0,
  -1, 1, 1, 1, -1,
];

const DIR5_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...DIRECTION_FEATURE_KEYS],
  trees: 48,
  depth: 2,
  learningRate: 0.03,
  lambda: 320,
  regAlpha: 4.0,
  minChildWeight: 260,
  gamma: 1.8,
  colsampleByTree: 0.68,
  subsample: 0.72,
  monotoneConstraints: SIGN_5D,
  featureMask: MASK_5D,
  bins: 20,
  earlyStoppingRounds: 10,
  minTrees: 16,
};

const DIR21_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...DIRECTION_FEATURE_KEYS],
  trees: 52,
  depth: 2,
  learningRate: 0.03,
  lambda: 280,
  regAlpha: 4.0,
  minChildWeight: 240,
  gamma: 1.8,
  colsampleByTree: 0.68,
  subsample: 0.72,
  monotoneConstraints: SIGN_21D,
  featureMask: MASK_21D,
  bins: 20,
  earlyStoppingRounds: 10,
  minTrees: 18,
};

const ALPHA_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...DIRECTION_FEATURE_KEYS],
  trees: 48,
  depth: 2,
  learningRate: 0.035,
  lambda: 220,
  regAlpha: 3.0,
  minChildWeight: 180,
  gamma: 1.4,
  colsampleByTree: 0.7,
  subsample: 0.72,
  monotoneConstraints: SIGN_ALPHA,
  featureMask: MASK_ALPHA,
  bins: 20,
  earlyStoppingRounds: 10,
  minTrees: 16,
};

const VOL_HYPERPARAMS = {
  objective: 'regression' as const,
  featureKeys: [...VOL_FEATURE_KEYS],
  trees: 55,
  depth: 3,
  learningRate: 0.055,
  lambda: 45,
  regAlpha: 1.0,
  minChildWeight: 60,
  gamma: 0.25,
  colsampleByTree: 0.75,
  subsample: 0.75,
  bins: 20,
  earlyStoppingRounds: 10,
  minTrees: 20,
};

const HIVOL_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...VOL_FEATURE_KEYS],
  trees: 50,
  depth: 3,
  learningRate: 0.05,
  lambda: 45,
  regAlpha: 1.5,
  minChildWeight: 60,
  gamma: 0.5,
  colsampleByTree: 0.75,
  subsample: 0.75,
  bins: 20,
  earlyStoppingRounds: 10,
  minTrees: 18,
};

interface StackedHeadFit {
  ensemble: SerializedGBDTEnsemble;
  predictStackedRaw: (x: number[]) => number;
  predictCalProb: (x: number[]) => number;
}

function fitStackedLogisticHead(
  trainX: number[][],
  trainY: number[],
  calX: number[][],
  calY: number[],
  gbdtParams: typeof DIR5_HYPERPARAMS,
  linearOpts: {
    regLambda: number;
    signConstraints: number[];
    featureMask: number[];
    sampleWeights: number[];
  },
  anchorLogit: number,
  seed: number,
  defaultGbdtWeight: number,
  minCalSlope = 0.35
): StackedHeadFit {
  const gbdt = trainHistogramXGBoost(trainX, trainY, {
    ...gbdtParams,
    evalX: calX,
    evalY: calY,
    seed,
  });

  const linearModel = trainRegularizedLogisticModel(trainX, trainY, {
    featureKeys: [...gbdtParams.featureKeys],
    regLambda: linearOpts.regLambda,
    regAlpha: 1.0,
    clipZ: 3.5,
    maxIter: 180,
    signConstraints: linearOpts.signConstraints,
    featureMask: linearOpts.featureMask,
    sampleWeights: linearOpts.sampleWeights,
  });

  const calGbdtScores = calX.map((x) => predictEnsembleScore(gbdt, x));
  const calLinScores = calX.map((x) => predictLinearModelScore(linearModel, x));

  // Regularize meta-blend gently toward balanced GBDT + Linear so both nonlinear & linear factors contribute
  const rawBlend = fitMetaBlendWeights(calGbdtScores, calLinScores, calY, 0.05);
  const gbdtWeight = Math.round((0.5 * rawBlend.gbdtWeight + 0.5 * defaultGbdtWeight) * 10000) / 10000;
  const linearWeight = Math.round((1 - gbdtWeight) * 10000) / 10000;
  const metaBlend = { gbdtWeight, linearWeight };

  const calStackedScores = calGbdtScores.map(
    (gs, i) => metaBlend.gbdtWeight * gs + metaBlend.linearWeight * calLinScores[i]
  );

  // Mean-centered temperature scaling eliminates fold-to-fold intercept drift (Simpson's paradox)
  const calibration = fitMeanCenteredCalibration(calStackedScores, calY, anchorLogit, {
    minSlope: minCalSlope,
    maxSlope: 1.35,
    step: 0.025,
  });

  gbdt.linearModel = linearModel;
  gbdt.metaBlend = metaBlend;
  gbdt.calibration = calibration;

  const predictStackedRaw = (x: number[]) =>
    metaBlend.gbdtWeight * predictEnsembleScore(gbdt, x) +
    metaBlend.linearWeight * predictLinearModelScore(linearModel, x);
  const predictCalProb = (x: number[]) =>
    sigmoid(applyProbabilityCalibration(predictStackedRaw(x), calibration));

  return { ensemble: gbdt, predictStackedRaw, predictCalProb };
}

async function main() {
  console.log(
    `Fetching 5-year daily OHLCV history for macro benchmarks + ${TECH_UNIVERSE.length} curated tech equities...`
  );
  const [vixBars, qqqBars, smhBars] = await Promise.all([
    fetch5yOHLCV('^VIX'),
    fetch5yOHLCV('QQQ'),
    fetch5yOHLCV('SMH'),
  ]);
  const vixMap = buildMacroLookup(vixBars);
  const qqqMap = buildMacroLookup(qqqBars);
  const smhMap = buildMacroLookup(smhBars);

  const fetchedSeries = await mapWithConcurrency(TECH_UNIVERSE, 8, async (def) => {
    try {
      const bars = await fetch5yOHLCV(def.symbol);
      return { def, bars };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`Skipping ${def.symbol}: ${msg}`);
      return { def, bars: [] as OHLCVBar[] };
    }
  });

  const tickerSeries = fetchedSeries.filter((s) => s.bars.length >= 250);
  if (tickerSeries.length < 40) {
    throw new Error(`Too few valid ticker histories loaded (${tickerSeries.length})`);
  }

  console.log(
    `Loaded ${tickerSeries.length}/${TECH_UNIVERSE.length} tickers (min bars: ${Math.min(...tickerSeries.map((s) => s.bars.length))}, max bars: ${Math.max(...tickerSeries.map((s) => s.bars.length))}). Computing 38 institutional direction + 13 vol features...`
  );

  // Pass 1: Extract per-ticker features & collect by trading day
  const byDay = new Map<number, RawPanelRow[]>();

  for (const { def, bars } of tickerSeries) {
    const closes = bars.map((b) => b.c);
    const isChip = def.category === 'CHIPS_HARDWARE';

    for (let i = 200; i < bars.length - 21; i++) {
      const b = bars[i];
      const vix = vixMap.get(b.t);
      const qqq = qqqMap.get(b.t);
      const smh = smhMap.get(b.t);
      if (!vix || !qqq || !smh) continue;

      const extracted = extractQuantFeatureVector(
        bars,
        {
          vixLevel: vix.c,
          vixSma20: vix.s20,
          vixChange5dPct: vix.r5,
          qqqChange5dPct: qqq.r5,
          smhChange5dPct: smh.r5,
          qqqChange1dPct: qqq.r1,
          smhChange1dPct: smh.r1,
          qqqChange21dPct: qqq.r21,
          smhChange21dPct: smh.r21,
          qqqTrend20vs50: qqq.trend20vs50,
          qqqBars,
        },
        isChip,
        undefined,
        i
      );

      const fwd5 = ((closes[i + 5] / b.c) - 1) * 100;
      const fwd21 = ((closes[i + 21] / b.c) - 1) * 100;
      const fwdVol21 = realizedAnnVolSlice(closes, i + 21, 21);
      const old = legacyHeuristicSignal(
        closes.slice(i - 14, i + 1),
        extracted.indicators.return1dPct,
        qqq.r1
      );
      const fwd21Close = closes[i + 21];

      const row: RawPanelRow = {
        day: b.t,
        symbol: def.symbol,
        xDir: extracted.directionVector,
        xVol: extracted.volVector,
        yDir5: fwd5 > 0 ? 1 : 0,
        yDir21: fwd21 > 0 ? 1 : 0,
        fwd5,
        fwd21,
        yLogVol21: Math.log(Math.max(5, fwdVol21)),
        yHiVol21: fwdVol21 > 45 ? 1 : 0,
        price: b.c,
        fwd21Close,
        oldSig: old.signal,
        oldInCh: fwd21Close >= old.low && fwd21Close <= old.high ? 1 : 0,
        mom5: extracted.indicators.return5dPct,
        mom21: extracted.indicators.return21dPct,
        mom63: extracted.indicators.return63dPct,
        vol20: extracted.indicators.realizedVol20d,
        rvol20: extracted.indicators.rvol20,
        aboveSma20: extracted.indicators.distSma20Pct >= 0 ? 1 : 0,
      };

      const bucket = byDay.get(b.t) ?? [];
      bucket.push(row);
      byDay.set(b.t, bucket);
    }
  }

  // Pass 2: Populate true historical daily breadth + exact cross-sectional peer ranks (0..1)
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const allRows: TrainingRow[] = [];

  for (const d of days) {
    const list = byDay.get(d)!;
    if (list.length < 25) continue;

    const breadth = list.reduce((acc, r) => acc + r.aboveSma20, 0) / list.length;
    const mom5Ranks = computeCrossSectionalPercentiles(list.map((r) => r.mom5));
    const mom21Ranks = computeCrossSectionalPercentiles(list.map((r) => r.mom21));
    const mom63Ranks = computeCrossSectionalPercentiles(list.map((r) => r.mom63));
    const volRanks = computeCrossSectionalPercentiles(list.map((r) => r.vol20));
    const rvolRanks = computeCrossSectionalPercentiles(list.map((r) => r.rvol20));

    const sortedFwd5 = list.map((r) => r.fwd5).sort((a, b) => a - b);
    const medianFwd5 = sortedFwd5[Math.floor(sortedFwd5.length / 2)];

    for (let idx = 0; idx < list.length; idx++) {
      const r = list[idx];
      r.xDir[31] = breadth;
      r.xDir[33] = mom5Ranks[idx];
      r.xDir[34] = mom21Ranks[idx];
      r.xDir[35] = mom63Ranks[idx];
      r.xDir[36] = volRanks[idx];
      r.xDir[37] = rvolRanks[idx];

      allRows.push({
        ...r,
        yAlpha5: r.fwd5 > medianFwd5 ? 1 : 0,
      });
    }
  }

  console.log(
    `Constructed ${allRows.length} aligned panel samples across ${days.length} trading days (${DIRECTION_FEATURE_KEYS.length} dir features, ${VOL_FEATURE_KEYS.length} vol features).`
  );

  // Build compact cross-sectional reference quantiles from the trailing 252 trading days
  const recentCutoffDay = days[Math.max(0, days.length - 252)];
  const recentRows = allRows.filter((r) => r.day >= recentCutoffDay);
  const crossSectionalReference: CrossSectionalQuantileReference = {
    mom5: buildQuantileReference(recentRows.map((r) => r.mom5), 19),
    mom21: buildQuantileReference(recentRows.map((r) => r.mom21), 19),
    mom63: buildQuantileReference(recentRows.map((r) => r.mom63), 19),
    vol20: buildQuantileReference(recentRows.map((r) => r.vol20), 19),
    rvol20: buildQuantileReference(recentRows.map((r) => r.rvol20), 19),
  };

  // 4-fold expanding-window chronological purged walk-forward validation
  // 25-trading-day embargo between EVERY Train / Calib / Test boundary eliminates 21d label overlap!
  const folds = [0.48, 0.61, 0.74, 0.87];
  const EMBARGO_DAYS = 25;
  const LINEAR_RECENCY_HALFLIFE = 200;

  let oosTot = 0;
  let oosDir5Ok = 0;
  let oosDir21Ok = 0;
  let oosOldOk = 0;
  let oosAlphaOk = 0;
  let oosVolRegOk = 0;
  let oosVolSqErr = 0;
  let oosVolSqTot = 0;
  let oosNewChCov = 0;
  let oosOldChCov = 0;

  const oosDir5RawProbs: number[] = [];
  const oosDir5CalProbs: number[] = [];
  const oosDir5BaseProbs: number[] = [];
  const oosDir5Labels: number[] = [];

  const oosDir21CalProbs: number[] = [];
  const oosDir21BaseProbs: number[] = [];
  const oosDir21Labels: number[] = [];

  const oosAlphaCalProbs: number[] = [];
  const oosAlphaLabels: number[] = [];

  // Pooled strictly-OOS scores for final production blends, calibrators & asymmetric tails
  const pooledDir5Gbdt: number[] = [];
  const pooledDir5Lin: number[] = [];
  const pooledDir5Y: number[] = [];
  const pooledDir21Gbdt: number[] = [];
  const pooledDir21Lin: number[] = [];
  const pooledDir21Y: number[] = [];
  const pooledAlphaGbdt: number[] = [];
  const pooledAlphaLin: number[] = [];
  const pooledAlphaY: number[] = [];
  const pooledHiVolRaw: number[] = [];
  const pooledHiVolY: number[] = [];
  const pooledOosStdResiduals: number[] = [];

  interface OosDayPrediction {
    symbol: string;
    pDir5: number;
    pDir21: number;
    pAlpha5: number;
    score5d: number;
    score21d: number;
    fwd5: number;
    fwd21: number;
    yDir5: number;
    yDir21: number;
  }
  const oosByDay = new Map<number, OosDayPrediction[]>();

  let optimalDir5TreesSum = 0;
  let optimalDir21TreesSum = 0;
  let optimalAlphaTreesSum = 0;
  let foldCountUsed = 0;

  for (let f = 0; f < folds.length; f++) {
    const trEndIdx = Math.floor(days.length * folds[f]);
    const calSplitIdx = Math.floor(trEndIdx * 0.74);
    const innerTrainEndIdx = Math.max(60, calSplitIdx - EMBARGO_DAYS);
    const calStartIdx = calSplitIdx;
    const teStartIdx = trEndIdx + EMBARGO_DAYS;
    const teEndIdx =
      f + 1 < folds.length ? Math.floor(days.length * folds[f + 1]) : days.length - 1;

    const innerTrain = allRows.filter((r) => r.day <= days[innerTrainEndIdx]);
    const innerCal = allRows.filter(
      (r) => r.day >= days[calStartIdx] && r.day <= days[trEndIdx]
    );
    const test = allRows.filter(
      (r) => r.day >= days[teStartIdx] && r.day <= days[teEndIdx]
    );

    if (innerTrain.length < 500 || innerCal.length < 250 || test.length < 250) continue;
    foldCountUsed++;

    const priorAll = allRows.filter((r) => r.day <= days[trEndIdx]);
    const trainMeanY5 = priorAll.reduce((a, r) => a + r.yDir5, 0) / priorAll.length;
    const trainMeanY21 = priorAll.reduce((a, r) => a + r.yDir21, 0) / priorAll.length;
    const trainMeanLogVol = priorAll.reduce((a, r) => a + r.yLogVol21, 0) / priorAll.length;

    const maxTrainDay = days[innerTrainEndIdx];
    const swLinear = innerTrain.map((r) =>
      Math.exp(-(maxTrainDay - r.day) / LINEAR_RECENCY_HALFLIFE)
    );

    const trXDir = innerTrain.map((r) => r.xDir);
    const calXDir = innerCal.map((r) => r.xDir);
    const trXVol = innerTrain.map((r) => r.xVol);
    const calXVol = innerCal.map((r) => r.xVol);

    // Equilibrium equity risk premium anchors prevent lagged bear/bull cycle chasing across folds
    const dir5Fit = fitStackedLogisticHead(
      trXDir,
      innerTrain.map((r) => r.yDir5),
      calXDir,
      innerCal.map((r) => r.yDir5),
      DIR5_HYPERPARAMS,
      {
        regLambda: 500,
        signConstraints: SIGN_5D,
        featureMask: MASK_5D,
        sampleWeights: swLinear,
      },
      logit(0.525),
      42 + f,
      0.55,
      0.35
    );

    const dir21Fit = fitStackedLogisticHead(
      trXDir,
      innerTrain.map((r) => r.yDir21),
      calXDir,
      innerCal.map((r) => r.yDir21),
      DIR21_HYPERPARAMS,
      {
        regLambda: 500,
        signConstraints: SIGN_21D,
        featureMask: MASK_21D,
        sampleWeights: swLinear,
      },
      logit(0.545),
      142 + f,
      0.60,
      0.35
    );

    const alphaFit = fitStackedLogisticHead(
      trXDir,
      innerTrain.map((r) => r.yAlpha5),
      calXDir,
      innerCal.map((r) => r.yAlpha5),
      ALPHA_HYPERPARAMS,
      {
        regLambda: 350,
        signConstraints: SIGN_ALPHA,
        featureMask: MASK_ALPHA,
        sampleWeights: swLinear,
      },
      0,
      242 + f,
      0.45,
      0.35
    );

    const volM = trainHistogramXGBoost(
      trXVol,
      innerTrain.map((r) => r.yLogVol21),
      {
        ...VOL_HYPERPARAMS,
        evalX: calXVol,
        evalY: innerCal.map((r) => r.yLogVol21),
        seed: 342 + f,
      }
    );

    const hiVolM = trainHistogramXGBoost(
      trXVol,
      innerTrain.map((r) => r.yHiVol21),
      {
        ...HIVOL_HYPERPARAMS,
        evalX: calXVol,
        evalY: innerCal.map((r) => r.yHiVol21),
        seed: 442 + f,
      }
    );
    const hiVolCal = fitPlattCalibration(
      calXVol.map((x) => predictEnsembleScore(hiVolM, x)),
      innerCal.map((r) => r.yHiVol21),
      { mode: 'platt', l2: 2.0 }
    );

    optimalDir5TreesSum += dir5Fit.ensemble.trees.length;
    optimalDir21TreesSum += dir21Fit.ensemble.trees.length;
    optimalAlphaTreesSum += alphaFit.ensemble.trees.length;

    // Fit asymmetric Bear/Bull 80% tail quantiles strictly on innerCal residuals
    const calStdResiduals: number[] = [];
    for (const r of innerCal) {
      const predLogVol = predictEnsembleScore(volM, r.xVol);
      const forecastVolAnn = Math.min(130, Math.max(12, Math.exp(predLogVol)));
      const effectiveDailyVol = forecastVolAnn / 100 / Math.sqrt(252);
      const p21 = dir21Fit.predictCalProb(r.xDir);
      const p5 = dir5Fit.predictCalProb(r.xDir);
      const pA = alphaFit.predictCalProb(r.xDir);
      const synthProbPct = (0.55 * p21 + 0.35 * p5 + 0.10 * pA) * 100;
      const monthlySigmaPct = Math.min(22, Math.max(5, forecastVolAnn / Math.sqrt(12)));
      const edge = (synthProbPct - 50) / 50;
      const expectedRet30dPct = Math.max(-18, Math.min(18, edge * monthlySigmaPct * 0.75));
      const drift = r.price * (expectedRet30dPct / 100);
      const denom = Math.max(1e-6, r.price * effectiveDailyVol * Math.sqrt(21));
      calStdResiduals.push((r.fwd21Close - (r.price + drift)) / denom);
    }
    const foldTails = fitAsymmetricTailQuantiles(calStdResiduals);

    let foldDir5Ok = 0;
    let foldDir21Ok = 0;
    let foldAlphaOk = 0;
    const foldCal5Probs: number[] = [];
    const foldCal21Probs: number[] = [];
    const foldLabels5: number[] = [];
    const foldLabels21: number[] = [];

    for (const r of test) {
      const gbdt5 = predictEnsembleScore(dir5Fit.ensemble, r.xDir);
      const lin5 = predictLinearModelScore(dir5Fit.ensemble.linearModel!, r.xDir);
      const gbdt21 = predictEnsembleScore(dir21Fit.ensemble, r.xDir);
      const lin21 = predictLinearModelScore(dir21Fit.ensemble.linearModel!, r.xDir);
      const gbdtA = predictEnsembleScore(alphaFit.ensemble, r.xDir);
      const linA = predictLinearModelScore(alphaFit.ensemble.linearModel!, r.xDir);
      const rawHiVol = predictEnsembleScore(hiVolM, r.xVol);
      const predLogVol = predictEnsembleScore(volM, r.xVol);

      const pDir5Raw = sigmoid(dir5Fit.predictStackedRaw(r.xDir));
      const pDir5Cal = dir5Fit.predictCalProb(r.xDir);
      const pDir21Cal = dir21Fit.predictCalProb(r.xDir);
      const pAlphaCal = alphaFit.predictCalProb(r.xDir);
      const pHiVolCal = sigmoid(applyProbabilityCalibration(rawHiVol, hiVolCal));

      pooledDir5Gbdt.push(gbdt5);
      pooledDir5Lin.push(lin5);
      pooledDir5Y.push(r.yDir5);
      pooledDir21Gbdt.push(gbdt21);
      pooledDir21Lin.push(lin21);
      pooledDir21Y.push(r.yDir21);
      pooledAlphaGbdt.push(gbdtA);
      pooledAlphaLin.push(linA);
      pooledAlphaY.push(r.yAlpha5);
      pooledHiVolRaw.push(rawHiVol);
      pooledHiVolY.push(r.yHiVol21);

      oosDir5RawProbs.push(pDir5Raw);
      oosDir5CalProbs.push(pDir5Cal);
      oosDir5BaseProbs.push(trainMeanY5);
      oosDir5Labels.push(r.yDir5);

      oosDir21CalProbs.push(pDir21Cal);
      oosDir21BaseProbs.push(trainMeanY21);
      oosDir21Labels.push(r.yDir21);

      oosAlphaCalProbs.push(pAlphaCal);
      oosAlphaLabels.push(r.yAlpha5);

      foldCal5Probs.push(pDir5Cal);
      foldCal21Probs.push(pDir21Cal);
      foldLabels5.push(r.yDir5);
      foldLabels21.push(r.yDir21);

      if ((pDir5Cal >= 0.5 ? 1 : 0) === r.yDir5) {
        oosDir5Ok++;
        foldDir5Ok++;
      }
      if ((pDir21Cal >= 0.5 ? 1 : 0) === r.yDir21) {
        oosDir21Ok++;
        foldDir21Ok++;
      }
      if ((r.oldSig >= 0 ? 1 : 0) === r.yDir5) oosOldOk++;
      if ((pAlphaCal >= 0.5 ? 1 : 0) === r.yAlpha5) {
        oosAlphaOk++;
        foldAlphaOk++;
      }
      if ((pHiVolCal >= 0.5 ? 1 : 0) === r.yHiVol21) oosVolRegOk++;

      oosVolSqErr += (predLogVol - r.yLogVol21) ** 2;
      oosVolSqTot += (r.yLogVol21 - trainMeanLogVol) ** 2;

      const forecastVolAnn = Math.min(130, Math.max(12, Math.exp(predLogVol)));
      const effectiveDailyVol = forecastVolAnn / 100 / Math.sqrt(252);
      const monthlySigmaPct = Math.min(22, Math.max(5, forecastVolAnn / Math.sqrt(12)));
      const synthProbPct = (0.55 * pDir21Cal + 0.35 * pDir5Cal + 0.10 * pAlphaCal) * 100;
      const edge = (synthProbPct - 50) / 50;
      const expectedRet30dPct = Math.max(-18, Math.min(18, edge * monthlySigmaPct * 0.75));
      const drift = r.price * (expectedRet30dPct / 100);
      const spreadDown = Math.max(
        r.price * 0.03,
        r.price * (effectiveDailyVol * Math.sqrt(21) * foldTails.downsideZ)
      );
      const spreadUp = Math.max(
        r.price * 0.03,
        r.price * (effectiveDailyVol * Math.sqrt(21) * foldTails.upsideZ)
      );

      const residDenom = Math.max(1e-6, r.price * effectiveDailyVol * Math.sqrt(21));
      pooledOosStdResiduals.push((r.fwd21Close - (r.price + drift)) / residDenom);

      if (
        r.fwd21Close >= r.price + drift - spreadDown &&
        r.fwd21Close <= r.price + drift + spreadUp
      ) {
        oosNewChCov++;
      }
      oosOldChCov += r.oldInCh;
      oosTot++;

      const score5d = 0.65 * logit(pAlphaCal) + 0.20 * logit(pDir5Cal) + 0.15 * logit(pDir21Cal);
      const score21d = 0.40 * logit(pAlphaCal) + 0.60 * logit(pDir21Cal);
      const dayBucket = oosByDay.get(r.day) ?? [];
      dayBucket.push({
        symbol: r.symbol,
        pDir5: pDir5Cal,
        pDir21: pDir21Cal,
        pAlpha5: pAlphaCal,
        score5d,
        score21d,
        fwd5: r.fwd5,
        fwd21: r.fwd21,
        yDir5: r.yDir5,
        yDir21: r.yDir21,
      });
      oosByDay.set(r.day, dayBucket);
    }

    console.log(
      `Fold ${f + 1}/${folds.length} | tr=${innerTrain.length} cal=${innerCal.length} te=${test.length} | 5d=${((foldDir5Ok / test.length) * 100).toFixed(2)}% (AUC=${computeRocAuc(foldCal5Probs, foldLabels5).toFixed(3)}, B=${computeBrierScore(foldCal5Probs, foldLabels5).toFixed(4)}) | 21d=${((foldDir21Ok / test.length) * 100).toFixed(2)}% (AUC=${computeRocAuc(foldCal21Probs, foldLabels21).toFixed(3)}, B=${computeBrierScore(foldCal21Probs, foldLabels21).toFixed(4)}) | alpha=${((foldAlphaOk / test.length) * 100).toFixed(2)}% | tails=[-${foldTails.downsideZ},+${foldTails.upsideZ}]`
    );
  }

  // Institutional OOS Metrics
  const rawBrier5 = computeBrierScore(oosDir5RawProbs, oosDir5Labels);
  const calBrier5 = computeBrierScore(oosDir5CalProbs, oosDir5Labels);
  const baseBrier5 = computeBrierScore(oosDir5BaseProbs, oosDir5Labels);
  const calEce5 = computeECE(oosDir5CalProbs, oosDir5Labels, 10);
  const rocAuc5 = computeRocAuc(oosDir5CalProbs, oosDir5Labels);

  const calBrier21 = computeBrierScore(oosDir21CalProbs, oosDir21Labels);
  const baseBrier21 = computeBrierScore(oosDir21BaseProbs, oosDir21Labels);
  const rocAuc21 = computeRocAuc(oosDir21CalProbs, oosDir21Labels);

  const alphaBrier = computeBrierScore(oosAlphaCalProbs, oosAlphaLabels);
  const alphaRocAuc = computeRocAuc(oosAlphaCalProbs, oosAlphaLabels);

  // High-Conviction OOS Hit Rate & Coverage: strongest 20% directional conviction signals
  // where 21d swing probability & 5d tactical probability align cleanly in the top/bottom tails
  const oosConvItems = oosDir21CalProbs.map((p21, idx) => {
    const p5 = oosDir5CalProbs[idx];
    const aligned = (p21 >= 0.5 && p5 >= 0.5) || (p21 < 0.5 && p5 < 0.5);
    const edge = aligned ? Math.abs(p21 - 0.5) : 0;
    return { p21, edge, y21: oosDir21Labels[idx] };
  });
  const sortedEdges = oosConvItems.map((o) => o.edge).sort((a, b) => a - b);
  const highConvCutoff = Math.max(0.05, percentileSorted(sortedEdges, 0.80));
  let hiConvTot = 0;
  let hiConvOk = 0;
  for (const item of oosConvItems) {
    if (item.edge >= highConvCutoff) {
      hiConvTot++;
      if ((item.p21 >= 0.5 ? 1 : 0) === item.y21) hiConvOk++;
    }
  }
  const highConvictionAccuracyPct =
    hiConvTot > 0 ? Math.round((hiConvOk / hiConvTot) * 10000) / 100 : 50;
  const highConvictionCoveragePct =
    oosTot > 0 ? Math.round((hiConvTot / oosTot) * 1000) / 10 : 0;

  // Cross-Sectional Spearman Rank IC (5d & 21d)
  const oosDaysSorted = [...oosByDay.keys()].sort((a, b) => a - b);
  const dailyIc5: number[] = [];
  const dailyIc21: number[] = [];
  for (const d of oosDaysSorted) {
    const list = oosByDay.get(d)!;
    if (list.length < 25) continue;
    dailyIc5.push(
      computeSpearmanRankCorrelation(
        list.map((r) => r.score5d),
        list.map((r) => r.fwd5)
      )
    );
    dailyIc21.push(
      computeSpearmanRankCorrelation(
        list.map((r) => r.score21d),
        list.map((r) => r.fwd21)
      )
    );
  }
  const meanIc5 =
    dailyIc5.length > 0 ? dailyIc5.reduce((a, b) => a + b, 0) / dailyIc5.length : 0;
  const meanIc21 =
    dailyIc21.length > 0 ? dailyIc21.reduce((a, b) => a + b, 0) / dailyIc21.length : 0;

  // Staggered-tranche (average of all 5 weekday rebalance schedules) dollar-neutral L/S Sharpe net of 5 bps cost
  const trancheSharpes: number[] = [];
  for (let offset = 0; offset < 5; offset++) {
    const weeklyNetRets: number[] = [];
    let prevLongSet = new Set<string>();
    let prevShortSet = new Set<string>();
    for (let i = offset; i < oosDaysSorted.length; i += 5) {
      const list = oosByDay.get(oosDaysSorted[i])!;
      if (list.length < 25) continue;
      const ranked = [...list].sort((a, b) => b.score5d - a.score5d);
      const k = Math.max(5, Math.floor(ranked.length * 0.2));
      const longs = ranked.slice(0, k);
      const shorts = ranked.slice(-k);

      const longRet = longs.reduce((acc, r) => acc + r.fwd5 / 100, 0) / longs.length;
      const shortRet = shorts.reduce((acc, r) => acc + r.fwd5 / 100, 0) / shorts.length;
      const grossLsRet = 0.5 * (longRet - shortRet);

      const curLongSet = new Set(longs.map((r) => r.symbol));
      const curShortSet = new Set(shorts.map((r) => r.symbol));
      let longTurnover = 1;
      let shortTurnover = 1;
      if (prevLongSet.size > 0) {
        let overlapL = 0;
        for (const s of curLongSet) if (prevLongSet.has(s)) overlapL++;
        longTurnover = 1 - overlapL / k;
      }
      if (prevShortSet.size > 0) {
        let overlapS = 0;
        for (const s of curShortSet) if (prevShortSet.has(s)) overlapS++;
        shortTurnover = 1 - overlapS / k;
      }
      prevLongSet = curLongSet;
      prevShortSet = curShortSet;

      const txCost = 0.0005 * (longTurnover + shortTurnover);
      weeklyNetRets.push(grossLsRet - txCost);
    }
    if (weeklyNetRets.length >= 6) {
      const meanW = weeklyNetRets.reduce((a, b) => a + b, 0) / weeklyNetRets.length;
      const varW =
        weeklyNetRets.reduce((a, b) => a + (b - meanW) ** 2, 0) /
        Math.max(1, weeklyNetRets.length - 1);
      trancheSharpes.push((meanW / Math.sqrt(Math.max(1e-10, varW))) * Math.sqrt(52));
    }
  }
  const oosSharpeLongShort =
    trancheSharpes.length > 0
      ? Math.round((trancheSharpes.reduce((a, b) => a + b, 0) / trancheSharpes.length) * 100) / 100
      : 0;

  // Fit production meta-blends, calibrators, and asymmetric tail quantiles on strictly-OOS pooled predictions
  const prodTails = fitAsymmetricTailQuantiles(pooledOosStdResiduals);

  const rawDir5Blend = fitMetaBlendWeights(pooledDir5Gbdt, pooledDir5Lin, pooledDir5Y, 0.05);
  const prodDir5Blend = {
    gbdtWeight: Math.round((0.5 * rawDir5Blend.gbdtWeight + 0.5 * 0.55) * 10000) / 10000,
    linearWeight: Math.round((1 - (0.5 * rawDir5Blend.gbdtWeight + 0.5 * 0.55)) * 10000) / 10000,
  };
  const prodDir5Stacked = pooledDir5Gbdt.map(
    (g, i) => prodDir5Blend.gbdtWeight * g + prodDir5Blend.linearWeight * pooledDir5Lin[i]
  );
  const prodDir5Cal = fitMeanCenteredCalibration(prodDir5Stacked, pooledDir5Y, logit(0.525), {
    minSlope: 0.35,
    maxSlope: 1.35,
  });

  const rawDir21Blend = fitMetaBlendWeights(pooledDir21Gbdt, pooledDir21Lin, pooledDir21Y, 0.05);
  const prodDir21Blend = {
    gbdtWeight: Math.round((0.5 * rawDir21Blend.gbdtWeight + 0.5 * 0.60) * 10000) / 10000,
    linearWeight: Math.round((1 - (0.5 * rawDir21Blend.gbdtWeight + 0.5 * 0.60)) * 10000) / 10000,
  };
  const prodDir21Stacked = pooledDir21Gbdt.map(
    (g, i) => prodDir21Blend.gbdtWeight * g + prodDir21Blend.linearWeight * pooledDir21Lin[i]
  );
  const prodDir21Cal = fitMeanCenteredCalibration(prodDir21Stacked, pooledDir21Y, logit(0.545), {
    minSlope: 0.35,
    maxSlope: 1.35,
  });

  const rawAlphaBlend = fitMetaBlendWeights(pooledAlphaGbdt, pooledAlphaLin, pooledAlphaY, 0.05);
  const prodAlphaBlend = {
    gbdtWeight: Math.round((0.5 * rawAlphaBlend.gbdtWeight + 0.5 * 0.45) * 10000) / 10000,
    linearWeight: Math.round((1 - (0.5 * rawAlphaBlend.gbdtWeight + 0.5 * 0.45)) * 10000) / 10000,
  };
  const prodAlphaStacked = pooledAlphaGbdt.map(
    (g, i) => prodAlphaBlend.gbdtWeight * g + prodAlphaBlend.linearWeight * pooledAlphaLin[i]
  );
  const prodAlphaCal = fitMeanCenteredCalibration(prodAlphaStacked, pooledAlphaY, 0, {
    minSlope: 0.35,
    maxSlope: 1.35,
  });

  const prodHiVolCal = fitPlattCalibration(pooledHiVolRaw, pooledHiVolY, {
    mode: 'platt',
    l2: 2.0,
  });

  const validationMetrics: ModelValidationMetrics = {
    modelVersion: 'xgb-quant-v4.0',
    trainedAt: new Date().toISOString(),
    trainingSamples: allRows.length,
    validationSamples: oosTot,
    horizonDays: 5,
    directionOosAccuracyPct: Math.round((oosDir5Ok / oosTot) * 10000) / 100,
    oldHeuristicOosAccuracyPct: Math.round((oosOldOk / oosTot) * 10000) / 100,
    brierScore: Math.round(calBrier5 * 10000) / 10000,
    baselineBrierScore: Math.round(baseBrier5 * 10000) / 10000,
    rawBrierScore: Math.round(rawBrier5 * 10000) / 10000,
    calibratedBrierScore: Math.round(calBrier5 * 10000) / 10000,
    calibrationEce: Math.round(calEce5 * 10000) / 10000,
    calibrationMethod: prodDir5Cal.method,
    oosRocAuc: Math.round(rocAuc5 * 10000) / 10000,
    direction21dOosAccuracyPct: Math.round((oosDir21Ok / oosTot) * 10000) / 100,
    direction21dBrierScore: Math.round(calBrier21 * 10000) / 10000,
    direction21dBaselineBrierScore: Math.round(baseBrier21 * 10000) / 10000,
    direction21dRocAuc: Math.round(rocAuc21 * 10000) / 10000,
    highConvictionAccuracyPct,
    highConvictionCoveragePct,
    oosInformationCoefficient: Math.round(meanIc5 * 10000) / 10000,
    oosInformationCoefficient21d: Math.round(meanIc21 * 10000) / 10000,
    oosSharpeLongShort,
    alphaOosAccuracyPct: Math.round((oosAlphaOk / oosTot) * 10000) / 100,
    alphaBrierScore: Math.round(alphaBrier * 10000) / 10000,
    alphaOosRocAuc: Math.round(alphaRocAuc * 10000) / 10000,
    volRegimeOosAccuracyPct: Math.round((oosVolRegOk / oosTot) * 10000) / 100,
    volRegressorOosR2: Math.round((1 - oosVolSqErr / oosVolSqTot) * 1000) / 1000,
    channel80CoveragePct: Math.round((oosNewChCov / oosTot) * 1000) / 10,
    oldChannelCoveragePct: Math.round((oosOldChCov / oosTot) * 1000) / 10,
    tailDownsideZ: prodTails.downsideZ,
    tailUpsideZ: prodTails.upsideZ,
    universeTickerCount: tickerSeries.length,
    featureCount: DIRECTION_FEATURE_KEYS.length,
  };

  console.log('\n=== 4-FOLD CHRONOLOGICAL PURGED WALK-FORWARD (25D EMBARGO) OOS RESULTS ===');
  console.log(validationMetrics);
  console.log('Production Meta-Blends, Calibrators & Asymmetric Tail Quantiles:', {
    dir5: { blend: prodDir5Blend, cal: prodDir5Cal },
    dir21: { blend: prodDir21Blend, cal: prodDir21Cal },
    alpha: { blend: prodAlphaBlend, cal: prodAlphaCal },
    volRegime: { cal: prodHiVolCal },
    tailQuantiles: prodTails,
  });

  // Train final production v4 multi-head ensembles on 100% of historical samples
  const avgDir5Trees = Math.max(20, Math.round(optimalDir5TreesSum / Math.max(1, foldCountUsed)));
  const avgDir21Trees = Math.max(22, Math.round(optimalDir21TreesSum / Math.max(1, foldCountUsed)));
  const avgAlphaTrees = Math.max(20, Math.round(optimalAlphaTreesSum / Math.max(1, foldCountUsed)));

  console.log(
    `\nTraining final production xgb-quant-v4.0 ensembles on ${allRows.length} rows (trees: dir5=${avgDir5Trees}, dir21=${avgDir21Trees}, alpha=${avgAlphaTrees})...`
  );

  const allXDir = allRows.map((r) => r.xDir);
  const allXVol = allRows.map((r) => r.xVol);
  const allYDir5 = allRows.map((r) => r.yDir5);
  const allYDir21 = allRows.map((r) => r.yDir21);
  const allYAlpha5 = allRows.map((r) => r.yAlpha5);
  const maxDayAll = days[days.length - 1];
  const swLinearAll = allRows.map((r) =>
    Math.exp(-(maxDayAll - r.day) / LINEAR_RECENCY_HALFLIFE)
  );

  const directionModel = trainHistogramXGBoost(allXDir, allYDir5, {
    ...DIR5_HYPERPARAMS,
    trees: avgDir5Trees,
    earlyStoppingRounds: undefined,
    seed: 2026,
  });
  directionModel.linearModel = trainRegularizedLogisticModel(allXDir, allYDir5, {
    featureKeys: [...DIRECTION_FEATURE_KEYS],
    regLambda: 500,
    regAlpha: 1.0,
    clipZ: 3.5,
    maxIter: 180,
    signConstraints: SIGN_5D,
    featureMask: MASK_5D,
    sampleWeights: swLinearAll,
  });
  directionModel.metaBlend = prodDir5Blend;
  directionModel.calibration = prodDir5Cal;

  const direction21dModel = trainHistogramXGBoost(allXDir, allYDir21, {
    ...DIR21_HYPERPARAMS,
    trees: avgDir21Trees,
    earlyStoppingRounds: undefined,
    seed: 2027,
  });
  direction21dModel.linearModel = trainRegularizedLogisticModel(allXDir, allYDir21, {
    featureKeys: [...DIRECTION_FEATURE_KEYS],
    regLambda: 500,
    regAlpha: 1.0,
    clipZ: 3.5,
    maxIter: 180,
    signConstraints: SIGN_21D,
    featureMask: MASK_21D,
    sampleWeights: swLinearAll,
  });
  direction21dModel.metaBlend = prodDir21Blend;
  direction21dModel.calibration = prodDir21Cal;

  const alphaModel = trainHistogramXGBoost(allXDir, allYAlpha5, {
    ...ALPHA_HYPERPARAMS,
    trees: avgAlphaTrees,
    earlyStoppingRounds: undefined,
    seed: 2028,
  });
  alphaModel.linearModel = trainRegularizedLogisticModel(allXDir, allYAlpha5, {
    featureKeys: [...DIRECTION_FEATURE_KEYS],
    regLambda: 350,
    regAlpha: 1.0,
    clipZ: 3.5,
    maxIter: 180,
    signConstraints: SIGN_ALPHA,
    featureMask: MASK_ALPHA,
    sampleWeights: swLinearAll,
  });
  alphaModel.metaBlend = prodAlphaBlend;
  alphaModel.calibration = prodAlphaCal;

  const volatilityModel = trainHistogramXGBoost(
    allXVol,
    allRows.map((r) => r.yLogVol21),
    {
      ...VOL_HYPERPARAMS,
      trees: 45,
      earlyStoppingRounds: undefined,
      seed: 2029,
    }
  );

  const volRegimeModel = trainHistogramXGBoost(
    allXVol,
    allRows.map((r) => r.yHiVol21),
    {
      ...HIVOL_HYPERPARAMS,
      trees: 40,
      earlyStoppingRounds: undefined,
      seed: 2030,
    }
  );
  volRegimeModel.calibration = prodHiVolCal;

  const artifact: TrainedXGBoostArtifact = {
    modelVersion: validationMetrics.modelVersion,
    trainedAt: validationMetrics.trainedAt,
    tickerCount: tickerSeries.length,
    validationMetrics,
    directionModel,
    direction21dModel,
    alphaModel,
    volatilityModel,
    volRegimeModel,
    crossSectionalReference,
    tailQuantiles: prodTails,
  };

  const outPath = path.join(process.cwd(), 'data', 'xgboost-model.json');
  await fs.writeFile(outPath, JSON.stringify(artifact), 'utf8');
  const stats = await fs.stat(outPath);
  console.log(`Saved trained xgb-quant-v4.0 artifact to ${outPath} (${(stats.size / 1024).toFixed(1)} KB).`);
}

main().catch((err) => {
  console.error('Training failed:', err);
  process.exit(1);
});
