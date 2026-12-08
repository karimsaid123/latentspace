import {
  TickerSymbol,
  NewsCatalyst,
  XGBoostPrediction,
  ModelTrajectory,
  RiskLevel,
  PriceChannel30d,
  ForecastConePoint,
  NewsFusionInput,
  DecisionTreeStep,
  FactorImpactItem,
  FeatureAttributionItem,
  ExplainableDecisionTree,
} from '@/types/market';
import {
  CHANNEL_80_Z_MULTIPLIER,
  DIRECTION_FEATURE_KEYS,
  FEATURE_META,
  MacroContextInput,
  OHLCVBar,
  TrainedXGBoostArtifact,
  calculateWilderRSISeries,
  evaluateGBDTWithAttribution,
  extractQuantFeatureVector,
  predictEnsembleScore,
  sigmoid,
} from './xgboost-gbdt';
import {
  CORE_30_TICKER_DEFINITIONS,
  TECH_UNIVERSE,
  TickerMapping,
  buildDynamicTickerMapping,
  getTickerDefinition,
  normalizeTickerSymbol,
} from './tech-universe';
import rawTrainedModel from '../../data/xgboost-model.json';

export type { TickerMapping } from './tech-universe';
export { TECH_UNIVERSE, getTickerDefinition, buildDynamicTickerMapping } from './tech-universe';

export const TRAINED_MODEL_ARTIFACT = rawTrainedModel as unknown as TrainedXGBoostArtifact;

/**
 * Legacy 30-ticker export preserved for backwards compatibility.
 * Use TECH_UNIVERSE from '@/lib/tech-universe' for the full 64-ticker universe.
 */
export const TICKER_DEFINITIONS: TickerMapping[] = CORE_30_TICKER_DEFINITIONS;

export interface QuantInferenceContext {
  ohlcvBars?: OHLCVBar[];
  macro?: MacroContextInput;
  benchmarkRank?: {
    modelName: string;
    rank: number;
    intelligenceIndex: number;
  };
  todayVolume?: number;
  newsFusion?: NewsFusionInput;
  startDate?: string | Date;
}

/**
 * Calculates Welles Wilder 14-period Relative Strength Index (RSI).
 * Uses Wilder exponential smoothing when >14 quotes are available. Bounds output [0, 100].
 */
export function calculateRSI14(quotes: number[]): number {
  if (!quotes || quotes.length < 4) return 50.0;
  const series = calculateWilderRSISeries(quotes, 14);
  const val = series[series.length - 1] ?? 50.0;
  return Math.round(val * 10) / 10;
}

/**
 * Computes Simple Moving Average (SMA) over the specified window period.
 */
export function calculateSMA(quotes: number[], period: number): number {
  if (!quotes || quotes.length === 0) return 0;
  const slice = quotes.slice(-period);
  const sum = slice.reduce((a, b) => a + b, 0);
  return Math.round((sum / slice.length) * 100) / 100;
}

/**
 * Computes daily and annualized historical standard deviation (volatility).
 */
export function calculateVolatility(quotes: number[]): { dailyVol: number; annualizedVol: number } {
  if (!quotes || quotes.length < 3) return { dailyVol: 0.02, annualizedVol: 31.7 };
  const returns: number[] = [];
  for (let i = 1; i < quotes.length; i++) {
    if (quotes[i - 1] > 0) {
      returns.push((quotes[i] - quotes[i - 1]) / quotes[i - 1]);
    }
  }
  if (returns.length < 2) return { dailyVol: 0.02, annualizedVol: 31.7 };
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (returns.length - 1);
  const dailyVol = Math.sqrt(variance);
  const annualizedVol = Math.round(dailyVol * Math.sqrt(252) * 1000) / 10;
  return { dailyVol, annualizedVol };
}

/**
 * Computes the calibrated 30-day directional price drift and 80% volatility channel
 * using the walk-forward validated fat-tail quantile multiplier (`CHANNEL_80_Z_MULTIPLIER`).
 */
export function calculate30dChannel(
  currentPrice: number,
  dailyVol: number,
  signalScore: number,
  forecastAnnualizedVol?: number,
  explicitReturn30dPct?: number
): PriceChannel30d {
  const safePrice = currentPrice > 0 && Number.isFinite(currentPrice) ? currentPrice : 100;
  const effectiveDailyVol =
    forecastAnnualizedVol && forecastAnnualizedVol > 0
      ? forecastAnnualizedVol / 100 / Math.sqrt(252)
      : Math.max(0.005, dailyVol);
  const drift =
    explicitReturn30dPct !== undefined
      ? safePrice * (explicitReturn30dPct / 100)
      : safePrice * (signalScore * 0.055);
  const spread = Math.max(
    safePrice * 0.03,
    safePrice * (effectiveDailyVol * Math.sqrt(21) * CHANNEL_80_Z_MULTIPLIER)
  );
  return {
    low: Math.max(0.01, Math.round((safePrice + drift - spread) * 100) / 100),
    base: Math.max(0.01, Math.round((safePrice + drift) * 100) / 100),
    high: Math.max(0.01, Math.round((safePrice + drift + spread) * 100) / 100),
  };
}

const FORECAST_CONE_OFFSETS = [0, 5, 10, 15, 20, 25, 30] as const;

function formatIsoDateUtc(baseMs: number, addDays: number): string {
  const d = new Date(baseMs + addDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Generates smooth Trading212-style 30-day forecast cone projection points
 * at day offsets [0, 5, 10, 15, 20, 25, 30], matching expectedReturn5dPct at day 5
 * and the calibrated 80% 30-day channel bounds exactly at day 30.
 */
export function generateForecastConePoints(
  currentPrice: number,
  expectedReturn5dPct: number,
  expectedReturn30dPct: number,
  forecastVolAnnualized: number,
  startDate?: string | Date
): ForecastConePoint[] {
  const safePrice = currentPrice > 0 && Number.isFinite(currentPrice) ? currentPrice : 100;
  const safeVol =
    Number.isFinite(forecastVolAnnualized) && forecastVolAnnualized > 0
      ? Math.min(150, Math.max(8, forecastVolAnnualized))
      : 32;
  const effectiveDailyVol = safeVol / 100 / Math.sqrt(252);

  let baseMs = Date.now();
  if (startDate instanceof Date && !Number.isNaN(startDate.getTime())) {
    baseMs = startDate.getTime();
  } else if (typeof startDate === 'string') {
    const parsed = Date.parse(startDate);
    if (!Number.isNaN(parsed)) baseMs = parsed;
  }

  return FORECAST_CONE_OFFSETS.map((dayOffset) => {
    const date = formatIsoDateUtc(baseMs, dayOffset);
    if (dayOffset === 0) {
      const p = Math.round(safePrice * 100) / 100;
      return { date, dayOffset: 0, base: p, low: p, high: p };
    }

    let driftPct: number;
    if (dayOffset <= 5) {
      driftPct = expectedReturn5dPct * (dayOffset / 5);
    } else {
      const u = (dayOffset - 5) / 25;
      driftPct =
        expectedReturn5dPct +
        (expectedReturn30dPct - expectedReturn5dPct) * Math.pow(u, 0.85);
    }

    const frac30 = dayOffset / 30;
    const tradingDays = frac30 * 21;
    const spread = Math.max(
      safePrice * 0.03 * Math.sqrt(frac30),
      safePrice * (effectiveDailyVol * Math.sqrt(tradingDays) * CHANNEL_80_Z_MULTIPLIER)
    );
    const drift = safePrice * (driftPct / 100);
    const base = Math.max(0.01, Math.round((safePrice + drift) * 100) / 100);
    const low = Math.max(0.01, Math.round((safePrice + drift - spread) * 100) / 100);
    const high = Math.max(base, Math.round((safePrice + drift + spread) * 100) / 100);

    return { date, dayOffset, base, low, high };
  });
}

interface WeightedLexiconTerm {
  pattern: RegExp;
  label: string;
  weight: number;
}

const BULLISH_TERMS: WeightedLexiconTerm[] = [
  { pattern: /\b(?:beat|beats|topped|exceeded)\s+(?:estimates|expectations|forecasts|consensus)\b/i, label: 'Earnings beat', weight: 0.50 },
  { pattern: /\b(?:raises|raised|lifts|boosts)\s+(?:guidance|forecast|outlook|target)\b/i, label: 'Guidance raised', weight: 0.45 },
  { pattern: /\b(?:record|all-time\s+high)\s+(?:revenue|earnings|demand|profit|quarter)\b/i, label: 'Record financial performance', weight: 0.45 },
  { pattern: /\b(?:soars?|surges?|rallies|skyrockets?)\b/i, label: 'Strong price rally', weight: 0.35 },
  { pattern: /\b(?:breakthrough|landmark|unprecedented)\b/i, label: 'Tech breakthrough', weight: 0.38 },
  { pattern: /\b(?:tops?\s+(?:the\s+)?leaderboard|takes?\s+#1|ranked\s+#1|claims?\s+#1)\b/i, label: 'Leaderboard #1', weight: 0.40 },
  { pattern: /\b(?:demand\s+surge|massive\s+(?:demand|deployment)|accelerates?|acceleration)\b/i, label: 'Demand acceleration', weight: 0.35 },
  { pattern: /\b(?:outperforms?|dominan\w*|market\s+leadership)\b/i, label: 'Competitive leadership', weight: 0.30 },
  { pattern: /\b(?:analyst\s+upgrade|upgraded?\s+(?:to|from)|buy\s+rating|overweight)\b/i, label: 'Analyst upgrade', weight: 0.35 },
  { pattern: /\b(?:chip\s+supply|supply\s+expansion)\b/i, label: 'Supply expansion', weight: 0.22 },
  { pattern: /\b(?:expansion|expand\w*|growth|record)\b/i, label: 'Growth expansion', weight: 0.22 },
  { pattern: /\b(?:partners?|partnership|collaboration|contract|deal|taps)\b/i, label: 'Strategic deal / partnership', weight: 0.20 },
  { pattern: /\b(?:unveils?|launches?|introduces?|deployment|efficiency\s+gain|innovation|profit)\b/i, label: 'Product / efficiency launch', weight: 0.20 },
  { pattern: /\bupgrade\b/i, label: 'Product upgrade', weight: 0.14 },
];

const BEARISH_TERMS: WeightedLexiconTerm[] = [
  { pattern: /\baccounting\s+(?:probe|investigation|irregularit\w*|scandal)\b/i, label: 'Accounting probe', weight: 0.60 },
  { pattern: /\b(?:sec|doj|ftc|regulatory)\s+(?:probe|investigation|lawsuit|subpoena|charges)\b/i, label: 'Regulatory probe', weight: 0.55 },
  { pattern: /\b(?:export\s+ban|export\s+curbs?|export\s+restrictions?|banned)\b/i, label: 'Export restrictions', weight: 0.50 },
  { pattern: /\b(?:antitrust|monopoly\s+lawsuit)\b/i, label: 'Antitrust action', weight: 0.48 },
  { pattern: /\b(?:melts?\s+down|meltdown|rout|plummets?|crashes?|plunges?|tumbles?|collapses?)\b/i, label: 'Sharp selloff / rout', weight: 0.45 },
  { pattern: /\b(?:slashes?|cuts?|lowers?)\s+(?:guidance|forecast|outlook|spend|spending)\b/i, label: 'Guidance / spend cut', weight: 0.45 },
  { pattern: /\b(?:misses?|missed)\s+(?:estimates|expectations|revenue|earnings)\b/i, label: 'Earnings miss', weight: 0.45 },
  { pattern: /\b(?:downgraded?|underweight|sell\s+rating)\b/i, label: 'Analyst downgrade', weight: 0.35 },
  { pattern: /\b(?:margin\s+pressure|shortage|delay(?:ed|s)?|halt(?:ed|s)?|cut\s+spend)\b/i, label: 'Margin / supply headwind', weight: 0.30 },
  { pattern: /\b(?:selloff|sell-off|sinks?|drops?|declines?|slumps?|unravels?|correction)\b/i, label: 'Downward market pressure', weight: 0.28 },
  { pattern: /\b(?:threatens?|vulnerability|data\s+breach|infringement|backlash|downside|probe|curb)\b/i, label: 'Risk / vulnerability', weight: 0.28 },
  { pattern: /\b(?:rival|commodity|commoditiz\w*)\b/i, label: 'Competitive pressure', weight: 0.20 },
];

// Matches clause-local negation up to 3 intervening words (e.g., "avoids major accounting probe")
const NEGATION_CLAUSE_REGEX =
  /\b(?:not|no|never|without|avoids?|avoided|resolves?|resolved|dismisses?|dismissed|denies|denied|clears?|cleared|fails?\s+to|no\s+sign\s+of)(?:\s+[a-z0-9'-]+){0,3}\s*$/i;

function scoreLexiconHits(
  text: string,
  terms: WeightedLexiconTerm[],
  sign: 1 | -1,
  multiplier: number
): { sum: number; drivers: string[] } {
  let sum = 0;
  const drivers: string[] = [];
  const usedSpans: [number, number][] = [];

  for (const term of terms) {
    const match = term.pattern.exec(text);
    if (!match) continue;

    const start = match.index;
    const end = start + match[0].length;
    const overlapsExisting = usedSpans.some(([s, e]) => start < e && end > s);
    if (overlapsExisting) continue;
    usedSpans.push([start, end]);

    // Extract clause-local prefix up to 44 chars before match, stopping at punctuation/contrast clauses
    const rawPrefix = text.slice(Math.max(0, start - 44), start);
    const clauseParts = rawPrefix.split(/[,;:.!?]|\b(?:but|however|yet|while|although)\b/i);
    const clausePrefix = clauseParts[clauseParts.length - 1] || '';

    const isNegated = NEGATION_CLAUSE_REGEX.test(clausePrefix);
    const effectiveSign = isNegated ? -sign * 0.5 : sign;
    sum += effectiveSign * term.weight * multiplier;
    const tag = isNegated ? `Mitigated: ${term.label}` : term.label;
    if (!drivers.includes(tag)) drivers.push(tag);
  }
  return { sum, drivers };
}

/**
 * Aspect-aware, clause-negation-safe, non-overlapping NLP financial & AI sentiment analyzer.
 */
export function calculateArticleSentiment(
  text: string,
  title = ''
): {
  score: number;
  catalystType: string;
  drivers: string[];
  label: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
} {
  const lowerBody = text.toLowerCase();
  const lowerTitle = title.toLowerCase();

  const titleBull = lowerTitle ? scoreLexiconHits(lowerTitle, BULLISH_TERMS, 1, 1.5) : { sum: 0, drivers: [] };
  const titleBear = lowerTitle ? scoreLexiconHits(lowerTitle, BEARISH_TERMS, -1, 1.5) : { sum: 0, drivers: [] };
  const bodyBull = scoreLexiconHits(lowerBody, BULLISH_TERMS, 1, 1.0);
  const bodyBear = scoreLexiconHits(lowerBody, BEARISH_TERMS, -1, 1.0);

  const rawScore = titleBull.sum + titleBear.sum + bodyBull.sum + bodyBear.sum;
  const score = Math.round(Math.max(-1.0, Math.min(1.0, Math.tanh(rawScore * 0.85))) * 100) / 100;

  const combined = `${lowerTitle} ${lowerBody}`;
  let catalystType = 'General AI Market Sentiment';
  if (/\b(?:antitrust|export\s+ban|curb|regulation|sec\b|doj\b|ftc\b|probe|lawsuit)\b/.test(combined)) {
    catalystType = 'Regulatory & Export Dynamics';
  } else if (/\b(?:compute|chip|chips|gpu|gpus|foundry|blackwell|lithography|hbm|silicon|wafer)\b/.test(combined)) {
    catalystType = 'Compute Capacity & Hardware Moat';
  } else if (/\b(?:earnings|revenue|guidance|stock|shares|valuation|selloff|rout|downgrade|upgrade)\b/.test(combined)) {
    catalystType = 'Earnings, Valuation & Market Flow';
  } else if (/\b(?:model|benchmark|reasoning|deepseek|elo|leaderboard|architecture|open[- ]weight)\b/.test(combined)) {
    catalystType = 'Architecture Breakthrough & Model Efficiency';
  } else if (/\b(?:enterprise|cloud|contract|adoption|agent|copilot|deployment|partnership)\b/.test(combined)) {
    catalystType = 'Enterprise Adoption & Revenue Conversion';
  }

  const allDrivers: string[] = [];
  for (const d of [...titleBear.drivers, ...titleBull.drivers, ...bodyBear.drivers, ...bodyBull.drivers]) {
    if (!allDrivers.includes(d)) allDrivers.push(d);
    if (allDrivers.length >= 4) break;
  }

  const label: 'BULLISH' | 'BEARISH' | 'NEUTRAL' =
    score >= 0.15 ? 'BULLISH' : score <= -0.15 ? 'BEARISH' : 'NEUTRAL';

  return { score, catalystType, drivers: allDrivers, label };
}

function formatAgeLabel(publishedAt: string, nowMs: number): string {
  const pub = Date.parse(publishedAt);
  if (Number.isNaN(pub)) return 'recent';
  const diffHours = Math.max(0, (nowMs - pub) / 3_600_000);
  if (diffHours < 1) return `${Math.max(1, Math.round(diffHours * 60))}m ago`;
  if (diffHours < 48) return `${Math.round(diffHours)}h ago`;
  return `${Math.round(diffHours / 24)}d ago`;
}

function hasLabWordMatch(text: string, labs: string[]): boolean {
  if (!text || labs.length === 0) return false;
  const lower = text.toLowerCase();
  return labs.some((l) => {
    const esc = l.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${esc}\\b`, 'i').test(lower);
  });
}

export interface CorrelatableArticle {
  id?: string;
  title?: string;
  sourceName?: string;
  source?: { name?: string };
  publisher?: string;
  publishedAt?: string;
  pubDate?: string;
  canonicalUrl?: string;
  link?: string;
  url?: string;
  contentSnippet?: string;
  description?: string;
  lab?: string;
  relatedTickers?: string[];
  __isMarketNews?: boolean;
  stream?: string;
  summary?: { tldr?: string; takeaways?: string[]; impact?: string };
  aiSummary?: { tldr?: string; takeaways?: string[]; impact?: string };
}

/**
 * Matches articles from both LatentSpace dispatches and live financial news streams
 * to a ticker using strict word-boundary entity matching (eliminating substring false positives).
 */
export function correlateArticlesForTicker(
  articles: CorrelatableArticle[],
  ticker: TickerMapping,
  extraMarketNews: CorrelatableArticle[] = []
): NewsCatalyst[] {
  const nowMs = Date.now();
  const seenTitles = new Set<string>();
  const directCandidates: { item: NewsCatalyst; rankScore: number }[] = [];
  const ecoCandidates: { item: NewsCatalyst; rankScore: number }[] = [];

  const allRaw: CorrelatableArticle[] = [
    ...extraMarketNews.map((a) => ({ ...a, __isMarketNews: true })),
    ...articles.map((a) => ({ ...a, __isMarketNews: Boolean(a?.__isMarketNews || a?.stream === 'MARKET_NEWS') })),
  ];

  for (const article of allRaw) {
    const title: string = String(article?.title || '').trim();
    if (!title) continue;

    const dedupeKey = title.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 64);
    if (seenTitles.has(dedupeKey)) continue;

    const summaryTldr: string = article?.summary?.tldr || article?.aiSummary?.tldr || '';
    const summaryTakeaways: string = Array.isArray(article?.summary?.takeaways)
      ? article.summary.takeaways.join(' ')
      : '';
    const snippet: string = article?.contentSnippet || article?.description || '';
    const bodyText = `${summaryTldr} ${summaryTakeaways} ${snippet}`.trim();
    const labStr: string = String(article?.lab || '');

    const titleDirect = ticker.strictPatterns.some((re) => re.test(title));
    const bodyDirect = ticker.strictPatterns.some((re) => re.test(bodyText));
    const labDirect =
      hasLabWordMatch(labStr, ticker.labs) &&
      (hasLabWordMatch(title, ticker.labs) || titleDirect || bodyDirect || !article?.__isMarketNews);
    const firstCompanyWord = ticker.companyName.split(/[\s.,]/)[0].toLowerCase();
    const tickerTagDirect =
      Array.isArray(article?.relatedTickers) &&
      article.relatedTickers.includes(ticker.symbol) &&
      (titleDirect || bodyDirect || (firstCompanyWord.length >= 4 && title.toLowerCase().includes(firstCompanyWord)));

    const isDirect = titleDirect || bodyDirect || labDirect || tickerTagDirect;
    const leadWindow = `${title} ${summaryTldr.slice(0, 260)} ${snippet.slice(0, 200)}`;
    const isEcosystem =
      !isDirect && Boolean(ticker.ecosystemPatterns?.some((re) => re.test(leadWindow)));

    if (!isDirect && !isEcosystem) continue;
    seenTitles.add(dedupeKey);

    const { score, catalystType, drivers, label } = calculateArticleSentiment(bodyText, title);
    const publishedAt = article?.publishedAt || article?.pubDate || new Date().toISOString();
    const ageHours = Math.max(0, (nowMs - Date.parse(publishedAt)) / 3_600_000);
    const isMarketNews = Boolean(article?.__isMarketNews);
    const halfLife = isMarketNews ? 36 : 144;
    const recency = Number.isFinite(ageHours) ? Math.exp(-ageHours / halfLife) : 0.7;

    const impactLevel: string | undefined = article?.summary?.impact || article?.aiSummary?.impact;
    const impactBoost =
      impactLevel === 'Breakthrough' ? 1.3 : impactLevel === 'High' ? 1.15 : 1.0;

    const weight = isDirect
      ? titleDirect
        ? 0.95
        : bodyDirect
          ? 0.80
          : 0.70
      : 0.45;

    const rankScore = weight * recency * impactBoost * (isMarketNews ? 1.25 : 1.0) * (1 + Math.abs(score) * 0.4);

    const catalyst: NewsCatalyst = {
      articleId: String(article?.id || `${ticker.symbol}-${dedupeKey.slice(0, 16)}`),
      title,
      sourceName: article?.sourceName || article?.source?.name || article?.publisher || 'Frontier Wire',
      publishedAt,
      sentiment: score,
      correlationWeight: Math.round(weight * 100) / 100,
      catalystType,
      summarySnippet: (summaryTldr || snippet || title).slice(0, 200) + ((summaryTldr || snippet).length > 200 ? '...' : ''),
      url: article?.canonicalUrl || article?.link || article?.url || '#',
      stream: isMarketNews ? 'MARKET_NEWS' : 'AI_RESEARCH',
      matchType: isDirect ? 'DIRECT' : 'ECOSYSTEM',
      sentimentLabel: label,
      sentimentDrivers: drivers,
      impactLevel,
      ageLabel: formatAgeLabel(publishedAt, nowMs),
    };

    if (isDirect) directCandidates.push({ item: catalyst, rankScore });
    else ecoCandidates.push({ item: catalyst, rankScore });
  }

  directCandidates.sort((a, b) => b.rankScore - a.rankScore);
  ecoCandidates.sort((a, b) => b.rankScore - a.rankScore);

  const selected = directCandidates.slice(0, 8).map((c) => c.item);
  if (selected.length < 3) {
    for (const eco of ecoCandidates) {
      if (selected.length >= 6) break;
      selected.push(eco.item);
    }
  }
  return selected;
}

function buildFallbackBars(sparkline: number[], changePct1d: number): OHLCVBar[] {
  const clean = sparkline.filter((p) => typeof p === 'number' && Number.isFinite(p) && p > 0);
  if (clean.length < 2) {
    const prev = 100 / (1 + changePct1d / 100);
    return [
      { t: 1, o: prev, h: prev * 1.01, l: prev * 0.99, c: prev, v: 1_000_000 },
      { t: 2, o: 100, h: 101, l: 99, c: 100, v: 1_000_000 },
    ];
  }
  return clean.map((c, idx) => ({
    t: idx + 1,
    o: c,
    h: c * 1.008,
    l: c * 0.992,
    c,
    v: 1_000_000,
  }));
}

function logOddsToPctDelta(fromLogOdds: number, deltaLogOdds: number): number {
  const p0 = sigmoid(fromLogOdds) * 100;
  const p1 = sigmoid(fromLogOdds + deltaLogOdds) * 100;
  return Math.round((p1 - p0) * 10) / 10;
}

function sentimentOfDelta(deltaPctPts: number): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  if (deltaPctPts >= 0.4) return 'BULLISH';
  if (deltaPctPts <= -0.4) return 'BEARISH';
  return 'NEUTRAL';
}

/**
 * Multi-Head Trained Histogram-XGBoost v3 Quant Engine + Glass-Box Decision Tree Builder.
 * Supports BOTH curated 64-ticker tech equities AND arbitrary on-demand tickers.
 * Combines calibrated walk-forward validated technical GBDT ensembles (with historical
 * SMA-20/50/200, 52W range, 63d momentum, and trendStrength structure) with time-decayed
 * financial news & AI research catalysts, returning exact zero-drift Saabas Tree-Path
 * attributions and a 30-day Trading212-style forecast cone.
 */
export function runXGBoostQuantModel(
  symbol: TickerSymbol,
  companyName: string,
  priceChangePercent24h: number,
  correlatedCatalysts: NewsCatalyst[],
  sparkline: number[] = [],
  techSectorMeanChange = 0,
  explicitCurrentPrice?: number,
  context?: QuantInferenceContext
): XGBoostPrediction {
  const now = Date.now();
  const normalizedSym = normalizeTickerSymbol(symbol) || String(symbol).toUpperCase();
  const def = getTickerDefinition(normalizedSym) ?? buildDynamicTickerMapping(normalizedSym, companyName);
  const resolvedCompanyName = companyName || def.companyName;
  const isChipSector = def.category === 'CHIPS_HARDWARE';

  const hasFullHistory = Boolean(context?.ohlcvBars && context.ohlcvBars.length >= 30);
  const bars: OHLCVBar[] = hasFullHistory
    ? context!.ohlcvBars!
    : buildFallbackBars(sparkline, priceChangePercent24h);

  const macro: MacroContextInput = context?.macro ?? {
    vixLevel: 20,
    vixSma20: 20,
    vixChange5dPct: 0,
    qqqChange5dPct: techSectorMeanChange,
    smhChange5dPct: techSectorMeanChange,
    qqqChange1dPct: techSectorMeanChange,
    smhChange1dPct: techSectorMeanChange,
    marketBreadthPct: 50,
  };

  const extracted = extractQuantFeatureVector(
    bars,
    macro,
    isChipSector,
    priceChangePercent24h,
    undefined,
    context?.todayVolume
  );
  const ind = extracted.indicators;
  const currentPrice = explicitCurrentPrice || bars[bars.length - 1]?.c || 100;

  // Evaluate the 4 trained Histogram-XGBoost v3 ensembles (with OOS Platt/temperature calibration)
  const dirEval = evaluateGBDTWithAttribution(
    TRAINED_MODEL_ARTIFACT.directionModel,
    extracted.directionVector,
    6
  );
  const alphaEval = evaluateGBDTWithAttribution(
    TRAINED_MODEL_ARTIFACT.alphaModel,
    extracted.directionVector,
    4
  );
  const volRegEval = evaluateGBDTWithAttribution(
    TRAINED_MODEL_ARTIFACT.volRegimeModel,
    extracted.volVector,
    4
  );
  const predLogVol = predictEnsembleScore(
    TRAINED_MODEL_ARTIFACT.volatilityModel,
    extracted.volVector
  );

  // Stage-1 calibrated technical log-odds (zero-drift Saabas attribution vector of length 20)
  let baseLogOdds = dirEval.calibratedBaseScore;
  const attr = [...dirEval.calibratedAttributions];
  if (!hasFullHistory) {
    baseLogOdds = 0;
    for (let i = 0; i < attr.length; i++) attr[i] = 0;
    const relMom = priceChangePercent24h - techSectorMeanChange;
    attr[4] = Math.max(-0.55, Math.min(0.55, priceChangePercent24h * 0.11 + relMom * 0.03));
    if (sparkline.length >= 5) {
      if (ind.rsi14 < 30) attr[2] = 0.15;
      else if (ind.rsi14 > 70) attr[2] = -0.15;
    }
  }

  // Stage 2: News & Research Catalyst Fusion (accepts optional structured NewsFusionInput hook)
  let totalEffWeight = 0;
  let weightedSentimentSum = 0;
  let arxivDispatchesCount = 0;
  const articleImpacts: { idx: number; contribution: number }[] = [];

  for (let i = 0; i < correlatedCatalysts.length; i++) {
    const c = correlatedCatalysts[i];
    const pubMs = Date.parse(c.publishedAt);
    const ageHours = Number.isNaN(pubMs) ? 24 : Math.max(0, (now - pubMs) / 3_600_000);
    const isMarketNews = c.stream === 'MARKET_NEWS';
    const timeDecay = !hasFullHistory
      ? Math.max(0.35, Math.exp(-ageHours / 180))
      : isMarketNews
        ? Math.exp(-ageHours / 36)
        : Math.exp(-ageHours / 72);

    const srcLower = c.sourceName.toLowerCase();
    const isArxiv = srcLower.includes('arxiv') || c.url.includes('arxiv.org');
    if (isArxiv) arxivDispatchesCount++;

    const isTier1Finance = /reuters|bloomberg|yahoo finance|wsj|financial times|\bft\b|cnbc|barron/i.test(srcLower);
    const isTopLab = /deepmind|openai|meta|google|anthropic|nvidia|berkeley|stanford/i.test(srcLower);
    const sourceMult = isTier1Finance || isArxiv ? 1.25 : isTopLab ? 1.15 : 1.0;
    const impactMult = c.impactLevel === 'Breakthrough' ? 1.3 : c.impactLevel === 'High' ? 1.15 : 1.0;
    const matchMult = c.matchType === 'ECOSYSTEM' ? 0.55 : 1.0;

    const effWeight = (c.correlationWeight || 0.75) * timeDecay * sourceMult * impactMult * matchMult;
    const signedContribution = c.sentiment * effWeight;
    weightedSentimentSum += signedContribution;
    totalEffWeight += effWeight;
    articleImpacts.push({ idx: i, contribution: signedContribution });
  }

  const externalFusion = context?.newsFusion;
  const avgSentiment =
    externalFusion !== undefined
      ? Math.max(-1, Math.min(1, externalFusion.weightedSentiment))
      : totalEffWeight > 0
        ? weightedSentimentSum / totalEffWeight
        : correlatedCatalysts.length > 0
          ? correlatedCatalysts.reduce((acc, c) => acc + c.sentiment, 0) / correlatedCatalysts.length
          : 0;
  const paperVelocityScore = Math.min(1.0, Math.round((arxivDispatchesCount / 3) * 100) / 100);

  // Calibrated news log-odds: bounded [-0.45, +0.45] with full history so news shifts odds
  // meaningfully without overwhelming 5-year quantitative evidence
  const newsCap = hasFullHistory ? 0.45 : 0.75;
  const newsLogOdds =
    externalFusion !== undefined
      ? Math.max(-0.45, Math.min(0.45, externalFusion.calibratedLogOddsDelta))
      : correlatedCatalysts.length > 0
        ? Math.tanh(weightedSentimentSum * 0.42) * newsCap
        : 0;

  // Stage 5 benchmark lab leadership boost (mild tie-breaker)
  const benchmarkRank = context?.benchmarkRank;
  const benchmarkLogOdds =
    benchmarkRank && benchmarkRank.rank <= 3 ? 0.08 : benchmarkRank && benchmarkRank.rank <= 6 ? 0.04 : 0;

  // Partition ALL 20 exact calibrated Saabas attributions into the 5 Glass-Box Steps (zero-drift!)
  // Indices:
  //   0:zRet5 1:bbPctB 2:rsi5 3:distSma20 4:relSector5d 5:upVolRatio5d 6:zRet1
  //   7:atr14Pct 8:realizedVol20d 9:vixLevel 10:vixZScore 11:rvol20
  //   12:distSma50 13:distSma200 14:sma20vs50 15:ret21d 16:ret63d 17:macdHistNorm 18:pos52w 19:trendStrength
  const deltaStep1 = (attr[9] ?? 0) + (attr[10] ?? 0); // Macro Mood: vixLevel + vixZScore
  const deltaStep2 =
    (attr[3] ?? 0) +
    (attr[4] ?? 0) +
    (attr[5] ?? 0) +
    (attr[12] ?? 0) +
    (attr[13] ?? 0) +
    (attr[14] ?? 0) +
    (attr[15] ?? 0) +
    (attr[16] ?? 0) +
    (attr[17] ?? 0) +
    (attr[18] ?? 0) +
    (attr[19] ?? 0); // Historical Trend & Structure
  const deltaStep3 = (attr[0] ?? 0) + (attr[1] ?? 0) + (attr[2] ?? 0) + (attr[6] ?? 0); // 5d Stretch Check
  const deltaStep4 = newsLogOdds; // Breaking News & AI Research
  const deltaStep5 = (attr[7] ?? 0) + (attr[8] ?? 0) + (attr[11] ?? 0) + benchmarkLogOdds; // Volatility, Volume & Lab Edge

  const L0 = baseLogOdds;
  const L1 = L0 + deltaStep1;
  const L2 = L1 + deltaStep2;
  const L3 = L2 + deltaStep3;
  const L4 = L3 + deltaStep4;
  const L5 = L4 + deltaStep5;

  const p0 = Math.round(sigmoid(L0) * 1000) / 10;
  const p1 = Math.round(sigmoid(L1) * 1000) / 10;
  const p2 = Math.round(sigmoid(L2) * 1000) / 10;
  const p3 = Math.round(sigmoid(L3) * 1000) / 10;
  const p4 = Math.round(sigmoid(L4) * 1000) / 10;
  const p5 = Math.round(sigmoid(L5) * 1000) / 10;

  const impactStep1 = Math.round((p1 - p0) * 10) / 10;
  const impactStep2 = Math.round((p2 - p1) * 10) / 10;
  const impactStep3 = Math.round((p3 - p2) * 10) / 10;
  const impactStep4 = Math.round((p4 - p3) * 10) / 10;
  const impactStep5 = Math.round((p5 - p4) * 10) / 10;

  // Bounded marginal per-article impact attribution (prevents near-zero denominator blow-up
  // when opposing bullish & bearish headlines cancel out)
  const probSlopeAtL3 = (p3 / 100) * (1 - p3 / 100) * 100; // d(pct)/d(logOdds)
  const rawMarginalPcts = articleImpacts.map(({ contribution }) => {
    const standaloneLogOdds = Math.tanh(contribution * 0.42) * newsCap;
    return standaloneLogOdds * probSlopeAtL3;
  });
  const sumRawMarginal = rawMarginalPcts.reduce((acc, v) => acc + v, 0);
  const absRawMarginal = rawMarginalPcts.reduce((acc, v) => acc + Math.abs(v), 0);

  const enrichedArticles: NewsCatalyst[] = correlatedCatalysts.map((cat, idx) => {
    const externalArtPct = externalFusion?.articleImpacts?.[cat.articleId];
    if (typeof externalArtPct === 'number' && Number.isFinite(externalArtPct)) {
      return { ...cat, modelImpactPctPts: Math.round(externalArtPct * 10) / 10 };
    }
    let artPct = rawMarginalPcts[idx] ?? 0;
    // Gently damp toward exact impactStep4 when all articles push the same direction
    if (
      Math.abs(sumRawMarginal) > 0.25 &&
      Math.abs(impactStep4) > 0.05 &&
      Math.sign(sumRawMarginal) === Math.sign(impactStep4) &&
      Math.abs(sumRawMarginal) >= absRawMarginal * 0.6
    ) {
      const damp = Math.min(1.15, Math.abs(impactStep4) / Math.abs(sumRawMarginal));
      artPct *= damp;
    }
    const maxSingleArticlePts = hasFullHistory ? 5.5 : 8.0;
    artPct = Math.max(-maxSingleArticlePts, Math.min(maxSingleArticlePts, artPct));
    return {
      ...cat,
      modelImpactPctPts: Math.round(artPct * 10) / 10,
    };
  });

  const upProbabilityPct = p5;
  const peerOutperformProbPct = hasFullHistory
    ? Math.round(sigmoid(alphaEval.calibratedScore + newsLogOdds * 0.5) * 1000) / 10
    : Math.round(sigmoid((priceChangePercent24h - techSectorMeanChange) * 0.08 + newsLogOdds * 0.5) * 1000) / 10;
  const highVolRegimeProbPct = hasFullHistory
    ? Math.round(volRegEval.calibratedProbability * 1000) / 10
    : Math.round(Math.min(95, Math.max(15, (ind.realizedVol20d / 60) * 100)) * 10) / 10;

  const forecastVolAnnualized = hasFullHistory
    ? Math.round(Math.min(130, Math.max(12, Math.exp(predLogVol))) * 10) / 10
    : ind.realizedVol20d;

  const edge = (upProbabilityPct - 50) / 50;
  const monthlySigmaPct = Math.min(22, Math.max(5, forecastVolAnnualized / Math.sqrt(12)));
  const expectedReturn30dPct =
    Math.round(Math.max(-18, Math.min(18, edge * monthlySigmaPct * 0.75)) * 10) / 10;
  const expectedReturn5dPct =
    Math.round(expectedReturn30dPct * Math.sqrt(5 / 21) * 10) / 10;
  const predictedDirection: 'UP' | 'DOWN' | 'FLAT' =
    upProbabilityPct >= 52.5 && expectedReturn30dPct > 0
      ? 'UP'
      : upProbabilityPct <= 47.5 && expectedReturn30dPct < 0
        ? 'DOWN'
        : 'FLAT';

  const normalizedSignal = Math.round(Math.max(-1, Math.min(1, (upProbabilityPct - 50) / 28)) * 100) / 100;
  const expected30dChannel = calculate30dChannel(
    currentPrice,
    ind.dailyVol,
    normalizedSignal,
    forecastVolAnnualized,
    expectedReturn30dPct
  );
  const forecastCone = generateForecastConePoints(
    currentPrice,
    expectedReturn5dPct,
    expectedReturn30dPct,
    forecastVolAnnualized,
    context?.startDate
  );

  // Dynamic per-stock feature importance (derived from actual Tree-Path + News + Vol contributions)
  const rawImpNews = Math.abs(deltaStep4) + Math.min(0.18, correlatedCatalysts.length * 0.025);
  const rawImpVol = Math.abs(deltaStep1) + Math.abs((attr[7] ?? 0) + (attr[8] ?? 0)) + (highVolRegimeProbPct / 100) * 0.14;
  const rawImpMom = Math.abs(deltaStep2) + Math.abs(deltaStep3) + 0.08;
  const rawImpDispatch = Math.min(0.25, correlatedCatalysts.length * 0.03) + Math.abs(attr[11] ?? 0) + 0.04;
  const rawImpOpen = (paperVelocityScore * 0.12) + Math.abs(benchmarkLogOdds) + 0.04;
  const impTotal = Math.max(0.01, rawImpNews + rawImpVol + rawImpMom + rawImpDispatch + rawImpOpen);

  const wNews = Math.round((rawImpNews / impTotal) * 100) / 100;
  const wMom = Math.round((rawImpMom / impTotal) * 100) / 100;
  const wVol = Math.round((rawImpVol / impTotal) * 100) / 100;
  const wDisp = Math.round((rawImpDispatch / impTotal) * 100) / 100;
  const wOpen = Math.max(0.01, Math.round((1 - (wNews + wMom + wVol + wDisp)) * 100) / 100);

  // SMA trend classification (incorporates multi-horizon SMA-20/50/200 when full history is present)
  const sma5 = ind.sma5;
  const sma15 = ind.sma15;
  let smaTrend: 'UPWARD_EXPANSION' | 'NEUTRAL_FLAT' | 'DOWNWARD_DRIFT' = 'NEUTRAL_FLAT';
  if (
    hasFullHistory
      ? (ind.distSma20Pct > 1.2 && sma5 >= ind.sma20) || ind.trendStrength >= 0.35
      : sma5 > sma15 * 1.012
  ) {
    smaTrend = 'UPWARD_EXPANSION';
  } else if (
    hasFullHistory
      ? (ind.distSma20Pct < -1.2 && sma5 <= ind.sma20) || ind.trendStrength <= -0.35
      : sma5 < sma15 * 0.988
  ) {
    smaTrend = 'DOWNWARD_DRIFT';
  }

  // Trajectory & Risk Assignment
  const momentum = priceChangePercent24h;
  const isConflictSwing =
    (momentum < -1.5 && avgSentiment > 0.25) || (momentum > 2.5 && avgSentiment < -0.15);
  const isHighVolatility =
    Math.abs(momentum) >= 4.0 ||
    isConflictSwing ||
    (hasFullHistory && highVolRegimeProbPct >= 75 && forecastVolAnnualized > 58);

  let trajectory: ModelTrajectory = 'RANGE_BOUND_ACCUMULATION';
  let riskLevel: RiskLevel = 'MEDIUM';
  let thesis = '';

  if (isHighVolatility) {
    trajectory = 'HIGH_VOLATILITY_CHURN';
    riskLevel = 'EXTREME';
    thesis = `${resolvedCompanyName} is experiencing sharp turbulence (${momentum >= 0 ? '+' : ''}${momentum.toFixed(2)}% today, ${forecastVolAnnualized.toFixed(1)}% forecast annualized vol). The XGBoost v3 ensemble estimates ${upProbabilityPct.toFixed(0)}% upside odds over 5 trading days, while flagging elevated swing risk.`;
  } else if (upProbabilityPct >= 53.5 && normalizedSignal > 0.12) {
    trajectory = 'BULLISH_EXPANSION';
    riskLevel = forecastVolAnnualized > 48 || momentum > 3.0 ? 'HIGH' : 'MEDIUM';
    thesis = `The calibrated XGBoost v3 model tilts bullish for ${resolvedCompanyName} (${upProbabilityPct.toFixed(0)}% upside odds over 5 trading days). ${impactStep4 > 0.5 ? 'Positive news flow reinforces' : 'Multi-horizon trend structure and sector positioning support'} upward follow-through.`;
  } else if (upProbabilityPct <= 46.5 || (momentum < -2.0 && upProbabilityPct < 52)) {
    trajectory = 'BEARISH_CONTRACTION';
    riskLevel = momentum < -4.0 || forecastVolAnnualized > 55 ? 'EXTREME' : 'HIGH';
    thesis = `The calibrated XGBoost v3 model tilts cautious/bearish for ${resolvedCompanyName} (${upProbabilityPct.toFixed(0)}% upside odds vs ${(100 - upProbabilityPct).toFixed(0)}% downside odds). ${impactStep4 < -0.5 ? 'Negative news catalysts add downward pressure alongside' : 'Trend weakness and selling pressure weigh on'} near-term price action.`;
  } else {
    trajectory = 'RANGE_BOUND_ACCUMULATION';
    riskLevel = forecastVolAnnualized < 38 && Math.abs(momentum) < 1.5 ? 'LOW' : 'MEDIUM';
    thesis = `The calibrated XGBoost v3 ensemble sees balanced, near-coin-flip odds for ${resolvedCompanyName} (${upProbabilityPct.toFixed(0)}% up / ${(100 - upProbabilityPct).toFixed(0)}% down). No strong directional edge outweighs normal market noise right now.`;
  }

  const volPenalty = forecastVolAnnualized > 55 ? 5 : forecastVolAnnualized < 26 ? -3 : 0;
  const confidencePercent = Math.min(
    94,
    Math.max(50, Math.round(50 + Math.abs(upProbabilityPct - 50) * 1.45 - volPenalty))
  );

  // Build Easy-to-Read 5-Stage Glass-Box Decision Tree (v3 with historical trend structure)
  const macroCalm = macro.vixLevel < 20 && ind.vixZScore <= 0.08;
  const macroStress = macro.vixLevel >= 26 || ind.vixZScore >= 0.18;
  const step1: DecisionTreeStep = {
    id: 'MARKET_MOOD',
    stepNumber: 1,
    title: 'Market Mood & Fear Gauge',
    question: 'Is Wall Street calm or panicking right now?',
    measuredSummary: `Fear Index (VIX) is ${macro.vixLevel.toFixed(1)} (${ind.vixZScore >= 0 ? '+' : ''}${(ind.vixZScore * 100).toFixed(0)}% vs 20-day avg)`,
    technicalDetail: `VIX=${macro.vixLevel.toFixed(2)}, VIX Z=${(ind.vixZScore * 100).toFixed(1)}%, QQQ 5d=${macro.qqqChange5dPct.toFixed(1)}%`,
    impactPctPts: impactStep1,
    runningProbabilityPct: p1,
    sentiment: sentimentOfDelta(impactStep1),
    chosenBranch: {
      label: macroStress
        ? 'High Market Fear (VIX Elevated)'
        : macroCalm
          ? 'Calm Market Environment'
          : 'Mixed / Cautious Market',
      condition: macroStress
        ? 'VIX ≥ 26 or surging'
        : macroCalm
          ? 'VIX < 20 and stable'
          : 'VIX 20–26',
      explanation: macroStress
        ? `Fear is elevated across tech equities (VIX ${macro.vixLevel.toFixed(1)}), shifting macro odds by ${impactStep1 >= 0 ? '+' : ''}${impactStep1.toFixed(1)} pts.`
        : macroCalm
          ? `Broad market volatility is low and orderly, adjusting baseline odds by ${impactStep1 >= 0 ? '+' : ''}${impactStep1.toFixed(1)} pts.`
          : `Market mood is moderately cautious, adjusting odds by ${impactStep1 >= 0 ? '+' : ''}${impactStep1.toFixed(1)} pts.`,
      isTaken: true,
      impactPctPts: impactStep1,
    },
    alternativeBranch: {
      label: macroStress ? 'Calm Market (VIX < 20)' : 'High Fear Spike (VIX ≥ 26)',
      condition: macroStress ? 'VIX < 20' : 'VIX ≥ 26',
      explanation: macroStress
        ? 'If market fear cooled below VIX 20, macro regime pressure would revert toward neutral baseline.'
        : 'If VIX spiked sharply above 26, elevated macro volatility would weigh more heavily on regime odds.',
      isTaken: false,
    },
  };

  const trendUp =
    ind.trendStrength >= 0.2 ||
    (ind.distSma50Pct > 1.5 && ind.distSma200Pct > 0 && ind.upVolRatio5d >= 0.5);
  const trendDown =
    ind.trendStrength <= -0.2 ||
    (ind.distSma50Pct < -2.0 && ind.distSma20Pct < -1.0) ||
    ind.relSector5dPct < -3.0;
  const pos52wPct = Math.round(ind.pos52w * 100);
  const trendScore100 = Math.round(ind.trendStrength * 100);

  const step2: DecisionTreeStep = {
    id: 'PRICE_TREND',
    stepNumber: 2,
    title: 'Historical Trend & Structure',
    question: 'Does the multi-month trend (SMA 20/50/200 & 52W position) favor buyers?',
    measuredSummary: hasFullHistory
      ? `Trend score ${trendScore100 >= 0 ? '+' : ''}${trendScore100} · ${ind.distSma50Pct >= 0 ? '+' : ''}${ind.distSma50Pct.toFixed(1)}% vs SMA-50 · 63d: ${ind.return63dPct >= 0 ? '+' : ''}${ind.return63dPct.toFixed(1)}% · 52W pos: ${pos52wPct}%`
      : `Price is ${ind.distSma20Pct >= 0 ? '+' : ''}${ind.distSma20Pct.toFixed(1)}% vs 20-day avg · ${(ind.upVolRatio5d * 100).toFixed(0)}% green-day volume`,
    technicalDetail: `SMA20=${ind.distSma20Pct.toFixed(1)}%, SMA50=${ind.distSma50Pct.toFixed(1)}%, SMA200=${ind.distSma200Pct.toFixed(1)}%, 20/50=${ind.sma20vs50Pct.toFixed(1)}%, 63d=${ind.return63dPct.toFixed(1)}%, 52W=${pos52wPct}%, trend=${trendScore100}`,
    impactPctPts: impactStep2,
    runningProbabilityPct: p2,
    sentiment: sentimentOfDelta(impactStep2),
    chosenBranch: {
      label: trendUp
        ? 'Constructive Multi-Month Uptrend'
        : trendDown
          ? 'Structural Downtrend / Lagging Peers'
          : 'Consolidating / Balanced Trend',
      condition: trendUp
        ? 'Positive SMA 20/50/200 alignment'
        : trendDown
          ? 'Below SMA 50/200 or lagging sector'
          : 'Near key moving averages',
      explanation: trendUp
        ? `${normalizedSym} holds constructive multi-horizon structure (${ind.distSma50Pct >= 0 ? '+' : ''}${ind.distSma50Pct.toFixed(1)}% vs SMA-50, ${pos52wPct}% of 52W range, 63d ${ind.return63dPct >= 0 ? '+' : ''}${ind.return63dPct.toFixed(1)}%), contributing ${impactStep2 >= 0 ? '+' : ''}${impactStep2.toFixed(1)} pts.`
        : trendDown
          ? `${normalizedSym} trades in weaker structural positioning (${ind.distSma50Pct >= 0 ? '+' : ''}${ind.distSma50Pct.toFixed(1)}% vs SMA-50, ${pos52wPct}% of 52W range, 63d ${ind.return63dPct >= 0 ? '+' : ''}${ind.return63dPct.toFixed(1)}%), adjusting odds by ${impactStep2 >= 0 ? '+' : ''}${impactStep2.toFixed(1)} pts.`
          : `Moving averages (20/50/200d) and 63-day momentum are balanced near equilibrium (${impactStep2 >= 0 ? '+' : ''}${impactStep2.toFixed(1)} pts).`,
      isTaken: true,
      impactPctPts: impactStep2,
    },
    alternativeBranch: {
      label: trendDown ? 'Constructive Uptrend Above SMA-50/200' : 'Structural Breakdown Below SMA-50',
      condition: trendDown ? 'Above SMA-50 & rising 63d trend' : 'Below SMA-50 & weak 52W pos',
      explanation: trendDown
        ? 'Reclaiming the 50-day and 200-day moving averages with positive 63-day momentum would strengthen trend support.'
        : 'Losing the 50-day moving average alongside fading 63-day momentum would weaken structural odds.',
      isTaken: false,
    },
  };

  const isOversold = ind.rsi5 <= 32 || ind.zRet5 <= -1.2;
  const isOverbought = ind.rsi5 >= 70 || ind.zRet5 >= 1.2;
  const step3: DecisionTreeStep = {
    id: 'STRETCH_CHECK',
    stepNumber: 3,
    title: '5-Day Overbought / Oversold Check',
    question: 'Did the price drop or rally too fast in the last 5 days?',
    measuredSummary: `5-day move: ${ind.return5dPct >= 0 ? '+' : ''}${ind.return5dPct.toFixed(1)}% (${ind.zRet5 >= 0 ? '+' : ''}${ind.zRet5.toFixed(2)}σ) · 5-day RSI: ${ind.rsi5.toFixed(0)}`,
    technicalDetail: `zRet5=${ind.zRet5.toFixed(2)}σ, BB%B=${(ind.bbPctB * 100).toFixed(0)}%, RSI5=${ind.rsi5.toFixed(1)}, zRet1=${ind.zRet1.toFixed(2)}σ`,
    impactPctPts: impactStep3,
    runningProbabilityPct: p3,
    sentiment: sentimentOfDelta(impactStep3),
    chosenBranch: {
      label: isOversold
        ? 'Oversold Stretch (Snapback Zone)'
        : isOverbought
          ? 'Overheated Rally (Pullback Risk)'
          : 'Normal Price Range',
      condition: isOversold
        ? '5d RSI ≤ 32 or drop > 1.2σ'
        : isOverbought
          ? '5d RSI ≥ 70 or jump > 1.2σ'
          : 'Within normal 5-day band',
      explanation: isOversold
        ? `Because ${normalizedSym} dropped sharply over the past 5 days (RSI-5: ${ind.rsi5.toFixed(0)}), the model recognizes short-term oversold stretch (${impactStep3 >= 0 ? '+' : ''}${impactStep3.toFixed(1)} pts).`
        : isOverbought
          ? `After a rapid 5-day surge (RSI-5: ${ind.rsi5.toFixed(0)}), the model applies a short-term cooling adjustment (${impactStep3 >= 0 ? '+' : ''}${impactStep3.toFixed(1)} pts).`
          : `Recent 5-day movement is inside normal bands, keeping mean-reversion pressure modest (${impactStep3 >= 0 ? '+' : ''}${impactStep3.toFixed(1)} pts).`,
      isTaken: true,
      impactPctPts: impactStep3,
    },
    alternativeBranch: {
      label: isOversold ? 'Overheated Rally (RSI-5 ≥ 70)' : 'Deep Oversold Dip (RSI-5 ≤ 32)',
      condition: isOversold ? 'RSI-5 ≥ 70' : 'RSI-5 ≤ 32',
      explanation: isOversold
        ? 'If the stock had surged rapidly instead, short-term pullback pressure would subtract points.'
        : 'A sharp multi-day selloff into oversold territory historically raises short-term bounce odds.',
      isTaken: false,
    },
  };

  const hasNews = enrichedArticles.length > 0 || externalFusion !== undefined;
  const catalystTagSuffix = externalFusion?.dominantCatalyst ? ` · Focus: ${externalFusion.dominantCatalyst}` : '';
  const step4: DecisionTreeStep = {
    id: 'NEWS_CATALYSTS',
    stepNumber: 4,
    title: 'Breaking Financial & AI News',
    question: 'What are today’s financial headlines and AI papers saying?',
    measuredSummary: hasNews
      ? `${enrichedArticles.length} linked ${enrichedArticles.length === 1 ? 'article' : 'articles'} · Avg tone: ${avgSentiment >= 0.12 ? 'Bullish' : avgSentiment <= -0.12 ? 'Bearish' : 'Mixed/Neutral'} (${avgSentiment >= 0 ? '+' : ''}${avgSentiment.toFixed(2)})${catalystTagSuffix}`
      : '0 direct company headlines matched right now',
    technicalDetail: `n=${enrichedArticles.length}, decayedSentiment=${avgSentiment.toFixed(2)}, newsLogOdds=${newsLogOdds.toFixed(3)}, paperVel=${paperVelocityScore.toFixed(2)}`,
    impactPctPts: impactStep4,
    runningProbabilityPct: p4,
    sentiment: sentimentOfDelta(impactStep4),
    chosenBranch: {
      label: !hasNews
        ? 'No Active News Catalysts'
        : impactStep4 >= 0.5
          ? 'Net Positive News Catalysts'
          : impactStep4 <= -0.5
            ? 'Net Negative / Risk Headlines'
            : 'Mixed or Neutral News Coverage',
      condition: !hasNews
        ? '0 matched headlines'
        : impactStep4 >= 0.5
          ? 'Positive weighted sentiment'
          : impactStep4 <= -0.5
            ? 'Negative weighted sentiment'
            : 'Balanced headlines',
      explanation: !hasNews
        ? `No recent breaking headlines or research papers directly matched ${resolvedCompanyName}, so news adds 0.0 percentage points.`
        : impactStep4 >= 0.5
          ? `Recent coverage is predominantly constructive, lifting upside probability by +${impactStep4.toFixed(1)} pts.`
          : impactStep4 <= -0.5
            ? `Recent headlines contain clear risk or negative catalysts, pulling upside odds down by ${impactStep4.toFixed(1)} pts.`
            : `Headlines balance positive and negative themes, leaving news impact near zero (${impactStep4 >= 0 ? '+' : ''}${impactStep4.toFixed(1)} pts).`,
      isTaken: true,
      impactPctPts: impactStep4,
    },
    alternativeBranch: {
      label: impactStep4 < 0 ? 'Positive Product / Earnings News' : 'Regulatory / Negative News Shock',
      condition: impactStep4 < 0 ? 'Bullish headlines' : 'Bearish headlines',
      explanation: impactStep4 < 0
        ? 'Strong earnings beats, product demand wins, or cleared probes would swing this branch positive.'
        : 'Surprise probes, export bans, or earnings misses would subtract points here.',
      isTaken: false,
    },
    evidenceArticles: enrichedArticles,
  };

  const highVolFlag = highVolRegimeProbPct >= 55 || forecastVolAnnualized >= 45;
  const step5: DecisionTreeStep = {
    id: 'SECTOR_RISK',
    stepNumber: 5,
    title: 'Volatility, Volume & AI Lab Edge',
    question: 'Are price swings stable or choppy, and is there an AI lab edge?',
    measuredSummary: `Forecast swing: ${forecastVolAnnualized.toFixed(0)}%/yr · Volume today: ${ind.rvol20.toFixed(2)}x avg${benchmarkRank ? ` · #${benchmarkRank.rank} AI Model` : ''}`,
    technicalDetail: `ATR=${ind.atr14Pct.toFixed(2)}%, vol20=${ind.realizedVol20d.toFixed(1)}%, rvol=${ind.rvol20.toFixed(2)}x, pHiVol=${highVolRegimeProbPct.toFixed(0)}%`,
    impactPctPts: impactStep5,
    runningProbabilityPct: p5,
    sentiment: sentimentOfDelta(impactStep5),
    chosenBranch: {
      label: highVolFlag
        ? 'Elevated Volatility Regime'
        : 'Steady Volume & Volatility',
      condition: highVolFlag ? 'High Vol Prob ≥ 55% or Vol ≥ 45%' : 'Normal Volatility Regime',
      explanation: highVolFlag
        ? `${normalizedSym} carries ${highVolRegimeProbPct.toFixed(0)}% probability of wide price swings (~${forecastVolAnnualized.toFixed(0)}% annualized), widening the 30-day target cone (${impactStep5 >= 0 ? '+' : ''}${impactStep5.toFixed(1)} pts).`
        : `Trading volume (${ind.rvol20.toFixed(2)}x normal) and volatility (~${forecastVolAnnualized.toFixed(0)}%/yr) remain orderly${benchmarkRank ? ` with ${benchmarkRank.modelName} ranked #${benchmarkRank.rank} on Artificial Analysis` : ''} (${impactStep5 >= 0 ? '+' : ''}${impactStep5.toFixed(1)} pts).`,
      isTaken: true,
      impactPctPts: impactStep5,
    },
    alternativeBranch: {
      label: highVolFlag ? 'Calm Low-Volatility Regime' : 'High-Volatility Turbulence Spike',
      condition: highVolFlag ? 'Vol < 35%/yr' : 'Vol ≥ 45%/yr',
      explanation: highVolFlag
        ? 'Quieter daily swings would tighten the expected 30-day price cone.'
        : 'A volume spike alongside wide intraday swings would widen risk bounds.',
      isTaken: false,
    },
  };

  const steps = [step1, step2, step3, step4, step5];

  // Build Bullish vs Bearish Tug-of-War lists
  const allFactors: FactorImpactItem[] = [
    {
      id: 'macro',
      label: step1.chosenBranch.label,
      plainExplanation: step1.measuredSummary,
      valueText: `VIX ${macro.vixLevel.toFixed(1)}`,
      impactPctPts: impactStep1,
      category: 'MACRO',
    },
    {
      id: 'trend',
      label: step2.chosenBranch.label,
      plainExplanation: step2.measuredSummary,
      valueText: hasFullHistory
        ? `Trend ${trendScore100 >= 0 ? '+' : ''}${trendScore100}`
        : `${ind.distSma20Pct >= 0 ? '+' : ''}${ind.distSma20Pct.toFixed(1)}% vs 20d`,
      impactPctPts: impactStep2,
      category: 'TREND',
    },
    {
      id: 'stretch',
      label: step3.chosenBranch.label,
      plainExplanation: step3.measuredSummary,
      valueText: `${ind.return5dPct >= 0 ? '+' : ''}${ind.return5dPct.toFixed(1)}% (5d)`,
      impactPctPts: impactStep3,
      category: 'STRETCH',
    },
    {
      id: 'news',
      label: step4.chosenBranch.label,
      plainExplanation: step4.measuredSummary,
      valueText: `${enrichedArticles.length} articles`,
      impactPctPts: impactStep4,
      category: 'NEWS',
    },
    {
      id: 'risk',
      label: step5.chosenBranch.label,
      plainExplanation: step5.measuredSummary,
      valueText: `${forecastVolAnnualized.toFixed(0)}% vol`,
      impactPctPts: impactStep5,
      category: 'RISK',
    },
  ];

  const bullishFactors = allFactors
    .filter((f) => f.impactPctPts > 0.05)
    .sort((a, b) => b.impactPctPts - a.impactPctPts);
  const bearishFactors = allFactors
    .filter((f) => f.impactPctPts < -0.05)
    .sort((a, b) => a.impactPctPts - b.impactPctPts);

  const featureAttributions: FeatureAttributionItem[] = DIRECTION_FEATURE_KEYS.map((key, idx) => {
    const val = extracted.directionVector[idx] ?? 0;
    const meta = FEATURE_META[key];
    const logOddsImpact = Math.round((attr[idx] ?? 0) * 10000) / 10000;
    const pctPtsImpact = logOddsToPctDelta(baseLogOdds, attr[idx] ?? 0);
    return {
      key,
      label: meta?.label || key,
      valueFormatted: meta ? meta.format(val) : val.toFixed(2),
      logOddsImpact,
      pctPtsImpact,
    };
  });

  if (Math.abs(newsLogOdds) > 0.0001 || enrichedArticles.length > 0 || externalFusion !== undefined) {
    featureAttributions.push({
      key: 'newsAlpha',
      label: 'Time-Decayed News & Research Alpha',
      valueFormatted: `${enrichedArticles.length} items (${avgSentiment >= 0 ? '+' : ''}${avgSentiment.toFixed(2)})`,
      logOddsImpact: Math.round(newsLogOdds * 10000) / 10000,
      pctPtsImpact: impactStep4,
    });
  }

  featureAttributions.sort((a, b) => Math.abs(b.logOddsImpact) - Math.abs(a.logOddsImpact));

  const verdictHeadline =
    trajectory === 'HIGH_VOLATILITY_CHURN'
      ? `Turbulent Swing Regime — ${upProbabilityPct.toFixed(0)}% Upside Odds`
      : upProbabilityPct >= 56
        ? `Moderately Bullish Setup (${upProbabilityPct.toFixed(0)}% Upside Odds)`
        : upProbabilityPct >= 53
          ? `Slight Bullish Lean (${upProbabilityPct.toFixed(0)}% Upside Odds)`
          : upProbabilityPct <= 44
            ? `Moderately Bearish Setup (${(100 - upProbabilityPct).toFixed(0)}% Downside Odds)`
            : upProbabilityPct <= 47
              ? `Slight Bearish Lean (${(100 - upProbabilityPct).toFixed(0)}% Downside Odds)`
              : `Balanced Toss-Up (${upProbabilityPct.toFixed(0)}% Up / ${(100 - upProbabilityPct).toFixed(0)}% Down)`;

  const topDriver = [...allFactors].sort((a, b) => Math.abs(b.impactPctPts) - Math.abs(a.impactPctPts))[0];
  const verdictSummary = `Starting from a ${p0.toFixed(0)}% calibrated baseline, ${steps.length} decision checkpoints move ${normalizedSym} to ${upProbabilityPct.toFixed(0)}% upside odds over the next 5 trading days. Biggest driver: ${topDriver.label} (${topDriver.impactPctPts >= 0 ? '+' : ''}${topDriver.impactPctPts.toFixed(1)} pts).`;

  const decisionTree: ExplainableDecisionTree = {
    baseProbabilityPct: p0,
    finalProbabilityPct: upProbabilityPct,
    horizonLabel: '5-Day Direction · 30-Day Forecast Cone',
    verdictHeadline,
    verdictSummary,
    steps,
    bullishFactors,
    bearishFactors,
    featureAttributions,
    trainedTrees: hasFullHistory ? dirEval.treeTraces : [],
  };

  const decisionPath = steps.map(
    (s) =>
      `Step ${s.stepNumber} (${s.title}): ${s.chosenBranch.label} — ${s.measuredSummary} (${s.impactPctPts >= 0 ? '+' : ''}${s.impactPctPts.toFixed(1)}% pts → ${s.runningProbabilityPct.toFixed(1)}%)`
  );

  return {
    trajectory,
    confidencePercent,
    signalScore: normalizedSignal,
    thesis,
    riskLevel,
    featureImportance: {
      newsSentiment: wNews,
      dispatchVolume: wDisp,
      priceMomentum: wMom,
      openSourcePressure: wOpen,
      volatility: wVol,
    },
    decisionPath,
    rsi14: ind.rsi14,
    smaTrend,
    sma5: ind.sma5,
    sma15: ind.sma15,
    relativeAlpha: Math.round((momentum - techSectorMeanChange) * 100) / 100,
    volatilityAnnualized: ind.realizedVol20d,
    expected30dChannel,
    paperVelocityScore,
    upProbabilityPct,
    predictedDirection,
    expectedReturn5dPct,
    expectedReturn30dPct,
    peerOutperformProbPct,
    highVolRegimeProbPct,
    forecastVolAnnualized,
    rsi5: ind.rsi5,
    sma20: ind.sma20,
    sma50: ind.sma50,
    sma200: ind.sma200,
    atr14Pct: ind.atr14Pct,
    rvol20: ind.rvol20,
    bbPctB: ind.bbPctB,
    return5dPct: ind.return5dPct,
    return21dPct: ind.return21dPct,
    ret63d: ind.return63dPct,
    distSma50: ind.distSma50Pct,
    distSma200: ind.distSma200Pct,
    sma20vs50: ind.sma20vs50Pct,
    pos52w: ind.pos52w,
    trendStrength: ind.trendStrength,
    macdHistNorm: ind.macdHistNorm,
    forecastCone,
    decisionTree,
  };
}
