import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  composeStockInvestmentThesis,
  composeDecisionStepNarrative,
  TECHNICAL_INDICATOR_GLOSSARY,
  INVESTING_UI_COPY,
  type DecisionStepKey,
  type IndicatorGlossaryKey,
  type StockThesisInput,
} from '../src/lib/investing-copy';

const FORBIDDEN_ADVICE_REGEX =
  /\b(buy now|sell now|strong buy|strong sell|must buy|guaranteed|risk-free|can't lose)\b/i;

function assertCleanProse(text: string): void {
  assert.ok(text.trim().length > 40, 'Expected non-empty prose');
  assert.doesNotMatch(text, /\b(NaN|undefined|null|Infinity)\b/, `Leaked invalid token in: ${text}`);
  assert.doesNotMatch(text, FORBIDDEN_ADVICE_REGEX, `Contains imperative financial advice in: ${text}`);
}

describe('investing-copy: composeStockInvestmentThesis', () => {
  it('composes a sharp, grounded bullish thesis with direct news catalyst', () => {
    const input: StockThesisInput = {
      symbol: 'NVDA',
      companyName: 'NVIDIA',
      currentPrice: 142.5,
      changePercent: 2.35,
      predictedDirection: 'UP',
      upProbabilityPct: 64.2,
      expectedReturn5dPct: 1.8,
      expectedReturn30dPct: 5.4,
      smaAlignment: 'BULLISH',
      rsi14: 61.4,
      pos52wPct: 86,
      vixLevel: 15.2,
      newsSentiment: 0.42,
      topCatalystHeadline: 'Hyperscaler AI chip demand tops quarterly estimates',
      directNewsCount: 4,
      riskLevel: 'MEDIUM',
    };

    const thesis = composeStockInvestmentThesis(input);
    assertCleanProse(thesis);
    assert.match(thesis, /NVIDIA \(NVDA, \$142\.50, \+2\.35% today\)/);
    assert.match(thesis, /64% upside probability/);
    assert.match(thesis, /\+1\.8% over 5 days and \+5\.4% over 30 days/);
    assert.match(thesis, /4 constructive direct catalysts/);
    assert.match(thesis, /Hyperscaler AI chip demand tops quarterly estimates/);
    assert.match(thesis, /VIX 15\.2/);
    assert.match(thesis, /probabilistic/i);
  });

  it('composes a grounded bearish thesis highlighting downside pressure and risk', () => {
    const input: StockThesisInput = {
      symbol: 'INTC',
      companyName: 'Intel',
      currentPrice: 21.8,
      changePercent: -3.12,
      predictedDirection: 'DOWN',
      upProbabilityPct: 36.0,
      expectedReturn5dPct: -1.9,
      expectedReturn30dPct: -6.2,
      smaAlignment: 'DOWNWARD_DRIFT',
      rsi14: 28.5,
      pos52wPct: 14,
      vixLevel: 26.8,
      newsSentiment: -0.55,
      topCatalystHeadline: 'Foundry unit lowers full-year margin guidance',
      directNewsCount: 2,
      riskLevel: 'HIGH',
    };

    const thesis = composeStockInvestmentThesis(input);
    assertCleanProse(thesis);
    assert.match(thesis, /Intel \(INTC, \$21\.80, -3\.12% today\)/);
    assert.match(thesis, /64% downside odds/);
    assert.match(thesis, /-1\.9% over 5 days and -6\.2% over 30 days/);
    assert.match(thesis, /oversold RSI-14 at 29/i);
    assert.match(thesis, /2 cautious direct catalysts/);
    assert.match(thesis, /VIX 26\.8/);
  });

  it('composes a clean neutral/no-news thesis without missing-data artifacts', () => {
    const input: StockThesisInput = {
      symbol: 'ANET',
      companyName: 'Arista Networks',
      currentPrice: 98.4,
      changePercent: 0.12,
      predictedDirection: 'FLAT',
      upProbabilityPct: 50.5,
      expectedReturn5dPct: 0.1,
      expectedReturn30dPct: 0.4,
      smaAlignment: 'MIXED',
      rsi14: 51.0,
      pos52wPct: 54,
      vixLevel: 19.4,
      newsSentiment: 0,
      topCatalystHeadline: null,
      directNewsCount: 0,
      riskLevel: 'LOW',
    };

    const thesis = composeStockInvestmentThesis(input);
    assertCleanProse(thesis);
    assert.match(thesis, /Arista Networks \(ANET, \$98\.40, \+0\.12% today\)/);
    assert.match(thesis, /balanced range at 51% upside odds/);
    assert.match(thesis, /no recent direct headlines matched/i);
    assert.match(thesis, /low volatility risk/i);
  });

  it('handles NaN and out-of-range numeric inputs safely', () => {
    const thesis = composeStockInvestmentThesis({
      symbol: ' rklb ',
      companyName: 'Rocket Lab',
      currentPrice: Number.NaN,
      changePercent: Number.POSITIVE_INFINITY,
      predictedDirection: 'UP',
      upProbabilityPct: Number.NaN,
      expectedReturn5dPct: Number.NaN,
      expectedReturn30dPct: Number.NaN,
      smaAlignment: 'UNKNOWN_STATE',
      rsi14: Number.NaN,
      pos52wPct: 0.72,
      vixLevel: Number.NaN,
      newsSentiment: Number.NaN,
      topCatalystHeadline: '   ',
      directNewsCount: -3,
      riskLevel: 'EXTREME',
    });

    assertCleanProse(thesis);
    assert.match(thesis, /Rocket Lab \(RKLB/);
    assert.match(thesis, /72%/);
  });
});

describe('investing-copy: composeDecisionStepNarrative', () => {
  const allSteps: DecisionStepKey[] = [
    'MARKET_MOOD',
    'PRICE_TREND',
    'STRETCH_CHECK',
    'NEWS_CATALYSTS',
    'SECTOR_RISK',
  ];

  it('generates clean plain-English narratives for all 5 decision tree steps', () => {
    for (const step of allSteps) {
      const narrative = composeDecisionStepNarrative(step, {
        symbol: 'MSFT',
        vixLevel: 16.4,
        qqqChange5dPct: 1.4,
        smhChange5dPct: 2.1,
        smaAlignment: 'BULLISH',
        distSma50Pct: 3.8,
        distSma200Pct: 9.2,
        ret21dPct: 4.1,
        pos52wPct: 82,
        rsi14: 58.2,
        rsi5: 62.0,
        bollingerPctB: 0.68,
        newsSentiment: 0.35,
        directNewsCount: 3,
        ecosystemNewsCount: 2,
        topCatalystHeadline: 'Azure AI revenue accelerates on enterprise adoption',
        dominantCatalyst: 'Cloud & Enterprise Deals',
        volatilityAnnualizedPct: 28,
        rvol20: 1.15,
        atrPct: 1.9,
        riskLevel: 'MEDIUM',
      });

      assert.ok(narrative.title.length > 0);
      assert.ok(narrative.headline.length > 10);
      assert.ok(narrative.question.endsWith('?'));
      assertCleanProse(narrative.chosenBranchExplanation);
      assert.doesNotMatch(narrative.measuredSummary, /\b(NaN|undefined|null)\b/);
    }
  });

  it('handles zero-news and extreme-stretch edge cases cleanly', () => {
    const noNews = composeDecisionStepNarrative('NEWS_CATALYSTS', {
      symbol: 'SAP',
      directNewsCount: 0,
      ecosystemNewsCount: 0,
      newsSentiment: 0,
    });
    assert.match(noNews.chosenBranchLabel, /No fresh catalyst edge/i);
    assertCleanProse(noNews.chosenBranchExplanation);

    const overbought = composeDecisionStepNarrative('STRETCH_CHECK', {
      symbol: 'SMCI',
      rsi14: 78.4,
      bollingerPctB: 1.04,
    });
    assert.match(overbought.chosenBranchLabel, /Overbought/i);
    assertCleanProse(overbought.chosenBranchExplanation);
  });
});

describe('investing-copy: glossary & UI constants', () => {
  const requiredIndicators: IndicatorGlossaryKey[] = [
    'RSI-14',
    'RSI-5',
    'SMA 20/50/200',
    'Bollinger %B',
    'MACD',
    'ATR-14',
    'RVOL-20',
    '52W Position',
    'Forecast Cone (80%)',
    'Brier Score',
    'Saabas Attribution',
  ];

  it('provides concise 1-sentence tooltips for all required technical indicators', () => {
    for (const key of requiredIndicators) {
      const tip = TECHNICAL_INDICATOR_GLOSSARY[key];
      assert.ok(typeof tip === 'string' && tip.length >= 25 && tip.length <= 220, `Invalid tooltip for ${key}`);
      assert.ok(tip.endsWith('.'), `Tooltip for ${key} should end with a period`);
    }
  });

  it('exposes complete Investing-First UI copy, NFA disclaimer, and all 4 tab descriptions', () => {
    assert.ok(INVESTING_UI_COPY.heroTagline.length > 10);
    assert.ok(INVESTING_UI_COPY.searchPlaceholder.includes('NVDA'));
    assert.match(INVESTING_UI_COPY.nfaDisclaimer.badge, /NOT FINANCIAL ADVICE/i);
    assert.match(INVESTING_UI_COPY.nfaDisclaimer.body, /no fiduciary duty/i);
    assert.ok(INVESTING_UI_COPY.screenerEmptyStates.noMatchesTitle.length > 5);

    for (const tab of ['INVESTING', 'NEWS', 'BENCHMARKS', 'CODEX'] as const) {
      assert.ok(INVESTING_UI_COPY.tabs[tab].label.length > 0);
      assert.ok(INVESTING_UI_COPY.tabs[tab].tagline.length > 5);
      assert.ok(INVESTING_UI_COPY.tabs[tab].description.length > 20);
    }
  });
});
