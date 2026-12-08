import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  TECH_UNIVERSE,
  CURATED_TICKER_SET,
  CURATED_FALLBACK_SNAPSHOTS,
  getTickerDefinition,
  getFallbackSnapshot,
  buildDynamicTickerMapping,
  inferCategoryFromSector,
} from '../src/lib/tech-universe';
import {
  DIRECTION_FEATURE_KEYS,
  VOL_FEATURE_KEYS,
  OHLCVBar,
  applyProbabilityCalibration,
  computeBrierScore,
  computeECE,
  evaluateGBDTWithAttribution,
  extractQuantFeatureVector,
  fitCenteredTemperatureCalibration,
  fitPlattCalibration,
  predictEnsembleProbability,
  sigmoid,
} from '../src/lib/xgboost-gbdt';
import {
  TRAINED_MODEL_ARTIFACT,
  calculateArticleSentiment,
  correlateArticlesForTicker,
  generateForecastConePoints,
  runXGBoostQuantModel,
} from '../src/lib/xgboost-engine';
import type { CuratedTickerSymbol, MarketCategory } from '../src/types/market';

function buildSyntheticBars(
  length: number,
  startPrice: number,
  dailyDrift: number,
  baseVolume = 20_000_000,
  lastDayVolume?: number
): OHLCVBar[] {
  const bars: OHLCVBar[] = [];
  let p = startPrice;
  for (let i = 0; i < length; i++) {
    const wave = Math.sin(i * 0.35) * 0.008;
    p = Math.max(1, p * (1 + dailyDrift + wave));
    const v = i === length - 1 && lastDayVolume !== undefined ? lastDayVolume : baseVolume;
    bars.push({
      t: 20000 + i,
      o: p * 0.996,
      h: p * 1.012,
      l: p * 0.988,
      c: p,
      v,
    });
  }
  return bars;
}

describe('Investing-First Tech Universe & XGBoost v3 Quant Suite', () => {
  it('validates the expanded 64-ticker tech universe and fallback snapshot coverage', () => {
    assert.ok(TECH_UNIVERSE.length >= 60 && TECH_UNIVERSE.length <= 64, `Expected 60-64 curated tickers, got ${TECH_UNIVERSE.length}`);
    assert.equal(TECH_UNIVERSE.length, 64);
    assert.equal(CURATED_TICKER_SET.size, 64);

    const validCategories = new Set<MarketCategory>([
      'CHIPS_HARDWARE',
      'HYPERSCALERS',
      'AUTONOMOUS_ROBOTICS',
      'CONSUMER_PLATFORMS',
      'AI_ENTERPRISE',
      'CLOUD_CYBER',
    ]);

    const seenCategories = new Set<MarketCategory>();
    for (const def of TECH_UNIVERSE) {
      assert.ok(validCategories.has(def.category), `Invalid category for ${def.symbol}`);
      seenCategories.add(def.category);
      assert.ok(def.companyName.length >= 3);
      assert.ok(def.keywords.length >= 3);
      assert.ok(def.strictPatterns.length >= 2);

      const snap = CURATED_FALLBACK_SNAPSHOTS[def.symbol as CuratedTickerSymbol];
      assert.ok(snap, `Missing fallback snapshot for ${def.symbol}`);
      assert.ok(snap.price > 0);
      assert.ok(snap.high52w > snap.low52w);
      assert.ok(snap.sparkline.length >= 8);
      assert.ok(snap.marketCap.startsWith('$'));
      assert.ok(getFallbackSnapshot(def.symbol));
    }
    assert.equal(seenCategories.size, 6, 'All 6 MarketCategory sectors must be populated');

    // Verify key newly curated tickers are resolved case-insensitively
    for (const sym of ['SMCI', 'ANET', 'SAP', 'RKLB', 'IONQ', 'APP', 'ON', 'MELI', 'BABA', 'HOOD']) {
      const def = getTickerDefinition(sym.toLowerCase());
      assert.ok(def, `Expected ${sym} in curated universe`);
      assert.equal(def.symbol, sym);
    }
    assert.equal(getTickerDefinition('$nvda')?.symbol, 'NVDA');
  });

  it('supports arbitrary on-demand tickers with strict disambiguation for short/ambiguous symbols', () => {
    const dynAI = buildDynamicTickerMapping('AI', 'C3.ai, Inc.', 'Enterprise Software');
    assert.equal(dynAI.symbol, 'AI');
    assert.equal(dynAI.category, 'AI_ENTERPRISE');

    const dynBio = buildDynamicTickerMapping('CRCL', 'Circle Internet Group', 'Fintech Payments');
    assert.equal(dynBio.symbol, 'CRCL');
    assert.equal(dynBio.category, 'CONSUMER_PLATFORMS');

    // "AI" must NOT match generic articles about artificial intelligence without $AI or C3.ai
    const noisyArticles = [
      {
        id: 'n1',
        title: 'AI models reach new heights across semiconductor supply chains',
        contentSnippet: 'Generative AI adoption accelerates on enterprise cloud platforms.',
        sourceName: 'TechWire',
        publishedAt: new Date().toISOString(),
        canonicalUrl: 'https://example.com/generic-ai',
      },
      {
        id: 'n2',
        title: 'C3.ai ($AI) beats quarterly revenue estimates on federal contracts',
        contentSnippet: 'Enterprise AI bookings grew sharply.',
        sourceName: 'Reuters',
        publishedAt: new Date().toISOString(),
        canonicalUrl: 'https://example.com/c3ai',
      },
    ];
    const aiMatches = correlateArticlesForTicker(noisyArticles, dynAI);
    assert.equal(aiMatches.length, 1);
    assert.equal(aiMatches[0].articleId, 'n2');

    // Ambiguous curated tickers ON, APP, PATH, TEAM must ignore normal English words
    const trapArticles = [
      {
        id: 't1',
        title: 'Team builds a new mobile app on the fastest path to production',
        contentSnippet: 'Developers work on a clear path for the app with their team.',
        sourceName: 'TechCrunch',
        publishedAt: new Date().toISOString(),
        canonicalUrl: 'https://example.com/trap',
      },
    ];
    for (const sym of ['ON', 'APP', 'PATH', 'TEAM']) {
      const def = getTickerDefinition(sym)!;
      const matches = correlateArticlesForTicker(trapArticles, def);
      assert.equal(matches.length, 0, `${sym} should have 0 false positives`);
    }

    assert.equal(inferCategoryFromSector('Semiconductors'), 'CHIPS_HARDWARE');
    assert.equal(inferCategoryFromSector('Cybersecurity'), 'CLOUD_CYBER');
    assert.equal(inferCategoryFromSector('Aerospace & Autonomous'), 'AUTONOMOUS_ROBOTICS');
  });

  it('extracts v3 multi-horizon trend features and avoids self-bias in rvol20', () => {
    assert.equal(DIRECTION_FEATURE_KEYS.length, 20);
    assert.equal(VOL_FEATURE_KEYS.length, 11);

    const macro = { vixLevel: 18, vixSma20: 19, vixChange5dPct: -4, qqqChange5dPct: 1.5, smhChange5dPct: 2.0 };
    const upBars = buildSyntheticBars(260, 100, 0.0025, 10_000_000, 25_000_000);
    const dnBars = buildSyntheticBars(260, 300, -0.0025, 10_000_000, 10_000_000);

    const upFeat = extractQuantFeatureVector(upBars, macro, true);
    const dnFeat = extractQuantFeatureVector(dnBars, macro, true);

    assert.equal(upFeat.directionVector.length, 20);
    assert.equal(upFeat.volVector.length, 11);

    // Uptrend has positive SMA spreads, high 52W position, positive 63d return & trendStrength
    assert.ok(upFeat.indicators.distSma50Pct > 0);
    assert.ok(upFeat.indicators.distSma200Pct > 0);
    assert.ok(upFeat.indicators.sma20vs50Pct > 0);
    assert.ok(upFeat.indicators.return63dPct > 0);
    assert.ok(upFeat.indicators.pos52w > 0.7 && upFeat.indicators.pos52w <= 1);
    assert.ok(upFeat.indicators.trendStrength > 0.3 && upFeat.indicators.trendStrength <= 1);

    // Downtrend has negative trendStrength & low 52W position
    assert.ok(dnFeat.indicators.distSma50Pct < 0);
    assert.ok(dnFeat.indicators.pos52w >= 0 && dnFeat.indicators.pos52w < 0.3);
    assert.ok(dnFeat.indicators.trendStrength < -0.3 && dnFeat.indicators.trendStrength >= -1);

    // Current bar volume is 2.5x prior 20-day average (10M -> 25M); excluding safeIdx yields exact 2.5x
    assert.ok(Math.abs(upFeat.indicators.rvol20 - 2.5) < 0.05, `Expected rvol20 ~2.5, got ${upFeat.indicators.rvol20}`);
  });

  it('validates v3 model artifact compactness, calibration metrics, and exact zero-drift Saabas attribution', () => {
    const modelPath = path.join(process.cwd(), 'data', 'xgboost-model.json');
    const stat = fs.statSync(modelPath);
    assert.ok(stat.size < 180 * 1024, `Model artifact should be < 180KB for fast edge cold starts, got ${stat.size} bytes`);

    assert.equal(TRAINED_MODEL_ARTIFACT.modelVersion, 'xgb-hist-v3.0');
    assert.ok(TRAINED_MODEL_ARTIFACT.tickerCount >= 60);
    assert.equal(TRAINED_MODEL_ARTIFACT.directionModel.featureKeys.length, 20);
    assert.ok(TRAINED_MODEL_ARTIFACT.directionModel.calibration, 'directionModel must include probability calibration');
    assert.ok(TRAINED_MODEL_ARTIFACT.validationMetrics.brierScore <= TRAINED_MODEL_ARTIFACT.validationMetrics.baselineBrierScore + 0.0005);
    assert.ok(TRAINED_MODEL_ARTIFACT.validationMetrics.channel80CoveragePct >= 75 && TRAINED_MODEL_ARTIFACT.validationMetrics.channel80CoveragePct <= 85);

    const bars = buildSyntheticBars(260, 140, 0.0015);
    const extracted = extractQuantFeatureVector(
      bars,
      { vixLevel: 21, vixSma20: 19, vixChange5dPct: 8, qqqChange5dPct: 0.8, smhChange5dPct: 1.2 },
      false
    );

    const evalRes = evaluateGBDTWithAttribution(TRAINED_MODEL_ARTIFACT.directionModel, extracted.directionVector, 6);
    const rawReconstructed = evalRes.baseScore + evalRes.attributions.reduce((a, b) => a + b, 0);
    const calReconstructed =
      evalRes.calibratedBaseScore + evalRes.calibratedAttributions.reduce((a, b) => a + b, 0);

    assert.ok(Math.abs(rawReconstructed - evalRes.rawScore) < 1e-6, 'Raw Saabas identity must be zero-drift');
    assert.ok(Math.abs(calReconstructed - evalRes.calibratedScore) < 1e-6, 'Calibrated Saabas identity must be zero-drift');

    const probDirect = predictEnsembleProbability(TRAINED_MODEL_ARTIFACT.directionModel, extracted.directionVector);
    assert.ok(Math.abs(probDirect - evalRes.calibratedProbability) < 1e-9);
  });

  it('calibrates overconfident synthetic logits cleanly via Platt and centered temperature scaling', () => {
    const rawScores: number[] = [];
    const labels: number[] = [];
    // Deterministic overconfident synthetic dataset: true logit = 0.25 * rawScore + 0.1
    for (let i = 0; i < 400; i++) {
      const s = ((i % 40) - 20) * 0.2;
      const trueP = sigmoid(0.25 * s + 0.1);
      const y = ((i * 2654435761) >>> 0) / 4294967296 < trueP ? 1 : 0;
      rawScores.push(s);
      labels.push(y);
    }

    const rawProbs = rawScores.map((s) => sigmoid(s));
    const rawBrier = computeBrierScore(rawProbs, labels);
    const rawEce = computeECE(rawProbs, labels, 10);

    const platt = fitPlattCalibration(rawScores, labels, { mode: 'platt', l2: 1.0 });
    const centered = fitCenteredTemperatureCalibration(rawScores, labels, 0.1);

    assert.ok(platt.slope > 0 && platt.slope < 0.8);
    assert.ok(centered.slope > 0 && centered.slope < 0.8);

    const plattProbs = rawScores.map((s) => sigmoid(applyProbabilityCalibration(s, platt)));
    const centeredProbs = rawScores.map((s) => sigmoid(applyProbabilityCalibration(s, centered)));

    assert.ok(computeBrierScore(plattProbs, labels) < rawBrier);
    assert.ok(computeBrierScore(centeredProbs, labels) < rawBrier);
    assert.ok(computeECE(plattProbs, labels, 10) < rawEce);
  });

  it('generates smooth Trading212-style forecast cone points aligned with 30d channel', () => {
    const cone = generateForecastConePoints(200, 1.5, 4.2, 36, '2026-11-25');
    assert.equal(cone.length, 7);
    assert.deepEqual(
      cone.map((c) => c.dayOffset),
      [0, 5, 10, 15, 20, 25, 30]
    );
    assert.equal(cone[0].date, '2026-11-25');
    assert.equal(cone[0].base, 200);
    assert.equal(cone[0].low, 200);
    assert.equal(cone[0].high, 200);
    assert.equal(cone[1].base, 203); // 200 * (1 + 1.5%)
    assert.equal(cone[6].date, '2026-12-25');
    assert.equal(cone[6].base, 208.4); // 200 * (1 + 4.2%)

    for (let i = 1; i < cone.length; i++) {
      assert.ok(cone[i].low < cone[i].base && cone[i].base < cone[i].high);
      const prevWidth = cone[i - 1].high - cone[i - 1].low;
      const curWidth = cone[i].high - cone[i].low;
      assert.ok(curWidth > prevWidth, 'Forecast cone width must expand monotonically with horizon');
    }
  });

  it('runs universal inference for arbitrary tickers, structured newsFusion, and clause-safe sentiment', () => {
    // 1. Clause-window negation & non-overlapping span check
    const activeProbe = calculateArticleSentiment('', 'NVIDIA faces SEC accounting probe');
    const mitigatedProbe = calculateArticleSentiment('', 'NVIDIA avoids major accounting probe');
    assert.ok(activeProbe.score < -0.4);
    assert.ok(mitigatedProbe.score > 0, `Mitigated probe with intervening word should flip positive, got ${mitigatedProbe.score}`);

    // 2. Arbitrary non-curated ticker inference with full bars + structured newsFusion hook
    const bars = buildSyntheticBars(260, 85, 0.0018);
    const lastPrice = bars[bars.length - 1].c;
    const nowIso = new Date().toISOString();
    const mixedArticles = [
      {
        articleId: 'bull-1',
        title: 'Acme Quantum beats estimates and raises guidance',
        sourceName: 'Reuters',
        publishedAt: nowIso,
        sentiment: 0.9,
        correlationWeight: 0.95,
        catalystType: 'Earnings & Guidance',
        summarySnippet: 'Strong beat.',
        url: 'https://example.com/bull',
        stream: 'MARKET_NEWS' as const,
        matchType: 'DIRECT' as const,
      },
      {
        articleId: 'bear-1',
        title: 'Acme Quantum hit with export restrictions',
        sourceName: 'Reuters',
        publishedAt: nowIso,
        sentiment: -0.85,
        correlationWeight: 0.95,
        catalystType: 'Regulatory & Export Dynamics',
        summarySnippet: 'Export curb.',
        url: 'https://example.com/bear',
        stream: 'MARKET_NEWS' as const,
        matchType: 'DIRECT' as const,
      },
    ];

    const arbPred = runXGBoostQuantModel(
      'ACMEQ',
      'Acme Quantum Corp.',
      1.2,
      mixedArticles,
      bars.slice(-15).map((b) => b.c),
      0.5,
      lastPrice,
      {
        ohlcvBars: bars,
        macro: { vixLevel: 17.5, vixSma20: 18.2, vixChange5dPct: -3, qqqChange5dPct: 1.0, smhChange5dPct: 1.4 },
        startDate: '2026-11-25',
      }
    );

    assert.ok(arbPred.forecastCone && arbPred.forecastCone.length === 7);
    assert.equal(arbPred.forecastCone[6].base, arbPred.expected30dChannel!.base);
    assert.equal(arbPred.forecastCone[6].low, arbPred.expected30dChannel!.low);
    assert.equal(arbPred.forecastCone[6].high, arbPred.expected30dChannel!.high);
    assert.equal(typeof arbPred.trendStrength, 'number');
    assert.equal(typeof arbPred.pos52w, 'number');
    assert.equal(typeof arbPred.distSma50, 'number');
    assert.equal(typeof arbPred.distSma200, 'number');
    assert.equal(typeof arbPred.sma20vs50, 'number');
    assert.equal(typeof arbPred.ret63d, 'number');

    // Mixed opposing articles must NOT blow up individual article impacts
    const newsStep = arbPred.decisionTree!.steps.find((s) => s.id === 'NEWS_CATALYSTS')!;
    for (const art of newsStep.evidenceArticles || []) {
      assert.ok(
        Math.abs(art.modelImpactPctPts ?? 0) <= 5.5,
        `Article impact should be bounded, got ${art.modelImpactPctPts}`
      );
    }

    // 3. Structured external NewsFusionInput hook shifts probability cleanly
    const withBullFusion = runXGBoostQuantModel(
      'ANET',
      'Arista Networks Inc.',
      0.8,
      mixedArticles.slice(0, 1),
      bars.slice(-15).map((b) => b.c),
      0.5,
      lastPrice,
      {
        ohlcvBars: bars,
        macro: { vixLevel: 17.5, vixSma20: 18.2, vixChange5dPct: -3, qqqChange5dPct: 1.0, smhChange5dPct: 1.4 },
        newsFusion: {
          weightedSentiment: 0.78,
          calibratedLogOddsDelta: 0.35,
          dominantCatalyst: 'Earnings & Guidance',
          articleImpacts: { 'bull-1': 3.2 },
        },
      }
    );
    const fusionStep = withBullFusion.decisionTree!.steps.find((s) => s.id === 'NEWS_CATALYSTS')!;
    assert.ok(fusionStep.impactPctPts > 4, `Expected strong positive news step impact, got ${fusionStep.impactPctPts}`);
    assert.ok(fusionStep.measuredSummary.includes('Earnings & Guidance'));
    assert.equal(fusionStep.evidenceArticles?.[0].modelImpactPctPts, 3.2);

    // 4. Fallback (!hasFullHistory) clears trainedTrees so no discarded GBDT traces leak
    const fallbackPred = runXGBoostQuantModel('NVDA', 'NVIDIA Corporation', 2.4, []);
    assert.deepEqual(fallbackPred.decisionTree!.trainedTrees, []);
  });
});
