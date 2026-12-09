/**
 * Institutional Financial & Tech News Sentiment + Catalyst Intelligence Engine.
 *
 * Designed for LatentSpace's Investing-First Tech Stock Platform (xgb-quant-v4.0):
 * - Aggressive clickbait / listicle / retail-opinion noise filtering (HARD_CATALYST / ANALYST_OR_SECTOR / OPINION_NOISE)
 * - Multi-word financial & tech phrase lexicon (span-masked to prevent double-counting)
 * - Negation & relief polarity-flip handling (with "not only" guard)
 * - Asymmetric contrast-clause weighting ("but/however" vs leading/medial "despite/although")
 * - Speculative / hedged language attenuation
 * - 8-category institutional catalyst taxonomy
 * - Multi-outlet high-authority consensus & confirmation scoring within 48h
 * - Exponential recency decay (~36h half-life), authority weighting, and DIRECT vs ECOSYSTEM weighting
 * - Calibrated, bounded log-odds delta [-0.45, +0.45] + price-regime interaction [-0.50, +0.50]
 */

export type CatalystCategory =
  | 'Earnings & Guidance'
  | 'Analyst Rating & Target'
  | 'AI & Product Launch'
  | 'Silicon & Supply Chain'
  | 'Cloud & Enterprise Deals'
  | 'M&A & Partnerships'
  | 'Regulatory, Legal & Tariffs'
  | 'Macro & Sector Flow';

export type SentimentLabel = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type SentimentMagnitude = 'HIGH' | 'MEDIUM' | 'LOW';
export type NewsMatchType = 'DIRECT' | 'ECOSYSTEM';
export type ArticleSignalTier = 'HARD_CATALYST' | 'ANALYST_OR_SECTOR' | 'OPINION_NOISE';

export const SIGNAL_TIER_WEIGHTS: Readonly<Record<ArticleSignalTier, number>> = {
  HARD_CATALYST: 1.0,
  ANALYST_OR_SECTOR: 0.75,
  OPINION_NOISE: 0.15,
};

export interface NewsArticleInput {
  id?: string;
  title: string;
  snippet?: string;
  sourceName?: string;
  publishedAt?: string | number;
  url?: string;
  authorityWeight?: number;
  matchType?: NewsMatchType;
  stream?: 'MARKET_NEWS' | 'AI_RESEARCH';
  impactLevel?: string;
}

export interface AnalyzeHeadlineOptions {
  sourceName?: string;
  authorityWeight?: number;
  matchType?: NewsMatchType;
}

export interface HeadlineSentimentResult {
  sentiment: number; // -1.0 to +1.0
  label: SentimentLabel;
  confidence: number; // 0.0 to 1.0
  catalystCategory: CatalystCategory;
  drivers: string[];
  magnitude: SentimentMagnitude;
}

export interface ScoredNewsCatalyst {
  id: string;
  title: string;
  snippet: string;
  sourceName: string;
  publishedAt: string;
  url: string;
  matchType: NewsMatchType;
  signalTier?: ArticleSignalTier;
  authorityWeight: number;
  recencyWeight: number;
  effectiveWeight: number;
  sentiment: number;
  label: SentimentLabel;
  confidence: number;
  magnitude: SentimentMagnitude;
  catalystCategory: CatalystCategory;
  drivers: string[];
  modelImpactPctPts: number;
  stream?: 'MARKET_NEWS' | 'AI_RESEARCH';
  impactLevel?: string;
}

export interface StockNewsFusionSignal {
  weightedSentiment: number; // -1.0 to +1.0
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  directCount: number;
  ecosystemCount: number;
  newsVelocityScore: number; // 0 to 100
  calibratedLogOddsDelta: number; // bounded [-0.45, +0.45]
  estimatedImpactPctPts: number; // bounded [-8.0, +8.0]
  dominantCatalyst: CatalystCategory;
  consensusScore?: number; // 0.0 to 1.0 multi-outlet independent confirmation
  hardCatalystCount?: number;
  noiseFilteredCount?: number;
  scoredArticles: ScoredNewsCatalyst[];
}

export interface MarketRegimeState {
  zRet5?: number;
  bbPctB?: number;
  volCompression?: number;
  rsi14?: number;
}

export type RegimeInteractionEffect =
  | 'BREAKOUT_CONFIRMATION'
  | 'SELL_THE_NEWS_DAMPED'
  | 'CAPITULATION_DAMPED'
  | 'NEUTRAL';

export interface RegimeAwareNewsDelta {
  adjustedLogOddsDelta: number; // bounded [-0.50, +0.50]
  estimatedImpactPctPts: number;
  multiplier: number;
  regimeEffect: RegimeInteractionEffect;
  interactionNote: string;
}

interface LexiconRule {
  pattern: RegExp;
  score: number; // positive = bullish, negative = bearish
  label: string;
  highImpact?: boolean;
}

interface ClauseSegment {
  text: string;
  weight: number;
}

interface MatchedSpan {
  start: number;
  end: number;
}

// ---------------------------------------------------------------------------
// 1. Phrase-first Financial & Tech Lexicon (ordered most-specific -> general)
// ---------------------------------------------------------------------------

const PHRASE_LEXICON: readonly LexiconRule[] = [
  // Strong Bullish — Earnings & Guidance
  { pattern: /\b(?:beats?|topped|tops|exceeds?|exceeded|crushes?|crushed|smashes?|smashed)\s+(?:[a-z0-9-]+\s+){0,2}(?:estimates?|expectations?|forecasts?|consensus|wall\s+street|revenue|earnings|eps|profit)\b/gi, score: 0.9, label: 'Beats estimates', highImpact: true },
  { pattern: /\b(?:earnings|revenue|eps|profit)\s+beat\b/gi, score: 0.85, label: 'Earnings beat', highImpact: true },
  { pattern: /\b(?:raises?|raised|hikes?|hiked|boosts?|boosted|lifts?|lifted)\s+(?:[a-z0-9-]+\s+){0,2}(?:guidance|outlook|forecast|forecasts)\b/gi, score: 0.92, label: 'Raises guidance', highImpact: true },
  { pattern: /\b(?:strong|upbeat|bullish|robust|better-than-expected)\s+(?:guidance|outlook|forecast|quarter|earnings|results)\b/gi, score: 0.8, label: 'Strong guidance', highImpact: true },
  { pattern: /\bblowout\s+(?:quarter|earnings|results|revenue)\b/gi, score: 0.92, label: 'Blowout quarter', highImpact: true },
  { pattern: /\brecord\s+(?:revenue|earnings|sales|profit|quarter|orders|backlog)\b/gi, score: 0.85, label: 'Record revenue', highImpact: true },
  { pattern: /\baccelerating\s+(?:growth|revenue|demand|adoption|sales)\b/gi, score: 0.8, label: 'Accelerating growth', highImpact: true },
  { pattern: /\b(?:margin\s+expansion|margins?\s+expand(?:ed|ing|s)?|expanding\s+margins?)\b/gi, score: 0.78, label: 'Margin expansion', highImpact: true },
  { pattern: /\b(?:stock\s+buyback|share\s+buyback|share\s+repurchase|buyback\s+program|dividend\s+(?:hike|increase|boost))\b/gi, score: 0.72, label: 'Capital return / buyback', highImpact: true },

  // Strong Bullish — Analyst Ratings & Price Targets
  { pattern: /\b(?:upgraded?|upgrades?)\s+(?:[a-z0-9-]+\s+){0,2}to\s+(?:strong\s+)?(?:buy|outperform|overweight)\b/gi, score: 0.85, label: 'Upgraded to Buy/Outperform', highImpact: true },
  { pattern: /\b(?:price\s+target\s+(?:raised|hiked|boosted|lifted|increased)|(?:raises?|raised|hikes?|hiked|boosts?|boosted|lifts?)\s+(?:[a-z0-9-]+\s+){0,2}price\s+target)\b/gi, score: 0.8, label: 'Price target raised', highImpact: true },
  { pattern: /\b(?:initiates?|initiated)\s+(?:coverage\s+)?(?:at|with)\s+(?:a\s+)?(?:buy|outperform|overweight)\b/gi, score: 0.72, label: 'Initiated at Buy' },
  { pattern: /\b(?:top\s+pick|conviction\s+buy|best\s+idea)\b/gi, score: 0.72, label: 'Analyst top pick' },

  // Strong Bullish — Tech, Silicon, Cloud & Partnerships
  { pattern: /\bhyperscaler\s+(?:demand|orders|spending|capex)\b/gi, score: 0.82, label: 'Hyperscaler demand', highImpact: true },
  { pattern: /\bai\s+(?:chip|chips|gpu|gpus|server|infrastructure)\s+(?:demand|boom|orders|surge)\b/gi, score: 0.85, label: 'AI chip demand', highImpact: true },
  { pattern: /\b(?:surging|soaring|insatiable|massive|strong|unprecedented)\s+(?:ai\s+)?demand\b/gi, score: 0.78, label: 'Strong demand', highImpact: true },
  { pattern: /\b(?:sold\s+out|supply\s+booked|order\s+backlog\s+(?:surges|grows|hits\s+record))\b/gi, score: 0.75, label: 'Capacity sold out' },
  { pattern: /\b(?:major\s+contract|multi-?billion(?:-dollar)?\s+(?:contract|deal|order|agreement)|wins?\s+(?:major\s+)?contract)\b/gi, score: 0.82, label: 'Major contract win', highImpact: true },
  { pattern: /\b(?:strategic\s+partnership|landmark\s+partnership|multi-?year\s+partnership)\b/gi, score: 0.72, label: 'Strategic partnership', highImpact: true },
  { pattern: /\bdesign\s+wins?\b/gi, score: 0.78, label: 'Design win', highImpact: true },
  { pattern: /\bfda\s+approval\b/gi, score: 0.88, label: 'FDA approval', highImpact: true },
  { pattern: /\b(?:gains?\s+market\s+share|market\s+share\s+gains?|taking\s+share)\b/gi, score: 0.7, label: 'Market share gains' },
  { pattern: /\b(?:case\s+dismissed|lawsuit\s+dismissed|wins?\s+antitrust|clears?\s+regulatory|regulatory\s+approval)\b/gi, score: 0.75, label: 'Regulatory clearance', highImpact: true },
  { pattern: /\bbreakthrough\b/gi, score: 0.72, label: 'Tech breakthrough', highImpact: true },

  // Strong Bearish — Earnings & Guidance
  { pattern: /\b(?:misses?|missed|falls?\s+short\s+of|fell\s+short\s+of|trails?|trailed)\s+(?:[a-z0-9-]+\s+){0,2}(?:estimates?|expectations?|forecasts?|consensus|wall\s+street|revenue|earnings|eps|profit)\b/gi, score: -0.9, label: 'Misses estimates', highImpact: true },
  { pattern: /\b(?:earnings|revenue|eps|profit)\s+miss\b/gi, score: -0.85, label: 'Earnings miss', highImpact: true },
  { pattern: /\b(?:cuts?|cut|lowers?|lowered|slashes?|slashed|trims?|trimmed|reduces?|reduced)\s+(?:[a-z0-9-]+\s+){0,3}(?:guidance|outlook|forecast|forecasts)\b/gi, score: -0.94, label: 'Cuts guidance', highImpact: true },
  { pattern: /\b(?:guidance|outlook|forecast)\s+(?:disappoints?|misses?|lags?|trails?|falls?\s+short)\b/gi, score: -0.9, label: 'Guidance disappoints', highImpact: true },
  { pattern: /\b(?:weak|soft|tepid|disappointing|muted|grim)\s+(?:guidance|outlook|forecast|quarter|earnings|results|demand)\b/gi, score: -0.8, label: 'Weak outlook', highImpact: true },
  { pattern: /\b(?:profit|revenue|earnings)\s+warning\b/gi, score: -0.9, label: 'Profit warning', highImpact: true },
  { pattern: /\b(?:margin\s+compression|margins?\s+(?:shrink|shrunk|compress|compressed|fall|fell|drop|dropped)|shrinking\s+margins?)\b/gi, score: -0.82, label: 'Margin compression', highImpact: true },
  { pattern: /\b(?:slowing|decelerating|stalling)\s+(?:growth|revenue|demand|sales|cloud\s+growth)\b/gi, score: -0.76, label: 'Slowing growth', highImpact: true },
  { pattern: /\b(?:order\s+cuts?|cancels?\s+orders?|canceled\s+orders?|inventory\s+glut|demand\s+slowdown)\b/gi, score: -0.82, label: 'Demand / order cuts', highImpact: true },

  // Strong Bearish — Analyst Downgrades & Price Target Cuts
  { pattern: /\b(?:downgraded?|downgrades?)\s+(?:[a-z0-9-]+\s+){0,2}to\s+(?:strong\s+)?(?:sell|underperform|underweight)\b/gi, score: -0.88, label: 'Downgraded to Sell/Underperform', highImpact: true },
  { pattern: /\b(?:downgraded?|downgrades?)\s+(?:[a-z0-9-]+\s+){0,2}to\s+(?:hold|neutral|equal[- ]weight)\b/gi, score: -0.62, label: 'Downgraded to Hold/Neutral', highImpact: true },
  { pattern: /\b(?:price\s+target\s+(?:cut|lowered|slashed|trimmed|reduced)|(?:cuts?|cut|lowers?|lowered|slashes?|slashed|trims?)\s+(?:[a-z0-9-]+\s+){0,2}price\s+target)\b/gi, score: -0.8, label: 'Price target cut', highImpact: true },

  // Strong Bearish — Regulatory, Legal, Tariffs & Geopolitics
  { pattern: /\b(?:export\s+ban|chip\s+ban|trade\s+ban)\b/gi, score: -0.9, label: 'Export ban', highImpact: true },
  { pattern: /\b(?:export\s+restrictions?|export\s+controls?|chip\s+restrictions?)\b/gi, score: -0.84, label: 'Export restrictions', highImpact: true },
  { pattern: /\b(?:antitrust\s+(?:lawsuit|breakup|suit|case|probe|investigation|crackdown|charges))\b/gi, score: -0.86, label: 'Antitrust action', highImpact: true },
  { pattern: /\b(?:doj|ftc|eu)\s+(?:probe|investigation|lawsuit|suit|crackdown|fine)\b/gi, score: -0.84, label: 'Regulatory probe/lawsuit', highImpact: true },
  { pattern: /\b(?:sec\s+investigation|sec\s+probe|accounting\s+probe|accounting\s+irregularities|fraud\s+investigation)\b/gi, score: -0.92, label: 'SEC / accounting probe', highImpact: true },
  { pattern: /\b(?:new\s+tariffs?|tariff\s+(?:hike|threat|impact|headwind)|tariffs?)\b/gi, score: -0.72, label: 'Tariff headwind', highImpact: true },

  // Strong Bearish — Cyber, Operations, Layoffs, Delays & Recalls
  { pattern: /\b(?:data\s+breach|cyberattack|ransomware\s+attack|massive\s+hack)\b/gi, score: -0.85, label: 'Data breach / cyberattack', highImpact: true },
  { pattern: /\b(?:massive\s+outage|global\s+outage|major\s+outage|widespread\s+outage|service\s+outage)\b/gi, score: -0.8, label: 'Major outage', highImpact: true },
  { pattern: /\b(?:mass\s+layoffs?|layoffs?|job\s+cuts?|workforce\s+reduction)\b/gi, score: -0.68, label: 'Layoffs / job cuts', highImpact: true },
  { pattern: /\b(?:production\s+delay|shipment\s+delay|launch\s+delay|chip\s+delay|yield\s+issues?|overheating\s+issues?)\b/gi, score: -0.78, label: 'Production / launch delay', highImpact: true },
  { pattern: /\b(?:product\s+recall|safety\s+recall|massive\s+recall|recalls?\s+\d+)\b/gi, score: -0.82, label: 'Product recall', highImpact: true },
  { pattern: /\b(?:loses?\s+market\s+share|losing\s+share|share\s+loss)\b/gi, score: -0.72, label: 'Market share loss' },
];

const SINGLE_WORD_LEXICON: readonly LexiconRule[] = [
  // Bullish single words
  { pattern: /\b(?:surges?|surged|soars?|soared|skyrockets?|skyrocketed)\b/gi, score: 0.52, label: 'Price/metric surge' },
  { pattern: /\b(?:rallies|rallied|rally|jumps?|jumped|rebounds?|rebounded)\b/gi, score: 0.44, label: 'Rally / rebound' },
  { pattern: /\b(?:outperforms?|outperformed|outperform|upgraded|upgrades)\b/gi, score: 0.55, label: 'Outperform / upgrade' },
  { pattern: /\b(?:bullish|optimistic|upbeat|resilient|blockbuster)\b/gi, score: 0.45, label: 'Bullish tone' },
  { pattern: /\b(?:accelerates?|accelerated|expands?|expanded|ramps?|ramped)\b/gi, score: 0.35, label: 'Expansion / ramp' },
  { pattern: /\b(?:profitable|profitability|oversubscribed|milestone)\b/gi, score: 0.4, label: 'Profitability / milestone' },
  { pattern: /\b(?:beats?|beating|exceeds?|exceeded)\b/gi, score: 0.48, label: 'Outperformance' },

  // Bearish single words
  { pattern: /\b(?:plunges?|plunged|plummets?|plummeted|tumbles?|tumbled|crashes?|crashed|craters?|cratered)\b/gi, score: -0.58, label: 'Sharp selloff' },
  { pattern: /\b(?:slumps?|slumped|sinks?|sank|slides?|slid|drops?|dropped|sell-?off)\b/gi, score: -0.45, label: 'Decline / selloff' },
  { pattern: /\b(?:downgraded|downgrades|underperforms?|underperformed|bearish)\b/gi, score: -0.55, label: 'Downgrade / bearish' },
  { pattern: /\b(?:headwinds?|shortfall|weakness|disappoints?|disappointed|disappointing)\b/gi, score: -0.48, label: 'Headwind / shortfall' },
  { pattern: /\b(?:lawsuit|lawsuits|sued|fined|penalty|penalties|subpoena|sanctions?)\b/gi, score: -0.55, label: 'Legal / regulatory risk' },
  { pattern: /\b(?:investigation|investigations|probe|probes|crackdown)\b/gi, score: -0.52, label: 'Investigation / probe' },
  { pattern: /\b(?:delay|delays|delayed|recall|recalls|recalled|outage|outages|breach|bottleneck|bottlenecks)\b/gi, score: -0.55, label: 'Operational setback', highImpact: true },
  { pattern: /\b(?:misses?|missed|missing|declines?|declined|contraction|slashed|slashes)\b/gi, score: -0.46, label: 'Contraction / miss' },
];

// Negation patterns evaluated in the local window immediately preceding a matched span
const HARD_NEGATION_RE =
  /\b(?:not|never|no|without|fails?\s+to|failed\s+to|failing\s+to|unable\s+to|falls?\s+short\s+of|fell\s+short\s+of|no\s+signs?\s+of|lacks?|lacking|cannot|can't|won't|didn't|doesn't|isn't|aren't|wasn't|weren't)\b/i;

const NOT_ONLY_GUARD_RE = /\bnot\s+only\b/i;

const RELIEF_NEGATION_RE =
  /\b(?:avoids?|avoided|avoiding|escapes?|escaped|dodges?|dodged|dismisses?|dismissed|clears?|cleared|resolves?|resolved|ends?|ended|lifts?|lifted|eases?|eased|blocks?|blocked|overturns?|overturned|drops?|dropped)\b/i;

const DENIAL_NEGATION_RE = /\b(?:denies|denied|denying|refutes?|refuted|rejects?|rejected|disputes?|disputed)\b/i;

// Hedging / speculative attenuators
const STRONG_HEDGE_RE =
  /\b(?:rumored|rumoured|rumors?|rumours?|speculation|speculated|unconfirmed|allegedly|chatter|hearsay)\b/i;
const MILD_HEDGE_RE =
  /\b(?:could|may|might|reportedly|sources\s+say|considering|exploring|weighs?|weighing|potentially|potential|possibly|possible|expected\s+to|likely\s+to)\b/i;

// ---------------------------------------------------------------------------
// 1b. Clickbait / Listicle / Opinion Noise Tiering & Outlet Normalization
// ---------------------------------------------------------------------------

const OPINION_NOISE_PUBLISHERS_RE =
  /\b(?:motley\s+fool|24\/7\s*wall\s*st\.?|24\/7\s*wall\s*street|investorplace|zacks|simply\s+wall\s*st\.?|insider\s+monkey|gobankingrates|smartasset|seeking\s+alpha|benzinga\s+insights|tipranks|gurufocus|fool\.com)\b/i;

const OPINION_NOISE_HEADLINE_PATTERNS: readonly RegExp[] = [
  // Personal portfolio & hypothetical investment clickbait
  /\byour\s+\$[\d,.]+[kmb]?\b/i,
  /\bif\s+you(?:'d|\s+had)?\s+invested\s+\$?[\d,.]+/i,
  /\bhow\s+much\s+(?:would|could)\s+\$?[\d,.]+/i,
  /\bturn\s+\$[\d,.]+\s+into\b/i,
  /\b(?:millionaire[- ]maker|make\s+you\s+a\s+millionaire|retire\s+(?:early|rich|a\s+millionaire))\b/i,
  // Retail buy/sell/hold advice questions
  /\bshould\s+you\s+(?:buy|sell|hold|invest\s+in)\b/i,
  /\bis\s+(?:it\s+)?too\s+late\s+to\s+(?:buy|invest)\b/i,
  /\bis\s+[a-z0-9.&'\-\s]{1,28}\s+(?:stock\s+)?a\s+(?:buy|sell|good\s+buy|screaming\s+buy|no-brainer)\b/i,
  /\b(?:buy|sell|hold)\s+[a-z0-9.&'\-\s]{1,24}\s+stock\s+(?:now|right\s+now|today|before\s+\d{4})\b/i,
  /\btime\s+to\s+(?:buy|sell|dump|load\s+up\s+on)\b/i,
  /\bbetter\s+(?:ai\s+|tech\s+|growth\s+)?(?:buy|stock)\s*:/i,
  // Listicles & retail superlatives
  /^\s*(?:top\s+)?\d+\s+(?:[a-z]+\s+){0,3}(?:stocks?|etfs?|picks?|reasons?|things?)\s+to\s+(?:buy|sell|hold|watch|avoid|own|know)\b/i,
  /\b\d+\s+(?:ai|tech|growth|chip|semiconductor|magnificent|dividend)\s+stocks?\s+to\s+(?:buy|hold|watch|own|avoid)\b/i,
  /\b(?:buy\s+and\s+hold\s+forever|hold\s+forever|no-brainer\s+(?:ai\s+|tech\s+)?stocks?|unstoppable\s+stocks?|screaming\s+buy|dirt[- ]cheap\s+stocks?)\b/i,
  /\bwhy\s+(?:wall\s+street|billionaires?|cathie\s+wood|warren\s+buffett|hedge\s+funds?)\s+(?:loves?|hates?|is\s+buying|are\s+buying|is\s+dumping|are\s+dumping)\b/i,
  /\bprediction\s*:\s*(?:this|these|\d+)\b/i,
  /\bwhere\s+will\s+.{1,40}\s+stock\s+be\s+in\s+\d+\s+years?\b/i,
  /\b(?:here'?s\s+why|here\s+is\s+why)\s+.{1,40}\s+(?:is\s+a\s+buy|you\s+should|i'?m\s+buying)\b/i,
  /\b(?:best\s+ai\s+stocks?|stocks?\s+to\s+buy\s+(?:now|right\s+now|in\s+\d{4}|and\s+hold)|stocks?\s+to\s+avoid)\b/i,
];

const HARD_CATALYST_PATTERNS: readonly RegExp[] = [
  // Earnings, results & official guidance
  /\b(?:beats?|missed|misses|tops|exceeds|crushes|smashes|falls?\s+short\s+of)\s+(?:[a-z0-9-]+\s+){0,2}(?:estimates?|expectations?|forecasts?|consensus|wall\s+street|revenue|earnings|eps|profit)\b/i,
  /\b(?:earnings|revenue|eps|profit)\s+(?:beat|miss|warning)\b/i,
  /\b(?:raises?|raised|hikes?|boosts?|lifts?|cuts?|cut|lowers?|lowered|slashes?|slashed|trims?)\s+(?:[a-z0-9-]+\s+){0,3}(?:guidance|outlook|forecast|forecasts)\b/i,
  /\b(?:guidance|outlook)\s+(?:disappoints?|misses?|lags?|surprises?)\b/i,
  /\b(?:blowout\s+(?:quarter|earnings|results)|record\s+(?:revenue|earnings|sales|profit|orders)|quarterly\s+results|reports?\s+(?:q[1-4]|quarterly|fiscal)\s+(?:earnings|results))\b/i,
  /\b(?:stock\s+buyback|share\s+buyback|share\s+repurchase|dividend\s+(?:hike|increase|boost|cut))\b/i,
  // Regulatory, legal, tariffs & export controls
  /\b(?:export\s+(?:ban|restrictions?|controls?)|chip\s+ban|trade\s+ban|new\s+tariffs?|tariff\s+(?:hike|threat|impact))\b/i,
  /\b(?:antitrust\s+(?:lawsuit|breakup|suit|case|probe|investigation|crackdown|charges)|doj\s+(?:probe|lawsuit|investigation)|ftc\s+(?:probe|lawsuit|investigation)|sec\s+(?:investigation|probe|filing)|accounting\s+probe|fraud\s+investigation)\b/i,
  /\b(?:fda\s+approval|case\s+dismissed|lawsuit\s+dismissed|settlement\s+reached|subpoena|fined\s+\$?[\d,.]+|sued\s+by)\b/i,
  // M&A, major contracts, operational incidents & product/silicon milestones
  /\b(?:acquires?|acquired|acquisition\s+of|merger\s+with|merges?\s+with|buyout|takeover\s+bid)\b/i,
  /\b(?:major\s+contract|multi-?billion(?:-dollar)?\s+(?:contract|deal|order|agreement)|wins?\s+(?:major\s+)?contract|strategic\s+partnership|design\s+wins?)\b/i,
  /\b(?:data\s+breach|cyberattack|ransomware\s+attack|massive\s+outage|global\s+outage|service\s+outage|mass\s+layoffs?|layoffs?|job\s+cuts?)\b/i,
  /\b(?:production\s+delay|shipment\s+delay|launch\s+delay|chip\s+delay|product\s+recall|safety\s+recall|order\s+cuts?|cancels?\s+orders?|sold\s+out)\b/i,
  /\b(?:launches?|unveils?|introduces?|ramps?\s+(?:production|2nm|3nm|wafer|capacity)|breakthrough|margin\s+(?:expansion|compression))\b/i,
];

const OFFICIAL_WIRE_SOURCE_RE =
  /\b(?:sec\b|official\s+ir|investor\s+relations|pr\s+newswire|business\s+wire|globenewswire)\b/i;

const CREDIBLE_CONSENSUS_OUTLET_RE =
  /\b(?:reuters|bloomberg|financial\s+times|^ft$|wall\s+street\s+journal|^wsj$|cnbc|barron|semianalysis|the\s+information|techcrunch|ars\s+technica|stratechery|ieee|sec\b|official\s+ir|associated\s+press|^ap$|nikkei|the\s+verge|wired|fortune|forbes|marketwatch|axios)\b/i;

/**
 * Classifies an article into an institutional signal tier so retail clickbait,
 * listicles, and opinion columns are aggressively down-weighted (0.15x) and
 * never distort quantitative model probabilities.
 */
export function classifyArticleSignalTier(title: string, sourceName = ''): ArticleSignalTier {
  const cleanTitle = cleanText(title);
  const cleanSource = cleanText(sourceName);

  // 1. Retail clickbait / listicle / opinion publishers & headline patterns always damped
  if (cleanSource && OPINION_NOISE_PUBLISHERS_RE.test(cleanSource)) {
    return 'OPINION_NOISE';
  }
  for (const re of OPINION_NOISE_HEADLINE_PATTERNS) {
    if (re.test(cleanTitle)) {
      return 'OPINION_NOISE';
    }
  }

  // 2. Hard corporate, regulatory, earnings, M&A, operational or product catalysts
  if (cleanSource && OFFICIAL_WIRE_SOURCE_RE.test(cleanSource)) {
    return 'HARD_CATALYST';
  }
  for (const re of HARD_CATALYST_PATTERNS) {
    if (re.test(cleanTitle)) {
      return 'HARD_CATALYST';
    }
  }

  // 3. Analyst ratings, price targets, and sector/macro commentary
  return 'ANALYST_OR_SECTOR';
}

function normalizeOutletKey(sourceName: string): string {
  const cleaned = cleanText(sourceName)
    .toLowerCase()
    .replace(/\b(?:finance|markets|news|business|tech|technology|online|digital|wire|com|org|net)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('wall street journal') || cleaned === 'wsj') return 'wsj';
  if (cleaned.startsWith('financial times') || cleaned === 'ft') return 'ft';
  if (cleaned.startsWith('associated press') || cleaned === 'ap') return 'ap';
  if (cleaned.startsWith('reuters')) return 'reuters';
  if (cleaned.startsWith('bloomberg')) return 'bloomberg';
  if (cleaned.startsWith('cnbc')) return 'cnbc';
  if (cleaned.startsWith('barron')) return 'barrons';
  return cleaned;
}

function isHighAuthorityOutlet(sourceName: string, authorityWeight: number): boolean {
  if (OPINION_NOISE_PUBLISHERS_RE.test(sourceName)) return false;
  if (authorityWeight >= 1.05) return true;
  return CREDIBLE_CONSENSUS_OUTLET_RE.test(sourceName) && authorityWeight >= 0.85;
}

// ---------------------------------------------------------------------------
// 2. Catalyst Category Classifier
// ---------------------------------------------------------------------------

interface CatalystRule {
  category: CatalystCategory;
  patterns: RegExp[];
}

const CATALYST_RULES: readonly CatalystRule[] = [
  {
    category: 'Earnings & Guidance',
    patterns: [
      /\b(?:earnings|eps|q[1-4]|quarter|quarterly|fiscal|revenue|guidance|outlook|forecast|margins?|gross\s+margin|profit|free\s+cash\s+flow|buyback|repurchase|dividend|blowout|beats?\s+estimates?|misses?\s+estimates?)\b/i,
    ],
  },
  {
    category: 'Analyst Rating & Target',
    patterns: [
      /\b(?:price\s+target|upgraded?|downgraded?|outperform|underperform|overweight|underweight|buy\s+rating|sell\s+rating|hold\s+rating|analyst|wall\s+street|top\s+pick|initiates?\s+coverage|morgan\s+stanley|goldman\s+sachs|jpmorgan|bank\s+of\s+america|bernstein|wedbush|barclays|jefferies|ubs|citi)\b/i,
    ],
  },
  {
    category: 'Regulatory, Legal & Tariffs',
    patterns: [
      /\b(?:antitrust|doj|ftc|sec\s+(?:probe|investigation|filing|lawsuit)|export\s+(?:ban|restrictions?|controls?)|tariffs?|sanctions?|lawsuit|sued|court|judge|patent|regulatory|regulator|crackdown|subpoena|fined|penalty|settlement|fda\s+approval|breakup|accounting\s+probe|copyright)\b/i,
    ],
  },
  {
    category: 'Silicon & Supply Chain',
    patterns: [
      /\b(?:chips?|gpus?|tpus?|asics?|silicon|semiconductor|foundry|wafers?|lithography|euv|cowos|hbm|dram|nand|memory\s+chip|blackwell|rubin|hopper|2nm|3nm|tsmc|packaging|yield\s+issues?|fab|supply\s+chain|design\s+win|liquid\s+cooling|racks?|overheating)\b/i,
    ],
  },
  {
    category: 'Cloud & Enterprise Deals',
    patterns: [
      /\b(?:cloud|aws|azure|gcp|hyperscaler|enterprise|saas|arr|major\s+contract|government\s+contract|defense\s+contract|customer\s+win|cybersecurity|zero\s+trust|data\s+breach|ransomware|outage|compute\s+cluster|data\s+center|datacenter)\b/i,
    ],
  },
  {
    category: 'M&A & Partnerships',
    patterns: [
      /\b(?:acquisition|acquires?|acquired|merger|merges?|buyout|takeover|spin-?off|partnership|partners?\s+with|joint\s+venture|strategic\s+investment|takes?\s+stake|invests?\s+in|billion-?dollar\s+deal|multi-?billion\s+deal|ipo)\b/i,
    ],
  },
  {
    category: 'AI & Product Launch',
    patterns: [
      /\b(?:launches?|unveils?|introduces?|releases?|frontier\s+model|llm|agentic|ai\s+agent|reasoning\s+model|copilot|chatgpt|claude|gemini|grok|llama|robotaxi|fsd|autonomous|humanoid|breakthrough|benchmark|open-?weights?|open-?source|product\s+recall|next-?gen)\b/i,
    ],
  },
  {
    category: 'Macro & Sector Flow',
    patterns: [
      /\b(?:fed|federal\s+reserve|interest\s+rates?|inflation|cpi|treasury|yields?|macro|recession|gdp|nasdaq|s&p|vix|etf|sector\s+rotation|layoffs?|job\s+cuts?|capex|sell-?off|rally)\b/i,
    ],
  },
];

function cleanText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]{0,1024}>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyCatalystCategory(title: string, snippet: string): CatalystCategory {
  let bestCategory: CatalystCategory = 'Macro & Sector Flow';
  let bestScore = 0;

  for (const rule of CATALYST_RULES) {
    let score = 0;
    for (const pattern of rule.patterns) {
      const globalRe = new RegExp(pattern.source, 'gi');
      const titleMatches = title.match(globalRe);
      if (titleMatches) score += titleMatches.length * 2.5;
      if (snippet) {
        const snippetMatches = snippet.match(globalRe);
        if (snippetMatches) score += Math.min(3, snippetMatches.length) * 1.0;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  return bestCategory;
}

/**
 * Splits a text into weighted contrast clauses:
 * - Leading concessive ("Despite X, Y" / "Although X, Y"): X gets 0.45, Y gets 1.40
 * - Medial contrast ("X but Y" / "X, however Y" / "X yet Y"): X gets 0.50, Y gets 1.50
 * - Medial concessive ("X despite Y" / "X although Y"): X gets 1.35, Y gets 0.45
 */
function segmentContrastClauses(text: string): ClauseSegment[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // 1. Leading concessive: "Despite/Although/Even though <conceded>, <main>"
  const leadingMatch = trimmed.match(
    /^(?:despite|although|even\s+though|while)\s+([^,;.]+?)[,;]\s+(.+)$/i
  );
  if (leadingMatch && leadingMatch[1].trim().length >= 3 && leadingMatch[2].trim().length >= 3) {
    return [
      { text: leadingMatch[1].trim(), weight: 0.45 },
      { text: leadingMatch[2].trim(), weight: 1.4 },
    ];
  }

  // 2. Medial contrast giving priority to the SECOND clause ("but", "however", "yet")
  const postPriorityMatch = trimmed.match(
    /^(.+?)(?:[,;]\s*|\s+)(?:but|however|yet)\b[,:\s]+(.+)$/i
  );
  if (
    postPriorityMatch &&
    postPriorityMatch[1].trim().length >= 3 &&
    postPriorityMatch[2].trim().length >= 3
  ) {
    return [
      { text: postPriorityMatch[1].trim(), weight: 0.5 },
      { text: postPriorityMatch[2].trim(), weight: 1.5 },
    ];
  }

  // 3. Medial concessive giving priority to the FIRST clause ("despite", "although", "even though")
  const prePriorityMatch = trimmed.match(
    /^(.+?)(?:[,;]\s*|\s+)(?:despite|although|even\s+though)\b[,:\s]+(.+)$/i
  );
  if (
    prePriorityMatch &&
    prePriorityMatch[1].trim().length >= 3 &&
    prePriorityMatch[2].trim().length >= 3
  ) {
    return [
      { text: prePriorityMatch[1].trim(), weight: 1.35 },
      { text: prePriorityMatch[2].trim(), weight: 0.45 },
    ];
  }

  return [{ text: trimmed, weight: 1.0 }];
}

function overlapsExisting(start: number, end: number, spans: readonly MatchedSpan[]): boolean {
  for (const s of spans) {
    if (start < s.end && end > s.start) return true;
  }
  return false;
}

function inspectPrecedingNegation(
  clauseText: string,
  matchStart: number
): 'NONE' | 'HARD' | 'RELIEF' | 'DENIAL' {
  // Look back up to 38 chars within the same sub-clause (stop at strong punctuation)
  const rawWindow = clauseText.slice(Math.max(0, matchStart - 38), matchStart);
  const subClause = rawWindow.split(/[.;:!?—]/).pop() ?? '';
  // Keep only the last 5 words before the match
  const tokens = subClause.trim().split(/\s+/).filter(Boolean);
  const localWindow = tokens.slice(-5).join(' ');
  if (!localWindow) return 'NONE';

  if (NOT_ONLY_GUARD_RE.test(localWindow)) {
    return 'NONE';
  }
  if (HARD_NEGATION_RE.test(localWindow)) {
    return 'HARD';
  }
  if (RELIEF_NEGATION_RE.test(localWindow)) {
    return 'RELIEF';
  }
  if (DENIAL_NEGATION_RE.test(localWindow)) {
    return 'DENIAL';
  }
  return 'NONE';
}

interface ClauseScoreOutput {
  netScore: number;
  absMass: number;
  bullMass: number;
  bearMass: number;
  matchCount: number;
  hasHighImpact: boolean;
  hedgeMultiplier: number;
  drivers: Array<{ label: string; absScore: number }>;
}

function scoreClause(clauseText: string, clauseWeight: number): ClauseScoreOutput {
  const spans: MatchedSpan[] = [];
  let netScore = 0;
  let bullMass = 0;
  let bearMass = 0;
  let matchCount = 0;
  let hasHighImpact = false;
  const drivers: Array<{ label: string; absScore: number }> = [];

  const hedgeMultiplier = STRONG_HEDGE_RE.test(clauseText)
    ? 0.55
    : MILD_HEDGE_RE.test(clauseText)
      ? 0.72
      : 1.0;

  const applyLexicon = (rules: readonly LexiconRule[]) => {
    for (const rule of rules) {
      const re = new RegExp(rule.pattern.source, rule.pattern.flags);
      let m: RegExpExecArray | null;
      while ((m = re.exec(clauseText)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (end <= start) {
          re.lastIndex++;
          continue;
        }
        if (overlapsExisting(start, end, spans)) continue;
        spans.push({ start, end });

        const negation = inspectPrecedingNegation(clauseText, start);
        let termScore = rule.score;
        let driverLabel = rule.label;

        if (negation === 'HARD') {
          // Flip polarity (e.g. "fails to beat estimates" -> bearish; "no sign of slowdown" -> bullish relief)
          termScore = -rule.score * (rule.score > 0 ? 0.85 : 0.65);
          driverLabel = `Negated: ${rule.label}`;
        } else if (negation === 'RELIEF' && rule.score < 0) {
          // Bearish risk avoided/dismissed/lifted -> moderate bullish relief
          termScore = Math.abs(rule.score) * 0.58;
          driverLabel = `Relief: ${rule.label}`;
        } else if (negation === 'DENIAL' && rule.score < 0) {
          // Contested denial attenuates bearish sting strongly without turning strongly bullish
          termScore = rule.score * 0.25;
          driverLabel = `Disputed: ${rule.label}`;
        }

        const weighted = termScore * clauseWeight * hedgeMultiplier;
        netScore += weighted;
        if (weighted > 0) bullMass += weighted;
        else if (weighted < 0) bearMass += Math.abs(weighted);

        matchCount++;
        if (rule.highImpact) hasHighImpact = true;
        drivers.push({ label: driverLabel, absScore: Math.abs(weighted) });
      }
    }
  };

  applyLexicon(PHRASE_LEXICON);
  applyLexicon(SINGLE_WORD_LEXICON);

  return {
    netScore,
    absMass: bullMass + bearMass,
    bullMass,
    bearMass,
    matchCount,
    hasHighImpact,
    hedgeMultiplier,
    drivers,
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Analyzes a single financial / tech headline and optional body snippet.
 */
export function analyzeFinancialTechHeadline(
  title: string,
  snippet = '',
  options?: AnalyzeHeadlineOptions
): HeadlineSentimentResult {
  void options;
  const cleanTitle = cleanText(title);
  const cleanSnippet = cleanText(snippet).slice(0, 1200);

  const titleClauses = segmentContrastClauses(cleanTitle);
  const snippetClauses = cleanSnippet ? segmentContrastClauses(cleanSnippet) : [];

  let totalNet = 0;
  let totalBull = 0;
  let totalBear = 0;
  let totalMatches = 0;
  let hasHighImpact = false;
  let minHedge = 1.0;
  const driverScores = new Map<string, number>();

  const accumulate = (clauses: ClauseSegment[], sectionMultiplier: number) => {
    for (const clause of clauses) {
      const out = scoreClause(clause.text, clause.weight * sectionMultiplier);
      totalNet += out.netScore;
      totalBull += out.bullMass;
      totalBear += out.bearMass;
      totalMatches += out.matchCount;
      if (out.hasHighImpact) hasHighImpact = true;
      if (out.matchCount > 0 && out.hedgeMultiplier < minHedge) {
        minHedge = out.hedgeMultiplier;
      }
      for (const d of out.drivers) {
        driverScores.set(d.label, Math.max(driverScores.get(d.label) ?? 0, d.absScore));
      }
    }
  };

  // Headlines carry stronger weight than secondary snippet context
  accumulate(titleClauses, 1.0);
  accumulate(snippetClauses, 0.45);

  // Smoothly saturate net score to [-1, +1]
  const sentiment =
    totalMatches === 0 ? 0 : roundTo(clamp(Math.tanh(totalNet * 0.95), -1, 1), 3);

  const label: SentimentLabel =
    sentiment >= 0.15 ? 'BULLISH' : sentiment <= -0.15 ? 'BEARISH' : 'NEUTRAL';

  // Confidence reflects evidence density, directional agreement, and hedging clarity
  let confidence: number;
  if (totalMatches === 0) {
    confidence = 0.2;
  } else {
    const totalMass = totalBull + totalBear;
    const agreement = totalMass > 0 ? Math.abs(totalBull - totalBear) / totalMass : 0;
    const density = 1 - Math.exp(-totalMass * 1.15);
    const rawConf = (0.3 + 0.45 * density + 0.25 * agreement) * (0.65 + 0.35 * minHedge);
    confidence = roundTo(clamp(rawConf, 0.15, 0.98), 2);
  }

  const absSent = Math.abs(sentiment);
  const magnitude: SentimentMagnitude =
    absSent >= 0.55 || (hasHighImpact && absSent >= 0.35)
      ? 'HIGH'
      : absSent >= 0.22
        ? 'MEDIUM'
        : 'LOW';

  const drivers = Array.from(driverScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([lbl]) => lbl);

  const catalystCategory = classifyCatalystCategory(cleanTitle, cleanSnippet);

  return {
    sentiment,
    label,
    confidence,
    catalystCategory,
    drivers,
    magnitude,
  };
}

// ---------------------------------------------------------------------------
// 3. Multi-Article Recency, Authority & Directness Fusion Engine
// ---------------------------------------------------------------------------

export const RECENCY_HALF_LIFE_HOURS = 36;
export const CONSENSUS_WINDOW_HOURS = 48;
export const MAX_LOG_ODDS_DELTA = 0.45;
export const MAX_REGIME_LOG_ODDS_DELTA = 0.5;
export const MAX_IMPACT_PCT_PTS = 8.0;

function parseTimestampMs(raw?: string | number): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

export function computeRecencyWeight(publishedAt?: string | number, nowMs = Date.now()): number {
  const pubMs = parseTimestampMs(publishedAt);
  if (pubMs === null) return 0.5;
  const ageHours = Math.max(0, (nowMs - pubMs) / 3_600_000);
  const decay = Math.exp((-Math.LN2 * ageHours) / RECENCY_HALF_LIFE_HOURS);
  // Articles older than 14 days (336h) retain only minimal residual weight (<= 0.02)
  if (ageHours > 336) {
    return Math.min(0.02, decay);
  }
  return decay;
}

/**
 * Aggregates scored news articles for a single stock into a calibrated fusion signal
 * suitable for directly informing XGBoost log-odds and the Glass-Box Decision Tree.
 */
export function computeStockNewsFusionSignal(
  articles: readonly NewsArticleInput[],
  nowMs = Date.now()
): StockNewsFusionSignal {
  if (!articles || articles.length === 0) {
    return {
      weightedSentiment: 0,
      bullishCount: 0,
      bearishCount: 0,
      neutralCount: 0,
      directCount: 0,
      ecosystemCount: 0,
      newsVelocityScore: 0,
      calibratedLogOddsDelta: 0,
      estimatedImpactPctPts: 0,
      dominantCatalyst: 'Macro & Sector Flow',
      consensusScore: 0,
      hardCatalystCount: 0,
      noiseFilteredCount: 0,
      scoredArticles: [],
    };
  }

  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;
  let directCount = 0;
  let ecosystemCount = 0;
  let hardCatalystCount = 0;
  let noiseFilteredCount = 0;

  let velocitySum = 0;
  let totalSentimentWeight = 0;
  let weightedSentimentNum = 0;
  let evidenceMass = 0;

  const categoryWeights = new Map<CatalystCategory, number>();
  const bullishConsensusOutlets = new Set<string>();
  const bearishConsensusOutlets = new Set<string>();
  const bullishCatOutlets = new Map<CatalystCategory, Set<string>>();
  const bearishCatOutlets = new Map<CatalystCategory, Set<string>>();

  interface PendingScored {
    article: Omit<ScoredNewsCatalyst, 'modelImpactPctPts'>;
    sentWeight: number;
  }
  const pending: PendingScored[] = [];

  for (let i = 0; i < articles.length; i++) {
    const raw = articles[i];
    if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) continue;

    const sourceName = raw.sourceName?.trim() || 'Market Wire';
    const signalTier = classifyArticleSignalTier(raw.title, sourceName);
    const tierMultiplier = SIGNAL_TIER_WEIGHTS[signalTier];

    if (signalTier === 'HARD_CATALYST') hardCatalystCount++;
    else if (signalTier === 'OPINION_NOISE') noiseFilteredCount++;

    const matchType: NewsMatchType = raw.matchType === 'ECOSYSTEM' ? 'ECOSYSTEM' : 'DIRECT';
    const matchMultiplier = matchType === 'DIRECT' ? 1.0 : 0.45;
    const authorityWeight =
      typeof raw.authorityWeight === 'number' && Number.isFinite(raw.authorityWeight)
        ? clamp(raw.authorityWeight, 0.25, 1.5)
        : 1.0;

    const recencyWeight = computeRecencyWeight(raw.publishedAt, nowMs);
    const impactBoost =
      raw.impactLevel === 'Breakthrough' ? 1.2 : raw.impactLevel === 'High' ? 1.1 : 1.0;

    const effectiveWeight =
      recencyWeight * authorityWeight * matchMultiplier * impactBoost * tierMultiplier;

    const analysis = analyzeFinancialTechHeadline(raw.title, raw.snippet || '', {
      sourceName,
      authorityWeight,
      matchType,
    });

    if (analysis.label === 'BULLISH') bullishCount++;
    else if (analysis.label === 'BEARISH') bearishCount++;
    else neutralCount++;

    if (matchType === 'DIRECT') directCount++;
    else ecosystemCount++;

    velocitySum += recencyWeight * matchMultiplier * authorityWeight * tierMultiplier;

    const sentWeight = effectiveWeight * (0.5 + 0.5 * analysis.confidence);
    totalSentimentWeight += sentWeight;
    weightedSentimentNum += analysis.sentiment * sentWeight;
    evidenceMass += effectiveWeight * (0.4 + 0.6 * analysis.confidence);

    const catContribution = effectiveWeight * (0.5 + Math.abs(analysis.sentiment));
    categoryWeights.set(
      analysis.catalystCategory,
      (categoryWeights.get(analysis.catalystCategory) ?? 0) + catContribution
    );

    const pubMs = parseTimestampMs(raw.publishedAt);
    const ageHours = pubMs !== null ? Math.max(0, (nowMs - pubMs) / 3_600_000) : null;
    const publishedIso =
      pubMs !== null ? new Date(pubMs).toISOString() : new Date(nowMs).toISOString();

    // Multi-outlet independent confirmation within 48h (excluding opinion/clickbait noise)
    if (
      signalTier !== 'OPINION_NOISE' &&
      analysis.label !== 'NEUTRAL' &&
      ageHours !== null &&
      ageHours <= CONSENSUS_WINDOW_HOURS &&
      isHighAuthorityOutlet(sourceName, authorityWeight)
    ) {
      const outletKey = normalizeOutletKey(sourceName);
      if (outletKey) {
        if (analysis.label === 'BULLISH') {
          bullishConsensusOutlets.add(outletKey);
          const catSet = bullishCatOutlets.get(analysis.catalystCategory) ?? new Set<string>();
          catSet.add(outletKey);
          bullishCatOutlets.set(analysis.catalystCategory, catSet);
        } else {
          bearishConsensusOutlets.add(outletKey);
          const catSet = bearishCatOutlets.get(analysis.catalystCategory) ?? new Set<string>();
          catSet.add(outletKey);
          bearishCatOutlets.set(analysis.catalystCategory, catSet);
        }
      }
    }

    pending.push({
      article: {
        id: raw.id || `news-${i + 1}`,
        title: cleanText(raw.title),
        snippet: cleanText(raw.snippet || ''),
        sourceName,
        publishedAt: publishedIso,
        url: raw.url || '#',
        matchType,
        signalTier,
        authorityWeight: roundTo(authorityWeight, 2),
        recencyWeight: roundTo(recencyWeight, 4),
        effectiveWeight: roundTo(effectiveWeight, 4),
        sentiment: analysis.sentiment,
        label: analysis.label,
        confidence: analysis.confidence,
        magnitude: analysis.magnitude,
        catalystCategory: analysis.catalystCategory,
        drivers: analysis.drivers,
        ...(raw.stream ? { stream: raw.stream } : {}),
        ...(raw.impactLevel ? { impactLevel: raw.impactLevel } : {}),
      },
      sentWeight,
    });
  }

  if (pending.length === 0) {
    return {
      weightedSentiment: 0,
      bullishCount: 0,
      bearishCount: 0,
      neutralCount: 0,
      directCount: 0,
      ecosystemCount: 0,
      newsVelocityScore: 0,
      calibratedLogOddsDelta: 0,
      estimatedImpactPctPts: 0,
      dominantCatalyst: 'Macro & Sector Flow',
      consensusScore: 0,
      hardCatalystCount: 0,
      noiseFilteredCount: 0,
      scoredArticles: [],
    };
  }

  const rawWeightedSentiment =
    totalSentimentWeight > 0 ? clamp(weightedSentimentNum / totalSentimentWeight, -1, 1) : 0;
  const weightedSentiment = roundTo(rawWeightedSentiment, 3);

  // Multi-outlet independent confirmation score (0..1)
  const dominantIsBullish = rawWeightedSentiment >= 0;
  const confirmingCount = dominantIsBullish
    ? bullishConsensusOutlets.size
    : bearishConsensusOutlets.size;
  const opposingCount = dominantIsBullish
    ? bearishConsensusOutlets.size
    : bullishConsensusOutlets.size;
  const catMap = dominantIsBullish ? bullishCatOutlets : bearishCatOutlets;
  let maxSameCategoryOutlets = 0;
  for (const s of catMap.values()) {
    if (s.size > maxSameCategoryOutlets) maxSameCategoryOutlets = s.size;
  }

  let consensusScore = 0;
  if (confirmingCount === 1 && opposingCount === 0) {
    consensusScore = 0.15;
  } else if (confirmingCount >= 2) {
    const agreement = confirmingCount / (confirmingCount + opposingCount);
    const breadth = 1 - Math.exp(-(confirmingCount - 1) / 1.4);
    const sameCatBoost = maxSameCategoryOutlets >= 2 ? 1.12 : 1.0;
    consensusScore = roundTo(clamp(breadth * agreement * sameCatBoost, 0, 1), 3);
  }

  // Consensus confirmation boosts effective evidence confidence while single-source noise stays shrunk
  const consensusBoost = consensusScore >= 0.4 ? 1 + 0.4 * consensusScore : 1.0;
  const effectiveEvidence = evidenceMass * consensusBoost;

  // Smooth evidence shrinkage ensures a single stale/ecosystem/opinion mention cannot saturate the full bound
  const shrinkage = 1 - Math.exp(-effectiveEvidence / 1.8);
  const rawLogOddsDelta = clamp(
    rawWeightedSentiment * MAX_LOG_ODDS_DELTA * shrinkage,
    -MAX_LOG_ODDS_DELTA,
    MAX_LOG_ODDS_DELTA
  );
  const calibratedLogOddsDelta = roundTo(rawLogOddsDelta, 4);

  const rawImpactPctPts = clamp(
    (rawLogOddsDelta / MAX_LOG_ODDS_DELTA) * MAX_IMPACT_PCT_PTS,
    -MAX_IMPACT_PCT_PTS,
    MAX_IMPACT_PCT_PTS
  );
  const estimatedImpactPctPts = roundTo(rawImpactPctPts, 2);

  // Exact additive per-article impact attribution (sum of individual impacts == estimatedImpactPctPts)
  const scoredArticles: ScoredNewsCatalyst[] = pending.map(({ article, sentWeight }) => {
    const share = totalSentimentWeight > 0 ? sentWeight / totalSentimentWeight : 0;
    const rawArticleImpact = article.sentiment * share * shrinkage * MAX_IMPACT_PCT_PTS;
    return {
      ...article,
      modelImpactPctPts: roundTo(clamp(rawArticleImpact, -MAX_IMPACT_PCT_PTS, MAX_IMPACT_PCT_PTS), 2),
    };
  });

  scoredArticles.sort((a, b) => {
    const impactDiff = Math.abs(b.modelImpactPctPts) - Math.abs(a.modelImpactPctPts);
    if (impactDiff !== 0) return impactDiff;
    const weightDiff = b.effectiveWeight - a.effectiveWeight;
    if (weightDiff !== 0) return weightDiff;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });

  const newsVelocityScore = Math.round(clamp((1 - Math.exp(-velocitySum / 3.2)) * 100, 0, 100));

  let dominantCatalyst: CatalystCategory = 'Macro & Sector Flow';
  let topCatWeight = -1;
  for (const [cat, w] of categoryWeights.entries()) {
    if (w > topCatWeight) {
      topCatWeight = w;
      dominantCatalyst = cat;
    }
  }

  return {
    weightedSentiment,
    bullishCount,
    bearishCount,
    neutralCount,
    directCount,
    ecosystemCount,
    newsVelocityScore,
    calibratedLogOddsDelta,
    estimatedImpactPctPts,
    dominantCatalyst,
    consensusScore,
    hardCatalystCount,
    noiseFilteredCount,
    scoredArticles,
  };
}

/**
 * Computes price-regime-aware interaction on top of a StockNewsFusionSignal:
 * - Breakout confirmation (1.15x): fresh hard catalyst during volatility compression (volCompression < 0.85)
 * - Sell-the-news damping (0.55x): bullish news arriving into stretched/overbought price action
 * - Capitulation damping (0.55x): bearish news arriving after extreme oversold washout
 * Always bounded within [-0.50, +0.50] log-odds so news never overrides 5-year quant structure.
 */
export function computeRegimeAwareNewsDelta(
  fusion: StockNewsFusionSignal,
  marketState: MarketRegimeState = {}
): RegimeAwareNewsDelta {
  const baseDelta = Number.isFinite(fusion?.calibratedLogOddsDelta)
    ? fusion.calibratedLogOddsDelta
    : 0;

  if (Math.abs(baseDelta) < 1e-6) {
    return {
      adjustedLogOddsDelta: 0,
      estimatedImpactPctPts: 0,
      multiplier: 1.0,
      regimeEffect: 'NEUTRAL',
      interactionNote: 'No directional news catalyst to adjust against current price regime.',
    };
  }

  const zRet5 =
    typeof marketState.zRet5 === 'number' && Number.isFinite(marketState.zRet5)
      ? marketState.zRet5
      : undefined;
  const bbPctB =
    typeof marketState.bbPctB === 'number' && Number.isFinite(marketState.bbPctB)
      ? marketState.bbPctB
      : undefined;
  const volCompression =
    typeof marketState.volCompression === 'number' && Number.isFinite(marketState.volCompression)
      ? marketState.volCompression
      : undefined;
  const rsi14 =
    typeof marketState.rsi14 === 'number' && Number.isFinite(marketState.rsi14)
      ? marketState.rsi14
      : undefined;

  const isBullish = baseDelta > 0;
  const isBearish = baseDelta < 0;

  const hasFreshHardCatalyst =
    (fusion.hardCatalystCount ?? 0) > 0 &&
    fusion.scoredArticles.some(
      (a) =>
        (a.signalTier === 'HARD_CATALYST' ||
          classifyArticleSignalTier(a.title, a.sourceName) === 'HARD_CATALYST') &&
        a.recencyWeight >= 0.35 &&
        a.label !== 'NEUTRAL'
    );

  // 1. Sell-the-news exhaustion damping (bullish catalyst into stretched rally)
  const bullStretchTriggers: string[] = [];
  if (zRet5 !== undefined && zRet5 > 2.0) bullStretchTriggers.push(`zRet5=${zRet5.toFixed(1)}σ`);
  if (bbPctB !== undefined && bbPctB > 0.95) bullStretchTriggers.push(`BB%B=${bbPctB.toFixed(2)}`);
  if (rsi14 !== undefined && rsi14 > 75) bullStretchTriggers.push(`RSI=${Math.round(rsi14)}`);

  if (isBullish && bullStretchTriggers.length > 0) {
    const multiplier = 0.55;
    const adjusted = roundTo(
      clamp(baseDelta * multiplier, -MAX_REGIME_LOG_ODDS_DELTA, MAX_REGIME_LOG_ODDS_DELTA),
      4
    );
    const impact = roundTo(
      clamp((adjusted / MAX_LOG_ODDS_DELTA) * MAX_IMPACT_PCT_PTS, -8.9, 8.9),
      2
    );
    return {
      adjustedLogOddsDelta: adjusted,
      estimatedImpactPctPts: impact,
      multiplier,
      regimeEffect: 'SELL_THE_NEWS_DAMPED',
      interactionNote: `Sell-the-news damping (0.55x): bullish catalyst arrives into stretched rally (${bullStretchTriggers.join(', ')}).`,
    };
  }

  // 2. Capitulation washout damping (bearish catalyst after extreme oversold flush)
  const bearStretchTriggers: string[] = [];
  if (zRet5 !== undefined && zRet5 < -2.5) bearStretchTriggers.push(`zRet5=${zRet5.toFixed(1)}σ`);
  if (bbPctB !== undefined && bbPctB < 0.05) bearStretchTriggers.push(`BB%B=${bbPctB.toFixed(2)}`);
  if (rsi14 !== undefined && rsi14 < 25) bearStretchTriggers.push(`RSI=${Math.round(rsi14)}`);

  if (isBearish && bearStretchTriggers.length > 0) {
    const multiplier = 0.55;
    const adjusted = roundTo(
      clamp(baseDelta * multiplier, -MAX_REGIME_LOG_ODDS_DELTA, MAX_REGIME_LOG_ODDS_DELTA),
      4
    );
    const impact = roundTo(
      clamp((adjusted / MAX_LOG_ODDS_DELTA) * MAX_IMPACT_PCT_PTS, -8.9, 8.9),
      2
    );
    return {
      adjustedLogOddsDelta: adjusted,
      estimatedImpactPctPts: impact,
      multiplier,
      regimeEffect: 'CAPITULATION_DAMPED',
      interactionNote: `Capitulation washout damping (0.55x): bearish catalyst arrives after extreme oversold selloff (${bearStretchTriggers.join(', ')}).`,
    };
  }

  // 3. Breakout confirmation (fresh hard catalyst during volatility compression)
  if (volCompression !== undefined && volCompression < 0.85 && hasFreshHardCatalyst) {
    const multiplier = 1.15;
    const adjusted = roundTo(
      clamp(baseDelta * multiplier, -MAX_REGIME_LOG_ODDS_DELTA, MAX_REGIME_LOG_ODDS_DELTA),
      4
    );
    const impact = roundTo(
      clamp((adjusted / MAX_LOG_ODDS_DELTA) * MAX_IMPACT_PCT_PTS, -8.9, 8.9),
      2
    );
    return {
      adjustedLogOddsDelta: adjusted,
      estimatedImpactPctPts: impact,
      multiplier,
      regimeEffect: 'BREAKOUT_CONFIRMATION',
      interactionNote: `Breakout confirmation (1.15x): fresh hard catalyst arriving during volatility compression (volCompression=${volCompression.toFixed(2)}).`,
    };
  }

  // 4. Neutral regime — preserve calibrated delta within [-0.50, +0.50]
  const adjusted = roundTo(
    clamp(baseDelta, -MAX_REGIME_LOG_ODDS_DELTA, MAX_REGIME_LOG_ODDS_DELTA),
    4
  );
  const impact = roundTo(
    clamp((adjusted / MAX_LOG_ODDS_DELTA) * MAX_IMPACT_PCT_PTS, -8.9, 8.9),
    2
  );
  return {
    adjustedLogOddsDelta: adjusted,
    estimatedImpactPctPts: impact,
    multiplier: 1.0,
    regimeEffect: 'NEUTRAL',
    interactionNote: 'Standard regime weight (1.0x): price action is within normal range.',
  };
}
