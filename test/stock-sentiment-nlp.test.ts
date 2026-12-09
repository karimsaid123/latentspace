import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMPACT_PCT_PTS,
  MAX_LOG_ODDS_DELTA,
  MAX_REGIME_LOG_ODDS_DELTA,
  analyzeFinancialTechHeadline,
  classifyArticleSignalTier,
  computeRecencyWeight,
  computeRegimeAwareNewsDelta,
  computeStockNewsFusionSignal,
  type NewsArticleInput,
} from '../src/lib/stock-sentiment-nlp';

describe('Institutional Financial & Tech Sentiment NLP Engine', () => {
  it('scores strong bullish Wall Street earnings & AI demand headlines with HIGH magnitude', () => {
    const res = analyzeFinancialTechHeadline(
      'NVIDIA beats estimates and raises guidance on surging AI chip demand and record revenue'
    );
    assert.equal(res.label, 'BULLISH');
    assert.ok(res.sentiment >= 0.7, `expected strong bullish sentiment, got ${res.sentiment}`);
    assert.equal(res.magnitude, 'HIGH');
    assert.equal(res.catalystCategory, 'Earnings & Guidance');
    assert.ok(res.confidence >= 0.75);
    assert.ok(res.drivers.length >= 2);
  });

  it('handles contrast clauses ("beats revenue but cuts full-year guidance" -> net BEARISH)', () => {
    const res = analyzeFinancialTechHeadline(
      'Cloud leader beats revenue estimates but cuts full-year guidance on margin compression'
    );
    assert.equal(res.label, 'BEARISH');
    assert.ok(res.sentiment <= -0.35, `expected net bearish sentiment, got ${res.sentiment}`);
    assert.equal(res.catalystCategory, 'Earnings & Guidance');
  });

  it('handles leading vs medial concessive clauses ("despite") accurately', () => {
    const leadingDespiteBearish = analyzeFinancialTechHeadline(
      'Despite record revenue, chipmaker slashes guidance amid order cuts'
    );
    assert.equal(leadingDespiteBearish.label, 'BEARISH');
    assert.ok(leadingDespiteBearish.sentiment < -0.3);

    const medialDespiteBullish = analyzeFinancialTechHeadline(
      'NVIDIA beats estimates and raises outlook despite export restrictions'
    );
    assert.equal(medialDespiteBullish.label, 'BULLISH');
    assert.ok(medialDespiteBullish.sentiment > 0.35);
  });

  it('flips polarity accurately on hard negations and relief negations', () => {
    const negatedBeat = analyzeFinancialTechHeadline(
      'Software giant fails to beat estimates in Q3'
    );
    assert.equal(negatedBeat.label, 'BEARISH');
    assert.ok(negatedBeat.sentiment <= -0.4, `expected bearish on "fails to beat", got ${negatedBeat.sentiment}`);

    const avoidsBreakup = analyzeFinancialTechHeadline(
      'Alphabet avoids antitrust breakup in landmark federal court ruling'
    );
    assert.notEqual(avoidsBreakup.label, 'BEARISH');
    assert.ok(avoidsBreakup.sentiment >= 0.25, `expected bullish relief, got ${avoidsBreakup.sentiment}`);
    assert.equal(avoidsBreakup.catalystCategory, 'Regulatory, Legal & Tariffs');

    const noSignSlowdown = analyzeFinancialTechHeadline(
      'TSMC sees no sign of demand slowdown as hyperscaler demand stays strong'
    );
    assert.equal(noSignSlowdown.label, 'BULLISH');
    assert.ok(noSignSlowdown.sentiment > 0.5);

    // "not only" must NOT negate the following bullish catalyst
    const notOnly = analyzeFinancialTechHeadline(
      'AMD not only beats estimates, it also raises outlook on design wins'
    );
    assert.equal(notOnly.label, 'BULLISH');
    assert.ok(notOnly.sentiment > 0.6);
  });

  it('classifies analyst ratings, export bans, cyber breaches, M&A, and silicon supply chain accurately', () => {
    const upgrade = analyzeFinancialTechHeadline(
      'Morgan Stanley upgraded to Overweight with price target raised to $180'
    );
    assert.equal(upgrade.label, 'BULLISH');
    assert.equal(upgrade.catalystCategory, 'Analyst Rating & Target');
    assert.equal(upgrade.magnitude, 'HIGH');

    const downgrade = analyzeFinancialTechHeadline(
      'Barclays downgraded to Sell and cuts price target on slowing growth'
    );
    assert.equal(downgrade.label, 'BEARISH');
    assert.equal(downgrade.catalystCategory, 'Analyst Rating & Target');
    assert.equal(downgrade.magnitude, 'HIGH');

    const exportBan = analyzeFinancialTechHeadline(
      'US expands semiconductor export ban and imposes new tariffs on advanced AI chips'
    );
    assert.equal(exportBan.label, 'BEARISH');
    assert.equal(exportBan.catalystCategory, 'Regulatory, Legal & Tariffs');
    assert.equal(exportBan.magnitude, 'HIGH');

    const breach = analyzeFinancialTechHeadline(
      'Enterprise cloud vendor suffers massive outage and data breach affecting Fortune 500 clients'
    );
    assert.equal(breach.label, 'BEARISH');
    assert.equal(breach.catalystCategory, 'Cloud & Enterprise Deals');
    assert.equal(breach.magnitude, 'HIGH');

    const supplyChain = analyzeFinancialTechHeadline(
      'TSMC ramps 2nm wafer packaging and CoWoS capacity after major silicon design win'
    );
    assert.equal(supplyChain.label, 'BULLISH');
    assert.equal(supplyChain.catalystCategory, 'Silicon & Supply Chain');
  });

  it('attenuates hedged and speculative headlines relative to confirmed news', () => {
    const confirmed = analyzeFinancialTechHeadline(
      'Company cuts guidance following SEC investigation'
    );
    const rumored = analyzeFinancialTechHeadline(
      'Company rumored to potentially face SEC investigation and could cut guidance'
    );
    assert.ok(
      Math.abs(rumored.sentiment) < Math.abs(confirmed.sentiment),
      `expected rumored (${rumored.sentiment}) to be attenuated vs confirmed (${confirmed.sentiment})`
    );
    assert.ok(rumored.confidence < confirmed.confidence);
  });

  it('applies 36h half-life recency decay and minimal residual weight past 14 days', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    const fresh = computeRecencyWeight('2026-12-08T12:00:00Z', now);
    const at36h = computeRecencyWeight('2026-12-07T00:00:00Z', now);
    const at72h = computeRecencyWeight('2026-12-05T12:00:00Z', now);
    const at20d = computeRecencyWeight('2026-11-18T12:00:00Z', now);

    assert.ok(Math.abs(fresh - 1.0) < 1e-6);
    assert.ok(Math.abs(at36h - 0.5) < 0.01, `expected ~0.5 at 36h, got ${at36h}`);
    assert.ok(Math.abs(at72h - 0.25) < 0.01, `expected ~0.25 at 72h, got ${at72h}`);
    assert.ok(at20d <= 0.02, `expected <= 0.02 past 14d, got ${at20d}`);
  });

  it('weights DIRECT articles higher than ECOSYSTEM articles and obeys authorityWeight', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    const articles: NewsArticleInput[] = [
      {
        id: 'direct-bull',
        title: 'Company beats estimates and raises guidance on record revenue',
        sourceName: 'Reuters',
        publishedAt: '2026-12-08T10:00:00Z',
        authorityWeight: 1.25,
        matchType: 'DIRECT',
      },
      {
        id: 'eco-bear',
        title: 'Rival suffers export restrictions and margin compression',
        sourceName: 'Small Blog',
        publishedAt: '2026-12-08T10:00:00Z',
        authorityWeight: 0.65,
        matchType: 'ECOSYSTEM',
      },
    ];

    const fusion = computeStockNewsFusionSignal(articles, now);
    assert.equal(fusion.directCount, 1);
    assert.equal(fusion.ecosystemCount, 1);
    assert.equal(fusion.bullishCount, 1);
    assert.equal(fusion.bearishCount, 1);
    assert.ok(
      fusion.weightedSentiment > 0.3,
      `DIRECT high-authority bullish should dominate ECOSYSTEM bearish, got ${fusion.weightedSentiment}`
    );
    assert.ok(fusion.calibratedLogOddsDelta > 0);
    assert.equal(fusion.scoredArticles[0].id, 'direct-bull');
    assert.ok(
      Math.abs(fusion.scoredArticles[0].modelImpactPctPts) >
        Math.abs(fusion.scoredArticles[1].modelImpactPctPts)
    );
  });

  it('keeps calibratedLogOddsDelta within [-0.45, +0.45] and estimatedImpactPctPts within [-8, +8] with additive attribution', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    const extremeBullish: NewsArticleInput[] = Array.from({ length: 15 }, (_, idx) => ({
      id: `bull-${idx}`,
      title: 'Blowout quarter: beats estimates, raises guidance, upgraded to Buy on record revenue and AI chip demand',
      sourceName: 'Bloomberg',
      publishedAt: new Date(now - idx * 3600_000).toISOString(),
      authorityWeight: 1.25,
      matchType: 'DIRECT',
      impactLevel: 'Breakthrough',
    }));

    const bullFusion = computeStockNewsFusionSignal(extremeBullish, now);
    assert.ok(bullFusion.calibratedLogOddsDelta <= MAX_LOG_ODDS_DELTA);
    assert.ok(bullFusion.calibratedLogOddsDelta >= 0.35);
    assert.ok(bullFusion.estimatedImpactPctPts <= MAX_IMPACT_PCT_PTS);
    assert.ok(bullFusion.newsVelocityScore >= 85 && bullFusion.newsVelocityScore <= 100);

    const sumImpact = bullFusion.scoredArticles.reduce((acc, a) => acc + a.modelImpactPctPts, 0);
    assert.ok(
      Math.abs(sumImpact - bullFusion.estimatedImpactPctPts) <= 0.15,
      `additive attribution drift too large: sum=${sumImpact}, total=${bullFusion.estimatedImpactPctPts}`
    );

    const extremeBearish: NewsArticleInput[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `bear-${idx}`,
      title: 'SEC investigation, antitrust lawsuit, misses estimates and cuts guidance amid export ban',
      sourceName: 'Wall Street Journal',
      publishedAt: new Date(now - idx * 3600_000).toISOString(),
      authorityWeight: 1.25,
      matchType: 'DIRECT',
    }));
    const bearFusion = computeStockNewsFusionSignal(extremeBearish, now);
    assert.ok(bearFusion.calibratedLogOddsDelta >= -MAX_LOG_ODDS_DELTA);
    assert.ok(bearFusion.calibratedLogOddsDelta <= -0.35);
    assert.ok(bearFusion.estimatedImpactPctPts >= -MAX_IMPACT_PCT_PTS);
  });

  it('returns clean neutral defaults on empty input', () => {
    const empty = computeStockNewsFusionSignal([]);
    assert.equal(empty.weightedSentiment, 0);
    assert.equal(empty.calibratedLogOddsDelta, 0);
    assert.equal(empty.estimatedImpactPctPts, 0);
    assert.equal(empty.newsVelocityScore, 0);
    assert.equal(empty.scoredArticles.length, 0);
    assert.equal(empty.dominantCatalyst, 'Macro & Sector Flow');
    assert.equal(empty.consensusScore, 0);
    assert.equal(empty.hardCatalystCount, 0);
    assert.equal(empty.noiseFilteredCount, 0);
  });

  it('classifies clickbait, listicles, and retail opinion publishers as OPINION_NOISE and heavily damps their model impact', () => {
    const clickbaitCases: Array<[string, string]> = [
      ['Your $300,000 in VGT Holds Massive Nvidia Exposure — What to Do Now', 'Yahoo Finance'],
      ['Should You Buy NVDA Stock Right Now?', 'MarketWatch'],
      ['3 AI Stocks to Buy and Hold Forever', 'CNBC'],
      ['If You Invested $1,000 in Nvidia 5 Years Ago, Here Is How Much You Would Have', 'Yahoo Finance'],
      ['Why Wall Street Loves This Unstoppable AI Chip Leader', 'Forbes'],
      ['Is It Too Late to Buy Palantir Stock in 2026?', 'Yahoo Finance'],
      ['NVIDIA beats estimates and raises guidance on record revenue', 'The Motley Fool'],
      ['AMD launches next-gen AI chip with strong demand', '24/7 Wall St.'],
      ['Microsoft expands cloud margins in Q3', 'InvestorPlace'],
      ['Broadcom upgraded to Buy on hyperscaler demand', 'Zacks'],
    ];

    for (const [title, source] of clickbaitCases) {
      assert.equal(
        classifyArticleSignalTier(title, source),
        'OPINION_NOISE',
        `Expected OPINION_NOISE for "${title}" (${source})`
      );
    }

    assert.equal(
      classifyArticleSignalTier('NVIDIA beats estimates and raises guidance on record revenue', 'Reuters'),
      'HARD_CATALYST'
    );
    assert.equal(
      classifyArticleSignalTier('Morgan Stanley upgraded to Overweight with price target raised to $180', 'Bloomberg'),
      'ANALYST_OR_SECTOR'
    );

    const now = Date.parse('2026-12-09T12:00:00Z');
    const clickbaitFlood: NewsArticleInput[] = [
      {
        id: 'cb-1',
        title: '3 AI Stocks to Buy and Hold Forever After Blowout Quarter',
        sourceName: 'Motley Fool',
        publishedAt: '2026-12-09T11:00:00Z',
        authorityWeight: 1.0,
        matchType: 'DIRECT',
      },
      {
        id: 'cb-2',
        title: 'Should You Buy NVDA Stock Right Now? Record Revenue Signals Surge',
        sourceName: 'InvestorPlace',
        publishedAt: '2026-12-09T10:30:00Z',
        authorityWeight: 1.0,
        matchType: 'DIRECT',
      },
      {
        id: 'cb-3',
        title: 'Your $300,000 in VGT Holds This Blowout AI Winner',
        sourceName: '24/7 Wall St.',
        publishedAt: '2026-12-09T10:00:00Z',
        authorityWeight: 1.0,
        matchType: 'DIRECT',
      },
    ];

    const hardCatalyst: NewsArticleInput[] = [
      {
        id: 'hc-1',
        title: 'NVIDIA beats estimates and raises guidance on surging AI chip demand and record revenue',
        sourceName: 'Reuters',
        publishedAt: '2026-12-09T11:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
    ];

    const noiseFusion = computeStockNewsFusionSignal(clickbaitFlood, now);
    const hardFusion = computeStockNewsFusionSignal(hardCatalyst, now);

    assert.equal(noiseFusion.noiseFilteredCount, 3);
    assert.equal(noiseFusion.hardCatalystCount, 0);
    assert.equal(noiseFusion.consensusScore, 0);
    assert.equal(noiseFusion.scoredArticles[0].signalTier, 'OPINION_NOISE');
    assert.ok(
      Math.abs(noiseFusion.calibratedLogOddsDelta) < 0.1,
      `Clickbait flood must remain heavily damped (<0.10 log-odds), got ${noiseFusion.calibratedLogOddsDelta}`
    );
    assert.ok(
      hardFusion.calibratedLogOddsDelta > noiseFusion.calibratedLogOddsDelta * 2,
      `Single hard catalyst (${hardFusion.calibratedLogOddsDelta}) should far outweigh 3 clickbait posts (${noiseFusion.calibratedLogOddsDelta})`
    );
  });

  it('boosts consensusScore and confidence when multiple distinct high-authority outlets confirm within 48h vs single-outlet repeats', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');

    const singleOutletRepeated: NewsArticleInput[] = [
      {
        id: 's1',
        title: 'NVIDIA beats estimates and raises Q4 guidance on record revenue',
        sourceName: 'Reuters',
        publishedAt: '2026-12-09T11:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
      {
        id: 's2',
        title: 'NVIDIA posts blowout quarter as AI chip demand accelerates',
        sourceName: 'Reuters Finance',
        publishedAt: '2026-12-09T09:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
      {
        id: 's3',
        title: 'NVIDIA announces share repurchase after earnings beat',
        sourceName: 'Reuters',
        publishedAt: '2026-12-09T07:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
    ];

    const multiOutletConfirmed: NewsArticleInput[] = [
      {
        id: 'm1',
        title: 'NVIDIA beats estimates and raises Q4 guidance on record revenue',
        sourceName: 'Reuters',
        publishedAt: '2026-12-09T11:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
      {
        id: 'm2',
        title: 'NVIDIA posts blowout quarter as AI chip demand accelerates',
        sourceName: 'Bloomberg',
        publishedAt: '2026-12-09T09:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
      {
        id: 'm3',
        title: 'NVIDIA announces share repurchase after earnings beat',
        sourceName: 'CNBC',
        publishedAt: '2026-12-09T07:00:00Z',
        authorityWeight: 1.2,
        matchType: 'DIRECT',
      },
    ];

    const singleFusion = computeStockNewsFusionSignal(singleOutletRepeated, now);
    const multiFusion = computeStockNewsFusionSignal(multiOutletConfirmed, now);

    assert.ok(
      (singleFusion.consensusScore ?? 0) <= 0.2,
      `Single outlet repeated should have low consensusScore, got ${singleFusion.consensusScore}`
    );
    assert.ok(
      (multiFusion.consensusScore ?? 0) >= 0.7,
      `3 distinct Tier-1 outlets confirming within 48h should yield high consensusScore (>=0.7), got ${multiFusion.consensusScore}`
    );
    assert.ok(
      multiFusion.calibratedLogOddsDelta > singleFusion.calibratedLogOddsDelta,
      `Multi-outlet consensus (${multiFusion.calibratedLogOddsDelta}) should boost delta over single-outlet repeat (${singleFusion.calibratedLogOddsDelta})`
    );
  });

  it('applies breakout confirmation (1.15x) and sell-the-news / capitulation damping (0.55x) bounded within [-0.50, +0.50]', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    const bullishFusion = computeStockNewsFusionSignal(
      [
        {
          id: 'b1',
          title: 'NVIDIA beats estimates and raises guidance on hyperscaler demand',
          sourceName: 'Reuters',
          publishedAt: '2026-12-09T10:00:00Z',
          authorityWeight: 1.25,
          matchType: 'DIRECT',
        },
        {
          id: 'b2',
          title: 'NVIDIA reports blowout quarter and record revenue',
          sourceName: 'Bloomberg',
          publishedAt: '2026-12-09T09:00:00Z',
          authorityWeight: 1.25,
          matchType: 'DIRECT',
        },
      ],
      now
    );

    // 1. Breakout confirmation during volatility compression
    const breakout = computeRegimeAwareNewsDelta(bullishFusion, {
      volCompression: 0.72,
      zRet5: 0.4,
      bbPctB: 0.55,
      rsi14: 54,
    });
    assert.equal(breakout.regimeEffect, 'BREAKOUT_CONFIRMATION');
    assert.equal(breakout.multiplier, 1.15);
    assert.ok(breakout.adjustedLogOddsDelta > bullishFusion.calibratedLogOddsDelta);
    assert.ok(breakout.adjustedLogOddsDelta <= MAX_REGIME_LOG_ODDS_DELTA);

    // 2. Sell-the-news damping when stretched
    const sellTheNews = computeRegimeAwareNewsDelta(bullishFusion, {
      volCompression: 0.75, // Even with low vol compression, overbought stretch takes priority!
      zRet5: 2.4,
      bbPctB: 0.98,
      rsi14: 79,
    });
    assert.equal(sellTheNews.regimeEffect, 'SELL_THE_NEWS_DAMPED');
    assert.equal(sellTheNews.multiplier, 0.55);
    assert.ok(sellTheNews.adjustedLogOddsDelta < bullishFusion.calibratedLogOddsDelta * 0.6);

    // 3. Capitulation washout damping for bearish news after extreme flush
    const bearishFusion = computeStockNewsFusionSignal(
      [
        {
          id: 'r1',
          title: 'Chipmaker misses estimates and cuts guidance amid export ban',
          sourceName: 'Reuters',
          publishedAt: '2026-12-09T10:00:00Z',
          authorityWeight: 1.25,
          matchType: 'DIRECT',
        },
        {
          id: 'r2',
          title: 'DOJ probe and margin compression weigh on chipmaker outlook',
          sourceName: 'Wall Street Journal',
          publishedAt: '2026-12-09T09:00:00Z',
          authorityWeight: 1.25,
          matchType: 'DIRECT',
        },
      ],
      now
    );

    const capitulation = computeRegimeAwareNewsDelta(bearishFusion, {
      zRet5: -2.8,
      bbPctB: 0.02,
      rsi14: 22,
    });
    assert.equal(capitulation.regimeEffect, 'CAPITULATION_DAMPED');
    assert.equal(capitulation.multiplier, 0.55);
    assert.ok(
      Math.abs(capitulation.adjustedLogOddsDelta) < Math.abs(bearishFusion.calibratedLogOddsDelta) * 0.6
    );
    assert.ok(capitulation.adjustedLogOddsDelta >= -MAX_REGIME_LOG_ODDS_DELTA);

    // 4. Hard upper bound check at +-0.50 even with saturated fusion + 1.15x breakout boost
    const saturatedBullish = {
      ...bullishFusion,
      calibratedLogOddsDelta: MAX_LOG_ODDS_DELTA,
    };
    const capped = computeRegimeAwareNewsDelta(saturatedBullish, { volCompression: 0.6 });
    assert.equal(capped.adjustedLogOddsDelta, MAX_REGIME_LOG_ODDS_DELTA);
  });
});
