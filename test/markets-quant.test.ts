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
  computeRocAuc,
  computeSpearmanRankCorrelation,
  evaluateGBDTWithAttribution,
  evaluateLinearModelWithAttribution,
  extractQuantFeatureVector,
  fitCenteredTemperatureCalibration,
  fitMeanCenteredCalibration,
  fitMetaBlendWeights,
  fitPlattCalibration,
  predictEnsembleProbability,
  sigmoid,
  trainHistogramXGBoost,
  trainRegularizedLogisticModel,
} from '../src/lib/xgboost-gbdt';
import {
  TRAINED_MODEL_ARTIFACT,
  calculate30dChannel,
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
    const o = p * (1 - dailyDrift * 0.3);
    const h = Math.max(o, p) * 1.011;
    const l = Math.min(o, p) * 0.989;
    bars.push({
      t: 20000 + i,
      o,
      h,
      l,
      c: p,
      v,
    });
  }
  return bars;
}

describe('Institutional Quant Engine v4 (xgb-quant-v4.0) & 64-Ticker Tech Universe', () => {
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

  it('extracts v4 38-feature microstructure, idiosyncratic beta-alpha, and cross-sectional ranks cleanly', () => {
    assert.equal(DIRECTION_FEATURE_KEYS.length, 38);
    assert.equal(VOL_FEATURE_KEYS.length, 13);

    const qqqBars = buildSyntheticBars(260, 450, 0.0005, 40_000_000);
    const upBars = buildSyntheticBars(260, 100, 0.0025, 10_000_000, 25_000_000);
    const dnBars = buildSyntheticBars(260, 300, -0.0025, 10_000_000, 10_000_000);

    const macro = {
      vixLevel: 18,
      vixSma20: 19,
      vixChange5dPct: -4,
      qqqChange5dPct: 1.5,
      smhChange5dPct: 2.2,
      qqqChange21dPct: 2.0,
      smhChange21dPct: 4.5,
      qqqTrend20vs50: 1.8,
      marketBreadthPct: 68,
      qqqBars,
    };

    const upFeat = extractQuantFeatureVector(
      upBars,
      macro,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      TRAINED_MODEL_ARTIFACT.crossSectionalReference
    );
    const dnFeat = extractQuantFeatureVector(
      dnBars,
      macro,
      true,
      undefined,
      undefined,
      undefined,
      { csMom5Rank: 0.12, csMom21Rank: 0.15, csMom63Rank: 0.10, csVolRank: 0.72, csRvolRank: 0.55 }
    );

    assert.equal(upFeat.directionVector.length, 38);
    assert.equal(upFeat.volVector.length, 13);
    assert.ok(upFeat.directionVector.every((v) => Number.isFinite(v)), 'All 38 direction features must be finite');
    assert.ok(upFeat.volVector.every((v) => Number.isFinite(v)), 'All 13 vol features must be finite');

    // Microstructure & price-action checks
    assert.ok(upFeat.indicators.ibs >= 0 && upFeat.indicators.ibs <= 1);
    assert.ok(upFeat.indicators.ibs3d >= 0 && upFeat.indicators.ibs3d <= 1);
    assert.ok(upFeat.indicators.cmf20 >= -1 && upFeat.indicators.cmf20 <= 1);
    assert.ok(upFeat.indicators.volCompression >= 0.2 && upFeat.indicators.volCompression <= 3.0);
    assert.ok(upFeat.indicators.downsideVolRatio >= 0.2 && upFeat.indicators.downsideVolRatio <= 1.8);
    assert.ok(dnFeat.indicators.drawdown63dPct < -5, 'Downtrend should have significant 63d drawdown');
    assert.ok(upFeat.indicators.betaAdjAlpha21dPct > dnFeat.indicators.betaAdjAlpha21dPct);
    assert.equal(upFeat.indicators.smhVsQqq21dPct, 2.5);
    assert.equal(upFeat.indicators.sectorBreadth20d, 0.68);

    // Reference quantile lookup produces high rank for strong uptrend, explicit stats override cleanly
    assert.ok(upFeat.indicators.csMom63Rank > 0.65);
    assert.equal(dnFeat.indicators.csMom63Rank, 0.1);

    // Current bar volume is 2.5x prior 20d baseline (excluding safeIdx avoids self-bias)
    assert.ok(Math.abs(upFeat.indicators.rvol20 - 2.5) < 0.05, `Expected rvol20 ~2.5, got ${upFeat.indicators.rvol20}`);
  });

  it('validates xgb-quant-v4.0 artifact compactness, multi-horizon OOS metrics, and zero-drift Saabas + Linear attribution', () => {
    const modelPath = path.join(process.cwd(), 'data', 'xgboost-model.json');
    const stat = fs.statSync(modelPath);
    assert.ok(stat.size < 240 * 1024, `v4 model artifact should be < 240KB for edge cold starts, got ${stat.size} bytes`);

    assert.equal(TRAINED_MODEL_ARTIFACT.modelVersion, 'xgb-quant-v4.0');
    assert.ok(TRAINED_MODEL_ARTIFACT.tickerCount >= 60);
    assert.equal(TRAINED_MODEL_ARTIFACT.directionModel.featureKeys.length, 38);
    assert.ok(TRAINED_MODEL_ARTIFACT.direction21dModel, 'direction21dModel must exist in v4 artifact');
    assert.equal(TRAINED_MODEL_ARTIFACT.direction21dModel!.featureKeys.length, 38);
    assert.ok(TRAINED_MODEL_ARTIFACT.crossSectionalReference, 'crossSectionalReference must be persisted');
    assert.ok(TRAINED_MODEL_ARTIFACT.tailQuantiles, 'asymmetric tailQuantiles must be persisted');
    assert.ok(TRAINED_MODEL_ARTIFACT.tailQuantiles!.downsideZ >= 1.0);
    assert.ok(TRAINED_MODEL_ARTIFACT.tailQuantiles!.upsideZ >= 1.0);

    // Check meta-stacker & calibration persisted on all 3 directional/alpha heads
    for (const [name, head] of [
      ['directionModel', TRAINED_MODEL_ARTIFACT.directionModel],
      ['direction21dModel', TRAINED_MODEL_ARTIFACT.direction21dModel!],
      ['alphaModel', TRAINED_MODEL_ARTIFACT.alphaModel],
    ] as const) {
      assert.ok(head.linearModel, `${name} must include L2 linearModel`);
      assert.ok(head.metaBlend, `${name} must include metaBlend config`);
      assert.ok(head.calibration, `${name} must include probability calibration`);
      assert.ok(Math.abs(head.metaBlend!.gbdtWeight + head.metaBlend!.linearWeight - 1) < 1e-3);
    }

    // Verify institutional OOS validation metrics are genuinely strong
    const vm = TRAINED_MODEL_ARTIFACT.validationMetrics;
    assert.ok(vm.directionOosAccuracyPct > 51, `Expected 5d OOS acc > 51%, got ${vm.directionOosAccuracyPct}`);
    assert.ok((vm.direction21dOosAccuracyPct ?? 0) > 51, `Expected 21d OOS acc > 51%, got ${vm.direction21dOosAccuracyPct}`);
    assert.ok(vm.brierScore <= vm.baselineBrierScore, `5d Brier (${vm.brierScore}) must beat baseline (${vm.baselineBrierScore})`);
    assert.ok((vm.direction21dBrierScore ?? 1) < (vm.direction21dBaselineBrierScore ?? 0), '21d Brier must beat baseline');
    assert.ok((vm.oosRocAuc ?? 0) > 0.505, `Expected 5d ROC-AUC > 0.505, got ${vm.oosRocAuc}`);
    assert.ok((vm.direction21dRocAuc ?? 0) > 0.52, `Expected 21d ROC-AUC > 0.52, got ${vm.direction21dRocAuc}`);
    assert.ok((vm.oosInformationCoefficient ?? 0) > 0.01, `Expected positive 5d Rank IC, got ${vm.oosInformationCoefficient}`);
    assert.ok(vm.channel80CoveragePct >= 75 && vm.channel80CoveragePct <= 85, `80% channel coverage out of range: ${vm.channel80CoveragePct}`);

    // Verify EXACT zero-drift Saabas + Linear Meta-Stacker attribution on all 3 stacked heads
    const bars = buildSyntheticBars(260, 140, 0.0015);
    const extracted = extractQuantFeatureVector(
      bars,
      { vixLevel: 21, vixSma20: 19, vixChange5dPct: 8, qqqChange5dPct: 0.8, smhChange5dPct: 1.2 },
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      TRAINED_MODEL_ARTIFACT.crossSectionalReference
    );

    for (const head of [
      TRAINED_MODEL_ARTIFACT.directionModel,
      TRAINED_MODEL_ARTIFACT.direction21dModel!,
      TRAINED_MODEL_ARTIFACT.alphaModel,
    ]) {
      const evalRes = evaluateGBDTWithAttribution(head, extracted.directionVector, 6);
      const rawReconstructed = evalRes.baseScore + evalRes.attributions.reduce((a, b) => a + b, 0);
      const calReconstructed =
        evalRes.calibratedBaseScore + evalRes.calibratedAttributions.reduce((a, b) => a + b, 0);

      assert.ok(Math.abs(rawReconstructed - evalRes.rawScore) < 1e-6, 'Pure GBDT Saabas identity must be zero-drift');
      assert.ok(Math.abs(calReconstructed - evalRes.calibratedScore) < 1e-6, 'Meta-stacked calibrated attribution identity must be zero-drift');

      const probDirect = predictEnsembleProbability(head, extracted.directionVector);
      assert.ok(Math.abs(probDirect - evalRes.calibratedProbability) < 1e-9);
    }
  });

  it('trains L1/L2 GBDT with early stopping, sign-constrained linear model, meta-blend & calibration offline', () => {
    const X: number[][] = [];
    const y: number[] = [];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 600; i++) {
      const f0 = (rand() - 0.5) * 4;
      const f1 = (rand() - 0.5) * 4;
      const f2 = (rand() - 0.5) * 4;
      const logitTrue = 1.5 * f0 - 1.2 * f1;
      X.push([f0, f1, f2]);
      y.push(rand() < sigmoid(logitTrue) ? 1 : 0);
    }

    const trX = X.slice(0, 420);
    const trY = y.slice(0, 420);
    const calX = X.slice(420);
    const calY = y.slice(420);

    const gbdt = trainHistogramXGBoost(trX, trY, {
      objective: 'logistic',
      featureKeys: ['f0', 'f1', 'f2'],
      trees: 35,
      depth: 2,
      learningRate: 0.08,
      lambda: 10,
      regAlpha: 1.5,
      minChildWeight: 10,
      gamma: 0.1,
      colsampleByTree: 0.8,
      subsample: 0.75,
      evalX: calX,
      evalY: calY,
      earlyStoppingRounds: 8,
      minTrees: 6,
      seed: 99,
    });
    assert.ok(gbdt.trees.length >= 6 && gbdt.trees.length <= 35);

    const lin = trainRegularizedLogisticModel(trX, trY, {
      featureKeys: ['f0', 'f1', 'f2'],
      regLambda: 15,
      signConstraints: [1, -1, 0],
      featureMask: [1, 1, 0],
    });
    assert.ok(lin.weights[0] > 0, 'Sign constraint +1 must keep w0 >= 0');
    assert.ok(lin.weights[1] < 0, 'Sign constraint -1 must keep w1 <= 0');
    assert.equal(lin.weights[2], 0, 'Masked feature must have exact 0 weight');

    const linEval = evaluateLinearModelWithAttribution(lin, calX[0]);
    const linRecon = linEval.intercept + linEval.attributions.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(linRecon - linEval.score) < 1e-9);

    const gScores = calX.map((row) => evaluateGBDTWithAttribution(gbdt, row, 2).rawScore);
    const lScores = calX.map((row) => evaluateLinearModelWithAttribution(lin, row).score);
    const blend = fitMetaBlendWeights(gScores, lScores, calY);
    assert.ok(blend.gbdtWeight >= 0.2 && blend.gbdtWeight <= 1.0);

    const stacked = gScores.map((gs, i) => blend.gbdtWeight * gs + blend.linearWeight * lScores[i]);
    const auc = computeRocAuc(stacked, calY);
    assert.ok(auc > 0.75, `Expected synthetic ROC-AUC > 0.75, got ${auc}`);

    // Spearman Rank IC sanity check
    assert.ok(Math.abs(computeSpearmanRankCorrelation([1, 2, 3, 4, 5], [10, 20, 30, 40, 50]) - 1) < 1e-9);
    assert.ok(Math.abs(computeSpearmanRankCorrelation([1, 2, 3, 4, 5], [50, 40, 30, 20, 10]) + 1) < 1e-9);

    // Calibration tests on overconfident synthetic logits
    const rawLogits: number[] = [];
    const labels: number[] = [];
    for (let i = 0; i < 400; i++) {
      const s = ((i % 40) - 20) * 0.2;
      const trueP = sigmoid(0.25 * s + 0.1);
      const lbl = ((i * 2654435761) >>> 0) / 4294967296 < trueP ? 1 : 0;
      rawLogits.push(s);
      labels.push(lbl);
    }
    const rawBrier = computeBrierScore(rawLogits.map(sigmoid), labels);
    const rawEce = computeECE(rawLogits.map(sigmoid), labels, 10);
    const platt = fitPlattCalibration(rawLogits, labels, { mode: 'platt', l2: 1.0 });
    const centered = fitCenteredTemperatureCalibration(rawLogits, labels, 0.1);
    const meanCentered = fitMeanCenteredCalibration(rawLogits, labels, 0.1);

    for (const cal of [platt, centered, meanCentered]) {
      const probs = rawLogits.map((s) => sigmoid(applyProbabilityCalibration(s, cal)));
      assert.ok(computeBrierScore(probs, labels) < rawBrier);
      assert.ok(computeECE(probs, labels, 10) < rawEce);
    }
  });

  it('generates asymmetric 30d channel and Trading212 forecast cone matching day-30 bounds exactly', () => {
    const tails = { downsideZ: 1.48, upsideZ: 1.24 };
    const ch = calculate30dChannel(200, 0.02, 0.2, 36, 4.2, tails);
    const cone = generateForecastConePoints(200, 1.5, 4.2, 36, '2026-11-25', tails);

    assert.equal(cone.length, 7);
    assert.deepEqual(cone.map((c) => c.dayOffset), [0, 5, 10, 15, 20, 25, 30]);
    assert.equal(cone[0].date, '2026-11-25');
    assert.equal(cone[0].base, 200);
    assert.equal(cone[0].low, 200);
    assert.equal(cone[0].high, 200);
    assert.equal(cone[1].base, 203);
    assert.equal(cone[6].date, '2026-12-25');
    assert.equal(cone[6].base, ch.base);
    assert.equal(cone[6].low, ch.low);
    assert.equal(cone[6].high, ch.high);

    // Downside distance must exceed upside distance when downsideZ > upsideZ
    const downSpan = ch.base - ch.low;
    const upSpan = ch.high - ch.base;
    assert.ok(downSpan > upSpan, `Expected asymmetric downside span (${downSpan}) > upside span (${upSpan})`);

    for (let i = 1; i < cone.length; i++) {
      assert.ok(cone[i].low < cone[i].base && cone[i].base < cone[i].high);
      assert.ok(cone[i].high - cone[i].low > cone[i - 1].high - cone[i - 1].low);
    }
  });

  it('runs universal v4 multi-horizon synthesis, conviction tiering, zero-drift tree & newsFusion for arbitrary tickers', () => {
    const activeProbe = calculateArticleSentiment('', 'NVIDIA faces SEC accounting probe');
    const mitigatedProbe = calculateArticleSentiment('', 'NVIDIA avoids major accounting probe');
    assert.ok(activeProbe.score < -0.4);
    assert.ok(mitigatedProbe.score > 0);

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
        macro: { vixLevel: 24.5, vixSma20: 19.2, vixChange5dPct: 18, qqqChange5dPct: 1.0, smhChange5dPct: 1.4 },
        startDate: '2026-11-25',
      }
    );

    // v4 multi-horizon & microstructure fields populated
    assert.equal(typeof arbPred.upProbability5dPct, 'number');
    assert.equal(typeof arbPred.upProbability21dPct, 'number');
    assert.ok(
      arbPred.convictionTier === 'HIGH' ||
        arbPred.convictionTier === 'MODERATE' ||
        arbPred.convictionTier === 'LOW'
    );
    assert.ok(
      typeof arbPred.signalAgreementScore === 'number' &&
        arbPred.signalAgreementScore >= 0 &&
        arbPred.signalAgreementScore <= 100
    );
    assert.equal(typeof arbPred.ibs, 'number');
    assert.equal(typeof arbPred.cmf20, 'number');
    assert.equal(typeof arbPred.volCompression, 'number');
    assert.equal(typeof arbPred.betaAdjAlpha21d, 'number');
    assert.equal(typeof arbPred.downsideVolRatio, 'number');
    assert.equal(typeof arbPred.drawdown63d, 'number');

    // Forecast cone aligns exactly with asymmetric 30d channel
    assert.ok(arbPred.forecastCone && arbPred.forecastCone.length === 7);
    assert.equal(arbPred.forecastCone[6].base, arbPred.expected30dChannel!.base);
    assert.equal(arbPred.forecastCone[6].low, arbPred.expected30dChannel!.low);
    assert.equal(arbPred.forecastCone[6].high, arbPred.expected30dChannel!.high);

    // Zero-drift 5-step Glass-Box sum matches finalProbabilityPct
    const tree = arbPred.decisionTree!;
    const stepImpactSum = tree.steps.reduce((acc, s) => acc + s.impactPctPts, 0);
    assert.ok(
      Math.abs(tree.baseProbabilityPct + stepImpactSum - tree.finalProbabilityPct) <= 0.35,
      `Step impacts must sum to final probability: ${tree.baseProbabilityPct} + ${stepImpactSum} vs ${tree.finalProbabilityPct}`
    );

    // Mixed opposing articles must NOT blow up individual article impacts
    const newsStep = tree.steps.find((s) => s.id === 'NEWS_CATALYSTS')!;
    for (const art of newsStep.evidenceArticles || []) {
      assert.ok(Math.abs(art.modelImpactPctPts ?? 0) <= 5.5);
    }

    // Structured NewsFusionInput hook shifts NEWS_CATALYSTS cleanly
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
    assert.ok(fusionStep.impactPctPts > 4);
    assert.ok(fusionStep.measuredSummary.includes('Earnings & Guidance'));
    assert.equal(fusionStep.evidenceArticles?.[0].modelImpactPctPts, 3.2);

    // Fallback (!hasFullHistory) clears trainedTrees
    const fallbackPred = runXGBoostQuantModel('NVDA', 'NVIDIA Corporation', 2.4, []);
    assert.deepEqual(fallbackPred.decisionTree!.trainedTrees, []);
  });
});
