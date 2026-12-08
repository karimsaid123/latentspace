/**
 * Investing-First Editorial Copy, Thesis Composer & Indicator Glossary
 *
 * Zero-dependency, data-grounded copy generators for LatentSpace's tech stock
 * investing terminal. Written in a crisp Bloomberg × editorial voice:
 * authoritative, plain-English, strictly grounded in measured inputs, and
 * framed probabilistically (never imperative financial advice).
 */

export type PredictedDirection = 'UP' | 'DOWN' | 'FLAT';

export type StockRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'EXTREME';

export type SmaAlignment =
  | 'BULLISH'
  | 'BEARISH'
  | 'MIXED'
  | 'UPWARD_EXPANSION'
  | 'DOWNWARD_DRIFT'
  | 'NEUTRAL_FLAT'
  | (string & {});

export interface StockThesisInput {
  symbol: string;
  companyName: string;
  currentPrice: number;
  changePercent: number;
  predictedDirection: PredictedDirection;
  upProbabilityPct: number;
  expectedReturn5dPct: number;
  expectedReturn30dPct: number;
  smaAlignment: SmaAlignment;
  rsi14: number;
  pos52wPct: number;
  vixLevel: number;
  newsSentiment: number;
  topCatalystHeadline?: string | null;
  directNewsCount: number;
  riskLevel: StockRiskLevel;
}

export type DecisionStepKey =
  | 'MARKET_MOOD'
  | 'PRICE_TREND'
  | 'STRETCH_CHECK'
  | 'NEWS_CATALYSTS'
  | 'SECTOR_RISK';

export interface DecisionStepMetrics {
  symbol?: string;
  impactPctPts?: number;
  sentiment?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  // MARKET_MOOD
  vixLevel?: number;
  qqqChange5dPct?: number;
  smhChange5dPct?: number;
  // PRICE_TREND
  smaAlignment?: SmaAlignment;
  distSma50Pct?: number;
  distSma200Pct?: number;
  ret21dPct?: number;
  ret63dPct?: number;
  pos52wPct?: number;
  // STRETCH_CHECK
  rsi14?: number;
  rsi5?: number;
  bollingerPctB?: number;
  // NEWS_CATALYSTS
  newsSentiment?: number;
  directNewsCount?: number;
  ecosystemNewsCount?: number;
  topCatalystHeadline?: string | null;
  dominantCatalyst?: string | null;
  // SECTOR_RISK
  volatilityAnnualizedPct?: number;
  rvol20?: number;
  atrPct?: number;
  riskLevel?: StockRiskLevel;
}

export interface DecisionStepNarrative {
  title: string;
  headline: string;
  question: string;
  measuredSummary: string;
  chosenBranchLabel: string;
  chosenBranchExplanation: string;
}

export type IndicatorGlossaryKey =
  | 'RSI-14'
  | 'RSI-5'
  | 'SMA 20/50/200'
  | 'Bollinger %B'
  | 'MACD'
  | 'ATR-14'
  | 'RVOL-20'
  | '52W Position'
  | 'Forecast Cone (80%)'
  | 'Brier Score'
  | 'Saabas Attribution';

function safeNum(value: number | undefined | null, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatSignedPct(value: number, decimals = 1): string {
  const n = safeNum(value, 0);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(decimals)}%`;
}

function formatPrice(value: number): string {
  const n = safeNum(value, 0);
  return `$${Math.max(0, n).toFixed(2)}`;
}

function sanitizeHeadline(raw: string | null | undefined, maxLen = 96): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/\s+/g, ' ').replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (!cleaned) return null;
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function normalizeSmaAlignment(raw: SmaAlignment | undefined): 'BULLISH' | 'BEARISH' | 'MIXED' {
  const upper = String(raw || '').toUpperCase();
  if (upper.includes('BULL') || upper.includes('UPWARD') || upper.includes('EXPANSION')) {
    return 'BULLISH';
  }
  if (upper.includes('BEAR') || upper.includes('DOWNWARD') || upper.includes('DRIFT')) {
    return 'BEARISH';
  }
  return 'MIXED';
}

function normalizePos52w(raw: number | undefined): number {
  const n = safeNum(raw, 50);
  // Accept both 0..1 fractions and 0..100 percentages
  const pct = n >= 0 && n <= 1 ? n * 100 : n;
  return clamp(pct, 0, 100);
}

function describePos52w(pos52wPct: number): string {
  if (pos52wPct >= 80) return `near the top of its 52-week range (${Math.round(pos52wPct)}%)`;
  if (pos52wPct <= 20) return `near its 52-week low (${Math.round(pos52wPct)}% of range)`;
  return `mid-range on its 52-week band (${Math.round(pos52wPct)}%)`;
}

function describeRsiState(rsi14: number): string {
  if (rsi14 >= 70) return `stretched RSI-14 at ${rsi14.toFixed(0)}`;
  if (rsi14 <= 30) return `oversold RSI-14 at ${rsi14.toFixed(0)}`;
  return `balanced RSI-14 at ${rsi14.toFixed(0)}`;
}

function describeRiskLabel(riskLevel: StockRiskLevel): string {
  switch (riskLevel) {
    case 'LOW':
      return 'low volatility risk';
    case 'MEDIUM':
      return 'moderate volatility risk';
    case 'HIGH':
      return 'elevated volatility risk';
    case 'EXTREME':
      return 'extreme volatility risk';
  }
}

/**
 * Composes a sharp, institutional-yet-readable 3-sentence investment thesis
 * grounded strictly in measured quant, trend, macro, and news inputs.
 */
export function composeStockInvestmentThesis(input: StockThesisInput): string {
  const symbol = (input.symbol || 'STOCK').trim().toUpperCase();
  const companyName = (input.companyName || symbol).trim();
  const currentPrice = safeNum(input.currentPrice, 0);
  const changePercent = safeNum(input.changePercent, 0);
  const upProb = clamp(safeNum(input.upProbabilityPct, 50), 1, 99);
  const downProb = 100 - upProb;
  const exp5d = safeNum(input.expectedReturn5dPct, 0);
  const exp30d = safeNum(input.expectedReturn30dPct, 0);
  const sma = normalizeSmaAlignment(input.smaAlignment);
  const rsi14 = clamp(safeNum(input.rsi14, 50), 0, 100);
  const pos52w = normalizePos52w(input.pos52wPct);
  const vix = Math.max(0, safeNum(input.vixLevel, 18));
  const newsSentiment = clamp(safeNum(input.newsSentiment, 0), -1, 1);
  const directNewsCount = Math.max(0, Math.round(safeNum(input.directNewsCount, 0)));
  const headline = sanitizeHeadline(input.topCatalystHeadline);
  const riskLevel: StockRiskLevel =
    input.riskLevel === 'LOW' ||
    input.riskLevel === 'MEDIUM' ||
    input.riskLevel === 'HIGH' ||
    input.riskLevel === 'EXTREME'
      ? input.riskLevel
      : 'MEDIUM';

  // Sentence 1: Current tape + directional probability + 5D/30D model drift
  const priceTag =
    currentPrice > 0
      ? `${companyName} (${symbol}, ${formatPrice(currentPrice)}, ${formatSignedPct(changePercent, 2)} today)`
      : `${companyName} (${symbol}, ${formatSignedPct(changePercent, 2)} today)`;

  let sentence1: string;
  if (input.predictedDirection === 'UP') {
    sentence1 = `${priceTag} carries a ${upProb.toFixed(0)}% upside probability, with the XGBoost model projecting ${formatSignedPct(exp5d)} over 5 days and ${formatSignedPct(exp30d)} over 30 days.`;
  } else if (input.predictedDirection === 'DOWN') {
    sentence1 = `${priceTag} tilts lower with ${downProb.toFixed(0)}% downside odds (${upProb.toFixed(0)}% upside), as the XGBoost model projects ${formatSignedPct(exp5d)} over 5 days and ${formatSignedPct(exp30d)} over 30 days.`;
  } else {
    sentence1 = `${priceTag} sits in a balanced range at ${upProb.toFixed(0)}% upside odds, with the XGBoost model projecting ${formatSignedPct(exp5d)} over 5 days and ${formatSignedPct(exp30d)} over 30 days.`;
  }

  // Sentence 2: Trend structure + momentum + news catalyst grounding
  const trendPhrase =
    sma === 'BULLISH'
      ? 'Moving averages are aligned upward'
      : sma === 'BEARISH'
        ? 'Moving averages lean downward'
        : 'Moving averages are mixed';

  let newsClause: string;
  if (directNewsCount > 0 && headline) {
    const tone =
      newsSentiment >= 0.15
        ? 'constructive'
        : newsSentiment <= -0.15
          ? 'cautious'
          : 'mixed';
    const articleWord = directNewsCount === 1 ? 'direct catalyst' : 'direct catalysts';
    newsClause = `backed by ${directNewsCount} ${tone} ${articleWord} led by "${headline}"`;
  } else if (directNewsCount > 0) {
    const tone =
      newsSentiment >= 0.15
        ? 'positive'
        : newsSentiment <= -0.15
          ? 'negative'
          : 'mixed';
    const articleWord = directNewsCount === 1 ? 'direct headline' : 'direct headlines';
    newsClause = `with ${directNewsCount} recent ${tone} ${articleWord} factored into the odds`;
  } else {
    newsClause =
      'with no recent direct headlines matched, leaving price structure and volatility in the driver’s seat';
  }

  const sentence2 = `${trendPhrase} ${describePos52w(pos52w)} with ${describeRsiState(rsi14)}, ${newsClause}.`;

  // Sentence 3: Macro VIX regime + risk framing (strictly probabilistic, no advice)
  const vixRegime =
    vix >= 25
      ? `elevated market stress (VIX ${vix.toFixed(1)})`
      : vix >= 18
        ? `cautious macro conditions (VIX ${vix.toFixed(1)})`
        : `a calm macro backdrop (VIX ${vix.toFixed(1)})`;

  const riskNote = describeRiskLabel(riskLevel);
  let outlookClose: string;
  if (input.predictedDirection === 'UP') {
    outlookClose =
      riskLevel === 'HIGH' || riskLevel === 'EXTREME'
        ? 'the upside skew comes with wide price swings and remains probabilistic'
        : 'the weight of evidence favors upside continuation, though outcomes remain probabilistic';
  } else if (input.predictedDirection === 'DOWN') {
    outlookClose =
      'near-term pressure outweighs recovery signals, though reversals remain possible as new catalysts arrive';
  } else {
    outlookClose =
      'bullish and bearish signals largely offset each other until a clearer trend or catalyst breaks the range';
  }

  const sentence3 = `Against ${vixRegime} and ${riskNote}, ${outlookClose}.`;

  return `${sentence1} ${sentence2} ${sentence3}`;
}

/**
 * Generates crisp plain-English copy for each of the 5 Glass-Box Decision Tree checkpoints.
 */
export function composeDecisionStepNarrative(
  stepKey: DecisionStepKey,
  metrics: DecisionStepMetrics = {}
): DecisionStepNarrative {
  const symbol = (metrics.symbol || 'this stock').trim().toUpperCase();
  const impact = safeNum(metrics.impactPctPts, 0);
  const sentiment =
    metrics.sentiment ??
    (impact >= 0.4 ? 'BULLISH' : impact <= -0.4 ? 'BEARISH' : 'NEUTRAL');

  switch (stepKey) {
    case 'MARKET_MOOD': {
      const vix = safeNum(metrics.vixLevel, 18);
      const qqq5d = safeNum(metrics.qqqChange5dPct, 0);
      const smh5d = safeNum(metrics.smhChange5dPct, 0);
      const measuredSummary = `VIX at ${vix.toFixed(1)} · Nasdaq-100 (QQQ) 5D ${formatSignedPct(qqq5d)} · Semis (SMH) 5D ${formatSignedPct(smh5d)}.`;

      if (vix >= 24 || sentiment === 'BEARISH') {
        return {
          title: 'Macro & Market Mood',
          headline: 'Elevated macro volatility weighs on tech appetite',
          question: 'Is the broader tech and volatility backdrop helping or hurting?',
          measuredSummary,
          chosenBranchLabel: 'Risk-off macro drag',
          chosenBranchExplanation: `With VIX at ${vix.toFixed(1)} and tech benchmarks at ${formatSignedPct(qqq5d)} over 5 days, institutional risk budgets tend to tighten and cap near-term upside.`,
        };
      }
      if (vix <= 17 && (qqq5d >= 0 || sentiment === 'BULLISH')) {
        return {
          title: 'Macro & Market Mood',
          headline: 'Calm volatility supports tech risk-taking',
          question: 'Is the broader tech and volatility backdrop helping or hurting?',
          measuredSummary,
          chosenBranchLabel: 'Constructive risk-on tape',
          chosenBranchExplanation: `A subdued VIX (${vix.toFixed(1)}) alongside steady Nasdaq-100 flow (${formatSignedPct(qqq5d)} over 5 days) historically supports tech follow-through.`,
        };
      }
      return {
        title: 'Macro & Market Mood',
        headline: 'Macro backdrop is mixed and selective',
        question: 'Is the broader tech and volatility backdrop helping or hurting?',
        measuredSummary,
        chosenBranchLabel: 'Balanced macro regime',
        chosenBranchExplanation: `VIX at ${vix.toFixed(1)} signals neither panic nor complacency, leaving ${symbol} to trade primarily on its own trend and catalysts.`,
      };
    }

    case 'PRICE_TREND': {
      const sma = normalizeSmaAlignment(metrics.smaAlignment);
      const dist50 = safeNum(metrics.distSma50Pct, 0);
      const dist200 = safeNum(metrics.distSma200Pct, 0);
      const ret21 = safeNum(metrics.ret21dPct, 0);
      const pos52w = normalizePos52w(metrics.pos52wPct);
      const measuredSummary = `vs 50D SMA ${formatSignedPct(dist50)} · vs 200D SMA ${formatSignedPct(dist200)} · 21D return ${formatSignedPct(ret21)} · 52W pos ${Math.round(pos52w)}%.`;

      if (sma === 'BULLISH' || sentiment === 'BULLISH') {
        return {
          title: 'Historical Price Trend',
          headline: 'Upward moving-average structure intact',
          question: `Is ${symbol} trending above its key moving averages?`,
          measuredSummary,
          chosenBranchLabel: 'Confirmed uptrend',
          chosenBranchExplanation: `Trading ${formatSignedPct(dist50)} vs its 50-day average and ${formatSignedPct(dist200)} vs its 200-day average shows sustained buyer control over the medium term.`,
        };
      }
      if (sma === 'BEARISH' || sentiment === 'BEARISH') {
        return {
          title: 'Historical Price Trend',
          headline: 'Overhead moving averages signal trend pressure',
          question: `Is ${symbol} trending above its key moving averages?`,
          measuredSummary,
          chosenBranchLabel: 'Downtrend resistance',
          chosenBranchExplanation: `Sitting ${formatSignedPct(dist50)} vs its 50-day average with a ${formatSignedPct(ret21)} 21-day move indicates sellers still control the tape.`,
        };
      }
      return {
        title: 'Historical Price Trend',
        headline: 'Trend signals are consolidating sideways',
        question: `Is ${symbol} trending above its key moving averages?`,
        measuredSummary,
        chosenBranchLabel: 'Sideways consolidation',
        chosenBranchExplanation: `Short- and long-term averages are converging (${formatSignedPct(dist50)} vs 50D SMA), pointing to range-bound price action rather than a breakout.`,
      };
    }

    case 'STRETCH_CHECK': {
      const rsi14 = clamp(safeNum(metrics.rsi14, 50), 0, 100);
      const rsi5 = clamp(safeNum(metrics.rsi5, rsi14), 0, 100);
      const pctB = safeNum(metrics.bollingerPctB, 0.5);
      const measuredSummary = `RSI-14: ${rsi14.toFixed(1)} · RSI-5: ${rsi5.toFixed(1)} · Bollinger %B: ${(pctB * 100).toFixed(0)}%.`;

      if (rsi14 >= 70 || pctB >= 0.95) {
        return {
          title: 'Short-Term Stretch',
          headline: 'Momentum is stretched near overbought levels',
          question: 'Has the stock moved too far, too fast in the short term?',
          measuredSummary,
          chosenBranchLabel: 'Overbought cooling risk',
          chosenBranchExplanation: `An RSI-14 of ${rsi14.toFixed(1)} near the upper Bollinger Band often precedes brief pauses or mean reversion even inside healthy uptrends.`,
        };
      }
      if (rsi14 <= 30 || pctB <= 0.1) {
        return {
          title: 'Short-Term Stretch',
          headline: 'Oversold stretch raises rebound odds',
          question: 'Has the stock moved too far, too fast in the short term?',
          measuredSummary,
          chosenBranchLabel: 'Oversold snapback setup',
          chosenBranchExplanation: `An RSI-14 of ${rsi14.toFixed(1)} near the lower Bollinger Band signals heavy short-term selling that historically increases mean-reversion bounce odds.`,
        };
      }
      return {
        title: 'Short-Term Stretch',
        headline: 'Momentum sits in a healthy neutral zone',
        question: 'Has the stock moved too far, too fast in the short term?',
        measuredSummary,
        chosenBranchLabel: 'No extreme stretch',
        chosenBranchExplanation: `With RSI-14 at ${rsi14.toFixed(1)}, ${symbol} is neither overheated nor washed out, leaving room for trend and news to drive direction.`,
      };
    }

    case 'NEWS_CATALYSTS': {
      const direct = Math.max(0, Math.round(safeNum(metrics.directNewsCount, 0)));
      const eco = Math.max(0, Math.round(safeNum(metrics.ecosystemNewsCount, 0)));
      const score = clamp(safeNum(metrics.newsSentiment, 0), -1, 1);
      const headline = sanitizeHeadline(metrics.topCatalystHeadline, 80);
      const catalyst = metrics.dominantCatalyst || 'General Market Flow';
      const measuredSummary =
        direct + eco > 0
          ? `${direct} direct & ${eco} ecosystem articles · Sentiment ${score >= 0 ? '+' : ''}${score.toFixed(2)} · Lead theme: ${catalyst}.`
          : '0 recent direct headlines matched · Model relies on quantitative price & macro signals.';

      if (direct === 0 && eco === 0) {
        return {
          title: 'News & AI Catalysts',
          headline: 'Quiet headline tape — quant signals lead',
          question: 'Are recent company headlines and AI catalysts shifting the odds?',
          measuredSummary,
          chosenBranchLabel: 'No fresh catalyst edge',
          chosenBranchExplanation: `No recent direct headlines were matched for ${symbol}, so the news layer applies a neutral adjustment and defers to price and volatility structure.`,
        };
      }
      if (score >= 0.15 || sentiment === 'BULLISH') {
        return {
          title: 'News & AI Catalysts',
          headline: `Constructive news flow around ${catalyst}`,
          question: 'Are recent company headlines and AI catalysts shifting the odds?',
          measuredSummary,
          chosenBranchLabel: 'Bullish catalyst tailwind',
          chosenBranchExplanation: headline
            ? `Recent coverage tilts positive (${score >= 0 ? '+' : ''}${score.toFixed(2)}), anchored by "${headline}".`
            : `Recent coverage across ${direct} direct articles tilts positive (${score >= 0 ? '+' : ''}${score.toFixed(2)}), adding measured upside support.`,
        };
      }
      if (score <= -0.15 || sentiment === 'BEARISH') {
        return {
          title: 'News & AI Catalysts',
          headline: `Cautious headlines weigh on sentiment`,
          question: 'Are recent company headlines and AI catalysts shifting the odds?',
          measuredSummary,
          chosenBranchLabel: 'Bearish headline drag',
          chosenBranchExplanation: headline
            ? `Recent coverage tilts negative (${score.toFixed(2)}), led by "${headline}".`
            : `Recent coverage across ${direct} direct articles tilts negative (${score.toFixed(2)}), nudging near-term odds lower.`,
        };
      }
      return {
        title: 'News & AI Catalysts',
        headline: 'Balanced headlines with offsetting signals',
        question: 'Are recent company headlines and AI catalysts shifting the odds?',
        measuredSummary,
        chosenBranchLabel: 'Mixed catalyst tape',
        chosenBranchExplanation: `Positive and negative headlines roughly cancel out (${score >= 0 ? '+' : ''}${score.toFixed(2)}), keeping the news adjustment modest.`,
      };
    }

    case 'SECTOR_RISK': {
      const vol = Math.max(0, safeNum(metrics.volatilityAnnualizedPct, 32));
      const rvol = Math.max(0, safeNum(metrics.rvol20, 1.0));
      const atr = Math.max(0, safeNum(metrics.atrPct, 2.2));
      const risk = metrics.riskLevel ?? (vol >= 55 ? 'EXTREME' : vol >= 40 ? 'HIGH' : vol >= 25 ? 'MEDIUM' : 'LOW');
      const measuredSummary = `Forecast Vol ${vol.toFixed(0)}%/yr · Daily ATR ${atr.toFixed(1)}% · Relative Volume ${rvol.toFixed(2)}x.`;

      if (risk === 'HIGH' || risk === 'EXTREME') {
        return {
          title: 'Volatility & Sector Risk',
          headline: 'Wide expected price swings require caution',
          question: 'How turbulent is the trading regime and volume profile?',
          measuredSummary,
          chosenBranchLabel: 'Elevated turbulence',
          chosenBranchExplanation: `Annualized volatility near ${vol.toFixed(0)}% widens the 30-day 80% forecast cone and reduces single-direction certainty.`,
        };
      }
      if (risk === 'LOW') {
        return {
          title: 'Volatility & Sector Risk',
          headline: 'Orderly trading range with contained swings',
          question: 'How turbulent is the trading regime and volume profile?',
          measuredSummary,
          chosenBranchLabel: 'Low-turbulence regime',
          chosenBranchExplanation: `Contained volatility (${vol.toFixed(0)}%/yr) and steady volume (${rvol.toFixed(2)}x normal) keep the 30-day forecast band comparatively tight.`,
        };
      }
      return {
        title: 'Volatility & Sector Risk',
        headline: 'Standard tech-sector volatility profile',
        question: 'How turbulent is the trading regime and volume profile?',
        measuredSummary,
        chosenBranchLabel: 'Normal tech dispersion',
        chosenBranchExplanation: `Volatility at ${vol.toFixed(0)}%/yr and ${rvol.toFixed(2)}x relative volume sit within typical bounds for liquid tech equities.`,
      };
    }
  }
}

/**
 * Concise 1-sentence plain-English tooltips for every quantitative indicator
 * surfaced across LatentSpace's stock charts, dossiers, and Glass-Box trees.
 */
export const TECHNICAL_INDICATOR_GLOSSARY: Record<IndicatorGlossaryKey, string> = {
  'RSI-14':
    'Measures 14-day momentum on a 0–100 scale, where readings above 70 suggest an overheated rally and below 30 suggest oversold pressure.',
  'RSI-5':
    'A faster 5-day momentum gauge that spots sharp short-term surges or pullbacks before slower indicators react.',
  'SMA 20/50/200':
    'The average closing price over the past 20, 50, and 200 trading days, used to tell whether short-, medium-, and long-term trends align.',
  'Bollinger %B':
    'Shows where today’s price sits inside its normal volatility envelope, with 0% at the lower band and 100% at the upper band.',
  MACD:
    'Tracks the gap between fast and slow moving averages to show whether price momentum is accelerating or losing steam.',
  'ATR-14':
    'Average True Range over 14 days, showing the stock’s typical daily high-to-low swing in dollars or percent.',
  'RVOL-20':
    'Compares today’s trading volume against the 20-day average; readings above 1.5x signal unusual institutional or news-driven activity.',
  '52W Position':
    'Shows where the current price sits between its 52-week low (0%) and 52-week high (100%).',
  'Forecast Cone (80%)':
    'The model’s projected 30-day price range designed to contain roughly 8 out of 10 future outcomes based on forecast volatility.',
  'Brier Score':
    'Measures how accurate the model’s probability forecasts are out-of-sample (lower is better; 0.25 equals a 50/50 coin flip).',
  'Saabas Attribution':
    'Exact tree-path accounting that breaks down how much each individual feature pushed the final XGBoost probability up or down.',
};

/**
 * Centralized UI copy for LatentSpace's Investing-First platform.
 */
export const INVESTING_UI_COPY = {
  brandName: 'LatentSpace',
  heroTagline: 'AI-Powered Tech Stock Intelligence & Glass-Box Forecasts',
  heroSubtitle:
    'Live market structure, multi-source company news, and calibrated XGBoost decision trees across 60+ tech leaders — plus on-demand analysis for any public ticker.',
  searchPlaceholder: 'Search any ticker or company (e.g. NVDA, MSFT, ANET, SAP, RKLB)…',
  searchHint: 'Press Enter to open a live Glass-Box dossier for any publicly traded stock.',
  nfaDisclaimer: {
    badge: 'NOT FINANCIAL ADVICE (NFA)',
    short:
      'Probabilistic quant research for educational and informational use only — not investment advice.',
    body:
      'All upside odds, expected returns, and 30-day forecast cones are statistical outputs from a walk-forward XGBoost model combining historical market data, volatility regimes, and recent news. LatentSpace carries no fiduciary duty and makes no recommendation to buy, sell, or hold any security.',
  },
  screenerEmptyStates: {
    noMatchesTitle: 'No stocks match your current filters',
    noMatchesBody:
      'Clear a sector or direction filter, or type any public ticker into the search bar to run an on-demand XGBoost analysis.',
    noCatalystsMessage:
      'No recent direct headlines matched. Forecast is running on historical price trend, volume, and macro volatility.',
    searchNoResultsMessage:
      'No matching ticker found. Try an exchange symbol like NVDA, AAPL, or ASML.',
  },
  trajectoryLabels: {
    BULLISH_EXPANSION: 'Upside Trend',
    BEARISH_CONTRACTION: 'Downside Pressure',
    HIGH_VOLATILITY_CHURN: 'High Volatility',
    RANGE_BOUND_ACCUMULATION: 'Range-Bound',
  },
  directionLabels: {
    UP: 'Upside Lean',
    DOWN: 'Downside Lean',
    FLAT: 'Balanced Range',
  },
  riskLabels: {
    LOW: 'Low Risk',
    MEDIUM: 'Moderate Risk',
    HIGH: 'High Risk',
    EXTREME: 'Extreme Risk',
  },
  tabs: {
    INVESTING: {
      label: 'Investing',
      tagline: 'Tech Stock Screener & Glass-Box Forecasts',
      description:
        'Screen 60+ global tech equities or search any public ticker for interactive charts, 30-day forecast cones, and step-by-step XGBoost decision trees.',
    },
    NEWS: {
      label: 'News',
      tagline: 'Frontier AI Dispatches & Research Briefings',
      description:
        'High-signal daily coverage of frontier labs, chip supply chains, policy shifts, and arXiv breakthroughs.',
    },
    BENCHMARKS: {
      label: 'Benchmarks',
      tagline: 'Verified LLM Intelligence, Speed & Pricing',
      description:
        'Compare leading closed and open-weights models on Artificial Analysis intelligence scores, throughput, and token economics.',
    },
    CODEX: {
      label: 'Codex',
      tagline: 'AI Architecture & Quant Reference',
      description:
        'Clear technical explainers covering modern model architectures, training methods, and quantitative market signals.',
    },
  },
} as const;
