import { decodeHtmlEntities } from './sanitize';
import { safeJsonParse } from './request-security';

export type StockNewsSourceType = 'LOCAL_RSS' | 'YAHOO_FINANCE' | 'GOOGLE_NEWS';
export type StockNewsMatchType = 'DIRECT' | 'ECOSYSTEM';

export interface LocalArticleLike {
  id?: string;
  title: string;
  canonicalUrl?: string;
  url?: string;
  sourceName?: string;
  publishedAt?: string;
  contentSnippet?: string;
  summary?: { tldr?: string } | string;
  lab?: string;
  imageUrl?: string;
}

export interface StockNewsQuery {
  symbol: string;
  companyName?: string;
  strictPatterns?: ReadonlyArray<RegExp | string>;
  ecosystemPatterns?: ReadonlyArray<RegExp | string>;
  labs?: readonly string[];
  localArticles?: readonly LocalArticleLike[];
  maxResults?: number;
  maxAgeDays?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  includeYahoo?: boolean;
  includeGoogleNews?: boolean;
  nowMs?: number;
}

export interface RawFetchedStockNewsItem {
  id: string;
  title: string;
  snippet: string;
  url: string;
  canonicalUrl: string;
  sourceName: string;
  sourceOrigin: StockNewsSourceType;
  publishedAt: string;
  matchType: StockNewsMatchType;
  matchReason: string;
  authorityWeight: number;
  imageUrl?: string;
  relatedTickers?: string[];
}

export interface SourceFetchStatus {
  source: StockNewsSourceType;
  ok: boolean;
  rawCount: number;
  matchedCount: number;
  durationMs: number;
  error?: string;
}

export interface StockNewsFetchResult {
  symbol: string;
  companyName: string;
  fetchedAt: string;
  items: RawFetchedStockNewsItem[];
  sources: SourceFetchStatus[];
  deduplicatedCount: number;
  directCount: number;
  ecosystemCount: number;
}

export interface EntityMatchResult {
  matched: boolean;
  matchType?: StockNewsMatchType;
  reason?: string;
}

interface CompanyEntityProfile {
  companyName: string;
  directPatterns: RegExp[];
  ecosystemPatterns?: RegExp[];
  negativePatterns?: RegExp[];
  labs?: string[];
}

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_MAX_RESULTS = 20;
const DEFAULT_MAX_AGE_DAYS = 14;
const MAX_YAHOO_BYTES = 1024 * 1024; // 1 MB cap
const MAX_GOOGLE_RSS_BYTES = 2 * 1024 * 1024; // 2 MB cap
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) LatentSpace/3.0';

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.lan',
  '.corp',
  '.intranet',
];

const TRACKING_PARAM_NAMES = new Set([
  'ref',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'si',
  'share',
  'ncid',
  'cmpid',
  'mod',
  'guccounter',
  'guce_referrer',
  'guce_referrer_sig',
  'oc',
  'ved',
  'usg',
  'src',
  's',
]);

const TITLE_STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'by',
  'with',
  'and',
  'or',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'as',
  'its',
  'it',
  'from',
  'that',
  'this',
  'after',
  'over',
  'into',
  'amid',
  'says',
  'say',
  'said',
  'report',
  'reports',
  'update',
  'new',
  'how',
  'why',
  'what',
  'will',
  'may',
  'could',
  'about',
  'more',
  'than',
  'their',
  'his',
  'her',
  'has',
  'have',
]);

/**
 * Tickers that collide with common English words, AI jargon, or non-equity acronyms.
 * These NEVER match on bare ticker tokens alone — they require explicit `$SYMBOL`,
 * exchange qualification (`NASDAQ: SYMBOL` / `NYSE: SYMBOL`), or verified company/product cues.
 */
export const AMBIGUOUS_TICKERS: ReadonlySet<string> = new Set([
  'AI',
  'ON',
  'NET',
  'NOW',
  'APP',
  'PATH',
  'SQ',
  'TEAM',
  'SHOP',
  'ARM',
  'META',
  'APPLE',
  'AAPL',
  'AMD',
  'SNAP',
  'SPOT',
  'DASH',
  'BOX',
  'BILL',
  'DOCS',
  'OPEN',
  'RUN',
  'ALL',
  'ARE',
  'CAN',
  'CAR',
  'CAT',
  'COIN',
  'DAY',
  'DELL',
  'FAST',
  'FIVE',
  'FLOW',
  'GOOD',
  'HAS',
  'HERE',
  'HOLD',
  'HOME',
  'HOOD',
  'HOPE',
  'JOB',
  'KEY',
  'KIND',
  'LIFE',
  'LINE',
  'LINK',
  'LIVE',
  'LOVE',
  'LOW',
  'MAIN',
  'MAN',
  'MARK',
  'MAX',
  'MIND',
  'NEXT',
  'NICE',
  'NOTE',
  'ONE',
  'OUT',
  'PAY',
  'PEAK',
  'PINS',
  'PLAY',
  'PLUS',
  'POST',
  'PRO',
  'PURE',
  'REAL',
  'SAFE',
  'SAP',
  'SAVE',
  'SEE',
  'SELF',
  'SITE',
  'SNOW',
  'SOON',
  'STAR',
  'STEP',
  'TECH',
  'TELL',
  'TIME',
  'TRUE',
  'TWO',
  'UBER',
  'UNIT',
  'VIEW',
  'WAY',
  'WELL',
  'WIDE',
  'WIN',
  'WORK',
  'YOU',
  'ZOOM',
]);

const GENERIC_SINGLE_WORD_BRANDS = new Set([
  'apple',
  'arm',
  'block',
  'box',
  'bill',
  'dash',
  'meta',
  'net',
  'now',
  'on',
  'open',
  'path',
  'sap',
  'shop',
  'snap',
  'snow',
  'spot',
  'square',
  'team',
  'uber',
  'unity',
  'zoom',
]);

const FINANCIAL_TECH_CONTEXT_TERMS =
  '(?:stock|stocks|shares|earnings|revenue|guidance|quarter|q[1-4]|forecast|outlook|valuation|ipo|ceo|cfo|chips?|gpu|gpus|cpu|cpus|ai|cloud|erp|saas|software|platform|datacenter|data\\s+center|server|foundry|semiconductor|nasdaq|nyse|wall\\s+street|analyst|upgrade[ds]?|downgrade[ds]?|price\\s+target|acquires?|acquisition|partnership|contract|launches?|unveils?|announces?|releases?|beats?|misses?|cuts?|raises?)';

const LEGAL_SUFFIX_REGEX =
  /,?\s+\b(?:incorporated|inc\.?|corporation|corp\.?|limited|ltd\.?|plc|n\.v\.|s\.a\.|se|ag|co\.?|company|holdings?|group|technologies|technology|usa|international|class\s+[a-z]|common\s+stock)\b\.?/gi;

/**
 * Curated entity disambiguation profiles for high-interest & ambiguous tech tickers.
 * Any arbitrary ticker outside this map falls back to dynamic company + `$SYMBOL` disambiguation.
 */
const KNOWN_COMPANY_PROFILES: Readonly<Record<string, CompanyEntityProfile>> = Object.freeze({
  NVDA: {
    companyName: 'NVIDIA Corporation',
    directPatterns: [
      /\bnvidia\b/i,
      /\bjensen\s+huang\b/i,
      /\bblackwell\b/i,
      /\b(?:b100|b200|gb200|gb300|h100|h200)\b/i,
      /\bcuda\b/i,
      /\bgeforce\b/i,
      /\bdgx\b/i,
      /\bvera\s+rubin\b/i,
      /\brubin\s+gpu\b/i,
    ],
    ecosystemPatterns: [/\bai\s+(?:chip|chips|gpu|gpus|accelerator)\b/i, /\bdata\s+center\s+gpu\b/i],
    labs: ['NVIDIA'],
  },
  AI: {
    companyName: 'C3.ai, Inc.',
    directPatterns: [/\bc3\.ai\b/i, /\bc3\s+ai\b/i, /\bthomas\s+siebel\b/i, /\btom\s+siebel\b/i],
    ecosystemPatterns: [/\benterprise\s+ai\s+software\b/i],
  },
  ON: {
    companyName: 'ON Semiconductor Corporation',
    directPatterns: [/\bonsemi\b/i, /\bon\s+semiconductor\b/i, /\bhassane\s+el-?khoury\b/i],
    ecosystemPatterns: [/\bsilicon\s+carbide\s+(?:chips?|mosfets?|power|wafers?)\b/i],
  },
  NET: {
    companyName: 'Cloudflare, Inc.',
    directPatterns: [/\bcloudflare\b/i, /\bmatthew\s+prince\b/i, /\bworkers\s+ai\b/i],
    ecosystemPatterns: [/\bedge\s+(?:cdn|security)\b/i, /\bddos\s+mitigation\b/i],
  },
  NOW: {
    companyName: 'ServiceNow, Inc.',
    directPatterns: [/\bservicenow\b/i, /\bbill\s+mcdermott\b/i, /\bnow\s+assist\b/i],
    ecosystemPatterns: [/\benterprise\s+workflow\s+automation\b/i],
  },
  APP: {
    companyName: 'AppLovin Corporation',
    directPatterns: [/\bapplovin\b/i, /\badam\s+foroughi\b/i, /\baxon\s+2(?:\.0)?\b/i],
    ecosystemPatterns: [/\bmobile\s+ad\s+(?:tech|monetization)\b/i],
  },
  PATH: {
    companyName: 'UiPath Inc.',
    directPatterns: [/\buipath\b/i, /\bdaniel\s+dines\b/i],
    ecosystemPatterns: [/\brobotic\s+process\s+automation\b/i],
  },
  SQ: {
    companyName: 'Block, Inc.',
    directPatterns: [
      /\bblock,?\s+inc\.?\b/i,
      /\bblock\s+(?:stock|shares|earnings|revenue|guidance|fintech|payments|ceo)\b/i,
      /\bcash\s+app\b/i,
      /\bsquare\s+(?:pos|payments|seller|merchants|point-of-sale)\b/i,
      /\bjack\s+dorsey\b/i,
    ],
    ecosystemPatterns: [/\bmerchant\s+payments\s+fintech\b/i],
  },
  TEAM: {
    companyName: 'Atlassian Corporation',
    directPatterns: [
      /\batlassian\b/i,
      /\bjira\b/i,
      /\bconfluence\b/i,
      /\bbitbucket\b/i,
      /\bscott\s+farquhar\b/i,
      /\bmike\s+cannon-?brookes\b/i,
    ],
    ecosystemPatterns: [/\bdeveloper\s+collaboration\s+software\b/i],
  },
  SHOP: {
    companyName: 'Shopify Inc.',
    directPatterns: [/\bshopify\b/i, /\btobi\s+l[uü]tke\b/i, /\bharley\s+finkelstein\b/i],
    ecosystemPatterns: [/\be-?commerce\s+saas\s+platform\b/i],
  },
  ARM: {
    companyName: 'Arm Holdings plc',
    directPatterns: [
      /\barm\s+holdings\b/i,
      /\barm\s+(?:ltd|limited)\b/i,
      /\brene\s+haas\b/i,
      /\barmv9\b/i,
      /\bneoverse\b/i,
      new RegExp(`\\barm\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`, 'i'),
      /\b(?:softbank|qualcomm|nvidia|apple|tsmc)\b[^.]{0,60}\barm\b/i,
    ],
    ecosystemPatterns: [/\barm-based\s+(?:chips?|cpus?|processors?|servers?)\b/i],
    negativePatterns: [/\brobotic\s+arm\b/i, /\barm['’]s\s+length\b/i, /\barm\s+wrestling\b/i],
  },
  META: {
    companyName: 'Meta Platforms, Inc.',
    directPatterns: [
      /\bmeta\s+platforms\b/i,
      /\bmeta\s+ai\b/i,
      /\bmark\s+zuckerberg\b/i,
      /\bfacebook\b/i,
      /\binstagram\b/i,
      /\bwhatsapp\b/i,
      /\breality\s+labs\b/i,
      /\bllama\s+[234]\b/i,
      new RegExp(`\\bmeta\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`, 'i'),
    ],
    ecosystemPatterns: [/\bopen-?weights?\s+llm\b/i, /\bsocial\s+ad\s+spending\b/i],
    negativePatterns: [/\bmeta-?(?:learning|analysis|prompting|data|cognition)\b/i],
    labs: ['Meta AI'],
  },
  AAPL: {
    companyName: 'Apple Inc.',
    directPatterns: [
      /\bapple\s+inc\.?\b/i,
      /\bapple\s+intelligence\b/i,
      /\bapple\s+silicon\b/i,
      /\btim\s+cook\b/i,
      /\biphone\b/i,
      /\bmacbook\b/i,
      /\bipad\b/i,
      /\bvision\s+pro\b/i,
      /\bios\s+\d+\b/i,
      /\bmacos\b/i,
      /\bsiri\b/i,
      new RegExp(`\\bapple(?:'s|’s)?\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`, 'i'),
    ],
    ecosystemPatterns: [/\bon-?device\s+ai\s+smartphone\b/i],
    negativePatterns: [/\bapple\s+(?:pie|orchard|cider|juice|harvest)\b/i, /\bbig\s+apple\b/i],
  },
  APPLE: {
    companyName: 'Apple Inc.',
    directPatterns: [
      /\bapple\s+inc\.?\b/i,
      /\bapple\s+intelligence\b/i,
      /\bapple\s+silicon\b/i,
      /\btim\s+cook\b/i,
      /\biphone\b/i,
      /\bmacbook\b/i,
      /\bvision\s+pro\b/i,
      new RegExp(`\\bapple(?:'s|’s)?\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`, 'i'),
    ],
    negativePatterns: [/\bapple\s+(?:pie|orchard|cider|juice|harvest)\b/i, /\bbig\s+apple\b/i],
  },
  AMD: {
    companyName: 'Advanced Micro Devices, Inc.',
    directPatterns: [
      /\badvanced\s+micro\s+devices\b/i,
      /\blisa\s+su\b/i,
      /\binstinct\s+mi\d+/i,
      /\bmi(?:300|325|350|400)[a-z]?\b/i,
      /\bryzen\b/i,
      /\bepyc\b/i,
      /\bradeon\b/i,
      /\brocm\b/i,
      new RegExp(`\\bAMD(?:'s|’s)?\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`),
      /\b(?:nvidia|intel|tsmc|microsoft|meta|oracle)\b[^.]{0,50}\bAMD\b/,
    ],
    ecosystemPatterns: [/\bai\s+accelerator\s+competition\b/i, /\bx86\s+server\s+cpu\b/i],
    negativePatterns: [/\bmacular\s+degeneration\b/i, /\bretinal\b/i, /\bophthalmology\b/i],
  },
  MSFT: {
    companyName: 'Microsoft Corporation',
    directPatterns: [
      /\bmicrosoft\b/i,
      /\bsatya\s+nadella\b/i,
      /\bazure\s+(?:ai|cloud|openai)\b/i,
      /\bcopilot\b/i,
      /\bgithub\s+copilot\b/i,
    ],
    ecosystemPatterns: [/\bhyperscaler\s+cloud\b/i],
  },
  GOOGL: {
    companyName: 'Alphabet Inc.',
    directPatterns: [
      /\balphabet\b/i,
      /\bgoogle\s+(?:deepmind|cloud|ai|search|stock|shares|earnings|revenue|tpu)\b/i,
      /\bdeepmind\b/i,
      /\bsundar\s+pichai\b/i,
      /\bgemini\s+[234]\b/i,
      /\bwaymo\b/i,
    ],
    ecosystemPatterns: [/\btpu\s+cluster\b/i],
    labs: ['Google DeepMind'],
  },
  AMZN: {
    companyName: 'Amazon.com, Inc.',
    directPatterns: [
      /\bamazon\b/i,
      /\baws\b/i,
      /\bandy\s+jassy\b/i,
      /\btrainium\b/i,
      /\binferentia\b/i,
      /\bamazon\s+bedrock\b/i,
    ],
    ecosystemPatterns: [/\bcloud\s+infrastructure\s+capex\b/i],
  },
  TSLA: {
    companyName: 'Tesla, Inc.',
    directPatterns: [/\btesla\b/i, /\boptimus\s+robot\b/i, /\bfull\s+self-?driving\b/i, /\brobotaxi\b/i],
    ecosystemPatterns: [/\bautonomous\s+ev\b/i],
  },
  TSM: {
    companyName: 'Taiwan Semiconductor Manufacturing Company',
    directPatterns: [/\btsmc\b/i, /\btaiwan\s+semiconductor\b/i, /\bcowos\b/i],
    ecosystemPatterns: [/\bsemiconductor\s+foundry\b/i, /\b2nm\s+node\b/i],
  },
  ANET: {
    companyName: 'Arista Networks, Inc.',
    directPatterns: [/\barista\s+networks\b/i, /\bjayshree\s+ullal\b/i, /\barista\s+eos\b/i],
    ecosystemPatterns: [/\b800g\s+ethernet\s+switch/i, /\bai\s+networking\s+fabric\b/i],
  },
  SAP: {
    companyName: 'SAP SE',
    directPatterns: [
      /\bsap\s+se\b/i,
      /\bchristian\s+klein\b/i,
      /\bsap\s+(?:s\/4hana|btp|joule|business\s+ai)\b/i,
      new RegExp(`\\bSAP(?:'s|’s)?\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`),
    ],
    ecosystemPatterns: [/\benterprise\s+erp\s+cloud\b/i],
    negativePatterns: [/\bmaple\s+sap\b/i, /\btree\s+sap\b/i],
  },
  RKLB: {
    companyName: 'Rocket Lab USA, Inc.',
    directPatterns: [
      /\brocket\s+lab\b/i,
      /\bpeter\s+beck\b/i,
      /\bneutron\s+rocket\b/i,
      /\belectron\s+rocket\b/i,
    ],
    ecosystemPatterns: [/\bsmall-?sat\s+launch\b/i, /\bcommercial\s+space\s+launch\b/i],
  },
  SNOW: {
    companyName: 'Snowflake Inc.',
    directPatterns: [/\bsnowflake\b/i, /\bsridhar\s+ramaswamy\b/i, /\bcortex\s+ai\b/i],
    ecosystemPatterns: [/\bcloud\s+data\s+warehouse\b/i],
  },
  PLTR: {
    companyName: 'Palantir Technologies Inc.',
    directPatterns: [/\bpalantir\b/i, /\balex\s+karp\b/i, /\bpalantir\s+aip\b/i],
    ecosystemPatterns: [/\bdefense\s+ai\s+software\b/i],
  },
  CRWD: {
    companyName: 'CrowdStrike Holdings, Inc.',
    directPatterns: [/\bcrowdstrike\b/i, /\bgeorge\s+kurtz\b/i, /\bfalcon\s+platform\b/i],
    ecosystemPatterns: [/\bendpoint\s+cybersecurity\b/i],
  },
});

const SOURCE_AUTHORITY_RULES: ReadonlyArray<{ pattern: RegExp; weight: number }> = [
  // Tier 1A: Primary institutional wires, prestige financial papers, official regulatory/IR
  { pattern: /\breuters\b/i, weight: 1.25 },
  { pattern: /\bbloomberg\b/i, weight: 1.25 },
  { pattern: /\bfinancial\s+times\b|\bft\.com\b/i, weight: 1.25 },
  { pattern: /\bwall\s+street\s+journal\b|\bwsj\b/i, weight: 1.25 },
  { pattern: /\bsec\b|\bofficial\s+ir\b|\binvestor\s+relations\b|\bedgar\b/i, weight: 1.25 },

  // Tier 1B: Institutional equity, silicon & deep tech analysis
  { pattern: /\bbarron['’]?s\b/i, weight: 1.20 },
  { pattern: /\bsemianalysis\b/i, weight: 1.20 },
  { pattern: /\bthe\s+information\b/i, weight: 1.20 },
  { pattern: /\bstratechery\b/i, weight: 1.20 },

  // Tier 1C: Top financial broadcast & authoritative engineering/research press
  { pattern: /\bcnbc\b/i, weight: 1.15 },
  { pattern: /\bieee\s+spectrum\b/i, weight: 1.15 },
  { pattern: /\bmit\s+technology\s+review\b/i, weight: 1.15 },
  { pattern: /\bthe\s+economist\b/i, weight: 1.15 },
  { pattern: /\bopenai\b|\bdeepmind\b|\bnvidia\s+ai\s+news\b|\banthropic\b/i, weight: 1.15 },

  // Tier 2A: High-signal tech journalism & newsletters
  { pattern: /\btechcrunch\b/i, weight: 1.10 },
  { pattern: /\bars\s+technica\b/i, weight: 1.10 },
  { pattern: /\bthe\s+verge\b/i, weight: 1.05 },
  { pattern: /\bwired\b/i, weight: 1.05 },
  { pattern: /\bmarketwatch\b/i, weight: 1.05 },
  { pattern: /\binvestor['’]?s\s+business\s+daily\b|\bibd\b/i, weight: 1.05 },
  { pattern: /\bthe\s+register\b/i, weight: 1.05 },
  { pattern: /\bsemafor\b|\baxios\b|\bforbes\b|\bfortune\b/i, weight: 1.05 },
  { pattern: /\binterconnects\b|\bahead\s+of\s+ai\b|\bsimon\s+willison\b|\bhugging\s+face\b/i, weight: 1.05 },

  // Tier 2B: Mainstream wires, financial portals & specialist trade press
  { pattern: /\byahoo\s+finance\b/i, weight: 0.98 },
  { pattern: /\bbusiness\s+wire\b|\bpr\s+newswire\b|\bglobenewswire\b/i, weight: 0.98 },
  { pattern: /\bmorningstar\b|\bseeking\s+alpha\b/i, weight: 0.95 },
  { pattern: /\bsiliconangle\b|\bventurebeat\b|\bzdnet\b|\btom['’]?s\s+hardware\b|\bservethehome\b|\barxiv\b/i, weight: 0.95 },

  // Tier 3: Lower-signal retail aggregators / automated stock blogs
  { pattern: /\bbenzinga\b|\bzacks\b|\bmotley\s+fool\b|\btipranks\b/i, weight: 0.72 },
  { pattern: /\binvestorplace\b|\b24\/7\s+wall\s+st\b|\bsimply\s+wall\s+st\b|\bmarketbeat\b/i, weight: 0.68 },
  { pattern: /\binsider\s+monkey\b|\bstocknews\b|\bgurufocus\b|\bdefense\s+world\b|\betf\s+daily\b/i, weight: 0.62 },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deterministicHash16(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function isReservedIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

function isReservedIpv6(bareHost: string): boolean {
  const lower = bareHost.toLowerCase();
  if (
    lower === '::' ||
    lower === '::1' ||
    lower === '0:0:0:0:0:0:0:0' ||
    lower === '0:0:0:0:0:0:0:1' ||
    lower.startsWith('::ffff:') ||
    lower.startsWith('0:0:0:0:0:ffff:') ||
    lower.startsWith('64:ff9b:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb') ||
    lower.startsWith('ff') ||
    lower.startsWith('2001:db8:') ||
    lower.startsWith('100::')
  ) {
    return true;
  }
  return false;
}

/**
 * Strictly validates that a URL is a public HTTPS URL on port 443 with no credentials
 * and no loopback/RFC1918/cloud-metadata hosts. Rejects http:, javascript:, data:, file:, etc.
 */
export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  const trimmed = decodeHtmlEntities(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port !== '' && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return false;

  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (bareHost.includes(':')) {
    return !isReservedIpv6(bareHost);
  }

  if (
    bareHost === 'localhost' ||
    bareHost === 'metadata' ||
    bareHost === 'metadata.google.internal' ||
    bareHost === 'internal.latentspace' ||
    !bareHost.includes('.') ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => bareHost.endsWith(suffix))
  ) {
    return false;
  }

  if (/^\d+$/.test(bareHost) || /^0x[0-9a-f]+$/i.test(bareHost) || isReservedIpv4(bareHost)) {
    return false;
  }

  return true;
}

/**
 * Canonicalizes a safe public HTTPS URL for cross-source deduplication.
 * Returns empty string if the URL is not a safe public HTTPS endpoint.
 */
export function canonicalizeNewsUrl(rawUrl: string): string {
  const trimmed = decodeHtmlEntities(rawUrl || '').trim();
  if (!isSafePublicHttpsUrl(trimmed)) return '';

  try {
    const parsed = new URL(trimmed);
    const normalizedHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
    parsed.hostname = normalizedHost;

    // Strip arXiv version suffixes so v1/v2 dedupe against unversioned URLs
    if (normalizedHost === 'arxiv.org' && /^\/(?:abs|pdf)\//.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname
        .replace(/^\/pdf\//, '/abs/')
        .replace(/\.pdf$/i, '')
        .replace(/v\d+$/i, '');
    }

    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_val, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAM_NAMES.has(lower)) {
        keysToDelete.push(key);
      }
    });
    for (const key of keysToDelete) {
      parsed.searchParams.delete(key);
    }

    parsed.hash = '';
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Linear-time XML sanitizer preventing XXE / Billion Laughs attacks.
 * Rejects any XML containing `<!ENTITY` and strips `<!DOCTYPE ...>` and control bytes.
 */
export function sanitizeRssXml(xml: string): string {
  if (!xml) return '';
  if (/<!ENTITY\b/i.test(xml)) {
    throw new Error('Blocked unsafe XML ENTITY declaration');
  }

  let cleaned = xml.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  let searchPos = 0;

  while (searchPos < cleaned.length) {
    const upperIdx = cleaned.indexOf('<!DOCTYPE', searchPos);
    const lowerIdx = cleaned.indexOf('<!doctype', searchPos);
    const idx =
      upperIdx === -1 ? lowerIdx : lowerIdx === -1 ? upperIdx : Math.min(upperIdx, lowerIdx);

    if (idx === -1) break;

    let cursor = idx + 9;
    let inBracket = false;
    while (cursor < cleaned.length) {
      const ch = cleaned[cursor];
      if (ch === '[') {
        inBracket = true;
      } else if (ch === ']' && inBracket) {
        inBracket = false;
      } else if (ch === '>' && !inBracket) {
        cursor++;
        break;
      }
      cursor++;
    }

    cleaned = cleaned.slice(0, idx) + ' ' + cleaned.slice(cursor);
    searchPos = idx + 1;
  }

  return cleaned;
}

function stripHtmlTags(html: string): string {
  if (!html) return '';
  return decodeHtmlEntities(html.replace(/<[^>]{0,2048}>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapCdata(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<![CDATA[') && trimmed.endsWith(']]>')) {
    return trimmed.slice(9, -3);
  }
  return trimmed;
}

function safeParseIsoDate(raw: string | number | undefined, fallbackIso: string): string {
  if (raw === undefined || raw === null || raw === '') return fallbackIso;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
  }
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
}

function stripPublisherSuffix(title: string, sourceName?: string): string {
  const cleanTitle = decodeHtmlEntities(title || '').replace(/\s+/g, ' ').trim();
  if (!cleanTitle) return '';

  if (sourceName) {
    const cleanSource = decodeHtmlEntities(sourceName).trim();
    if (cleanSource.length >= 2) {
      const suffixRx = new RegExp(`\\s+[-–—|]\\s+${escapeRegex(cleanSource)}$`, 'i');
      const stripped = cleanTitle.replace(suffixRx, '').trim();
      if (stripped.length >= 12) return stripped;
    }
  }

  return cleanTitle;
}

/**
 * Computes source authority weight bounded strictly to [0.60, 1.25].
 */
export function getSourceAuthorityWeight(sourceName: string, url?: string): number {
  const trimmedSource = (sourceName || '').trim();
  if (/^ft$/i.test(trimmedSource)) return 1.25;
  const probe = `${trimmedSource} ${url || ''}`;
  for (const rule of SOURCE_AUTHORITY_RULES) {
    if (rule.pattern.test(probe)) {
      return Math.max(0.6, Math.min(1.25, rule.weight));
    }
  }
  return 0.85;
}

function stripCompanyLegalSuffixes(companyName: string): string {
  return companyName
    .replace(LEGAL_SUFFIX_REGEX, ' ')
    .replace(/[,.;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toPatternRegex(entry: RegExp | string): RegExp | null {
  if (entry instanceof RegExp) return entry;
  const trimmed = entry.trim();
  if (!trimmed) return null;
  return new RegExp(`\\b${escapeRegex(trimmed)}\\b`, 'i');
}

export interface StockEntityMatcher {
  symbol: string;
  companyName: string;
  isAmbiguousSymbol: boolean;
  match(title: string, snippet?: string, meta?: { lab?: string; relatedTickers?: string[] }): EntityMatchResult;
}

/**
 * Builds a strict, ambiguity-aware entity matcher for any curated or arbitrary ticker.
 */
export function createStockEntityMatcher(query: Pick<
  StockNewsQuery,
  'symbol' | 'companyName' | 'strictPatterns' | 'ecosystemPatterns' | 'labs'
>): StockEntityMatcher {
  const symbol = query.symbol.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
  const profile = KNOWN_COMPANY_PROFILES[symbol];
  const companyName = (query.companyName || profile?.companyName || symbol).trim();
  const isAmbiguousSymbol = symbol.length <= 3 || AMBIGUOUS_TICKERS.has(symbol);

  const escapedSymbol = escapeRegex(symbol);

  // Explicit financial ticker citations always count as DIRECT even for ambiguous symbols
  const explicitTickerPatterns: RegExp[] = [
    new RegExp(`\\$${escapedSymbol}(?![A-Za-z0-9])`, 'i'),
    new RegExp(
      `\\b(?:NASDAQ|NYSE|AMEX|TSX|LSE|XETRA|ETR|HKEX|TSE|TYO)\\s*:\\s*${escapedSymbol}\\b`,
      'i'
    ),
    new RegExp(
      `\\((?:NASDAQ|NYSE|AMEX|TSX|LSE|XETRA)\\s*:\\s*${escapedSymbol}\\)`,
      'i'
    ),
  ];

  // For non-ambiguous >=4-char symbols (e.g., NVDA, ANET, RKLB, CRWD, MSFT), standalone uppercase ticker is unambiguous
  if (!isAmbiguousSymbol && symbol.length >= 4) {
    explicitTickerPatterns.push(new RegExp(`\\b${escapedSymbol}\\b`));
    explicitTickerPatterns.push(new RegExp(`\\(${escapedSymbol}\\)`, 'i'));
  }

  const directPatterns: RegExp[] = [...(profile?.directPatterns ?? [])];
  const ecosystemPatterns: RegExp[] = [...(profile?.ecosystemPatterns ?? [])];
  const negativePatterns: RegExp[] = [...(profile?.negativePatterns ?? [])];
  const labs = new Set<string>(
    [...(profile?.labs ?? []), ...(query.labs ?? [])].map((l) => l.trim().toLowerCase()).filter(Boolean)
  );

  // Derive safe patterns from caller-supplied companyName (crucial for arbitrary tickers like ANET, SAP, RKLB)
  if (companyName && companyName.toUpperCase() !== symbol) {
    const coreName = stripCompanyLegalSuffixes(companyName);
    const fullNameClean = companyName.replace(/\s+/g, ' ').trim();

    if (fullNameClean.length >= 4) {
      directPatterns.push(new RegExp(`\\b${escapeRegex(fullNameClean)}\\b`, 'i'));
    }

    if (coreName && coreName.toLowerCase() !== fullNameClean.toLowerCase()) {
      const words = coreName.split(/\s+/).filter(Boolean);
      const isGenericCore =
        coreName.length <= 3 ||
        (words.length === 1 && GENERIC_SINGLE_WORD_BRANDS.has(coreName.toLowerCase()));

      if (isGenericCore) {
        directPatterns.push(
          new RegExp(`\\b${escapeRegex(coreName)}(?:'s|’s)?\\s+${FINANCIAL_TECH_CONTEXT_TERMS}\\b`, 'i')
        );
      } else if (coreName.length >= 4) {
        directPatterns.push(new RegExp(`\\b${escapeRegex(coreName)}\\b`, 'i'));
      }
    }
  }

  if (query.strictPatterns) {
    for (const p of query.strictPatterns) {
      const rx = toPatternRegex(p);
      if (rx) directPatterns.push(rx);
    }
  }

  if (query.ecosystemPatterns) {
    for (const p of query.ecosystemPatterns) {
      const rx = toPatternRegex(p);
      if (rx) ecosystemPatterns.push(rx);
    }
  }

  return {
    symbol,
    companyName,
    isAmbiguousSymbol,
    match(
      title: string,
      snippet = '',
      meta?: { lab?: string; relatedTickers?: string[] }
    ): EntityMatchResult {
      const cleanTitle = decodeHtmlEntities(title || '').trim();
      const cleanSnippet = decodeHtmlEntities(snippet || '').trim();
      if (!cleanTitle) return { matched: false };

      const combined = `${cleanTitle} ${cleanSnippet}`.trim();

      // Explicit `$SYMBOL` or `(NASDAQ: SYMBOL)` / `(NYSE: SYMBOL)` overrides ambiguity cleanly
      for (const rx of explicitTickerPatterns) {
        if (rx.test(combined)) {
          return { matched: true, matchType: 'DIRECT', reason: `explicit_ticker:${symbol}` };
        }
      }

      // Check negative disambiguation exclusions (e.g., "macular degeneration" for AMD, "apple pie" for AAPL)
      const hasNegativeSignal = negativePatterns.some((rx) => rx.test(combined));
      if (hasNegativeSignal) {
        return { matched: false };
      }

      for (const rx of directPatterns) {
        if (rx.test(combined)) {
          return { matched: true, matchType: 'DIRECT', reason: 'direct_entity_match' };
        }
      }

      // Local curated lab tag match (e.g., lab: 'NVIDIA' for NVDA)
      if (meta?.lab && labs.has(meta.lab.trim().toLowerCase())) {
        return { matched: true, matchType: 'DIRECT', reason: `lab:${meta.lab}` };
      }

      for (const rx of ecosystemPatterns) {
        if (rx.test(combined)) {
          return { matched: true, matchType: 'ECOSYSTEM', reason: 'ecosystem_match' };
        }
      }

      return { matched: false };
    },
  };
}

/**
 * Tokenizes a headline into normalized content tokens for Jaccard & containment dedup.
 */
export function tokenizeNormalizedTitle(title: string, sourceName?: string): Set<string> {
  const stripped = stripPublisherSuffix(title, sourceName)
    .toLowerCase()
    .replace(/^(?:exclusive|breaking|update\s*\d*|corrects|brief)\s*[:\-–—]\s*/i, '')
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const tokens = new Set<string>();
  for (const word of stripped.split(/\s+/)) {
    if (word.length >= 2 && !TITLE_STOPWORDS.has(word)) {
      tokens.add(word);
    }
  }
  return tokens;
}

/**
 * Computes normalized title similarity (max of Jaccard and bounded high-overlap containment).
 */
export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const setA = tokenizeNormalizedTitle(titleA);
  const setB = tokenizeNormalizedTitle(titleB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  if (intersection === 0) return 0;

  const union = setA.size + setB.size - intersection;
  const jaccard = intersection / union;

  const minSize = Math.min(setA.size, setB.size);
  if (minSize >= 5 && intersection >= 4) {
    const containment = intersection / minSize;
    if (containment >= 0.85) {
      return Math.max(jaccard, containment);
    }
  }

  return jaccard;
}

function isGoogleRedirectUrl(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase() === 'news.google.com';
  } catch {
    return false;
  }
}

function choosePreferredItem(
  existing: RawFetchedStockNewsItem,
  candidate: RawFetchedStockNewsItem
): { winner: RawFetchedStockNewsItem; loser: RawFetchedStockNewsItem } {
  const score = (item: RawFetchedStockNewsItem): number => {
    let s = 0;
    if (item.matchType === 'DIRECT') s += 100;
    s += item.authorityWeight * 40;
    if (!isGoogleRedirectUrl(item.url)) s += 6;
    if (item.snippet.length > 60) s += 3;
    if (item.imageUrl) s += 1;
    return s;
  };

  const existingScore = score(existing);
  const candidateScore = score(candidate);
  if (candidateScore > existingScore) {
    return { winner: candidate, loser: existing };
  }
  return { winner: existing, loser: candidate };
}

/**
 * Deduplicates news items across Yahoo Finance, Google News, and Local RSS by:
 * 1. Canonical URL equality, and
 * 2. Normalized headline Jaccard / token-containment similarity (>= 0.65).
 * Always retains the highest-authority version while preserving richer snippet/image metadata.
 */
export function deduplicateStockNews(
  items: readonly RawFetchedStockNewsItem[],
  similarityThreshold = 0.65
): { items: RawFetchedStockNewsItem[]; duplicatesRemoved: number } {
  const kept: RawFetchedStockNewsItem[] = [];
  const urlIndex = new Map<string, number>();
  let duplicatesRemoved = 0;

  for (const rawItem of items) {
    const canonicalKey = rawItem.canonicalUrl || canonicalizeNewsUrl(rawItem.url);
    let duplicateIdx = canonicalKey ? urlIndex.get(canonicalKey) ?? -1 : -1;

    if (duplicateIdx === -1) {
      for (let i = 0; i < kept.length; i++) {
        if (computeTitleSimilarity(kept[i].title, rawItem.title) >= similarityThreshold) {
          duplicateIdx = i;
          break;
        }
      }
    }

    if (duplicateIdx === -1) {
      const idx = kept.length;
      kept.push({ ...rawItem });
      if (canonicalKey) urlIndex.set(canonicalKey, idx);
    } else {
      duplicatesRemoved++;
      const existing = kept[duplicateIdx];
      const { winner, loser } = choosePreferredItem(existing, rawItem);

      const merged: RawFetchedStockNewsItem = {
        ...winner,
        snippet:
          winner.snippet.length >= loser.snippet.length ? winner.snippet : loser.snippet,
        imageUrl: winner.imageUrl || loser.imageUrl,
        relatedTickers:
          winner.relatedTickers?.length ? winner.relatedTickers : loser.relatedTickers,
      };

      kept[duplicateIdx] = merged;
      if (merged.canonicalUrl) urlIndex.set(merged.canonicalUrl, duplicateIdx);
      if (canonicalKey) urlIndex.set(canonicalKey, duplicateIdx);
    }
  }

  return { items: kept, duplicatesRemoved };
}

function isWithinMaxAge(isoDate: string, nowMs: number, maxAgeDays: number): boolean {
  const parsedMs = Date.parse(isoDate);
  if (!Number.isFinite(parsedMs)) return true;
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
  // Allow slight future clock skew (24h) while pruning stale articles
  return nowMs - parsedMs <= maxAgeMs;
}

/**
 * Source 1: Filters local LatentSpace curated articles with strict entity disambiguation.
 */
export function filterLocalStockNews(
  localArticles: readonly LocalArticleLike[],
  matcher: StockEntityMatcher,
  options?: { nowMs?: number; maxAgeDays?: number }
): RawFetchedStockNewsItem[] {
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeDays = options?.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const fallbackIso = new Date(nowMs).toISOString();
  const results: RawFetchedStockNewsItem[] = [];

  for (const art of localArticles) {
    const rawUrl = art.canonicalUrl || art.url || '';
    const canonicalUrl = canonicalizeNewsUrl(rawUrl);
    if (!canonicalUrl) continue;

    const sourceName = decodeHtmlEntities(art.sourceName || 'LatentSpace Curated').trim();
    const title = stripPublisherSuffix(art.title || '', sourceName);
    if (!title) continue;

    const summaryText =
      typeof art.summary === 'string' ? art.summary : art.summary?.tldr || '';
    const snippet = stripHtmlTags(art.contentSnippet || summaryText).slice(0, 600);
    const publishedAt = safeParseIsoDate(art.publishedAt, fallbackIso);
    if (!isWithinMaxAge(publishedAt, nowMs, maxAgeDays)) continue;

    const match = matcher.match(title, snippet, { lab: art.lab });
    if (!match.matched || !match.matchType) continue;

    const safeImageUrl =
      art.imageUrl && isSafePublicHttpsUrl(art.imageUrl) ? art.imageUrl : undefined;

    results.push({
      id: art.id || deterministicHash16(`local:${canonicalUrl}`),
      title,
      snippet,
      url: rawUrl.trim(),
      canonicalUrl,
      sourceName,
      sourceOrigin: 'LOCAL_RSS',
      publishedAt,
      matchType: match.matchType,
      matchReason: match.reason || 'local_match',
      authorityWeight: getSourceAuthorityWeight(sourceName, canonicalUrl),
      imageUrl: safeImageUrl,
    });
  }

  return results;
}

/**
 * Source 2 parser: Parses Yahoo Finance `/v1/finance/search` JSON with strict HTTPS & entity validation.
 */
export function parseYahooFinanceNewsPayload(
  rawJsonText: string,
  matcher: StockEntityMatcher,
  options?: { nowMs?: number; maxAgeDays?: number }
): RawFetchedStockNewsItem[] {
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeDays = options?.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const fallbackIso = new Date(nowMs).toISOString();

  const parsed = safeJsonParse<Record<string, unknown>>(rawJsonText);
  const rawNews = Array.isArray(parsed?.news) ? parsed.news : [];
  const results: RawFetchedStockNewsItem[] = [];

  for (const entry of rawNews) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;

    const rawUrl = typeof rec.link === 'string' ? rec.link.trim() : '';
    const canonicalUrl = canonicalizeNewsUrl(rawUrl);
    if (!canonicalUrl) continue;

    const sourceName = decodeHtmlEntities(
      typeof rec.publisher === 'string' && rec.publisher.trim()
        ? rec.publisher.trim()
        : 'Yahoo Finance'
    );
    const title = stripPublisherSuffix(
      typeof rec.title === 'string' ? rec.title : '',
      sourceName
    );
    if (!title) continue;

    const snippet = stripHtmlTags(
      typeof rec.summary === 'string' ? rec.summary : ''
    ).slice(0, 600);

    const publishTime =
      typeof rec.providerPublishTime === 'number' || typeof rec.providerPublishTime === 'string'
        ? rec.providerPublishTime
        : undefined;
    const publishedAt = safeParseIsoDate(publishTime, fallbackIso);
    if (!isWithinMaxAge(publishedAt, nowMs, maxAgeDays)) continue;

    const relatedTickers = Array.isArray(rec.relatedTickers)
      ? rec.relatedTickers
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().toUpperCase())
      : undefined;

    const match = matcher.match(title, snippet, { relatedTickers });
    if (!match.matched || !match.matchType) continue;

    let imageUrl: string | undefined;
    const thumb = rec.thumbnail as { resolutions?: Array<{ url?: unknown }> } | undefined;
    if (Array.isArray(thumb?.resolutions)) {
      for (const res of thumb.resolutions) {
        if (typeof res?.url === 'string' && isSafePublicHttpsUrl(res.url)) {
          imageUrl = res.url.trim();
          break;
        }
      }
    }

    results.push({
      id: deterministicHash16(`yahoo:${canonicalUrl}`),
      title,
      snippet,
      url: rawUrl,
      canonicalUrl,
      sourceName,
      sourceOrigin: 'YAHOO_FINANCE',
      publishedAt,
      matchType: match.matchType,
      matchReason: match.reason || 'yahoo_match',
      authorityWeight: getSourceAuthorityWeight(sourceName, canonicalUrl),
      imageUrl,
      relatedTickers,
    });
  }

  return results;
}

/**
 * Builds the targeted Google News RSS search query for a stock symbol + company name.
 */
export function buildGoogleNewsQuery(
  symbol: string,
  companyName?: string,
  maxAgeDays = DEFAULT_MAX_AGE_DAYS
): string {
  const cleanSymbol = symbol.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '');
  const cleanCompany = (companyName || '')
    .replace(/["'<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const strippedCompany = stripCompanyLegalSuffixes(cleanCompany);

  const entityTerms = [`"$${cleanSymbol}"`];
  if (strippedCompany && strippedCompany.toUpperCase() !== cleanSymbol) {
    entityTerms.push(`"${strippedCompany}"`);
  } else if (cleanCompany && cleanCompany.toUpperCase() !== cleanSymbol) {
    entityTerms.push(`"${cleanCompany}"`);
  }

  const days = Math.max(1, Math.min(30, Math.round(maxAgeDays)));
  return `(${entityTerms.join(' OR ')}) (stock OR earnings OR AI OR tech) when:${days}d`;
}

function extractXmlTag(block: string, tagName: string): string {
  const rx = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(rx);
  return match ? unwrapCdata(match[1]) : '';
}

function extractXmlTagWithAttr(
  block: string,
  tagName: string,
  attrName: string
): { text: string; attr?: string } {
  const rx = new RegExp(`<${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(rx);
  if (!match) return { text: '' };
  const attrs = match[1] || '';
  const text = unwrapCdata(match[2] || '');
  const attrMatch = attrs.match(new RegExp(`${attrName}=["']([^"']+)["']`, 'i'));
  return { text, attr: attrMatch ? attrMatch[1] : undefined };
}

/**
 * Source 3 parser: Safely parses Google News RSS XML with XXE/DOCTYPE neutralization,
 * strict HTTPS allowlisting, publisher extraction, and strict entity disambiguation.
 */
export function parseGoogleNewsRssXml(
  rawXml: string,
  matcher: StockEntityMatcher,
  options?: { nowMs?: number; maxAgeDays?: number }
): RawFetchedStockNewsItem[] {
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeDays = options?.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const fallbackIso = new Date(nowMs).toISOString();

  const sanitizedXml = sanitizeRssXml(rawXml);
  const results: RawFetchedStockNewsItem[] = [];

  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let itemMatch: RegExpExecArray | null;
  let count = 0;

  while ((itemMatch = itemRegex.exec(sanitizedXml)) !== null && count < 30) {
    count++;
    const block = itemMatch[1];

    const rawLink = decodeHtmlEntities(extractXmlTag(block, 'link')).trim();
    const canonicalUrl = canonicalizeNewsUrl(rawLink);
    if (!canonicalUrl) continue;

    const sourceTag = extractXmlTagWithAttr(block, 'source', 'url');
    const sourceName =
      decodeHtmlEntities(sourceTag.text).trim() || 'Google News';
    const sourceUrl =
      sourceTag.attr && isSafePublicHttpsUrl(sourceTag.attr) ? sourceTag.attr : undefined;

    const rawTitle = extractXmlTag(block, 'title');
    const title = stripPublisherSuffix(rawTitle, sourceName);
    if (!title) continue;

    const rawDesc = extractXmlTag(block, 'description');
    const rawSnippet = stripHtmlTags(rawDesc);
    // Google News RSS descriptions often simply repeat the headline + publisher
    const snippet =
      computeTitleSimilarity(title, rawSnippet) >= 0.85 ? '' : rawSnippet.slice(0, 600);

    const rawPubDate = extractXmlTag(block, 'pubDate');
    const publishedAt = safeParseIsoDate(rawPubDate, fallbackIso);
    if (!isWithinMaxAge(publishedAt, nowMs, maxAgeDays)) continue;

    const match = matcher.match(title, snippet);
    if (!match.matched || !match.matchType) continue;

    results.push({
      id: deterministicHash16(`gnews:${canonicalUrl}`),
      title,
      snippet,
      url: rawLink,
      canonicalUrl,
      sourceName,
      sourceOrigin: 'GOOGLE_NEWS',
      publishedAt,
      matchType: match.matchType,
      matchReason: match.reason || 'google_news_match',
      authorityWeight: getSourceAuthorityWeight(sourceName, sourceUrl || canonicalUrl),
    });
  }

  return results;
}

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response exceeds byte ceiling (${declared} > ${maxBytes})`);
  }

  if (!response.body) {
    const text = await response.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const chunks: string[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          const keep = Math.max(0, value.byteLength - (totalBytes - maxBytes));
          if (keep > 0) {
            chunks.push(decoder.decode(value.subarray(0, keep), { stream: false }));
          }
          break;
        }
        chunks.push(decoder.decode(value, { stream: true }));
      }
    }
    chunks.push(decoder.decode());
  } finally {
    reader.releaseLock();
  }

  return chunks.join('');
}

async function fetchYahooFinanceNews(
  symbol: string,
  matcher: StockEntityMatcher,
  options: { timeoutMs: number; fetchImpl: typeof fetch; nowMs: number; maxAgeDays: number }
): Promise<{ items: RawFetchedStockNewsItem[]; rawCount: number }> {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
    symbol
  )}&newsCount=15&quotesCount=0`;

  const res = await options.fetchImpl(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`Yahoo Finance HTTP ${res.status}`);
  }

  const text = await readBoundedResponseText(res, MAX_YAHOO_BYTES);
  const parsed = safeJsonParse<Record<string, unknown>>(text);
  const rawCount = Array.isArray(parsed?.news) ? parsed.news.length : 0;
  const items = parseYahooFinanceNewsPayload(text, matcher, {
    nowMs: options.nowMs,
    maxAgeDays: options.maxAgeDays,
  });

  return { items, rawCount };
}

async function fetchGoogleNewsRss(
  symbol: string,
  companyName: string,
  matcher: StockEntityMatcher,
  options: { timeoutMs: number; fetchImpl: typeof fetch; nowMs: number; maxAgeDays: number }
): Promise<{ items: RawFetchedStockNewsItem[]; rawCount: number }> {
  const q = buildGoogleNewsQuery(symbol, companyName, options.maxAgeDays);
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    q
  )}&hl=en-US&gl=US&ceid=US:en`;

  const res = await options.fetchImpl(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
    },
    signal: AbortSignal.timeout(options.timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`Google News RSS HTTP ${res.status}`);
  }

  const xml = await readBoundedResponseText(res, MAX_GOOGLE_RSS_BYTES);
  const rawCount = (xml.match(/<item\b/gi) || []).length;
  const items = parseGoogleNewsRssXml(xml, matcher, {
    nowMs: options.nowMs,
    maxAgeDays: options.maxAgeDays,
  });

  return { items, rawCount };
}

function rankStockNewsItems(
  items: RawFetchedStockNewsItem[],
  nowMs: number
): RawFetchedStockNewsItem[] {
  const computeRankScore = (item: RawFetchedStockNewsItem): number => {
    const directBoost = item.matchType === 'DIRECT' ? 10 : 0;
    const pubMs = Date.parse(item.publishedAt);
    const ageHours = Number.isFinite(pubMs) ? Math.max(0, (nowMs - pubMs) / (1000 * 60 * 60)) : 72;
    const recencyScore = Math.exp(-ageHours / 48) * 3.0; // half-life ~33h
    const authorityScore = item.authorityWeight * 1.5;
    return directBoost + recencyScore + authorityScore;
  };

  return [...items].sort((a, b) => computeRankScore(b) - computeRankScore(a));
}

/**
 * Fetches, strictly disambiguates, deduplicates, and authority-ranks per-stock news
 * across Local Curated RSS, Yahoo Finance Ticker News, and Google News Finance/Tech RSS.
 * Fails gracefully per source without throwing.
 */
export async function fetchMultiSourceStockNews(
  query: StockNewsQuery
): Promise<StockNewsFetchResult> {
  const nowMs = query.nowMs ?? Date.now();
  const fetchedAt = new Date(nowMs).toISOString();
  const maxResults = Math.max(1, Math.min(50, query.maxResults ?? DEFAULT_MAX_RESULTS));
  const maxAgeDays = Math.max(1, Math.min(60, query.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS));
  const timeoutMs = Math.max(250, Math.min(10_000, query.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  const fetchImpl = query.fetchImpl ?? globalThis.fetch;

  const matcher = createStockEntityMatcher(query);
  if (!matcher.symbol) {
    return {
      symbol: '',
      companyName: '',
      fetchedAt,
      items: [],
      sources: [],
      deduplicatedCount: 0,
      directCount: 0,
      ecosystemCount: 0,
    };
  }

  const tasks: Array<
    Promise<{ status: SourceFetchStatus; items: RawFetchedStockNewsItem[] }>
  > = [];

  // Source 1: Local Curated Feeds (synchronous, wrapped cleanly)
  tasks.push(
    (async () => {
      const t0 = Date.now();
      const localList = query.localArticles ?? [];
      try {
        const items = filterLocalStockNews(localList, matcher, { nowMs, maxAgeDays });
        return {
          items,
          status: {
            source: 'LOCAL_RSS' as const,
            ok: true,
            rawCount: localList.length,
            matchedCount: items.length,
            durationMs: Date.now() - t0,
          },
        };
      } catch (err: unknown) {
        return {
          items: [],
          status: {
            source: 'LOCAL_RSS' as const,
            ok: false,
            rawCount: localList.length,
            matchedCount: 0,
            durationMs: Date.now() - t0,
            error: err instanceof Error ? err.message : String(err),
          },
        };
      }
    })()
  );

  // Source 2: Yahoo Finance Ticker News
  if (query.includeYahoo !== false) {
    tasks.push(
      (async () => {
        const t0 = Date.now();
        try {
          const { items, rawCount } = await fetchYahooFinanceNews(matcher.symbol, matcher, {
            timeoutMs,
            fetchImpl,
            nowMs,
            maxAgeDays,
          });
          return {
            items,
            status: {
              source: 'YAHOO_FINANCE' as const,
              ok: true,
              rawCount,
              matchedCount: items.length,
              durationMs: Date.now() - t0,
            },
          };
        } catch (err: unknown) {
          return {
            items: [],
            status: {
              source: 'YAHOO_FINANCE' as const,
              ok: false,
              rawCount: 0,
              matchedCount: 0,
              durationMs: Date.now() - t0,
              error: err instanceof Error ? err.message : String(err),
            },
          };
        }
      })()
    );
  }

  // Source 3: Google News Finance/Tech RSS
  if (query.includeGoogleNews !== false) {
    tasks.push(
      (async () => {
        const t0 = Date.now();
        try {
          const { items, rawCount } = await fetchGoogleNewsRss(
            matcher.symbol,
            matcher.companyName,
            matcher,
            { timeoutMs, fetchImpl, nowMs, maxAgeDays }
          );
          return {
            items,
            status: {
              source: 'GOOGLE_NEWS' as const,
              ok: true,
              rawCount,
              matchedCount: items.length,
              durationMs: Date.now() - t0,
            },
          };
        } catch (err: unknown) {
          return {
            items: [],
            status: {
              source: 'GOOGLE_NEWS' as const,
              ok: false,
              rawCount: 0,
              matchedCount: 0,
              durationMs: Date.now() - t0,
              error: err instanceof Error ? err.message : String(err),
            },
          };
        }
      })()
    );
  }

  // Bounded concurrency across the 3 sources (max 2 external HTTP fetches)
  const settled = await Promise.all(tasks);
  const sources = settled.map((s) => s.status);
  const allItems = settled.flatMap((s) => s.items);

  const { items: deduped, duplicatesRemoved } = deduplicateStockNews(allItems);
  const ranked = rankStockNewsItems(deduped, nowMs).slice(0, maxResults);

  const directCount = ranked.filter((i) => i.matchType === 'DIRECT').length;
  const ecosystemCount = ranked.length - directCount;

  return {
    symbol: matcher.symbol,
    companyName: matcher.companyName,
    fetchedAt,
    items: ranked,
    sources,
    deduplicatedCount: duplicatesRemoved,
    directCount,
    ecosystemCount,
  };
}
