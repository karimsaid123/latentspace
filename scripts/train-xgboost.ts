import fs from 'fs/promises';
import path from 'path';
import { TECH_UNIVERSE } from '../src/lib/tech-universe';
import {
  CHANNEL_80_Z_MULTIPLIER,
  DIRECTION_FEATURE_KEYS,
  VOL_FEATURE_KEYS,
  OHLCVBar,
  ProbabilityCalibrator,
  TrainedXGBoostArtifact,
  applyProbabilityCalibration,
  calculateSMAValue,
  computeBrierScore,
  computeECE,
  extractQuantFeatureVector,
  fitCenteredTemperatureCalibration,
  fitPlattCalibration,
  logit,
  predictEnsembleScore,
  sigmoid,
  trainHistogramXGBoost,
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

function buildMacroLookup(bars: OHLCVBar[]) {
  const closes = bars.map((b) => b.c);
  const map = new Map<number, { c: number; s20: number; r1: number; r5: number }>();
  for (let i = 0; i < bars.length; i++) {
    const c = bars[i].c;
    const s20 = calculateSMAValue(closes, 20, i);
    const r1 = i >= 1 ? ((c / closes[i - 1]) - 1) * 100 : 0;
    const r5 = i >= 5 ? ((c / closes[i - 5]) - 1) * 100 : 0;
    map.set(bars[i].t, { c, s20, r1, r5 });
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

/**
 * Selects a low-variance probability calibrator on a chronological calibration window.
 * For noisy directional/alpha log-odds, base-rate-centered temperature scaling (1-DOF
 * anchored at the long-term prior logit) prevents intercept overfitting to short regime
 * swings while preserving exact affine linearity for zero-drift Saabas attributions.
 */
function selectBestCalibrator(
  rawScores: number[],
  labels: number[],
  anchorLogit: number,
  options?: { allowFreeIntercept?: boolean; l2?: number; minSlope?: number }
): ProbabilityCalibrator {
  const minSlope = options?.minSlope ?? 0.1;
  const centeredTemp = fitCenteredTemperatureCalibration(rawScores, labels, anchorLogit, {
    minSlope,
    maxSlope: 1.4,
    step: 0.025,
  });

  if (!options?.allowFreeIntercept) {
    return centeredTemp;
  }

  const platt = fitPlattCalibration(rawScores, labels, {
    mode: 'platt',
    l2: options?.l2 ?? 3.0,
  });

  const brierCentered = computeBrierScore(
    rawScores.map((s) => sigmoid(applyProbabilityCalibration(s, centeredTemp))),
    labels
  );
  const brierPlatt = computeBrierScore(
    rawScores.map((s) => sigmoid(applyProbabilityCalibration(s, platt))),
    labels
  );

  return brierPlatt + 0.0002 < brierCentered ? platt : centeredTemp;
}

interface TrainingRow {
  day: number;
  xDir: number[];
  xVol: number[];
  yDir5: number;
  fwd5: number;
  yAlpha5: number;
  yLogVol21: number;
  yHiVol21: number;
  price: number;
  fwd21Close: number;
  oldSig: number;
  oldInCh: number;
}

// Economically grounded monotonicity priors:
// - Short-term stretch (zRet5, bbPctB, rsi5, zRet1): mean-reverting (-1)
// - Multi-horizon historical trend & structure (upVolRatio5d, distSma50, distSma200,
//   sma20vs50, ret21d, ret63d, macdHistNorm, pos52w, trendStrength): trend-following (+1)
// - Macro/volatility (vixLevel, vixZScore, atr14Pct, realizedVol20d, rvol20): free (0)
// Order: zRet5, bbPctB, rsi5, distSma20, relSector5d, upVolRatio5d, zRet1, atr14Pct, realizedVol20d, vixLevel, vixZScore, rvol20,
//        distSma50, distSma200, sma20vs50, ret21d, ret63d, macdHistNorm, pos52w, trendStrength
const DIRECTION_MONOTONE = [
  -1, -1, -1, 0, 0, 1, -1, 0, 0, 0, 0, 0,
  1, 1, 1, 1, 1, 1, 1, 1,
];
const ALPHA_MONOTONE = [
  -1, 0, -1, 0, -1, 0, -1, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const DIR_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...DIRECTION_FEATURE_KEYS],
  trees: 36,
  depth: 2,
  learningRate: 0.03,
  lambda: 400,
  minChildWeight: 350,
  gamma: 3.0,
  colsampleByTree: 0.4,
  subsample: 0.8,
  monotoneConstraints: DIRECTION_MONOTONE,
  bins: 20,
};

const ALPHA_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...DIRECTION_FEATURE_KEYS],
  trees: 38,
  depth: 2,
  learningRate: 0.04,
  lambda: 180,
  minChildWeight: 160,
  gamma: 1.8,
  colsampleByTree: 0.65,
  subsample: 0.8,
  monotoneConstraints: ALPHA_MONOTONE,
  bins: 20,
};

const VOL_HYPERPARAMS = {
  objective: 'regression' as const,
  featureKeys: [...VOL_FEATURE_KEYS],
  trees: 45,
  depth: 3,
  learningRate: 0.06,
  lambda: 40,
  minChildWeight: 60,
  gamma: 0.25,
  colsampleByTree: 0.8,
  subsample: 0.8,
  bins: 20,
};

const HIVOL_HYPERPARAMS = {
  objective: 'logistic' as const,
  featureKeys: [...VOL_FEATURE_KEYS],
  trees: 40,
  depth: 3,
  learningRate: 0.05,
  lambda: 45,
  minChildWeight: 60,
  gamma: 0.6,
  colsampleByTree: 0.8,
  subsample: 0.8,
  bins: 20,
};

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
    `Loaded ${tickerSeries.length}/${TECH_UNIVERSE.length} tickers (min bars: ${Math.min(...tickerSeries.map((s) => s.bars.length))}, max bars: ${Math.max(...tickerSeries.map((s) => s.bars.length))}). Extracting 20 direction + 11 vol features...`
  );

  const byDay = new Map<number, Omit<TrainingRow, 'yAlpha5'>[]>();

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
        },
        isChip,
        undefined,
        i
      );

      const fwd5 = ((closes[i + 5] / b.c) - 1) * 100;
      const fwdVol21 = realizedAnnVolSlice(closes, i + 21, 21);
      const old = legacyHeuristicSignal(closes.slice(i - 14, i + 1), extracted.indicators.return1dPct, qqq.r1);
      const fwd21Close = closes[i + 21];

      const row: Omit<TrainingRow, 'yAlpha5'> = {
        day: b.t,
        xDir: extracted.directionVector,
        xVol: extracted.volVector,
        yDir5: fwd5 > 0 ? 1 : 0,
        fwd5,
        yLogVol21: Math.log(Math.max(5, fwdVol21)),
        yHiVol21: fwdVol21 > 45 ? 1 : 0,
        price: b.c,
        fwd21Close,
        oldSig: old.signal,
        oldInCh: fwd21Close >= old.low && fwd21Close <= old.high ? 1 : 0,
      };

      const bucket = byDay.get(b.t) ?? [];
      bucket.push(row);
      byDay.set(b.t, bucket);
    }
  }

  const days = [...byDay.keys()].sort((a, b) => a - b);
  const allRows: TrainingRow[] = [];
  for (const d of days) {
    const list = byDay.get(d)!;
    if (list.length < 25) continue;
    const sortedFwd = list.map((r) => r.fwd5).sort((a, b) => a - b);
    const medianFwd5 = sortedFwd[Math.floor(sortedFwd.length / 2)];
    for (const r of list) {
      allRows.push({
        ...r,
        yAlpha5: r.fwd5 > medianFwd5 ? 1 : 0,
      });
    }
  }

  console.log(`Constructed ${allRows.length} aligned panel samples across ${days.length} trading days.`);

  // 4-fold chronological expanding-window purged walk-forward validation
  // Each fold splits strictly chronologically: InnerTrain | 22d purge | InnerCalib | 22d purge | OOS Test
  const folds = [0.50, 0.62, 0.74, 0.86];
  const EMBARGO_DAYS = 22;

  let oosTot = 0;
  let oosDirOk = 0;
  let oosOldOk = 0;
  let oosAlphaOk = 0;
  let oosVolRegOk = 0;
  let oosVolSqErr = 0;
  let oosVolSqTot = 0;
  let oosNewChCov = 0;
  let oosOldChCov = 0;

  const oosDirRawProbs: number[] = [];
  const oosDirCalProbs: number[] = [];
  const oosDirBaseProbs: number[] = [];
  const oosDirLabels: number[] = [];
  const oosAlphaCalProbs: number[] = [];
  const oosAlphaLabels: number[] = [];

  // Collected strictly-OOS raw scores across all folds for final production calibrator fitting
  const pooledDirRawScores: number[] = [];
  const pooledDirLabels: number[] = [];
  const pooledAlphaRawScores: number[] = [];
  const pooledAlphaLabels: number[] = [];
  const pooledHiVolRawScores: number[] = [];
  const pooledHiVolLabels: number[] = [];

  for (let f = 0; f < folds.length; f++) {
    const trEndIdx = Math.floor(days.length * folds[f]);
    const calSplitIdx = Math.floor(trEndIdx * 0.76);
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

    if (innerTrain.length < 500 || innerCal.length < 200 || test.length < 200) continue;

    const dirM = trainHistogramXGBoost(
      innerTrain.map((r) => r.xDir),
      innerTrain.map((r) => r.yDir5),
      { ...DIR_HYPERPARAMS, seed: 42 + f }
    );
    const alphaM = trainHistogramXGBoost(
      innerTrain.map((r) => r.xDir),
      innerTrain.map((r) => r.yAlpha5),
      { ...ALPHA_HYPERPARAMS, seed: 100 + f }
    );
    const volM = trainHistogramXGBoost(
      innerTrain.map((r) => r.xVol),
      innerTrain.map((r) => r.yLogVol21),
      { ...VOL_HYPERPARAMS, seed: 200 + f }
    );
    const hiVolM = trainHistogramXGBoost(
      innerTrain.map((r) => r.xVol),
      innerTrain.map((r) => r.yHiVol21),
      { ...HIVOL_HYPERPARAMS, seed: 300 + f }
    );

    const priorAll = allRows.filter((r) => r.day <= days[trEndIdx]);
    const trainMeanY = priorAll.reduce((a, r) => a + r.yDir5, 0) / priorAll.length;
    const trainMeanAlpha = priorAll.reduce((a, r) => a + r.yAlpha5, 0) / priorAll.length;
    const trainMeanHiVol = priorAll.reduce((a, r) => a + r.yHiVol21, 0) / priorAll.length;
    const trainMeanLogVol = priorAll.reduce((a, r) => a + r.yLogVol21, 0) / priorAll.length;

    // Fit chronological probability calibrators strictly on innerCal (prior to test!)
    const calDirScores = innerCal.map((r) => predictEnsembleScore(dirM, r.xDir));
    const calDirLabels = innerCal.map((r) => r.yDir5);
    const dirCal = selectBestCalibrator(calDirScores, calDirLabels, logit(trainMeanY), {
      allowFreeIntercept: false,
      minSlope: 0.05,
    });

    const calAlphaScores = innerCal.map((r) => predictEnsembleScore(alphaM, r.xDir));
    const calAlphaLabels = innerCal.map((r) => r.yAlpha5);
    const alphaCal = selectBestCalibrator(calAlphaScores, calAlphaLabels, logit(trainMeanAlpha), {
      allowFreeIntercept: false,
      minSlope: 0.1,
    });

    const calHiVolScores = innerCal.map((r) => predictEnsembleScore(hiVolM, r.xVol));
    const calHiVolLabels = innerCal.map((r) => r.yHiVol21);
    const hiVolCal = selectBestCalibrator(calHiVolScores, calHiVolLabels, logit(trainMeanHiVol), {
      allowFreeIntercept: true,
      l2: 2.0,
      minSlope: 0.35,
    });

    let foldDirOk = 0;
    const foldCalProbs: number[] = [];
    const foldLabels: number[] = [];

    for (const r of test) {
      const rawDir = predictEnsembleScore(dirM, r.xDir);
      const rawAlpha = predictEnsembleScore(alphaM, r.xDir);
      const rawHiVol = predictEnsembleScore(hiVolM, r.xVol);
      const predLogVol = predictEnsembleScore(volM, r.xVol);

      const pDirRaw = sigmoid(rawDir);
      const pDirCal = sigmoid(applyProbabilityCalibration(rawDir, dirCal));
      const pAlphaCal = sigmoid(applyProbabilityCalibration(rawAlpha, alphaCal));
      const pHiVolCal = sigmoid(applyProbabilityCalibration(rawHiVol, hiVolCal));

      pooledDirRawScores.push(rawDir);
      pooledDirLabels.push(r.yDir5);
      pooledAlphaRawScores.push(rawAlpha);
      pooledAlphaLabels.push(r.yAlpha5);
      pooledHiVolRawScores.push(rawHiVol);
      pooledHiVolLabels.push(r.yHiVol21);

      oosDirRawProbs.push(pDirRaw);
      oosDirCalProbs.push(pDirCal);
      oosDirBaseProbs.push(trainMeanY);
      oosDirLabels.push(r.yDir5);
      oosAlphaCalProbs.push(pAlphaCal);
      oosAlphaLabels.push(r.yAlpha5);

      foldCalProbs.push(pDirCal);
      foldLabels.push(r.yDir5);

      if ((pDirCal >= 0.5 ? 1 : 0) === r.yDir5) {
        oosDirOk++;
        foldDirOk++;
      }
      if ((r.oldSig >= 0 ? 1 : 0) === r.yDir5) oosOldOk++;
      if ((pAlphaCal >= 0.5 ? 1 : 0) === r.yAlpha5) oosAlphaOk++;
      if ((pHiVolCal >= 0.5 ? 1 : 0) === r.yHiVol21) oosVolRegOk++;

      oosVolSqErr += (predLogVol - r.yLogVol21) ** 2;
      oosVolSqTot += (r.yLogVol21 - trainMeanLogVol) ** 2;

      // Evaluate 30-day 80% channel using EXACT production calculate30dChannel geometry
      const forecastVolAnn = Math.min(130, Math.max(12, Math.exp(predLogVol)));
      const effectiveDailyVol = forecastVolAnn / 100 / Math.sqrt(252);
      const monthlySigmaPct = Math.min(22, Math.max(5, forecastVolAnn / Math.sqrt(12)));
      const edge = (pDirCal * 100 - 50) / 50;
      const expectedRet30dPct = Math.max(-18, Math.min(18, edge * monthlySigmaPct * 0.75));
      const drift = r.price * (expectedRet30dPct / 100);
      const spread = Math.max(
        r.price * 0.03,
        r.price * (effectiveDailyVol * Math.sqrt(21) * CHANNEL_80_Z_MULTIPLIER)
      );

      if (r.fwd21Close >= r.price + drift - spread && r.fwd21Close <= r.price + drift + spread) {
        oosNewChCov++;
      }
      oosOldChCov += r.oldInCh;
      oosTot++;
    }

    const foldBrier = computeBrierScore(foldCalProbs, foldLabels);
    console.log(
      `Fold ${f + 1}/${folds.length} | train=${innerTrain.length} cal=${innerCal.length} test=${test.length} | OOS Dir=${((foldDirOk / test.length) * 100).toFixed(2)}% | Brier=${foldBrier.toFixed(4)} | cal=${dirCal.method}(a=${dirCal.slope},b=${dirCal.intercept})`
    );
  }

  const rawBrier = computeBrierScore(oosDirRawProbs, oosDirLabels);
  const calBrier = computeBrierScore(oosDirCalProbs, oosDirLabels);
  const baseBrier = computeBrierScore(oosDirBaseProbs, oosDirLabels);
  const calEce = computeECE(oosDirCalProbs, oosDirLabels, 10);
  const alphaBrier = computeBrierScore(oosAlphaCalProbs, oosAlphaLabels);

  // Fit production calibrators from strictly out-of-sample pooled fold predictions
  const fullMeanDir = allRows.reduce((a, r) => a + r.yDir5, 0) / allRows.length;
  const fullMeanAlpha = allRows.reduce((a, r) => a + r.yAlpha5, 0) / allRows.length;
  const fullMeanHiVol = allRows.reduce((a, r) => a + r.yHiVol21, 0) / allRows.length;
  const prodDirCalibration = selectBestCalibrator(
    pooledDirRawScores,
    pooledDirLabels,
    logit(fullMeanDir),
    { allowFreeIntercept: false, minSlope: 0.25 }
  );
  const prodAlphaCalibration = selectBestCalibrator(
    pooledAlphaRawScores,
    pooledAlphaLabels,
    logit(fullMeanAlpha),
    { allowFreeIntercept: false, minSlope: 0.25 }
  );
  const prodHiVolCalibration = selectBestCalibrator(
    pooledHiVolRawScores,
    pooledHiVolLabels,
    logit(fullMeanHiVol),
    { allowFreeIntercept: true, l2: 2.0, minSlope: 0.35 }
  );

  const validationMetrics: ModelValidationMetrics = {
    modelVersion: 'xgb-hist-v3.0',
    trainedAt: new Date().toISOString(),
    trainingSamples: allRows.length,
    validationSamples: oosTot,
    horizonDays: 5,
    directionOosAccuracyPct: Math.round((oosDirOk / oosTot) * 10000) / 100,
    oldHeuristicOosAccuracyPct: Math.round((oosOldOk / oosTot) * 10000) / 100,
    brierScore: Math.round(calBrier * 10000) / 10000,
    baselineBrierScore: Math.round(baseBrier * 10000) / 10000,
    rawBrierScore: Math.round(rawBrier * 10000) / 10000,
    calibratedBrierScore: Math.round(calBrier * 10000) / 10000,
    calibrationEce: Math.round(calEce * 10000) / 10000,
    calibrationMethod: prodDirCalibration.method,
    alphaOosAccuracyPct: Math.round((oosAlphaOk / oosTot) * 10000) / 100,
    alphaBrierScore: Math.round(alphaBrier * 10000) / 10000,
    volRegimeOosAccuracyPct: Math.round((oosVolRegOk / oosTot) * 10000) / 100,
    volRegressorOosR2: Math.round((1 - oosVolSqErr / oosVolSqTot) * 1000) / 1000,
    channel80CoveragePct: Math.round((oosNewChCov / oosTot) * 1000) / 10,
    oldChannelCoveragePct: Math.round((oosOldChCov / oosTot) * 1000) / 10,
    universeTickerCount: tickerSeries.length,
  };

  console.log('\n=== 4-FOLD CHRONOLOGICAL PURGED WALK-FORWARD + CALIBRATED OOS RESULTS ===');
  console.log(validationMetrics);
  console.log('Production calibrators (fitted on strictly OOS walk-forward predictions):', {
    direction: prodDirCalibration,
    alpha: prodAlphaCalibration,
    volRegime: prodHiVolCalibration,
  });

  // Train final production ensembles on 100% of historical samples and attach OOS calibrators
  console.log('\nTraining final production v3 multi-head ensembles on full corpus...');
  const directionModel = trainHistogramXGBoost(
    allRows.map((r) => r.xDir),
    allRows.map((r) => r.yDir5),
    { ...DIR_HYPERPARAMS, seed: 2026 }
  );
  directionModel.calibration = prodDirCalibration;

  const alphaModel = trainHistogramXGBoost(
    allRows.map((r) => r.xDir),
    allRows.map((r) => r.yAlpha5),
    { ...ALPHA_HYPERPARAMS, seed: 2027 }
  );
  alphaModel.calibration = prodAlphaCalibration;

  const volatilityModel = trainHistogramXGBoost(
    allRows.map((r) => r.xVol),
    allRows.map((r) => r.yLogVol21),
    { ...VOL_HYPERPARAMS, seed: 2028 }
  );

  const volRegimeModel = trainHistogramXGBoost(
    allRows.map((r) => r.xVol),
    allRows.map((r) => r.yHiVol21),
    { ...HIVOL_HYPERPARAMS, seed: 2029 }
  );
  volRegimeModel.calibration = prodHiVolCalibration;

  const artifact: TrainedXGBoostArtifact = {
    modelVersion: validationMetrics.modelVersion,
    trainedAt: validationMetrics.trainedAt,
    tickerCount: tickerSeries.length,
    validationMetrics,
    directionModel,
    alphaModel,
    volatilityModel,
    volRegimeModel,
  };

  const outPath = path.join(process.cwd(), 'data', 'xgboost-model.json');
  await fs.writeFile(outPath, JSON.stringify(artifact), 'utf8');
  const stats = await fs.stat(outPath);
  console.log(`Saved trained v3 artifact to ${outPath} (${(stats.size / 1024).toFixed(1)} KB).`);
}

main().catch((err) => {
  console.error('Training failed:', err);
  process.exit(1);
});
