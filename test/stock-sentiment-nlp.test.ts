import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMPACT_PCT_PTS,
  MAX_LOG_ODDS_DELTA,
  analyzeFinancialTechHeadline,
  computeRecencyWeight,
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
  });
});
