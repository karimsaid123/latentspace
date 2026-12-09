export type CuratedTickerSymbol =
  // 1. CHIPS & SILICON HARDWARE (18)
  | 'NVDA'
  | 'TSM'
  | 'AMD'
  | 'ASML'
  | 'AVGO'
  | 'ARM'
  | 'QCOM'
  | 'INTC'
  | 'MU'
  | 'SMCI'
  | 'MRVL'
  | 'KLAC'
  | 'LRCX'
  | 'AMAT'
  | 'TXN'
  | 'ADI'
  | 'NXPI'
  | 'ON'
  // 2. HYPERSCALERS & AI INFRASTRUCTURE (9)
  | 'MSFT'
  | 'GOOGL'
  | 'META'
  | 'AMZN'
  | 'ORCL'
  | 'ANET'
  | 'DELL'
  | 'CSCO'
  | 'BABA'
  // 3. AUTONOMOUS, ROBOTICS & FRONTIER TECH (4)
  | 'TSLA'
  | 'UBER'
  | 'IONQ'
  | 'RKLB'
  // 4. CONSUMER TECH, FINTECH & PLATFORMS (13)
  | 'AAPL'
  | 'NFLX'
  | 'COIN'
  | 'SHOP'
  | 'SPOT'
  | 'PYPL'
  | 'HOOD'
  | 'SOFI'
  | 'DUOL'
  | 'RBLX'
  | 'DASH'
  | 'ABNB'
  | 'MELI'
  // 5. ENTERPRISE SOFTWARE & AI AGENTS (12)
  | 'PLTR'
  | 'SNOW'
  | 'CRM'
  | 'NOW'
  | 'ADBE'
  | 'IBM'
  | 'TEAM'
  | 'WDAY'
  | 'INTU'
  | 'SAP'
  | 'PATH'
  | 'APP'
  // 6. CLOUD & CYBERSECURITY (8)
  | 'CRWD'
  | 'PANW'
  | 'NET'
  | 'DDOG'
  | 'ZS'
  | 'FTNT'
  | 'OKTA'
  | 'MDB';

/**
 * Widened to string so on-demand XGBoost analysis supports any publicly traded ticker
 * while CuratedTickerSymbol preserves type-checking for the 64-ticker tech universe.
 */
export type TickerSymbol = string;

export type MarketCategory =
  | 'CHIPS_HARDWARE'
  | 'HYPERSCALERS'
  | 'AUTONOMOUS_ROBOTICS'
  | 'CONSUMER_PLATFORMS'
  | 'AI_ENTERPRISE'
  | 'CLOUD_CYBER';

export type ModelTrajectory =
  | 'BULLISH_EXPANSION'
  | 'BEARISH_CONTRACTION'
  | 'HIGH_VOLATILITY_CHURN'
  | 'RANGE_BOUND_ACCUMULATION';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'EXTREME';

export type ConvictionTier = 'HIGH' | 'MODERATE' | 'LOW';

export type ChartTimeframe = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | '5Y';

export interface ChartCandle {
  time: number; // Unix timestamp in seconds
  date: string; // ISO date or timestamp string
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ForecastConePoint {
  date: string; // YYYY-MM-DD
  dayOffset: number; // 0, 5, 10, 15, 20, 25, 30
  base: number;
  low: number;
  high: number;
}

export interface StockChartResponse {
  symbol: TickerSymbol;
  timeframe: ChartTimeframe;
  currency: string;
  currentPrice: number;
  previousClose?: number;
  changeAmount: number;
  changePercent: number;
  candles: ChartCandle[];
  forecastCone?: ForecastConePoint[];
  fetchedAt: string;
}

export interface StockSearchResult {
  symbol: TickerSymbol;
  name: string;
  exchange?: string;
  type?: string;
  sector?: string;
  category?: MarketCategory;
  isCurated: boolean;
}

/**
 * Structured news fusion hook allowing external multi-source NLP engines
 * (e.g. StockNewsFusionSignal) to feed calibrated log-odds directly into XGBoost inference.
 */
export interface NewsFusionInput {
  weightedSentiment: number; // -1.0 to +1.0
  calibratedLogOddsDelta: number; // bounded e.g. [-0.45, +0.45]
  estimatedImpactPctPts?: number;
  bullishCount?: number;
  bearishCount?: number;
  neutralCount?: number;
  directCount?: number;
  newsVelocityScore?: number; // 0 to 100
  dominantCatalyst?: string;
  articleImpacts?: Record<string, number>;
  consensusScore?: number;
}

export interface NewsCatalyst {
  articleId: string;
  title: string;
  sourceName: string;
  publishedAt: string;
  sentiment: number; // -1.0 (bearish) to +1.0 (bullish)
  correlationWeight: number; // 0.0 to 1.0
  catalystType: string; // e.g. "Compute Capacity & Hardware Moat", "Regulatory & Export Dynamics"
  summarySnippet: string;
  url: string;
  stream?: 'MARKET_NEWS' | 'AI_RESEARCH';
  matchType?: 'DIRECT' | 'ECOSYSTEM';
  sentimentLabel?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  sentimentDrivers?: string[];
  impactLevel?: string;
  modelImpactPctPts?: number;
  ageLabel?: string;
}

export interface PriceChannel30d {
  low: number;
  base: number;
  high: number;
}

export type DecisionTreeStepId =
  | 'MARKET_MOOD'
  | 'PRICE_TREND'
  | 'STRETCH_CHECK'
  | 'NEWS_CATALYSTS'
  | 'SECTOR_RISK';

export interface DecisionTreeBranch {
  label: string;
  condition: string;
  explanation: string;
  isTaken: boolean;
  impactPctPts?: number;
}

export interface DecisionTreeStep {
  id: DecisionTreeStepId;
  stepNumber: number;
  title: string;
  question: string;
  measuredSummary: string;
  technicalDetail: string;
  impactPctPts: number;
  runningProbabilityPct: number;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  chosenBranch: DecisionTreeBranch;
  alternativeBranch: DecisionTreeBranch;
  evidenceArticles?: NewsCatalyst[];
}

export interface FactorImpactItem {
  id: string;
  label: string;
  plainExplanation: string;
  valueText: string;
  impactPctPts: number;
  category: 'MACRO' | 'TREND' | 'STRETCH' | 'NEWS' | 'RISK';
}

export interface TrainedTreeNodeTrace {
  featureKey?: string;
  humanLabel?: string;
  threshold?: number;
  actualValue?: number;
  wentLeft?: boolean;
  leafValue?: number;
  expectedValue: number;
  left?: TrainedTreeNodeTrace;
  right?: TrainedTreeNodeTrace;
}

export interface TrainedTreeTrace {
  treeIndex: number;
  contributionLogOdds: number;
  contributionPctPts: number;
  leafValue: number;
  root: TrainedTreeNodeTrace;
}

export interface FeatureAttributionItem {
  key: string;
  label: string;
  valueFormatted: string;
  logOddsImpact: number;
  pctPtsImpact: number;
}

export interface ExplainableDecisionTree {
  baseProbabilityPct: number;
  finalProbabilityPct: number;
  horizonLabel: string;
  verdictHeadline: string;
  verdictSummary: string;
  steps: DecisionTreeStep[];
  bullishFactors: FactorImpactItem[];
  bearishFactors: FactorImpactItem[];
  featureAttributions: FeatureAttributionItem[];
  trainedTrees: TrainedTreeTrace[];
}

export interface ModelValidationMetrics {
  modelVersion: string;
  trainedAt: string;
  trainingSamples: number;
  validationSamples: number;
  horizonDays: number;
  directionOosAccuracyPct: number;
  oldHeuristicOosAccuracyPct: number;
  brierScore: number;
  baselineBrierScore: number;
  alphaOosAccuracyPct: number;
  volRegimeOosAccuracyPct: number;
  volRegressorOosR2: number;
  channel80CoveragePct: number;
  oldChannelCoveragePct: number;
  calibrationMethod?: 'platt' | 'temperature' | 'none';
  rawBrierScore?: number;
  calibratedBrierScore?: number;
  calibrationEce?: number;
  alphaBrierScore?: number;
  universeTickerCount?: number;
  // v4 Institutional Multi-Horizon & Portfolio Quant Metrics
  direction21dOosAccuracyPct?: number;
  direction21dBrierScore?: number;
  direction21dBaselineBrierScore?: number;
  direction21dRocAuc?: number;
  oosRocAuc?: number;
  alphaOosRocAuc?: number;
  highConvictionAccuracyPct?: number;
  highConvictionCoveragePct?: number;
  oosInformationCoefficient?: number;
  oosInformationCoefficient21d?: number;
  oosSharpeLongShort?: number;
  tailDownsideZ?: number;
  tailUpsideZ?: number;
  featureCount?: number;
}

export interface MacroRegimeSnapshot {
  vixLevel: number;
  vixChange5dPct: number;
  qqqChange1dPct: number;
  qqqChange5dPct: number;
  smhChange1dPct: number;
  smhChange5dPct: number;
  marketBreadthPct: number;
  regimeLabel: 'CALM_RISK_ON' | 'ELEVATED_CAUTION' | 'HIGH_FEAR_STRESS';
}

export interface XGBoostPrediction {
  trajectory: ModelTrajectory;
  confidencePercent: number; // 0 to 100
  signalScore: number; // -1.0 to +1.0
  thesis: string;
  riskLevel: RiskLevel;
  featureImportance: {
    newsSentiment: number;
    dispatchVolume: number;
    priceMomentum: number;
    openSourcePressure: number;
    volatility: number;
  };
  decisionPath: string[];
  rsi14?: number;
  smaTrend?: 'UPWARD_EXPANSION' | 'NEUTRAL_FLAT' | 'DOWNWARD_DRIFT';
  sma5?: number;
  sma15?: number;
  relativeAlpha?: number;
  volatilityAnnualized?: number;
  expected30dChannel?: PriceChannel30d;
  paperVelocityScore?: number;
  upProbabilityPct?: number;
  upProbability5dPct?: number;
  upProbability21dPct?: number;
  convictionTier?: ConvictionTier;
  signalAgreementScore?: number; // 0 to 100
  predictedDirection?: 'UP' | 'DOWN' | 'FLAT';
  expectedReturn5dPct?: number;
  expectedReturn30dPct?: number;
  peerOutperformProbPct?: number;
  highVolRegimeProbPct?: number;
  forecastVolAnnualized?: number;
  rsi5?: number;
  sma20?: number;
  sma50?: number;
  sma200?: number;
  atr14Pct?: number;
  rvol20?: number;
  bbPctB?: number;
  return5dPct?: number;
  return21dPct?: number;
  ret63d?: number;
  distSma50?: number;
  distSma200?: number;
  sma20vs50?: number;
  pos52w?: number;
  trendStrength?: number;
  macdHistNorm?: number;
  // v4 Institutional Microstructure & Idiosyncratic Alpha Telemetry
  ibs?: number;
  cmf20?: number;
  volCompression?: number;
  betaAdjAlpha21d?: number;
  downsideVolRatio?: number;
  drawdown63d?: number;
  forecastCone?: ForecastConePoint[];
  decisionTree?: ExplainableDecisionTree;
}

export interface StockQuote {
  symbol: TickerSymbol;
  companyName: string;
  category: MarketCategory;
  sectorLabel: string;
  currentPrice: number;
  changeAmount: number;
  changePercent: number;
  currency: string;
  marketCapFormatted: string;
  volumeFormatted: string;
  sparkline: number[];
  high52w?: number;
  low52w?: number;
}

export interface StockAnalysis extends StockQuote {
  prediction: XGBoostPrediction;
  correlatedArticles: NewsCatalyst[];
  lastModelRun: string;
}

export interface StockDetailResponse {
  stock: StockAnalysis;
  isCurated: boolean;
  exchange?: string;
  marketState?: string;
  peRatio?: number;
  forwardPe?: number;
  eps?: number;
  dividendYieldPct?: number;
  beta?: number;
  dayHigh?: number;
  dayLow?: number;
  openPrice?: number;
  previousClose?: number;
  avgVolumeFormatted?: string;
  candles: ChartCandle[];
  timeframe: ChartTimeframe;
  forecastCone: ForecastConePoint[];
  macroRegime?: MacroRegimeSnapshot;
  modelValidation?: ModelValidationMetrics;
  fetchedAt: string;
}

export interface MarketOverviewResponse {
  timestamp: string;
  macroSentimentScore: number;
  macroSentimentLabel: string;
  activeDispatchesCount: number;
  stocks: StockAnalysis[];
  disclaimer: string;
  macroRegime?: MacroRegimeSnapshot;
  modelValidation?: ModelValidationMetrics;
  liveNewsCount?: number;
}
