import type {
  CuratedTickerSymbol,
  MarketCategory,
  TickerSymbol,
} from '@/types/market';

export interface TickerMapping {
  symbol: TickerSymbol;
  companyName: string;
  keywords: string[];
  labs: string[];
  category: MarketCategory;
  sectorLabel: string;
  strictPatterns: RegExp[];
  ecosystemPatterns?: RegExp[];
  benchmarkLab?: string;
}

export interface FallbackStockSnapshot {
  price: number;
  changeAmount: number;
  changePercent: number;
  marketCap: string;
  volume: string;
  sparkline: number[];
  high52w: number;
  low52w: number;
}

/**
 * Core 30 tickers preserved for backwards compatibility with legacy tests and views.
 */
export const CORE_30_TICKER_DEFINITIONS: TickerMapping[] = [
  // 1. CHIPS & SILICON HARDWARE (Core 9)
  {
    symbol: 'NVDA',
    companyName: 'NVIDIA Corporation',
    keywords: ['nvidia', 'blackwell', 'hopper', 'b200', 'h100', 'cuda', 'dgx', 'tensor core', 'jensen', 'geforce'],
    labs: ['NVIDIA'],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'AI Compute & GPU Acceleration',
    strictPatterns: [
      /\bnvidia\b/i,
      /\bnvda\b/i,
      /\bjensen\s+huang\b/i,
      /\bblackwell\b/i,
      /\b(?:b100|b200|gb200|h100|h200)\b/i,
      /\bcuda\b/i,
      /\bgeforce\b/i,
      /\bdgx\b/i,
      /\bvera\s+rubin\b/i,
      /\brubin\s+gpu\b/i,
    ],
    ecosystemPatterns: [/\bai\s+(?:chip|chips|gpu|gpus|accelerator)\b/i, /\bdata\s+center\s+gpu\b/i],
  },
  {
    symbol: 'TSM',
    companyName: 'Taiwan Semiconductor Mfg.',
    keywords: ['tsmc', 'taiwan semi', 'foundry', 'n3', 'n2', 'cowos', 'advanced packaging', 'wafer', 'semiconductor'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Advanced Semiconductor Fabrication',
    strictPatterns: [
      /\btsmc\b/i,
      /\btaiwan\s+semiconductor\b/i,
      /\bcowos\b/i,
      /\btsmc\s+(?:n2|n3|2nm|3nm|foundry)\b/i,
      /\$tsm\b/i,
    ],
    ecosystemPatterns: [
      /\bsemiconductor\s+foundry\b/i,
      /\bchip\s+fabrication\b/i,
      /\badvanced\s+packaging\b/i,
      /\bsilicon\s+wafer\b/i,
    ],
  },
  {
    symbol: 'AMD',
    companyName: 'Advanced Micro Devices',
    keywords: ['amd', 'instinct', 'mi300', 'mi325', 'rocm', 'lisa su', 'epyc', 'ryzen'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'GPU Acceleration & Server Silicon',
    strictPatterns: [
      /\bamd\b/i,
      /\badvanced\s+micro\s+devices\b/i,
      /\b(?:mi300x?|mi325x?|mi350x?|mi400)\b/i,
      /\bamd\s+instinct\b/i,
      /\brocm\b/i,
      /\blisa\s+su\b/i,
      /\bepyc\b/i,
      /\bryzen\b/i,
    ],
    ecosystemPatterns: [/\bdata\s+center\s+gpu\b/i, /\bx86\s+server\b/i],
  },
  {
    symbol: 'ASML',
    companyName: 'ASML Holding N.V.',
    keywords: ['asml', 'euv', 'lithography', 'high-na', 'veldhoven', 'duv', 'semiconductor equipment'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Extreme Ultraviolet Lithography',
    strictPatterns: [
      /\basml\b/i,
      /\bhigh-na\s+euv\b/i,
      /\beuv\s+lithography\b/i,
      /\bveldhoven\b/i,
    ],
    ecosystemPatterns: [
      /\blithography\b/i,
      /\bsemiconductor\s+equipment\b/i,
      /\bchipmaking\s+(?:tool|equipment|ban|export)\b/i,
      /\btsmc\b/i,
    ],
  },
  {
    symbol: 'AVGO',
    companyName: 'Broadcom Inc.',
    keywords: ['broadcom', 'avgo', 'custom asic', 'tpu silicon', 'ethernet fabric', 'tomahawk', 'hock tan', 'vmware'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Custom AI ASICs & Networking Fabrics',
    strictPatterns: [
      /\bbroadcom\b/i,
      /\bavgo\b/i,
      /\bhock\s+tan\b/i,
      /\bvmware\b/i,
      /\btomahawk\s+(?:switch|ethernet|asic)\b/i,
      /\bcustom\s+ai\s+asic\b/i,
    ],
    ecosystemPatterns: [/\bai\s+networking\b/i, /\bcustom\s+silicon\b/i],
  },
  {
    symbol: 'ARM',
    companyName: 'Arm Holdings plc',
    keywords: ['arm', 'neoverse', 'armv9', 'cortex', 'rene haas', 'grace cpu', 'edge architecture'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Energy-Efficient Silicon Architecture',
    strictPatterns: [
      /\barm\s+holdings\b/i,
      /\barm\s+(?:ltd|plc|stock|shares|neoverse|cortex|chips?|cpus?|architecture|ip|licensing)\b/i,
      /\bArm(?:'s)?\s+(?:chip|CPU|revenue|earnings|design|architecture|holdings|stock)\b/,
      /\bneoverse\b/i,
      /\barmv9\b/i,
      /\brene\s+haas\b/i,
      /\bgrace\s+cpu\b/i,
      /\$arm\b/i,
    ],
    ecosystemPatterns: [/\bmobile\s+processor\b/i, /\bedge\s+silicon\b/i],
  },
  {
    symbol: 'QCOM',
    companyName: 'Qualcomm Inc.',
    keywords: ['qualcomm', 'snapdragon', 'npu', 'edge ai', 'oryon', 'mobile chip', '5g', 'cristiano amon'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Edge NPU & Mobile Compute',
    strictPatterns: [
      /\bqualcomm\b/i,
      /\bqcom\b/i,
      /\bsnapdragon\b/i,
      /\boryon\b/i,
      /\bcristiano\s+amon\b/i,
    ],
    ecosystemPatterns: [/\bmobile\s+(?:npu|chip|ai)\b/i, /\bsmartphone\s+chip\b/i],
  },
  {
    symbol: 'INTC',
    companyName: 'Intel Corporation',
    keywords: ['intel', 'pat gelsinger', 'gaudi', 'xeon', 'intel foundry', '18a', 'x86', 'core ultra'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'x86 Compute & Silicon Foundry',
    strictPatterns: [
      /\bintel\b/i,
      /\bintc\b/i,
      /\bgaudi\s*[23]?\b/i,
      /\bxeon\b/i,
      /\bintel\s+foundry\b/i,
      /\bcore\s+ultra\b/i,
      /\b18a\s+(?:node|process|foundry)\b/i,
    ],
    ecosystemPatterns: [/\bx86\s+(?:processor|server|cpu)\b/i, /\bchips\s+act\b/i],
  },
  {
    symbol: 'MU',
    companyName: 'Micron Technology',
    keywords: ['micron', 'hbm', 'hbm3e', 'dram', 'nand', 'memory bandwidth', 'sanjay mehrotra'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'High-Bandwidth Memory (HBM) & Storage',
    strictPatterns: [
      /\bmicron\b/i,
      /\bhbm3e?\b/i,
      /\bhbm4\b/i,
      /\bsanjay\s+mehrotra\b/i,
      /\$mu\b/i,
    ],
    ecosystemPatterns: [/\bhigh[- ]bandwidth\s+memory\b/i, /\b(?:dram|nand)\s+(?:pricing|demand|supply|memory)\b/i],
  },

  // 2. HYPERSCALERS & BIG TECH (Core 5)
  {
    symbol: 'MSFT',
    companyName: 'Microsoft Corporation',
    keywords: ['microsoft', 'azure', 'copilot', 'satya', 'nadella', 'azure ai', 'windows ai', 'openai partnership'],
    labs: ['Microsoft', 'OpenAI'],
    category: 'HYPERSCALERS',
    sectorLabel: 'Cloud Platform & Enterprise AI',
    benchmarkLab: 'OpenAI',
    strictPatterns: [
      /\bmicrosoft\b/i,
      /\bmsft\b/i,
      /\bazure\b/i,
      /\bcopilot\b/i,
      /\bsatya\s+nadella\b/i,
      /\bopenai\b/i,
      /\bchatgpt\b/i,
      /\bgpt-[456o]/i,
    ],
    ecosystemPatterns: [/\bcloud\s+infrastructure\b/i, /\benterprise\s+ai\b/i],
  },
  {
    symbol: 'GOOGL',
    companyName: 'Alphabet Inc.',
    keywords: ['google', 'deepmind', 'gemini', 'tpu', 'trillium', 'pichai', 'demis', 'hassabis', 'gemma', 'waymo'],
    labs: ['Google DeepMind', 'Google AI'],
    category: 'HYPERSCALERS',
    sectorLabel: 'Frontier Models & Search Ecosystem',
    benchmarkLab: 'Google DeepMind',
    strictPatterns: [
      /\bgoogle\b/i,
      /\balphabet\b/i,
      /\bgoogl?\b/i,
      /\bdeepmind\b/i,
      /\bgemini\b/i,
      /\bpichai\b/i,
      /\bhassabis\b/i,
      /\bwaymo\b/i,
      /\btrillium\b/i,
      /\b(?:google|cloud)\s+tpu\b/i,
    ],
    ecosystemPatterns: [/\bsearch\s+ai\b/i, /\btpu\b/i],
  },
  {
    symbol: 'META',
    companyName: 'Meta Platforms Inc.',
    keywords: ['meta', 'llama', 'zuckerberg', 'fair', 'pytorch', 'open source ai', 'llama 3', 'llama 4', 'reality labs'],
    labs: ['Meta AI', 'FAIR'],
    category: 'HYPERSCALERS',
    sectorLabel: 'Open Foundation Models & Social Graph',
    benchmarkLab: 'Meta AI',
    strictPatterns: [
      /\bmeta\s+platforms\b/i,
      /\bmeta\s+(?:ai|stock|shares|earnings|warns|says|releases|launches|llama|fair)\b/i,
      /\bMeta(?:'s)?\s+(?:AI|Llama|data\s+center|revenue|stock|ads)/,
      /\bzuckerberg\b/i,
      /\byann\s+lecun\b/i,
      /\bllama\s*[345]\b/i,
      /\breality\s+labs\b/i,
      /\$meta\b/i,
    ],
    ecosystemPatterns: [/\bpytorch\b/i, /\bopen[- ]weights?\s+model\b/i],
  },
  {
    symbol: 'AMZN',
    companyName: 'Amazon.com Inc.',
    keywords: ['amazon', 'aws', 'trainium', 'inferentia', 'bedrock', 'anthropic investment', 'andy jassy'],
    labs: ['AWS'],
    category: 'HYPERSCALERS',
    sectorLabel: 'Cloud Infrastructure & Custom Silicon',
    benchmarkLab: 'Anthropic',
    strictPatterns: [
      /\bamazon\b/i,
      /\bamzn\b/i,
      /\baws\b/i,
      /\btrainium\b/i,
      /\binferentia\b/i,
      /\bamazon\s+bedrock\b/i,
      /\bbedrock\s+agent/i,
      /\bandy\s+jassy\b/i,
      /\banthropic\b/i,
    ],
    ecosystemPatterns: [/\bcloud\s+capex\b/i, /\bhyperscaler\b/i],
  },
  {
    symbol: 'ORCL',
    companyName: 'Oracle Corporation',
    keywords: ['oracle', 'larry ellison', 'oci', 'oracle cloud', 'exadata', 'database', 'gpu cluster', 'safra catz'],
    labs: [],
    category: 'HYPERSCALERS',
    sectorLabel: 'Autonomous Cloud Database & GPU Clusters',
    strictPatterns: [
      /\boracle\b/i,
      /\borcl\b/i,
      /\blarry\s+ellison\b/i,
      /\bsafra\s+catz\b/i,
      /\bexadata\b/i,
      /\boracle\s+cloud\b/i,
      /\boci\b/i,
    ],
    ecosystemPatterns: [/\bgpu\s+cluster\b/i, /\bcloud\s+database\b/i],
  },

  // 3. AUTONOMOUS & ROBOTICS (Core 2)
  {
    symbol: 'TSLA',
    companyName: 'Tesla, Inc. / xAI Ecosystem',
    keywords: ['tesla', 'elon musk', 'fsd', 'optimus', 'robotaxi', 'dojo', 'xai', 'grok', 'cybertruck', 'autonomous driving'],
    labs: ['xAI', 'Tesla', 'SpaceX & xAI'],
    category: 'AUTONOMOUS_ROBOTICS',
    sectorLabel: 'Autonomous Mobility, Robotics & FSD',
    benchmarkLab: 'SpaceX & xAI',
    strictPatterns: [
      /\btesla\b/i,
      /\btsla\b/i,
      /\belon\s+musk\b/i,
      /\boptimus\b/i,
      /\brobotaxi\b/i,
      /\bcybertruck\b/i,
      /\bfull\s+self[- ]driving\b/i,
      /\bxai\b/i,
      /\bgrok\b/i,
    ],
    ecosystemPatterns: [/\bhumanoid\s+robot/i, /\bautonomous\s+driving\b/i],
  },
  {
    symbol: 'UBER',
    companyName: 'Uber Technologies',
    keywords: ['uber', 'dara khosrowshahi', 'autonomous vehicle', 'robotaxi', 'routing algorithm', 'mobility'],
    labs: [],
    category: 'AUTONOMOUS_ROBOTICS',
    sectorLabel: 'Autonomous Fleet Network & Logistics',
    strictPatterns: [
      /\buber\b/i,
      /\bdara\s+khosrowshahi\b/i,
    ],
    ecosystemPatterns: [/\brobotaxi\b/i, /\bautonomous\s+(?:vehicle|fleet|ride)\b/i],
  },

  // 4. CONSUMER TECH & PLATFORMS (Core 4)
  {
    symbol: 'AAPL',
    companyName: 'Apple Inc.',
    keywords: ['apple', 'apple intelligence', 'neural engine', 'm4', 'm5', 'private cloud compute', 'tim cook', 'iphone'],
    labs: ['Apple'],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Edge AI Silicon & Consumer Ecosystem',
    strictPatterns: [
      /\bapple\b/i,
      /\baapl\b/i,
      /\bapple\s+intelligence\b/i,
      /\biphone\b/i,
      /\btim\s+cook\b/i,
      /\bmacbook\b/i,
      /\bsiri\b/i,
      /\bm[45]\s+(?:chip|silicon|mac|pro|max)\b/i,
    ],
    ecosystemPatterns: [/\bon-device\s+ai\b/i, /\bsmartphone\s+sales\b/i],
  },
  {
    symbol: 'NFLX',
    companyName: 'Netflix Inc.',
    keywords: ['netflix', 'streaming', 'recommendation algorithm', 'content delivery', 'media platform'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Algorithmic Content & Streaming Infrastructure',
    strictPatterns: [/\bnetflix\b/i, /\bnflx\b/i],
    ecosystemPatterns: [/\bstreaming\s+(?:platform|subscribers|ad\s+tier)\b/i],
  },
  {
    symbol: 'COIN',
    companyName: 'Coinbase Global',
    keywords: ['coinbase', 'brian armstrong', 'base l2', 'crypto', 'blockchain', 'ethereum', 'bitcoin', 'web3'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Decentralized Protocol & Crypto Infrastructure',
    strictPatterns: [
      /\bcoinbase\b/i,
      /\bbrian\s+armstrong\b/i,
      /\bbase\s+l2\b/i,
      /\$coin\b/i,
    ],
    ecosystemPatterns: [/\bbitcoin\b/i, /\bethereum\b/i, /\bcrypto\s+(?:market|exchange|regulation)\b/i],
  },
  {
    symbol: 'SHOP',
    companyName: 'Shopify Inc.',
    keywords: ['shopify', 'tobi lutke', 'e-commerce', 'merchant ai', 'shopify magic', 'checkout'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Global Merchant AI & Digital Commerce',
    strictPatterns: [
      /\bshopify\b/i,
      /\btobi\s+lutke\b/i,
      /\bshopify\s+magic\b/i,
      /\$shop\b/i,
    ],
    ecosystemPatterns: [/\be-?commerce\s+(?:ai|agent|checkout)\b/i],
  },

  // 5. ENTERPRISE SOFTWARE & AI AGENTS (Core 6)
  {
    symbol: 'PLTR',
    companyName: 'Palantir Technologies',
    keywords: ['palantir', 'aip', 'ontology', 'karp', 'defense ai', 'enterprise ontology', 'bootcamp', 'gotham'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Enterprise AI & Defense Analytics',
    strictPatterns: [
      /\bpalantir\b/i,
      /\bpltr\b/i,
      /\balex\s+karp\b/i,
      /\bpalantir\s+(?:aip|ontology|gotham|foundry)\b/i,
    ],
    ecosystemPatterns: [/\bdefense\s+ai\b/i, /\bpentagon\s+ai\b/i],
  },
  {
    symbol: 'SNOW',
    companyName: 'Snowflake Inc.',
    keywords: ['snowflake', 'data cloud', 'cortex', 'data warehouse', 'sridhar ramaswamy', 'iceberg'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Enterprise Data Cloud & Cortex AI',
    strictPatterns: [
      /\bsnowflake\b/i,
      /\bsnow\s+(?:stock|shares|earnings|data\s+cloud|cortex)\b/i,
      /\bsridhar\s+ramaswamy\b/i,
      /\$snow\b/i,
    ],
    ecosystemPatterns: [/\bdata\s+warehouse\b/i, /\bapache\s+iceberg\b/i],
  },
  {
    symbol: 'CRM',
    companyName: 'Salesforce Inc.',
    keywords: ['salesforce', 'marc benioff', 'agentforce', 'einstein', 'slack', 'crm'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Autonomous Enterprise Agentforce & CRM',
    strictPatterns: [
      /\bsalesforce\b/i,
      /\bmarc\s+benioff\b/i,
      /\bagentforce\b/i,
      /\$crm\b/i,
    ],
    ecosystemPatterns: [/\benterprise\s+crm\b/i, /\bslack\s+ai\b/i],
  },
  {
    symbol: 'NOW',
    companyName: 'ServiceNow Inc.',
    keywords: ['servicenow', 'bill mcdermott', 'now platform', 'workflow', 'enterprise it'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Enterprise Workflow Automation & Generative IT',
    strictPatterns: [
      /\bservicenow\b/i,
      /\bbill\s+mcdermott\b/i,
      /\bnow\s+platform\b/i,
      /\$now\b/i,
    ],
    ecosystemPatterns: [/\benterprise\s+workflow\s+automation\b/i],
  },
  {
    symbol: 'ADBE',
    companyName: 'Adobe Inc.',
    keywords: ['adobe', 'firefly', 'photoshop', 'creative cloud', 'generative fill', 'shantanu narayen'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Creative Generative Models & Media Tools',
    strictPatterns: [
      /\badobe\b/i,
      /\badbe\b/i,
      /\badobe\s+firefly\b/i,
      /\bphotoshop\b/i,
      /\bcreative\s+cloud\b/i,
      /\bshantanu\s+narayen\b/i,
    ],
    ecosystemPatterns: [/\bgenerative\s+(?:design|image|video\s+editing)\b/i],
  },
  {
    symbol: 'IBM',
    companyName: 'International Business Machines',
    keywords: ['ibm', 'watsonx', 'quantum computing', 'granite', 'red hat', 'arvind krishna'],
    labs: ['IBM Research'],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Enterprise Foundation Models & Quantum',
    strictPatterns: [
      /\bibm\b/i,
      /\bwatsonx\b/i,
      /\bred\s+hat\b/i,
      /\barvind\s+krishna\b/i,
      /\bibm\s+(?:granite|quantum)\b/i,
    ],
    ecosystemPatterns: [/\bquantum\s+computing\b/i, /\benterprise\s+mainframe\b/i],
  },

  // 6. CLOUD & CYBERSECURITY (Core 4)
  {
    symbol: 'CRWD',
    companyName: 'CrowdStrike Holdings',
    keywords: ['crowdstrike', 'george kurtz', 'falcon', 'endpoint security', 'xdr', 'cyberattack', 'malware', 'threat intel'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'AI Endpoint Defense & Threat Intelligence',
    strictPatterns: [
      /\bcrowdstrike\b/i,
      /\bcrwd\b/i,
      /\bgeorge\s+kurtz\b/i,
      /\bfalcon\s+(?:platform|xdr|sensor|security)\b/i,
    ],
    ecosystemPatterns: [/\bendpoint\s+security\b/i, /\bai\s+cybersecurity\b/i],
  },
  {
    symbol: 'PANW',
    companyName: 'Palo Alto Networks',
    keywords: ['palo alto networks', 'nikesh arora', 'prisma', 'strata', 'cortex xdr', 'firewall', 'zero trust'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Next-Generation Enterprise Cybersecurity',
    strictPatterns: [
      /\bpalo\s+alto\s+networks\b/i,
      /\bpanw\b/i,
      /\bnikesh\s+arora\b/i,
      /\bprisma\s+(?:cloud|access|sase)\b/i,
      /\bcortex\s+xdr\b/i,
    ],
    ecosystemPatterns: [/\bzero\s+trust\s+security\b/i, /\benterprise\s+cybersecurity\b/i],
  },
  {
    symbol: 'NET',
    companyName: 'Cloudflare Inc.',
    keywords: ['cloudflare', 'matthew prince', 'workers', 'workers ai', 'edge compute', 'ddos', 'cdn'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Edge Cloud Compute & Workers AI',
    strictPatterns: [
      /\bcloudflare\b/i,
      /\bmatthew\s+prince\b/i,
      /\bworkers\s+ai\b/i,
      /\bcloudflare\s+workers\b/i,
      /\$net\b/i,
    ],
    ecosystemPatterns: [/\bedge\s+inference\b/i, /\bddos\b/i],
  },
  {
    symbol: 'DDOG',
    companyName: 'Datadog Inc.',
    keywords: ['datadog', 'observability', 'apm', 'cloud monitoring', 'infrastructure metrics'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Cloud Infrastructure Observability & Telemetry',
    strictPatterns: [
      /\bdatadog\b/i,
      /\bddog\b/i,
      /\bolivier\s+pomel\b/i,
    ],
    ecosystemPatterns: [/\bcloud\s+observability\b/i, /\bllm\s+observability\b/i],
  },
];

/**
 * 34 high-interest global tech, silicon, cloud, cyber, fintech, enterprise AI,
 * and frontier aerospace/quantum equities expanding the universe to 64 total.
 */
export const EXTENDED_TECH_TICKERS: TickerMapping[] = [
  // CHIPS & SILICON HARDWARE (+9 -> 18)
  {
    symbol: 'SMCI',
    companyName: 'Super Micro Computer',
    keywords: ['supermicro', 'super micro', 'liquid cooling', 'ai server', 'charles liang', 'gpu rack'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Liquid-Cooled AI Server & Rack Systems',
    strictPatterns: [
      /\bsuper\s*micro\b/i,
      /\bsmci\b/i,
      /\bcharles\s+liang\b/i,
    ],
    ecosystemPatterns: [/\bliquid[- ]cooled\s+(?:ai\s+)?server/i, /\bgpu\s+rack\b/i],
  },
  {
    symbol: 'MRVL',
    companyName: 'Marvell Technology',
    keywords: ['marvell', 'custom silicon', 'optical dsp', 'electro-optics', 'data center interconnect', 'matt murphy'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Custom Cloud ASICs & Optical Interconnects',
    strictPatterns: [
      /\bmarvell\b/i,
      /\bmrvl\b/i,
      /\bmatt\s+murphy\b/i,
    ],
    ecosystemPatterns: [/\boptical\s+interconnect\b/i, /\bcustom\s+ai\s+silicon\b/i],
  },
  {
    symbol: 'KLAC',
    companyName: 'KLA Corporation',
    keywords: ['kla', 'wafer inspection', 'metrology', 'process control', 'semiconductor yield'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Wafer Inspection & Process Control',
    strictPatterns: [
      /\bkla\s+corp/i,
      /\bklac\b/i,
      /\$klac\b/i,
      /\bkla\s+(?:stock|shares|earnings|metrology|inspection)\b/i,
    ],
    ecosystemPatterns: [/\bwafer\s+inspection\b/i, /\bsemiconductor\s+metrology\b/i],
  },
  {
    symbol: 'LRCX',
    companyName: 'Lam Research Corp.',
    keywords: ['lam research', 'wafer etch', 'deposition', 'gate-all-around', 'nand equipment'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Wafer Etch & Deposition Equipment',
    strictPatterns: [
      /\blam\s+research\b/i,
      /\blrcx\b/i,
      /\$lrcx\b/i,
    ],
    ecosystemPatterns: [/\bwafer\s+(?:etch|deposition|fab\s+equipment)\b/i],
  },
  {
    symbol: 'AMAT',
    companyName: 'Applied Materials Inc.',
    keywords: ['applied materials', 'wafer fab', 'gary dickerson', 'chipmaking equipment', 'materials engineering'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Semiconductor Fabrication Equipment',
    strictPatterns: [
      /\bapplied\s+materials\b/i,
      /\bamat\b/i,
      /\bgary\s+dickerson\b/i,
    ],
    ecosystemPatterns: [/\bwafer\s+fab\s+equipment\b/i, /\bsemiconductor\s+equipment\b/i],
  },
  {
    symbol: 'TXN',
    companyName: 'Texas Instruments Inc.',
    keywords: ['texas instruments', 'analog chips', 'embedded processing', 'haviv ilan', '300mm wafer'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Analog & Embedded Semiconductor Processing',
    strictPatterns: [
      /\btexas\s+instruments\b/i,
      /\btxn\b/i,
      /\bhaviv\s+ilan\b/i,
    ],
    ecosystemPatterns: [/\banalog\s+semiconductor/i, /\bembedded\s+chips?\b/i],
  },
  {
    symbol: 'ADI',
    companyName: 'Analog Devices Inc.',
    keywords: ['analog devices', 'mixed-signal', 'vincent roche', 'industrial silicon', 'edge sensing'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'High-Performance Analog & Edge Silicon',
    strictPatterns: [
      /\banalog\s+devices\b/i,
      /\bvincent\s+roche\b/i,
      /\$adi\b/i,
      /\b(?:nasdaq|nyse):\s*adi\b/i,
    ],
    ecosystemPatterns: [/\banalog\s+semiconductor/i, /\bmixed[- ]signal\s+chip/i],
  },
  {
    symbol: 'NXPI',
    companyName: 'NXP Semiconductors',
    keywords: ['nxp', 'automotive chips', 'radar silicon', 'kurt sievers', 'nfc', 'edge processing'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Automotive & Industrial Edge Silicon',
    strictPatterns: [
      /\bnxp\s+semiconductors?\b/i,
      /\bnxpi\b/i,
      /\bkurt\s+sievers\b/i,
      /\$nxpi\b/i,
    ],
    ecosystemPatterns: [/\bautomotive\s+(?:chips?|semiconductor)\b/i],
  },
  {
    symbol: 'ON',
    companyName: 'ON Semiconductor Corp.',
    keywords: ['onsemi', 'on semiconductor', 'silicon carbide', 'sic', 'hassane el-khoury', 'power electronics'],
    labs: [],
    category: 'CHIPS_HARDWARE',
    sectorLabel: 'Silicon Carbide (SiC) & Intelligent Power',
    strictPatterns: [
      /\bonsemi\b/i,
      /\bon\s+semiconductor\b/i,
      /\bhassane\s+el-?khoury\b/i,
      /\$on\b/i,
      /\b(?:nasdaq|nyse):\s*on\b/i,
    ],
    ecosystemPatterns: [/\bsilicon\s+carbide\b/i, /\bev\s+power\s+chip/i],
  },

  // HYPERSCALERS & AI INFRASTRUCTURE (+4 -> 9)
  {
    symbol: 'ANET',
    companyName: 'Arista Networks Inc.',
    keywords: ['arista', 'arista networks', 'jayshree ullal', 'eos', '800g ethernet', 'ai cluster switching'],
    labs: [],
    category: 'HYPERSCALERS',
    sectorLabel: 'High-Speed AI Data Center Networking',
    strictPatterns: [
      /\barista\s+networks?\b/i,
      /\banet\b/i,
      /\bjayshree\s+ullal\b/i,
      /\$anet\b/i,
    ],
    ecosystemPatterns: [/\b(?:400g|800g|1\.6t)\s+ethernet\b/i, /\bai\s+data\s+center\s+networking\b/i],
  },
  {
    symbol: 'DELL',
    companyName: 'Dell Technologies Inc.',
    keywords: ['dell', 'dell technologies', 'poweredge', 'michael dell', 'ai server backlog', 'enterprise storage'],
    labs: [],
    category: 'HYPERSCALERS',
    sectorLabel: 'Enterprise AI Server & Storage Infrastructure',
    strictPatterns: [
      /\bdell\s+technologies\b/i,
      /\bmichael\s+dell\b/i,
      /\bpoweredge\b/i,
      /\bdell\s+(?:ai|server|stock|shares|earnings|guidance|backlog)\b/i,
      /\$dell\b/i,
    ],
    ecosystemPatterns: [/\bai\s+server\s+(?:demand|backlog|orders)\b/i],
  },
  {
    symbol: 'CSCO',
    companyName: 'Cisco Systems Inc.',
    keywords: ['cisco', 'chuck robbins', 'splunk', 'silicon one', 'enterprise networking', 'hyperscale switches'],
    labs: [],
    category: 'HYPERSCALERS',
    sectorLabel: 'Enterprise Networking, Silicon One & Security',
    strictPatterns: [
      /\bcisco\b/i,
      /\bcsco\b/i,
      /\bchuck\s+robbins\b/i,
      /\bsilicon\s+one\b/i,
    ],
    ecosystemPatterns: [/\benterprise\s+networking\b/i, /\bai\s+ethernet\s+switch/i],
  },
  {
    symbol: 'BABA',
    companyName: 'Alibaba Group Holding',
    keywords: ['alibaba', 'qwen', 'alibaba cloud', 'eddie wu', 'joe tsai', 'aliyun'],
    labs: ['Alibaba'],
    category: 'HYPERSCALERS',
    sectorLabel: 'Qwen Frontier Models & Cloud Commerce',
    benchmarkLab: 'Alibaba',
    strictPatterns: [
      /\balibaba\b/i,
      /\bbaba\b/i,
      /\bqwen\s*[234]?\b/i,
      /\baliyun\b/i,
      /\bjoe\s+tsai\b/i,
    ],
    ecosystemPatterns: [/\bchina\s+cloud\s+ai\b/i, /\bopen[- ]weights?\s+model\b/i],
  },

  // AUTONOMOUS, ROBOTICS & FRONTIER TECH (+2 -> 4)
  {
    symbol: 'IONQ',
    companyName: 'IonQ, Inc.',
    keywords: ['ionq', 'trapped-ion', 'quantum computer', 'algorithmic qubits', 'quantum networking'],
    labs: [],
    category: 'AUTONOMOUS_ROBOTICS',
    sectorLabel: 'Trapped-Ion Quantum Computing Systems',
    strictPatterns: [
      /\bionq\b/i,
      /\$ionq\b/i,
      /\btrapped[- ]ion\s+quantum\b/i,
    ],
    ecosystemPatterns: [/\bquantum\s+computing\b/i, /\bquantum\s+error\s+correction\b/i],
  },
  {
    symbol: 'RKLB',
    companyName: 'Rocket Lab USA Inc.',
    keywords: ['rocket lab', 'electron rocket', 'neutron rocket', 'peter beck', 'space systems', 'orbital launch'],
    labs: [],
    category: 'AUTONOMOUS_ROBOTICS',
    sectorLabel: 'Autonomous Orbital Launch & Space Systems',
    strictPatterns: [
      /\brocket\s+lab\b/i,
      /\brklb\b/i,
      /\bpeter\s+beck\b/i,
      /\bneutron\s+rocket\b/i,
    ],
    ecosystemPatterns: [/\bcommercial\s+space\s+launch\b/i, /\borbital\s+satellite\b/i],
  },

  // CONSUMER TECH, FINTECH & PLATFORMS (+9 -> 13)
  {
    symbol: 'SPOT',
    companyName: 'Spotify Technology',
    keywords: ['spotify', 'daniel ek', 'audio streaming', 'ai dj', 'podcasts', 'music platform'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Algorithmic Audio & Global Streaming',
    strictPatterns: [
      /\bspotify\b/i,
      /\bdaniel\s+ek\b/i,
      /\$spot\b/i,
      /\b(?:nyse|nasdaq):\s*spot\b/i,
    ],
    ecosystemPatterns: [/\baudio\s+streaming\b/i, /\bmusic\s+subscribers\b/i],
  },
  {
    symbol: 'PYPL',
    companyName: 'PayPal Holdings Inc.',
    keywords: ['paypal', 'venmo', 'braintree', 'alex chriss', 'digital payments', 'agentic commerce'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Global Digital Payments & Commerce Rails',
    strictPatterns: [
      /\bpaypal\b/i,
      /\bpypl\b/i,
      /\bvenmo\b/i,
      /\balex\s+chriss\b/i,
    ],
    ecosystemPatterns: [/\bdigital\s+payments\b/i, /\bcheckout\s+volume\b/i],
  },
  {
    symbol: 'HOOD',
    companyName: 'Robinhood Markets Inc.',
    keywords: ['robinhood', 'vlad tenev', 'retail brokerage', 'prediction markets', 'robinhood gold'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Retail Investing & Next-Gen Brokerage',
    strictPatterns: [
      /\brobinhood\b/i,
      /\bvlad\s+tenev\b/i,
      /\$hood\b/i,
      /\b(?:nasdaq|nyse):\s*hood\b/i,
    ],
    ecosystemPatterns: [/\bretail\s+trading\s+volume\b/i],
  },
  {
    symbol: 'SOFI',
    companyName: 'SoFi Technologies Inc.',
    keywords: ['sofi', 'anthony noto', 'galileo', 'digital banking', 'fintech lending'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Digital Banking & Fintech Infrastructure',
    strictPatterns: [
      /\bsofi\b/i,
      /\banthony\s+noto\b/i,
      /\$sofi\b/i,
    ],
    ecosystemPatterns: [/\bdigital\s+banking\b/i, /\bfintech\s+lending\b/i],
  },
  {
    symbol: 'DUOL',
    companyName: 'Duolingo, Inc.',
    keywords: ['duolingo', 'luis von ahn', 'duolingo max', 'ai tutoring', 'edtech'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'AI-Native Consumer Learning Platform',
    strictPatterns: [
      /\bduolingo\b/i,
      /\bduol\b/i,
      /\bluis\s+von\s+ahn\b/i,
    ],
    ecosystemPatterns: [/\bai\s+tutoring\b/i, /\blanguage\s+learning\s+app\b/i],
  },
  {
    symbol: 'RBLX',
    companyName: 'Roblox Corporation',
    keywords: ['roblox', 'david baszucki', 'virtual worlds', '3d generative ai', 'creator economy'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Interactive 3D Platform & Generative Worlds',
    strictPatterns: [
      /\broblox\b/i,
      /\brblx\b/i,
      /\bdavid\s+baszucki\b/i,
    ],
    ecosystemPatterns: [/\b3d\s+generative\s+ai\b/i, /\bvirtual\s+world\s+platform\b/i],
  },
  {
    symbol: 'DASH',
    companyName: 'DoorDash, Inc.',
    keywords: ['doordash', 'tony xu', 'local commerce', 'autonomous delivery', 'logistics marketplace'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Local Commerce & Algorithmic Logistics',
    strictPatterns: [
      /\bdoordash\b/i,
      /\btony\s+xu\b/i,
      /\$dash\b/i,
      /\b(?:nasdaq|nyse):\s*dash\b/i,
    ],
    ecosystemPatterns: [/\blast[- ]mile\s+delivery\b/i, /\bautonomous\s+delivery\b/i],
  },
  {
    symbol: 'ABNB',
    companyName: 'Airbnb, Inc.',
    keywords: ['airbnb', 'brian chesky', 'travel marketplace', 'ai travel agent', 'short-term rentals'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Global Travel Marketplace & AI Concierge',
    strictPatterns: [
      /\bairbnb\b/i,
      /\babnb\b/i,
      /\bbrian\s+chesky\b/i,
    ],
    ecosystemPatterns: [/\bonline\s+travel\s+booking\b/i],
  },
  {
    symbol: 'MELI',
    companyName: 'MercadoLibre, Inc.',
    keywords: ['mercadolibre', 'mercado pago', 'marcos galperin', 'latam ecommerce', 'fintech'],
    labs: [],
    category: 'CONSUMER_PLATFORMS',
    sectorLabel: 'Latin America E-Commerce & Mercado Pago',
    strictPatterns: [
      /\bmercado\s*libre\b/i,
      /\bmercado\s+pago\b/i,
      /\bmeli\b/i,
      /\bmarcos\s+galperin\b/i,
    ],
    ecosystemPatterns: [/\blatam\s+e-?commerce\b/i],
  },

  // ENTERPRISE SOFTWARE & AI AGENTS (+6 -> 12)
  {
    symbol: 'TEAM',
    companyName: 'Atlassian Corporation',
    keywords: ['atlassian', 'jira', 'confluence', 'rovo', 'mike cannon-brookes', 'devops'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Developer Collaboration & Rovo AI Agents',
    strictPatterns: [
      /\batlassian\b/i,
      /\bjira\b/i,
      /\bconfluence\b/i,
      /\batlassian\s+rovo\b/i,
      /\bmike\s+cannon-?brookes\b/i,
      /\$team\b/i,
      /\b(?:nasdaq|nyse):\s*team\b/i,
    ],
    ecosystemPatterns: [/\benterprise\s+devops\b/i],
  },
  {
    symbol: 'WDAY',
    companyName: 'Workday, Inc.',
    keywords: ['workday', 'carl eschenbach', 'illuminate ai', 'enterprise hcm', 'cloud erp'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Enterprise Cloud HR, Finance & Illuminate AI',
    strictPatterns: [
      /\bworkday\b/i,
      /\bwday\b/i,
      /\bcarl\s+eschenbach\b/i,
    ],
    ecosystemPatterns: [/\bcloud\s+(?:erp|hcm)\b/i],
  },
  {
    symbol: 'INTU',
    companyName: 'Intuit Inc.',
    keywords: ['intuit', 'quickbooks', 'turbotax', 'credit karma', 'sasan goodarzi', 'intuit assist'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'AI-Driven Financial & Tax Software',
    strictPatterns: [
      /\bintuit\b/i,
      /\bintu\b/i,
      /\bquickbooks\b/i,
      /\bturbotax\b/i,
      /\bsasan\s+goodarzi\b/i,
    ],
    ecosystemPatterns: [/\bsmb\s+accounting\s+software\b/i],
  },
  {
    symbol: 'SAP',
    companyName: 'SAP SE',
    keywords: ['sap', 'joule ai', 'christian klein', 's/4hana', 'enterprise erp', 'business ai'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Global Enterprise ERP & Business AI',
    strictPatterns: [
      /\bsap\s+se\b/i,
      /\bsap\s+(?:cloud|erp|joule|stock|shares|earnings|guidance|hana)\b/i,
      /\bSAP(?:'s)?\s+(?:cloud|AI|ERP|revenue|earnings|shares)\b/,
      /\bs\/4hana\b/i,
      /\bchristian\s+klein\b/i,
      /\$sap\b/i,
      /\b(?:nyse|nasdaq):\s*sap\b/i,
    ],
    ecosystemPatterns: [/\benterprise\s+erp\b/i],
  },
  {
    symbol: 'PATH',
    companyName: 'UiPath Inc.',
    keywords: ['uipath', 'daniel dines', 'agentic automation', 'rpa', 'enterprise workflow'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'Agentic Process Automation & Enterprise RPA',
    strictPatterns: [
      /\buipath\b/i,
      /\bdaniel\s+dines\b/i,
      /\$path\b/i,
      /\b(?:nyse|nasdaq):\s*path\b/i,
    ],
    ecosystemPatterns: [/\brobotic\s+process\s+automation\b/i, /\bagentic\s+automation\b/i],
  },
  {
    symbol: 'APP',
    companyName: 'AppLovin Corporation',
    keywords: ['applovin', 'axon', 'adam foroughi', 'mobile adtech', 'ai ad engine'],
    labs: [],
    category: 'AI_ENTERPRISE',
    sectorLabel: 'AI Ad Monetization & AXON Engine',
    strictPatterns: [
      /\bapplovin\b/i,
      /\badam\s+foroughi\b/i,
      /\baxon\s+(?:2|engine|ai|ad)\b/i,
      /\$app\b/i,
      /\b(?:nasdaq|nyse):\s*app\b/i,
    ],
    ecosystemPatterns: [/\bmobile\s+adtech\b/i],
  },

  // CLOUD & CYBERSECURITY (+4 -> 8)
  {
    symbol: 'ZS',
    companyName: 'Zscaler, Inc.',
    keywords: ['zscaler', 'jay chaudhry', 'zero trust exchange', 'sase', 'cloud security'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Zero Trust Cloud Security Exchange',
    strictPatterns: [
      /\bzscaler\b/i,
      /\bjay\s+chaudhry\b/i,
      /\$zs\b/i,
      /\b(?:nasdaq|nyse):\s*zs\b/i,
    ],
    ecosystemPatterns: [/\bzero\s+trust\s+security\b/i, /\bsase\s+security\b/i],
  },
  {
    symbol: 'FTNT',
    companyName: 'Fortinet, Inc.',
    keywords: ['fortinet', 'fortigate', 'ken xie', 'network security', 'secops', 'firewall'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Integrated Network Security & FortiGate',
    strictPatterns: [
      /\bfortinet\b/i,
      /\bftnt\b/i,
      /\bfortigate\b/i,
      /\bken\s+xie\b/i,
    ],
    ecosystemPatterns: [/\bnetwork\s+firewall\b/i, /\benterprise\s+cybersecurity\b/i],
  },
  {
    symbol: 'OKTA',
    companyName: 'Okta, Inc.',
    keywords: ['okta', 'todd mckinnon', 'identity security', 'auth0', 'zero trust identity'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Cloud Identity & Access Management',
    strictPatterns: [
      /\bokta\b/i,
      /\btodd\s+mckinnon\b/i,
      /\bauth0\b/i,
    ],
    ecosystemPatterns: [/\bidentity\s+(?:security|access\s+management)\b/i],
  },
  {
    symbol: 'MDB',
    companyName: 'MongoDB, Inc.',
    keywords: ['mongodb', 'atlas', 'dev itticheria', 'vector search', 'document database'],
    labs: [],
    category: 'CLOUD_CYBER',
    sectorLabel: 'Developer Data Platform & Atlas Vector Search',
    strictPatterns: [
      /\bmongodb\b/i,
      /\bmdb\b/i,
      /\bdev\s+ittycheria\b/i,
      /\bmongodb\s+atlas\b/i,
    ],
    ecosystemPatterns: [/\bvector\s+database\b/i, /\bcloud\s+database\b/i],
  },
];

/**
 * Complete 64-ticker curated global tech/AI equity universe.
 */
export const TECH_UNIVERSE: TickerMapping[] = [
  ...CORE_30_TICKER_DEFINITIONS,
  ...EXTENDED_TECH_TICKERS,
];

const TECH_UNIVERSE_BY_SYMBOL = new Map<string, TickerMapping>(
  TECH_UNIVERSE.map((t) => [t.symbol.toUpperCase(), t])
);

export const CURATED_TICKER_SET: ReadonlySet<string> = new Set(
  TECH_UNIVERSE.map((t) => t.symbol.toUpperCase())
);

/**
 * Fallback market snapshots for all 64 curated tickers so degraded/offline mode
 * never crashes or drops tickers.
 */
export const CURATED_FALLBACK_SNAPSHOTS: Record<CuratedTickerSymbol, FallbackStockSnapshot> = {
  // Core 30
  NVDA: {
    price: 185.03,
    changeAmount: -15.10,
    changePercent: -7.54,
    marketCap: '$3.52T',
    volume: '48.2M',
    sparkline: [210.96, 216.0, 217.94, 215.38, 213.66, 204.64, 202.06, 206.69, 200.13, 185.03],
    high52w: 243.37,
    low52w: 164.27,
  },
  TSLA: {
    price: 343.47,
    changeAmount: -41.72,
    changePercent: -10.83,
    marketCap: '$1.12T',
    volume: '68.5M',
    sparkline: [372.22, 391.62, 407.46, 404.22, 403.3, 399.81, 403.82, 398.5, 385.19, 343.47],
    high52w: 498.83,
    low52w: 297.38,
  },
  MSFT: {
    price: 541.80,
    changeAmount: -13.99,
    changePercent: -2.52,
    marketCap: '$3.21T',
    volume: '18.4M',
    sparkline: [524.51, 532.6, 531.33, 531.01, 530.14, 521.91, 507.12, 520.99, 555.8, 541.80],
    high52w: 559.15,
    low52w: 349.20,
  },
  GOOGL: {
    price: 285.74,
    changeAmount: -3.19,
    changePercent: -1.11,
    marketCap: '$2.33T',
    volume: '22.1M',
    sparkline: [320.21, 316.8, 320.58, 324.89, 283.82, 279.84, 278.99, 280.03, 288.93, 285.74],
    high52w: 408.61,
    low52w: 270.70,
  },
  META: {
    price: 606.97,
    changeAmount: -23.03,
    changePercent: -3.66,
    marketCap: '$1.48T',
    volume: '12.8M',
    sparkline: [642.62, 630.56, 620.19, 612.49, 624.52, 614.99, 606.73, 621.03, 630.0, 606.97],
    high52w: 779.82,
    low52w: 520.26,
  },
  AMZN: {
    price: 261.77,
    changeAmount: -4.26,
    changePercent: -1.60,
    marketCap: '$2.18T',
    volume: '24.9M',
    sparkline: [248.0, 249.09, 253.1, 254.6, 243.79, 240.35, 245.63, 250.69, 266.03, 261.77],
    high52w: 287.20,
    low52w: 196.00,
  },
  AAPL: {
    price: 345.14,
    changeAmount: -4.37,
    changePercent: -1.25,
    marketCap: '$3.55T',
    volume: '34.2M',
    sparkline: [347.73, 343.91, 347.1, 343.83, 348.91, 344.63, 338.32, 331.9, 349.51, 345.14],
    high52w: 355.38,
    low52w: 243.42,
  },
  TSM: {
    price: 357.92,
    changeAmount: -37.83,
    changePercent: -9.56,
    marketCap: '$1.03T',
    volume: '15.6M',
    sparkline: [418.51, 424.37, 436.87, 439.51, 431.81, 406.13, 398.63, 404.8, 395.75, 357.92],
    high52w: 487.47,
    low52w: 266.82,
  },
  AMD: {
    price: 414.61,
    changeAmount: -74.17,
    changePercent: -15.17,
    marketCap: '$240.8B',
    volume: '29.3M',
    sparkline: [516.79, 531.28, 560.26, 578.44, 566.42, 504.8, 466.84, 483.9, 488.78, 414.61],
    high52w: 658.52,
    low52w: 188.22,
  },
  AVGO: {
    price: 300.53,
    changeAmount: -24.95,
    changePercent: -7.66,
    marketCap: '$834.0B',
    volume: '14.1M',
    sparkline: [321.68, 329.17, 342.33, 351.81, 345.0, 326.08, 322.23, 332.13, 325.48, 300.53],
    high52w: 495.00,
    low52w: 289.96,
  },
  ASML: {
    price: 1385.18,
    changeAmount: -111.12,
    changePercent: -7.43,
    marketCap: '$285.2B',
    volume: '2.1M',
    sparkline: [1571.8, 1590.9, 1635.57, 1662.85, 1675.7, 1565.9, 1526.14, 1552.14, 1496.3, 1385.18],
    high52w: 1999.96,
    low52w: 946.11,
  },
  ARM: {
    price: 167.68,
    changeAmount: -24.12,
    changePercent: -12.58,
    marketCap: '$147.2B',
    volume: '9.8M',
    sparkline: [210.33, 223.35, 226.6, 235.9, 228.77, 205.97, 196.79, 202.49, 191.8, 167.68],
    high52w: 452.70,
    low52w: 100.02,
  },
  QCOM: {
    price: 152.36,
    changeAmount: -20.83,
    changePercent: -12.03,
    marketCap: '$182.4B',
    volume: '14.2M',
    sparkline: [175.91, 179.6, 184.17, 182.97, 185.41, 164.79, 162.08, 164.43, 173.19, 152.36],
    high52w: 259.92,
    low52w: 121.99,
  },
  INTC: {
    price: 54.46,
    changeAmount: -3.82,
    changePercent: -6.55,
    marketCap: '$105.6B',
    volume: '45.1M',
    sparkline: [86.96, 90.47, 93.74, 95.53, 92.07, 65.76, 59.97, 60.55, 58.27, 54.46],
    high52w: 142.35,
    low52w: 32.89,
  },
  MU: {
    price: 688.01,
    changeAmount: -107.22,
    changePercent: -13.48,
    marketCap: '$124.5B',
    volume: '22.7M',
    sparkline: [877.55, 903.7, 928.76, 983.23, 934.27, 884.74, 833.59, 855.1, 795.23, 688.01],
    high52w: 1255.00,
    low52w: 192.59,
  },
  ORCL: {
    price: 114.39,
    changeAmount: -9.35,
    changePercent: -7.55,
    marketCap: '$380.2B',
    volume: '16.8M',
    sparkline: [126.16, 126.06, 130.53, 144.54, 139.56, 130.67, 119.22, 126.19, 123.73, 114.39],
    high52w: 250.25,
    low52w: 111.66,
  },
  PLTR: {
    price: 155.30,
    changeAmount: -16.40,
    changePercent: -9.55,
    marketCap: '$155.3B',
    volume: '35.4M',
    sparkline: [196.75, 198.84, 198.73, 196.81, 196.42, 184.11, 178.34, 175.4, 171.7, 155.30],
    high52w: 212.94,
    low52w: 106.37,
  },
  SNOW: {
    price: 275.58,
    changeAmount: -15.02,
    changePercent: -5.17,
    marketCap: '$89.4B',
    volume: '6.8M',
    sparkline: [325.43, 334.95, 337.42, 339.91, 330.27, 306.08, 290.68, 295.04, 290.6, 275.58],
    high52w: 384.56,
    low52w: 118.30,
  },
  CRM: {
    price: 222.60,
    changeAmount: -4.51,
    changePercent: -1.99,
    marketCap: '$248.5B',
    volume: '8.9M',
    sparkline: [248.57, 247.61, 240.89, 242.11, 230.9, 229.17, 226.18, 222.2, 227.11, 222.60],
    high52w: 269.11,
    low52w: 146.32,
  },
  NOW: {
    price: 104.34,
    changeAmount: -4.47,
    changePercent: -4.11,
    marketCap: '$195.4B',
    volume: '2.3M',
    sparkline: [158.96, 158.18, 154.78, 150.13, 109.67, 105.12, 106.01, 109.16, 108.81, 104.34],
    high52w: 175.80,
    low52w: 81.24,
  },
  ADBE: {
    price: 246.80,
    changeAmount: -1.68,
    changePercent: -0.68,
    marketCap: '$218.0B',
    volume: '4.5M',
    sparkline: [263.82, 258.62, 248.36, 249.76, 248.12, 250.23, 251.47, 246.14, 248.48, 246.80],
    high52w: 362.71,
    low52w: 190.12,
  },
  IBM: {
    price: 246.88,
    changeAmount: -7.44,
    changePercent: -2.92,
    marketCap: '$228.6B',
    volume: '5.1M',
    sparkline: [253.56, 253.44, 250.25, 253.22, 258.28, 257.81, 252.51, 250.04, 254.32, 246.88],
    high52w: 332.46,
    low52w: 199.19,
  },
  CRWD: {
    price: 219.66,
    changeAmount: -21.34,
    changePercent: -8.85,
    marketCap: '$86.2B',
    volume: '5.7M',
    sparkline: [257.57, 261.83, 268.02, 266.66, 261.15, 250.43, 241.81, 244.68, 241.0, 219.66],
    high52w: 286.99,
    low52w: 85.68,
  },
  PANW: {
    price: 320.50,
    changeAmount: -27.54,
    changePercent: -7.91,
    marketCap: '$112.4B',
    volume: '4.1M',
    sparkline: [380.55, 390.46, 401.7, 394.49, 380.57, 365.87, 351.72, 350.2, 348.04, 320.50],
    high52w: 432.33,
    low52w: 139.57,
  },
  NET: {
    price: 239.32,
    changeAmount: -27.26,
    changePercent: -10.21,
    marketCap: '$68.5B',
    volume: '6.2M',
    sparkline: [325.73, 331.86, 327.8, 318.72, 310.3, 280.7, 265.17, 273.62, 266.58, 239.32],
    high52w: 370.35,
    low52w: 158.83,
  },
  DDOG: {
    price: 176.68,
    changeAmount: -12.04,
    changePercent: -6.38,
    marketCap: '$45.8B',
    volume: '5.4M',
    sparkline: [269.65, 280.24, 280.82, 278.41, 265.84, 235.27, 216.1, 220.52, 188.72, 176.68],
    high52w: 300.68,
    low52w: 98.01,
  },
  NFLX: {
    price: 65.55,
    changeAmount: -0.84,
    changePercent: -1.27,
    marketCap: '$310.2B',
    volume: '4.8M',
    sparkline: [65.85, 63.9, 62.52, 61.99, 62.05, 62.08, 62.34, 63.42, 66.39, 65.55],
    high52w: 116.73,
    low52w: 61.39,
  },
  UBER: {
    price: 68.77,
    changeAmount: -1.10,
    changePercent: -1.57,
    marketCap: '$152.0B',
    volume: '18.2M',
    sparkline: [66.7, 66.13, 65.78, 65.27, 65.74, 65.25, 66.71, 66.6, 69.87, 68.77],
    high52w: 95.18,
    low52w: 64.04,
  },
  COIN: {
    price: 134.77,
    changeAmount: -16.73,
    changePercent: -11.04,
    marketCap: '$42.5B',
    volume: '11.4M',
    sparkline: [164.45, 159.6, 161.09, 162.32, 160.59, 143.54, 137.83, 145.45, 151.5, 134.77],
    high52w: 324.80,
    low52w: 133.51,
  },
  SHOP: {
    price: 144.39,
    changeAmount: -8.64,
    changePercent: -5.65,
    marketCap: '$115.8B',
    volume: '9.6M',
    sparkline: [168.68, 168.18, 165.81, 168.22, 166.89, 157.49, 156.22, 142.57, 153.03, 144.39],
    high52w: 180.88,
    low52w: 94.00,
  },

  // Extended 34 Curated Tech Tickers
  SMCI: {
    price: 46.20,
    changeAmount: -2.40,
    changePercent: -4.94,
    marketCap: '$27.4B',
    volume: '38.5M',
    sparkline: [52.1, 53.4, 51.8, 50.2, 49.6, 48.9, 49.4, 48.2, 48.6, 46.2],
    high52w: 78.50,
    low52w: 24.80,
  },
  MRVL: {
    price: 112.40,
    changeAmount: -3.15,
    changePercent: -2.73,
    marketCap: '$97.2B',
    volume: '14.3M',
    sparkline: [118.2, 119.5, 117.4, 116.8, 115.0, 114.2, 115.9, 116.1, 115.55, 112.4],
    high52w: 138.90,
    low52w: 64.20,
  },
  KLAC: {
    price: 892.50,
    changeAmount: -18.20,
    changePercent: -2.00,
    marketCap: '$119.5B',
    volume: '1.1M',
    sparkline: [918.0, 924.5, 916.2, 910.4, 905.1, 902.8, 909.0, 914.3, 910.7, 892.5],
    high52w: 1085.00,
    low52w: 612.40,
  },
  LRCX: {
    price: 108.60,
    changeAmount: -2.85,
    changePercent: -2.56,
    marketCap: '$138.9B',
    volume: '10.6M',
    sparkline: [114.2, 115.0, 113.8, 112.9, 111.5, 110.8, 111.9, 112.4, 111.45, 108.6],
    high52w: 134.80,
    low52w: 68.40,
  },
  AMAT: {
    price: 216.30,
    changeAmount: -4.90,
    changePercent: -2.22,
    marketCap: '$176.4B',
    volume: '6.8M',
    sparkline: [224.5, 226.1, 223.8, 221.9, 220.4, 219.2, 221.0, 222.1, 221.2, 216.3],
    high52w: 268.40,
    low52w: 148.90,
  },
  TXN: {
    price: 198.75,
    changeAmount: -1.95,
    changePercent: -0.97,
    marketCap: '$181.2B',
    volume: '5.4M',
    sparkline: [201.4, 202.8, 201.1, 200.5, 199.8, 198.9, 200.2, 201.3, 200.7, 198.75],
    high52w: 229.60,
    low52w: 158.30,
  },
  ADI: {
    price: 234.10,
    changeAmount: -2.60,
    changePercent: -1.10,
    marketCap: '$116.1B',
    volume: '3.2M',
    sparkline: [238.5, 239.2, 237.6, 236.4, 235.1, 234.8, 236.9, 237.2, 236.7, 234.1],
    high52w: 262.40,
    low52w: 174.80,
  },
  NXPI: {
    price: 228.40,
    changeAmount: -3.20,
    changePercent: -1.38,
    marketCap: '$58.1B',
    volume: '2.7M',
    sparkline: [235.0, 236.4, 234.2, 232.9, 231.5, 230.8, 232.1, 232.8, 231.6, 228.4],
    high52w: 296.00,
    low52w: 182.50,
  },
  ON: {
    price: 68.90,
    changeAmount: -1.55,
    changePercent: -2.20,
    marketCap: '$29.4B',
    volume: '7.9M',
    sparkline: [72.4, 73.1, 71.9, 71.2, 70.6, 70.1, 70.8, 71.1, 70.45, 68.9],
    high52w: 94.20,
    low52w: 48.60,
  },
  ANET: {
    price: 124.80,
    changeAmount: -3.40,
    changePercent: -2.65,
    marketCap: '$157.2B',
    volume: '9.4M',
    sparkline: [130.5, 131.8, 130.1, 128.9, 127.6, 126.9, 128.4, 129.1, 128.2, 124.8],
    high52w: 148.60,
    low52w: 71.20,
  },
  DELL: {
    price: 132.50,
    changeAmount: -3.80,
    changePercent: -2.79,
    marketCap: '$92.8B',
    volume: '8.7M',
    sparkline: [139.2, 140.4, 138.6, 137.1, 136.0, 135.4, 136.9, 137.2, 136.3, 132.5],
    high52w: 179.70,
    low52w: 84.50,
  },
  CSCO: {
    price: 64.25,
    changeAmount: -0.45,
    changePercent: -0.70,
    marketCap: '$256.4B',
    volume: '16.5M',
    sparkline: [65.1, 65.4, 65.0, 64.8, 64.6, 64.4, 64.9, 65.0, 64.7, 64.25],
    high52w: 71.40,
    low52w: 46.80,
  },
  BABA: {
    price: 118.60,
    changeAmount: -2.10,
    changePercent: -1.74,
    marketCap: '$284.5B',
    volume: '19.8M',
    sparkline: [122.4, 123.6, 121.8, 120.9, 119.5, 118.9, 120.4, 121.2, 120.7, 118.6],
    high52w: 152.30,
    low52w: 74.20,
  },
  IONQ: {
    price: 38.40,
    changeAmount: -2.25,
    changePercent: -5.54,
    marketCap: '$8.9B',
    volume: '18.2M',
    sparkline: [43.2, 44.5, 42.8, 41.6, 40.9, 39.8, 41.1, 41.4, 40.65, 38.4],
    high52w: 58.90,
    low52w: 9.40,
  },
  RKLB: {
    price: 29.80,
    changeAmount: -1.15,
    changePercent: -3.72,
    marketCap: '$14.8B',
    volume: '15.9M',
    sparkline: [32.1, 32.8, 31.9, 31.4, 30.8, 30.2, 31.1, 31.4, 30.95, 29.8],
    high52w: 42.50,
    low52w: 7.20,
  },
  SPOT: {
    price: 512.40,
    changeAmount: -6.80,
    changePercent: -1.31,
    marketCap: '$103.6B',
    volume: '1.9M',
    sparkline: [524.0, 526.8, 522.4, 519.6, 517.8, 516.2, 520.1, 521.4, 519.2, 512.4],
    high52w: 624.00,
    low52w: 286.50,
  },
  PYPL: {
    price: 84.30,
    changeAmount: -1.20,
    changePercent: -1.40,
    marketCap: '$84.2B',
    volume: '10.4M',
    sparkline: [86.8, 87.4, 86.2, 85.9, 85.1, 84.8, 85.6, 86.0, 85.5, 84.3],
    high52w: 98.40,
    low52w: 58.10,
  },
  HOOD: {
    price: 54.60,
    changeAmount: -2.85,
    changePercent: -4.96,
    marketCap: '$48.5B',
    volume: '26.4M',
    sparkline: [59.8, 60.9, 59.2, 58.4, 57.6, 56.9, 58.1, 58.4, 57.45, 54.6],
    high52w: 74.20,
    low52w: 17.80,
  },
  SOFI: {
    price: 16.40,
    changeAmount: -0.55,
    changePercent: -3.24,
    marketCap: '$17.8B',
    volume: '42.1M',
    sparkline: [17.4, 17.7, 17.3, 17.1, 16.9, 16.7, 17.0, 17.1, 16.95, 16.4],
    high52w: 22.80,
    low52w: 6.75,
  },
  DUOL: {
    price: 368.50,
    changeAmount: -8.90,
    changePercent: -2.36,
    marketCap: '$16.4B',
    volume: '0.9M',
    sparkline: [382.0, 385.4, 380.2, 378.1, 375.6, 374.0, 378.2, 379.1, 377.4, 368.5],
    high52w: 448.00,
    low52w: 172.30,
  },
  RBLX: {
    price: 68.20,
    changeAmount: -1.75,
    changePercent: -2.50,
    marketCap: '$44.6B',
    volume: '9.8M',
    sparkline: [71.5, 72.1, 70.9, 70.2, 69.6, 69.1, 70.0, 70.4, 69.95, 68.2],
    high52w: 84.60,
    low52w: 32.40,
  },
  DASH: {
    price: 189.40,
    changeAmount: -3.10,
    changePercent: -1.61,
    marketCap: '$78.9B',
    volume: '3.6M',
    sparkline: [195.2, 196.4, 194.1, 193.0, 191.8, 191.2, 192.9, 193.4, 192.5, 189.4],
    high52w: 224.80,
    low52w: 102.60,
  },
  ABNB: {
    price: 138.90,
    changeAmount: -2.05,
    changePercent: -1.45,
    marketCap: '$87.4B',
    volume: '4.7M',
    sparkline: [142.8, 143.6, 142.1, 141.4, 140.6, 140.1, 141.2, 141.5, 140.95, 138.9],
    high52w: 170.10,
    low52w: 110.30,
  },
  MELI: {
    price: 2145.00,
    changeAmount: -32.50,
    changePercent: -1.49,
    marketCap: '$108.7B',
    volume: '0.4M',
    sparkline: [2205, 2218, 2195, 2184, 2172, 2166, 2180, 2186, 2177.5, 2145],
    high52w: 2490.00,
    low52w: 1385.00,
  },
  TEAM: {
    price: 264.80,
    changeAmount: -5.40,
    changePercent: -2.00,
    marketCap: '$69.2B',
    volume: '1.8M',
    sparkline: [274.2, 276.0, 273.1, 271.5, 269.8, 268.9, 271.0, 271.4, 270.2, 264.8],
    high52w: 326.00,
    low52w: 148.20,
  },
  WDAY: {
    price: 258.40,
    changeAmount: -3.60,
    changePercent: -1.37,
    marketCap: '$68.5B',
    volume: '2.1M',
    sparkline: [264.8, 266.1, 263.9, 262.8, 261.5, 260.9, 262.4, 262.9, 262.0, 258.4],
    high52w: 311.20,
    low52w: 204.50,
  },
  INTU: {
    price: 642.30,
    changeAmount: -7.10,
    changePercent: -1.09,
    marketCap: '$179.8B',
    volume: '1.4M',
    sparkline: [654.0, 656.8, 652.4, 650.2, 648.6, 647.5, 650.1, 651.2, 649.4, 642.3],
    high52w: 714.80,
    low52w: 542.10,
  },
  SAP: {
    price: 274.60,
    changeAmount: -2.80,
    changePercent: -1.01,
    marketCap: '$320.4B',
    volume: '1.3M',
    sparkline: [279.8, 281.2, 278.9, 277.6, 276.8, 276.1, 277.9, 278.4, 277.4, 274.6],
    high52w: 304.50,
    low52w: 184.20,
  },
  PATH: {
    price: 15.20,
    changeAmount: -0.45,
    changePercent: -2.88,
    marketCap: '$8.4B',
    volume: '11.2M',
    sparkline: [16.1, 16.3, 15.9, 15.8, 15.6, 15.5, 15.7, 15.8, 15.65, 15.2],
    high52w: 24.80,
    low52w: 10.40,
  },
  APP: {
    price: 342.80,
    changeAmount: -11.40,
    changePercent: -3.22,
    marketCap: '$115.6B',
    volume: '5.1M',
    sparkline: [362.0, 366.5, 359.8, 356.2, 353.4, 351.0, 355.8, 357.1, 354.2, 342.8],
    high52w: 485.00,
    low52w: 74.60,
  },
  ZS: {
    price: 214.50,
    changeAmount: -4.80,
    changePercent: -2.19,
    marketCap: '$32.8B',
    volume: '2.2M',
    sparkline: [223.4, 225.1, 222.0, 220.6, 219.2, 218.4, 220.1, 220.4, 219.3, 214.5],
    high52w: 268.90,
    low52w: 154.20,
  },
  FTNT: {
    price: 104.20,
    changeAmount: -1.85,
    changePercent: -1.74,
    marketCap: '$79.8B',
    volume: '5.6M',
    sparkline: [107.6, 108.4, 107.0, 106.5, 105.9, 105.4, 106.2, 106.6, 106.05, 104.2],
    high52w: 118.40,
    low52w: 58.90,
  },
  OKTA: {
    price: 96.40,
    changeAmount: -2.10,
    changePercent: -2.13,
    marketCap: '$16.5B',
    volume: '3.1M',
    sparkline: [100.2, 101.0, 99.6, 98.9, 98.2, 97.8, 98.6, 99.0, 98.5, 96.4],
    high52w: 124.50,
    low52w: 69.80,
  },
  MDB: {
    price: 288.60,
    changeAmount: -7.90,
    changePercent: -2.66,
    marketCap: '$21.4B',
    volume: '1.9M',
    sparkline: [302.5, 305.1, 300.4, 298.2, 296.0, 294.8, 297.5, 298.1, 296.5, 288.6],
    high52w: 398.00,
    low52w: 212.40,
  },
};

const AMBIGUOUS_TICKER_WORDS = new Set([
  'A', 'AI', 'ALL', 'AM', 'AN', 'APP', 'ARE', 'ARM', 'AT', 'BE', 'BIG', 'BOX',
  'BY', 'CAN', 'CAR', 'CAT', 'COIN', 'COST', 'DASH', 'DO', 'FAST', 'FOR', 'FUN',
  'GO', 'GOOD', 'HAS', 'HE', 'HI', 'HOOD', 'IN', 'IS', 'IT', 'KEY', 'LOW', 'MAN',
  'META', 'MU', 'NET', 'NEW', 'NEXT', 'NOW', 'ON', 'ONE', 'OPEN', 'OR', 'OUT',
  'PATH', 'PAY', 'PLAY', 'RUN', 'SAP', 'SEE', 'SHOP', 'SNOW', 'SO', 'SPOT', 'SQ',
  'SUN', 'TEAM', 'TECH', 'THE', 'TO', 'TOP', 'TRUE', 'TWO', 'UBER', 'UP', 'US',
  'WAY', 'WORK', 'YOU',
]);

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeTickerSymbol(symbol: string): string {
  return String(symbol || '')
    .trim()
    .toUpperCase()
    .replace(/^\$/, '')
    .replace(/[^A-Z0-9.\-^]/g, '')
    .slice(0, 12);
}

/**
 * Looks up a ticker in the 64-ticker curated tech universe.
 */
export function getTickerDefinition(symbol: string): TickerMapping | undefined {
  const norm = normalizeTickerSymbol(symbol);
  if (!norm) return undefined;
  return TECH_UNIVERSE_BY_SYMBOL.get(norm);
}

/**
 * Looks up a curated fallback snapshot by symbol (if present).
 */
export function getFallbackSnapshot(symbol: string): FallbackStockSnapshot | undefined {
  const norm = normalizeTickerSymbol(symbol) as CuratedTickerSymbol;
  return CURATED_FALLBACK_SNAPSHOTS[norm];
}

/**
 * Maps an arbitrary company sector/industry/name string into one of the 6 MarketCategories.
 */
export function inferCategoryFromSector(sector?: string, companyName?: string): MarketCategory {
  const text = `${sector || ''} ${companyName || ''}`.toLowerCase();
  if (/(semiconductor|silicon|chip|foundry|gpu|wafer|hardware|electronics|memory|equipment)/.test(text)) {
    return 'CHIPS_HARDWARE';
  }
  if (/(cyber|security|observability|firewall|identity|cloud\s+data|database)/.test(text)) {
    return 'CLOUD_CYBER';
  }
  if (/(autonomous|robot|aerospace|space|quantum|mobility|ev\b|electric\s+vehicle|defense\s+system)/.test(text)) {
    return 'AUTONOMOUS_ROBOTICS';
  }
  if (/(hyperscaler|cloud\s+infra|networking|server|internet\s+content|communication\s+equipment)/.test(text)) {
    return 'HYPERSCALERS';
  }
  if (/(consumer|fintech|payment|bank|broker|stream|media|commerce|retail|travel|gaming|social|music|edtech)/.test(text)) {
    return 'CONSUMER_PLATFORMS';
  }
  return 'AI_ENTERPRISE';
}

/**
 * Dynamically constructs a strict, noise-safe TickerMapping for ANY arbitrary
 * publicly traded stock searched on-demand by a user.
 */
export function buildDynamicTickerMapping(
  symbol: string,
  companyName?: string,
  sector?: string
): TickerMapping {
  const norm = normalizeTickerSymbol(symbol) || 'UNKNOWN';
  const existing = getTickerDefinition(norm);
  if (existing) return existing;

  const cleanName = (companyName || norm).trim();
  const baseName = cleanName
    .replace(/\b(?:Inc\.?|Corp\.?|Corporation|Ltd\.?|Limited|PLC|N\.V\.|S\.A\.|SE|Holdings?|Group|Technologies?|Co\.?|Class\s+[A-Z])\b/gi, '')
    .replace(/[.,]+$/g, '')
    .trim();

  const escapedSym = escapeRegex(norm);
  const strictPatterns: RegExp[] = [
    new RegExp(`\\$${escapedSym}\\b`, 'i'),
    new RegExp(`\\b(?:NASDAQ|NYSE|AMEX|NYSEARCA|BATS|LSE|TSX):\\s*${escapedSym}\\b`, 'i'),
  ];

  // Only allow bare ticker matching when the symbol is >= 4 chars and not an English word
  if (norm.length >= 4 && !AMBIGUOUS_TICKER_WORDS.has(norm) && /^[A-Z]+$/.test(norm)) {
    strictPatterns.push(new RegExp(`\\b${escapedSym}\\b`, 'i'));
  }

  if (baseName.length >= 4 && baseName.toUpperCase() !== norm) {
    strictPatterns.push(new RegExp(`\\b${escapeRegex(baseName)}\\b`, 'i'));
  } else if (cleanName.length >= 4 && cleanName.toUpperCase() !== norm) {
    strictPatterns.push(new RegExp(`\\b${escapeRegex(cleanName)}\\b`, 'i'));
  }

  const category = inferCategoryFromSector(sector, cleanName);
  const sectorLabel = sector && sector.trim().length >= 3
    ? sector.trim()
    : category === 'CHIPS_HARDWARE'
      ? 'Semiconductors & Hardware'
      : category === 'CLOUD_CYBER'
        ? 'Cloud & Cybersecurity'
        : category === 'AUTONOMOUS_ROBOTICS'
          ? 'Autonomous, Space & Frontier Tech'
          : category === 'HYPERSCALERS'
            ? 'Cloud & Core Infrastructure'
            : category === 'CONSUMER_PLATFORMS'
              ? 'Consumer Tech & Digital Platforms'
              : 'Enterprise Software & Equity';

  const keywords = Array.from(
    new Set(
      [
        norm.toLowerCase(),
        baseName.toLowerCase(),
        cleanName.toLowerCase(),
        sectorLabel.toLowerCase(),
      ].filter((k) => k.length >= 2)
    )
  );

  return {
    symbol: norm,
    companyName: cleanName,
    keywords: keywords.length >= 3 ? keywords : [...keywords, 'stock', 'earnings', 'equity'].slice(0, 4),
    labs: [],
    category,
    sectorLabel,
    strictPatterns,
    ecosystemPatterns: [],
  };
}
