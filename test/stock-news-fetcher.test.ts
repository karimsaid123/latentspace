import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleNewsQuery,
  canonicalizeNewsUrl,
  computeTitleSimilarity,
  createStockEntityMatcher,
  deduplicateStockNews,
  fetchMultiSourceStockNews,
  filterLocalStockNews,
  getSourceAuthorityWeight,
  isSafePublicHttpsUrl,
  parseGoogleNewsRssXml,
  parseYahooFinanceNewsPayload,
  sanitizeRssXml,
  type LocalArticleLike,
  type RawFetchedStockNewsItem,
} from '../src/lib/stock-news-fetcher';

const FIXED_NOW_MS = Date.parse('2026-12-08T15:00:00.000Z');
const RECENT_ISO = '2026-12-08T12:00:00.000Z';
const RECENT_UNIX = Math.floor(Date.parse(RECENT_ISO) / 1000);

describe('Stock News Fetcher — Entity Disambiguation', () => {
  it('blocks false positives and accepts strict direct matches for AI, NET, NOW, APP, ON', () => {
    const cases: Array<{
      symbol: string;
      companyName?: string;
      shouldReject: string[];
      shouldAcceptDirect: string[];
    }> = [
      {
        symbol: 'AI',
        companyName: 'C3.ai, Inc.',
        shouldReject: [
          'OpenAI unveils new reasoning AI model for enterprise developers',
          'Generative AI infrastructure spending surges across hyperscalers',
          'How AI agents are transforming software engineering teams',
        ],
        shouldAcceptDirect: [
          'C3.ai beats Q2 revenue estimates on federal defense demand',
          '$AI surges 12% after signing expanded Baker Hughes partnership',
          'Enterprise software firm (NYSE: AI) raises full-year guidance',
        ],
      },
      {
        symbol: 'NET',
        companyName: 'Cloudflare, Inc.',
        shouldReject: [
          'Big Tech net income jumped 18% in the third quarter',
          'New neural net architecture cuts training costs by half',
          'Safety net regulations proposed for autonomous vehicles',
        ],
        shouldAcceptDirect: [
          'Cloudflare expands Workers AI inference network across 300 cities',
          '$NET upgraded to Overweight at Morgan Stanley on zero-trust growth',
          'Cloud security provider (NYSE: NET) reports record large-customer additions',
        ],
      },
      {
        symbol: 'NOW',
        companyName: 'ServiceNow, Inc.',
        shouldReject: [
          'Why investors are buying semiconductor stocks right now',
          'Claude desktop coding agent is available now on macOS',
        ],
        shouldAcceptDirect: [
          'ServiceNow raises subscription revenue forecast on AI workflow demand',
          '$NOW crosses $200B market cap as enterprise IT budgets accelerate',
          'Workflow giant (NYSE: NOW) unveils Now Assist enterprise agents',
        ],
      },
      {
        symbol: 'APP',
        companyName: 'AppLovin Corporation',
        shouldReject: [
          'Apple launches redesigned Weather app in iOS 20',
          'OpenAI mobile app crosses 500 million downloads',
        ],
        shouldAcceptDirect: [
          'AppLovin shares jump after blowout ad-tech quarter powered by AXON 2.0',
          '$APP added to S&P 500 after 300% annual rally',
          'Ad monetization leader (NASDAQ: APP) expands into e-commerce',
        ],
      },
      {
        symbol: 'ON',
        companyName: 'ON Semiconductor Corporation',
        shouldReject: [
          'NVIDIA reports blockbuster earnings on Wednesday afternoon',
          'Chipmakers double down on HBM4 memory packaging',
        ],
        shouldAcceptDirect: [
          'onsemi expands silicon carbide wafer capacity for EV inverters',
          'ON Semiconductor beats Q3 EPS despite automotive inventory digestion',
          '$ON stock rebounds as industrial chip orders stabilize',
        ],
      },
    ];

    for (const tc of cases) {
      const matcher = createStockEntityMatcher({
        symbol: tc.symbol,
        companyName: tc.companyName,
      });
      assert.equal(matcher.isAmbiguousSymbol, true, `${tc.symbol} must be treated as ambiguous`);

      for (const headline of tc.shouldReject) {
        const res = matcher.match(headline);
        assert.equal(
          res.matched,
          false,
          `Expected ${tc.symbol} to REJECT ambiguous headline: "${headline}"`
        );
      }

      for (const headline of tc.shouldAcceptDirect) {
        const res = matcher.match(headline);
        assert.equal(res.matched, true, `Expected ${tc.symbol} to MATCH: "${headline}"`);
        assert.equal(res.matchType, 'DIRECT', `Expected DIRECT match for ${tc.symbol}: "${headline}"`);
      }
    }
  });

  it('disambiguates PATH, TEAM, SHOP, ARM, META, APPLE, and AMD without false positives', () => {
    const pathMatcher = createStockEntityMatcher({ symbol: 'PATH' });
    assert.equal(pathMatcher.match('OpenAI outlines its path to superintelligence').matched, false);
    assert.equal(pathMatcher.match('UiPath launches agentic automation suite').matchType, 'DIRECT');

    const teamMatcher = createStockEntityMatcher({ symbol: 'TEAM' });
    assert.equal(teamMatcher.match('DeepMind safety team publishes alignment paper').matched, false);
    assert.equal(teamMatcher.match('Atlassian beats cloud revenue estimates as Jira grows').matchType, 'DIRECT');

    const shopMatcher = createStockEntityMatcher({ symbol: 'SHOP' });
    assert.equal(shopMatcher.match('Startup builds one-stop shop for LLM evaluation').matched, false);
    assert.equal(shopMatcher.match('Shopify merchant GMV surges during holiday weekend').matchType, 'DIRECT');

    const armMatcher = createStockEntityMatcher({ symbol: 'ARM' });
    assert.equal(armMatcher.match('New robotic arm folds laundry with vision-language policy').matched, false);
    assert.equal(armMatcher.match('Arm Holdings royalty revenue jumps on v9 adoption').matchType, 'DIRECT');
    assert.equal(armMatcher.match('Arm-based servers gain share in hyperscaler data centers').matchType, 'ECOSYSTEM');

    const metaMatcher = createStockEntityMatcher({ symbol: 'META' });
    assert.equal(metaMatcher.match('Meta-learning improves few-shot robotics adaptation').matched, false);
    assert.equal(metaMatcher.match('Meta Platforms increases AI infrastructure capex guidance').matchType, 'DIRECT');

    const appleMatcher = createStockEntityMatcher({ symbol: 'AAPL' });
    assert.equal(appleMatcher.match('Tech founders debate apples to oranges benchmarks').matched, false);
    assert.equal(appleMatcher.match('Apple Intelligence rollout boosts iPhone upgrade cycle').matchType, 'DIRECT');

    const appleWordMatcher = createStockEntityMatcher({ symbol: 'APPLE' });
    assert.equal(appleWordMatcher.match('Autumn apple orchard harvest reaches record yield').matched, false);
    assert.equal(appleWordMatcher.match('Apple Inc. expands custom silicon roadmap for Mac').matchType, 'DIRECT');

    const sqMatcher = createStockEntityMatcher({ symbol: 'SQ' });
    assert.equal(sqMatcher.match('New campus spans 50,000 sq ft in Austin').matched, false);
    assert.equal(sqMatcher.match('Cash App gross profit lifts Block Inc. quarterly beat').matchType, 'DIRECT');
    assert.equal(sqMatcher.match('$SQ rallies after merchant payment volume accelerates').matchType, 'DIRECT');

    const amdMatcher = createStockEntityMatcher({ symbol: 'AMD' });
    assert.equal(
      amdMatcher.match('Deep learning detects AMD macular degeneration in retinal OCT scans').matched,
      false
    );
    assert.equal(amdMatcher.match('AMD unveils Instinct MI350X accelerator for AI clusters').matchType, 'DIRECT');
    assert.equal(amdMatcher.match('AMD beats Q3 earnings estimates on EPYC server demand').matchType, 'DIRECT');
  });

  it('supports NVDA and arbitrary on-demand tickers (ANET, SAP, RKLB) with DIRECT vs ECOSYSTEM tagging', () => {
    const nvda = createStockEntityMatcher({ symbol: 'NVDA' });
    assert.equal(nvda.isAmbiguousSymbol, false);
    assert.equal(nvda.match('NVDA climbs 4% on Blackwell rack shipments').matchType, 'DIRECT');
    assert.equal(nvda.match('Hyperscalers race to deploy data center GPU clusters').matchType, 'ECOSYSTEM');
    assert.equal(nvda.match('Retail chain expands grocery delivery footprint').matched, false);

    const anet = createStockEntityMatcher({ symbol: 'ANET', companyName: 'Arista Networks, Inc.' });
    assert.equal(anet.match('Arista Networks wins major hyperscaler Ethernet deal').matchType, 'DIRECT');
    assert.equal(anet.match('ANET reports 24% YoY revenue expansion').matchType, 'DIRECT');

    const sap = createStockEntityMatcher({ symbol: 'SAP', companyName: 'SAP SE' });
    assert.equal(sap.match('Maple sap harvest begins early in Vermont').matched, false);
    assert.equal(sap.match('SAP SE raises cloud ERP backlog outlook').matchType, 'DIRECT');
    assert.equal(sap.match('$SAP climbs after strong Q4 cloud earnings').matchType, 'DIRECT');

    const rklb = createStockEntityMatcher({ symbol: 'RKLB', companyName: 'Rocket Lab USA, Inc.' });
    assert.equal(rklb.match('Rocket Lab completes 50th Electron rocket orbital launch').matchType, 'DIRECT');
    assert.equal(rklb.match('Commercial space launch demand accelerates into 2027').matchType, 'ECOSYSTEM');

    // Truly unknown arbitrary ticker not in curated profiles
    const custom = createStockEntityMatcher({ symbol: 'KLAC', companyName: 'KLA Corporation' });
    assert.equal(custom.match('KLAC beats wafer inspection bookings expectations').matchType, 'DIRECT');
    assert.equal(custom.match('KLA Corporation guides Q2 gross margins higher').matchType, 'DIRECT');
  });
});

describe('Stock News Fetcher — Deduplication & Source Authority', () => {
  it('assigns calibrated authority weights in [0.60, 1.25] recognizing Tier-1 outlets', () => {
    const tier1 = [
      'Reuters',
      'Bloomberg',
      'Financial Times',
      'Wall Street Journal',
      'CNBC',
      "Barron's",
      'SemiAnalysis',
      'The Information',
      'TechCrunch',
      'Ars Technica',
      'Stratechery',
      'IEEE Spectrum',
      'SEC / Official IR',
    ];
    for (const outlet of tier1) {
      const w = getSourceAuthorityWeight(outlet);
      assert.ok(w >= 1.1 && w <= 1.25, `Expected Tier-1 weight for ${outlet}, got ${w}`);
    }

    const lowSignal = getSourceAuthorityWeight('Insider Monkey');
    assert.ok(lowSignal >= 0.6 && lowSignal <= 0.75, `Expected low-signal weight, got ${lowSignal}`);
    assert.ok(getSourceAuthorityWeight('Reuters') > getSourceAuthorityWeight('Yahoo Finance'));
    assert.ok(getSourceAuthorityWeight('Bloomberg') > getSourceAuthorityWeight('Benzinga'));
  });

  it('deduplicates syndicated headlines across sources and retains the highest-authority version', () => {
    const items: RawFetchedStockNewsItem[] = [
      {
        id: 'gnews-1',
        title: 'NVIDIA beats quarterly revenue estimates on surging Blackwell AI chip demand',
        snippet: '',
        url: 'https://news.google.com/rss/articles/CBMi123',
        canonicalUrl: 'https://news.google.com/rss/articles/CBMi123',
        sourceName: 'Benzinga',
        sourceOrigin: 'GOOGLE_NEWS',
        publishedAt: RECENT_ISO,
        matchType: 'DIRECT',
        matchReason: 'direct_entity_match',
        authorityWeight: getSourceAuthorityWeight('Benzinga'),
      },
      {
        id: 'yahoo-1',
        title: 'NVIDIA beats quarterly revenue estimates on surging Blackwell AI chip demand',
        snippet: 'NVIDIA reported record data center sales driven by Blackwell rack shipments.',
        url: 'https://www.reuters.com/technology/nvidia-beats-revenue-blackwell-2026/?utm_source=yahoo',
        canonicalUrl: canonicalizeNewsUrl(
          'https://www.reuters.com/technology/nvidia-beats-revenue-blackwell-2026/?utm_source=yahoo'
        ),
        sourceName: 'Reuters',
        sourceOrigin: 'YAHOO_FINANCE',
        publishedAt: RECENT_ISO,
        matchType: 'DIRECT',
        matchReason: 'direct_entity_match',
        authorityWeight: getSourceAuthorityWeight('Reuters'),
      },
      {
        id: 'local-1',
        title: 'UPDATE 1-NVIDIA beats quarterly revenue estimates on surging Blackwell AI chip demand',
        snippet: 'Shorter local snippet.',
        url: 'https://reuters.com/technology/nvidia-beats-revenue-blackwell-2026/',
        canonicalUrl: canonicalizeNewsUrl(
          'https://reuters.com/technology/nvidia-beats-revenue-blackwell-2026/'
        ),
        sourceName: 'Yahoo Finance',
        sourceOrigin: 'LOCAL_RSS',
        publishedAt: RECENT_ISO,
        matchType: 'DIRECT',
        matchReason: 'direct_entity_match',
        authorityWeight: getSourceAuthorityWeight('Yahoo Finance'),
      },
    ];

    assert.ok(
      computeTitleSimilarity(items[0].title, items[2].title) >= 0.85,
      'Syndicated wire update headline should score high similarity'
    );

    const { items: deduped, duplicatesRemoved } = deduplicateStockNews(items);
    assert.equal(deduped.length, 1);
    assert.equal(duplicatesRemoved, 2);
    assert.equal(deduped[0].sourceName, 'Reuters');
    assert.equal(deduped[0].authorityWeight, 1.25);
    assert.equal(
      deduped[0].canonicalUrl,
      'https://reuters.com/technology/nvidia-beats-revenue-blackwell-2026'
    );
  });
});

describe('Stock News Fetcher — XXE, HTTPS Allowlist & XML/JSON Security', () => {
  it('blocks XXE ENTITY payloads and strips DOCTYPE safely', () => {
    const xxePayload = `<?xml version="1.0"?>
<!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
<rss><channel><item><title>&xxe;</title></item></channel></rss>`;

    assert.throws(() => sanitizeRssXml(xxePayload), /Blocked unsafe XML ENTITY/);

    const safeDoctype = `<?xml version="1.0"?><!DOCTYPE rss PUBLIC "-//W3C//DTD RSS//EN" "https://example.com/rss.dtd"><rss><channel></channel></rss>`;
    const cleaned = sanitizeRssXml(safeDoctype);
    assert.equal(cleaned.includes('<!DOCTYPE'), false);
    assert.equal(cleaned.includes('<rss>'), true);
  });

  it('strictly allowlists public HTTPS URLs and blocks HTTP, javascript:, localhost, and RFC1918 targets', () => {
    assert.equal(isSafePublicHttpsUrl('https://www.reuters.com/tech/nvidia'), true);
    assert.equal(isSafePublicHttpsUrl('http://www.reuters.com/tech/nvidia'), false);
    assert.equal(isSafePublicHttpsUrl('javascript:alert(1)'), false);
    assert.equal(isSafePublicHttpsUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafePublicHttpsUrl('https://localhost/admin'), false);
    assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/secret'), false);
    assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafePublicHttpsUrl('https://10.0.0.5/internal'), false);
    assert.equal(isSafePublicHttpsUrl('https://user:pass@reuters.com/story'), false);
    assert.equal(isSafePublicHttpsUrl('https://reuters.com:8443/story'), false);

    assert.equal(
      canonicalizeNewsUrl('https://arxiv.org/abs/2611.25071v2?utm_source=rss#top'),
      'https://arxiv.org/abs/2611.25071'
    );
  });

  it('parses Google News RSS cleanly while dropping non-HTTPS links and unrelated headlines', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title><![CDATA[Cloudflare launches global AI gateway for enterprise traffic - Reuters]]></title>
    <link>https://news.google.com/rss/articles/CBMiCloudflare1</link>
    <pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate>
    <source url="https://www.reuters.com">Reuters</source>
  </item>
  <item>
    <title>Cloudflare unsafe HTTP article - Example</title>
    <link>http://insecure.example.com/cloudflare</link>
    <pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate>
    <source url="http://insecure.example.com">Example</source>
  </item>
  <item>
    <title>Retail bank reports higher net interest income - CNBC</title>
    <link>https://news.google.com/rss/articles/CBMiUnrelatedNet</link>
    <pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate>
    <source url="https://www.cnbc.com">CNBC</source>
  </item>
</channel></rss>`;

    const matcher = createStockEntityMatcher({ symbol: 'NET', companyName: 'Cloudflare, Inc.' });
    const items = parseGoogleNewsRssXml(xml, matcher, { nowMs: FIXED_NOW_MS });

    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'Cloudflare launches global AI gateway for enterprise traffic');
    assert.equal(items[0].sourceName, 'Reuters');
    assert.equal(items[0].authorityWeight, 1.25);
    assert.equal(items[0].matchType, 'DIRECT');
  });

  it('builds well-formed Google News queries with symbol and stripped company name', () => {
    const q = buildGoogleNewsQuery('ANET', 'Arista Networks, Inc.', 14);
    assert.ok(q.includes('"$ANET"'));
    assert.ok(q.includes('"Arista Networks"'));
    assert.ok(q.includes('when:14d'));
  });
});

describe('Stock News Fetcher — Multi-Source Orchestration & Graceful Failure', () => {
  it('merges Local RSS, Yahoo Finance, and Google News, deduplicating across all 3 sources', async () => {
    const localArticles: LocalArticleLike[] = [
      {
        id: 'local-nvda-1',
        title: 'NVIDIA ships Blackwell Ultra racks to Tier-1 hyperscalers',
        canonicalUrl: 'https://www.semianalysis.com/p/nvidia-blackwell-ultra-racks',
        sourceName: 'SemiAnalysis',
        publishedAt: RECENT_ISO,
        contentSnippet: 'Deep dive into NVIDIA Blackwell Ultra rack thermal and networking architecture.',
        lab: 'NVIDIA',
      },
      {
        id: 'local-unrelated',
        title: 'OpenAI publishes alignment evaluation benchmark',
        canonicalUrl: 'https://openai.com/news/alignment-eval',
        sourceName: 'OpenAI News',
        publishedAt: RECENT_ISO,
        contentSnippet: 'New benchmark evaluates frontier model truthfulness.',
      },
    ];

    const yahooPayload = JSON.stringify({
      news: [
        {
          title: 'NVIDIA ships Blackwell Ultra racks to Tier-1 hyperscalers',
          publisher: 'Benzinga',
          link: 'https://www.benzinga.com/news/nvidia-blackwell-ultra',
          providerPublishTime: RECENT_UNIX,
          relatedTickers: ['NVDA'],
        },
        {
          title: 'NVIDIA signs $10B sovereign AI cluster agreement in Europe',
          publisher: 'Bloomberg',
          link: 'https://www.bloomberg.com/news/articles/2026-12-08/nvidia-sovereign-ai?utm_medium=social',
          providerPublishTime: RECENT_UNIX,
          relatedTickers: ['NVDA'],
        },
      ],
    });

    const gnewsXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>NVIDIA signs $10B sovereign AI cluster agreement in Europe - CNBC</title>
    <link>https://news.google.com/rss/articles/CBMiNvdaSovereign</link>
    <pubDate>Tue, 08 Dec 2026 12:00:00 GMT</pubDate>
    <source url="https://www.cnbc.com">CNBC</source>
  </item>
  <item>
    <title>Data center GPU demand drives foundry utilization above 95% - Financial Times</title>
    <link>https://news.google.com/rss/articles/CBMiGpuFoundry</link>
    <pubDate>Tue, 08 Dec 2026 11:00:00 GMT</pubDate>
    <source url="https://www.ft.com">Financial Times</source>
  </item>
</channel></rss>`;

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('https://query1.finance.yahoo.com/')) {
        return new Response(yahooPayload, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.startsWith('https://news.google.com/rss/search')) {
        return new Response(gnewsXml, {
          status: 200,
          headers: { 'content-type': 'application/rss+xml' },
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const result = await fetchMultiSourceStockNews({
      symbol: 'NVDA',
      companyName: 'NVIDIA Corporation',
      localArticles,
      fetchImpl: mockFetch,
      nowMs: FIXED_NOW_MS,
    });

    assert.equal(result.symbol, 'NVDA');
    assert.equal(result.sources.length, 3);
    assert.equal(result.sources.every((s) => s.ok), true);
    assert.equal(result.items.length, 3);
    assert.equal(result.deduplicatedCount, 2);
    assert.equal(result.directCount, 2);
    assert.equal(result.ecosystemCount, 1);

    // SemiAnalysis (1.20) beats Benzinga (0.72); Bloomberg (1.25) beats CNBC (1.15)
    const names = result.items.map((i) => i.sourceName);
    assert.ok(names.includes('SemiAnalysis'));
    assert.ok(names.includes('Bloomberg'));
    assert.ok(names.includes('Financial Times'));
    assert.equal(names.includes('Benzinga'), false);
    assert.equal(names.includes('CNBC'), false);

    // DIRECT items ranked ahead of ECOSYSTEM items
    assert.equal(result.items[0].matchType, 'DIRECT');
    assert.equal(result.items[1].matchType, 'DIRECT');
    assert.equal(result.items[2].matchType, 'ECOSYSTEM');
  });

  it('degrades gracefully when Yahoo Finance fails and Google News times out', async () => {
    const localArticles: LocalArticleLike[] = [
      {
        id: 'local-rklb',
        title: 'Rocket Lab wins Space Development Agency satellite bus contract',
        canonicalUrl: 'https://techcrunch.com/2026/12/08/rocket-lab-sda-contract/',
        sourceName: 'TechCrunch',
        publishedAt: RECENT_ISO,
      },
    ];

    const failingFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.startsWith('https://query1.finance.yahoo.com/')) {
        return new Response('Rate limited', { status: 429 });
      }
      throw new Error('Request timed out');
    };

    const result = await fetchMultiSourceStockNews({
      symbol: 'RKLB',
      companyName: 'Rocket Lab USA, Inc.',
      localArticles,
      fetchImpl: failingFetch,
      nowMs: FIXED_NOW_MS,
    });

    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].sourceOrigin, 'LOCAL_RSS');
    assert.equal(result.sources.find((s) => s.source === 'LOCAL_RSS')?.ok, true);
    assert.equal(result.sources.find((s) => s.source === 'YAHOO_FINANCE')?.ok, false);
    assert.equal(result.sources.find((s) => s.source === 'GOOGLE_NEWS')?.ok, false);
  });

  it('prunes stale articles older than maxAgeDays across local and Yahoo parsers', () => {
    const matcher = createStockEntityMatcher({ symbol: 'NVDA' });
    const oldIso = '2026-10-01T12:00:00.000Z';
    const oldUnix = Math.floor(Date.parse(oldIso) / 1000);

    const local = filterLocalStockNews(
      [
        {
          title: 'NVIDIA announces legacy GPU architecture',
          canonicalUrl: 'https://www.reuters.com/tech/old-nvidia',
          sourceName: 'Reuters',
          publishedAt: oldIso,
        },
      ],
      matcher,
      { nowMs: FIXED_NOW_MS, maxAgeDays: 14 }
    );
    assert.equal(local.length, 0);

    const yahoo = parseYahooFinanceNewsPayload(
      JSON.stringify({
        news: [
          {
            title: 'NVIDIA Q1 archive report',
            publisher: 'Reuters',
            link: 'https://www.reuters.com/tech/old-nvidia-yahoo',
            providerPublishTime: oldUnix,
          },
        ],
      }),
      matcher,
      { nowMs: FIXED_NOW_MS, maxAgeDays: 14 }
    );
    assert.equal(yahoo.length, 0);
  });
});
