import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  FLAGSHIP_LIVE_NEWS_SYMBOLS,
  TIMEFRAME_YAHOO_PARAMS,
  TOP_20_FULL_OHLCV_SYMBOLS,
  VALID_CHART_TIMEFRAMES,
  applyRegimeAwareNewsFusion,
  clearStocksClientCaches,
  computeLiveCrossSectionalRanks,
  getMarketOverview,
  getStockChart,
  getStockDetail,
  getYahooChartParamsForTimeframe,
  isValidChartTimeframe,
  mapWithConcurrency,
  normalizeAndValidateSymbol,
  parseYahooSparkPayload,
  rankAgainstPeerDistribution,
  searchLocalTechUniverse,
  searchStocks,
} from '../src/lib/stocks-client';
import { computeStockNewsFusionSignal } from '../src/lib/stock-sentiment-nlp';
import type { ChartTimeframe } from '../src/types/market';

function buildMockYahooChartJson(symbol: string, count = 70, startPrice = 120) {
  const nowSec = Math.floor(Date.now() / 1000);
  const timestamps: number[] = [];
  const open: number[] = [];
  const high: number[] = [];
  const low: number[] = [];
  const close: number[] = [];
  const volume: number[] = [];

  let price = startPrice;
  for (let i = 0; i < count; i++) {
    timestamps.push(nowSec - (count - 1 - i) * 86400);
    const next = price * (1 + (i % 4 === 0 ? -0.008 : 0.009));
    open.push(price);
    high.push(Math.max(price, next) * 1.012);
    low.push(Math.min(price, next) * 0.988);
    close.push(next);
    volume.push(15_000_000 + i * 50_000);
    price = next;
  }

  const prevClose = close[close.length - 2] ?? startPrice;
  const lastPrice = close[close.length - 1] ?? startPrice;

  return {
    chart: {
      result: [
        {
          meta: {
            symbol,
            currency: 'USD',
            fullExchangeName: 'NASDAQ',
            marketState: 'REGULAR',
            longName: `${symbol} Technologies Inc.`,
            regularMarketPrice: lastPrice,
            previousClose: prevClose,
            chartPreviousClose: close[0],
            regularMarketChange: lastPrice - prevClose,
            regularMarketChangePercent: ((lastPrice - prevClose) / prevClose) * 100,
            regularMarketDayHigh: high[high.length - 1],
            regularMarketDayLow: low[low.length - 1],
            regularMarketOpen: open[open.length - 1],
            regularMarketVolume: volume[volume.length - 1],
            fiftyTwoWeekHigh: Math.max(...high),
            fiftyTwoWeekLow: Math.min(...low),
          },
          timestamp: timestamps,
          indicators: {
            quote: [{ open, high, low, close, volume }],
          },
        },
      ],
    },
  };
}

describe('Universal Stocks Client & API Contract Suite', () => {
  beforeEach(() => {
    clearStocksClientCaches();
  });

  it('strictly validates and normalizes ticker symbols (anti-SSRF & anti-injection)', () => {
    // Valid tickers
    assert.equal(normalizeAndValidateSymbol('nvda'), 'NVDA');
    assert.equal(normalizeAndValidateSymbol('  NVDA  '), 'NVDA');
    assert.equal(normalizeAndValidateSymbol('BRK.B'), 'BRK.B');
    assert.equal(normalizeAndValidateSymbol('rds-a'), 'RDS-A');
    assert.equal(normalizeAndValidateSymbol('9988.HK'), '9988.HK');
    assert.equal(normalizeAndValidateSymbol('A'), 'A');
    assert.equal(normalizeAndValidateSymbol('ABCDEFGHIJ'), 'ABCDEFGHIJ');

    // Invalid / injection / traversal / SSRF tickers
    const invalidInputs = [
      '',
      '   ',
      '../etc',
      '..',
      'A..B',
      'NVDA?foo=1',
      'NVDA/bar',
      'NVDA#hash',
      'NVDA@evil.com',
      '$NVDA',
      '.NVDA',
      '-NVDA',
      'ABCDEFGHIJK', // 11 chars (> 10 max)
      'NV DA',
      'http://169.254.169.254',
    ];
    for (const bad of invalidInputs) {
      assert.equal(normalizeAndValidateSymbol(bad), null, `Expected "${bad}" to be rejected`);
    }
  });

  it('maps all 7 chart timeframes to exact Yahoo range/interval and cache TTLs', () => {
    assert.deepEqual(VALID_CHART_TIMEFRAMES, ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y']);

    const expected: Record<ChartTimeframe, { range: string; interval: string; ttl: number }> = {
      '1D': { range: '1d', interval: '5m', ttl: 60_000 },
      '1W': { range: '5d', interval: '15m', ttl: 60_000 },
      '1M': { range: '1mo', interval: '1h', ttl: 300_000 },
      '3M': { range: '3mo', interval: '1d', ttl: 300_000 },
      '6M': { range: '6mo', interval: '1d', ttl: 300_000 },
      '1Y': { range: '1y', interval: '1d', ttl: 300_000 },
      '5Y': { range: '5y', interval: '1wk', ttl: 300_000 },
    };

    for (const tf of VALID_CHART_TIMEFRAMES) {
      assert.equal(isValidChartTimeframe(tf), true);
      const cfg = getYahooChartParamsForTimeframe(tf);
      assert.equal(cfg.range, expected[tf].range);
      assert.equal(cfg.interval, expected[tf].interval);
      assert.equal(cfg.cacheTtlMs, expected[tf].ttl);
    }
    assert.equal(TIMEFRAME_YAHOO_PARAMS['1M'].fallbackInterval, '1d');
    assert.equal(isValidChartTimeframe('2Y'), false);
    assert.equal(isValidChartTimeframe('ALL'), false);
  });

  it('ranks local 64-ticker search results accurately and prioritizes curated tickers over external matches', async () => {
    const exactNvda = searchLocalTechUniverse('nvda');
    assert.ok(exactNvda.length >= 1);
    assert.equal(exactNvda[0].symbol, 'NVDA');
    assert.equal(exactNvda[0].isCurated, true);

    const extendedCurated = searchLocalTechUniverse('rklb');
    assert.equal(extendedCurated[0].symbol, 'RKLB');
    assert.equal(extendedCurated[0].isCurated, true);

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          quotes: [
            {
              symbol: 'NVDA',
              longname: 'NVIDIA Corporation',
              exchDisp: 'NASDAQ',
              quoteType: 'EQUITY',
              sector: 'Technology',
            },
            {
              symbol: 'NVDS',
              shortname: 'Tradr 1.5X Short NVDA Daily ETF',
              exchDisp: 'NASDAQ',
              quoteType: 'ETF',
            },
            {
              symbol: 'NVDA=X',
              shortname: 'Invalid FX Symbol',
              quoteType: 'CURRENCY',
            },
            {
              symbol: 'NVDL',
              shortname: 'GraniteShares 2x Long NVDA Daily ETF',
              exchDisp: 'NASDAQ',
              quoteType: 'ETF',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const combined = await searchStocks('nvda', { fetchImpl: mockFetch });
    assert.equal(combined[0].symbol, 'NVDA');
    assert.equal(combined[0].isCurated, true);
    assert.equal(combined[0].exchange, 'NASDAQ');

    // Deduplicated NVDA, filtered out CURRENCY, preserved ETFs
    const symbols = combined.map((r) => r.symbol);
    assert.equal(symbols.filter((s) => s === 'NVDA').length, 1);
    assert.ok(symbols.includes('NVDS'));
    assert.ok(symbols.includes('NVDL'));
    assert.ok(!symbols.includes('NVDA=X'));
  });

  it('handles 1M hourly-to-daily chart fallback, curated fallback, and unknown ticker 404 (null)', async () => {
    const requestedUrls: string[] = [];
    const mockFetch1M: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('interval=1h')) {
        return new Response(
          JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 185 }, timestamp: [], indicators: { quote: [{}] } }] } }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify(buildMockYahooChartJson('NVDA', 22, 180)), { status: 200 });
    };

    const chart1M = await getStockChart('NVDA', '1M', { fetchImpl: mockFetch1M });
    assert.ok(chart1M);
    assert.equal(chart1M.symbol, 'NVDA');
    assert.equal(chart1M.timeframe, '1M');
    assert.equal(chart1M.candles.length, 22);
    assert.ok(requestedUrls.some((u) => u.includes('range=1mo&interval=1h')));
    assert.ok(requestedUrls.some((u) => u.includes('range=1mo&interval=1d')));

    // Unknown ticker returns null when Yahoo returns 404
    const failingFetch: typeof fetch = async () => new Response('Not Found', { status: 404 });
    const unknownChart = await getStockChart('ZZZZZ', '1Y', { fetchImpl: failingFetch });
    assert.equal(unknownChart, null);

    // Curated ticker degrades gracefully to fallback candles when Yahoo fails
    const fallbackChart = await getStockChart('NVDA', '1Y', { fetchImpl: failingFetch });
    assert.ok(fallbackChart);
    assert.equal(fallbackChart.symbol, 'NVDA');
    assert.ok(fallbackChart.candles.length >= 8);
    assert.ok(fallbackChart.currentPrice > 0);
  });

  it('coalesces concurrent getStockChart requests via SingleFlight and serves warm cache', async () => {
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;

    globalThis.fetch = (async () => {
      fetchCalls++;
      await new Promise((r) => setTimeout(r, 25));
      return new Response(JSON.stringify(buildMockYahooChartJson('AAPL', 30, 210)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const [c1, c2, c3] = await Promise.all([
        getStockChart('AAPL', '3M'),
        getStockChart('AAPL', '3M'),
        getStockChart('AAPL', '3M'),
      ]);

      assert.ok(c1 && c2 && c3);
      assert.equal(fetchCalls, 1, 'Concurrent callers must coalesce into 1 upstream fetch');
      assert.equal(c1.candles.length, 30);

      // Subsequent call hits bounded TTL cache without another upstream fetch
      const c4 = await getStockChart('AAPL', '3M');
      assert.ok(c4);
      assert.equal(fetchCalls, 1, 'Warm cache hit must avoid redundant upstream fetch');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('analyzes arbitrary non-curated stocks end-to-end via getStockDetail with news fusion & XGBoost v3', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/v8/finance/chart/JPM')) {
        return new Response(JSON.stringify(buildMockYahooChartJson('JPM', 80, 220)), { status: 200 });
      }
      if (url.includes('/v8/finance/chart/%5EVIX') || url.includes('/v8/finance/chart/^VIX')) {
        return new Response(JSON.stringify(buildMockYahooChartJson('^VIX', 40, 17)), { status: 200 });
      }
      if (url.includes('/v8/finance/chart/QQQ') || url.includes('/v8/finance/chart/SMH')) {
        return new Response(JSON.stringify(buildMockYahooChartJson('QQQ', 40, 500)), { status: 200 });
      }
      if (url.includes('/v1/finance/search')) {
        return new Response(
          JSON.stringify({
            quotes: [
              {
                symbol: 'JPM',
                longname: 'JPMorgan Chase & Co.',
                exchDisp: 'NYSE',
                quoteType: 'EQUITY',
                sector: 'Financial Services',
              },
            ],
            news: [
              {
                uuid: 'jpm-1',
                title: 'JPMorgan Chase beats estimates and raises guidance on strong investment banking',
                publisher: 'Reuters',
                link: 'https://www.reuters.com/markets/jpm-beats',
                providerPublishTime: Math.floor(Date.now() / 1000) - 3600,
                relatedTickers: ['JPM'],
              },
            ],
          }),
          { status: 200 }
        );
      }
      // Google News RSS
      return new Response('<rss><channel></channel></rss>', { status: 200 });
    };

    const detail = await getStockDetail('JPM', '1Y', true, { fetchImpl: mockFetch });
    assert.ok(detail);
    assert.equal(detail.isCurated, false);
    assert.equal(detail.stock.symbol, 'JPM');
    assert.equal(detail.stock.companyName, 'JPMorgan Chase & Co.');
    assert.equal(detail.exchange, 'NYSE');
    assert.equal(detail.candles.length, 80);
    assert.equal(detail.forecastCone.length, 7);
    assert.ok(detail.stock.prediction.decisionTree?.steps.length === 5);
    assert.ok(detail.stock.prediction.thesis.includes('JPM'));
    assert.ok(detail.stock.correlatedArticles.length >= 1);
    assert.equal(detail.stock.correlatedArticles[0].sentimentLabel, 'BULLISH');

    // Nonexistent unknown ticker returns null
    const failingFetch: typeof fetch = async () => new Response('Not Found', { status: 404 });
    const missing = await getStockDetail('NOPE999', '1Y', true, { fetchImpl: failingFetch });
    assert.equal(missing, null);
  });

  it('respects bounded concurrency limit in mapWithConcurrency', async () => {
    let active = 0;
    let peak = 0;
    const items = Array.from({ length: 16 }, (_, i) => i);

    const out = await mapWithConcurrency(items, 4, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return n * 2;
    });

    assert.ok(peak <= 4, `Expected peak concurrency <= 4, got ${peak}`);
    assert.deepEqual(out, items.map((n) => n * 2));
  });

  it('parses /v8/finance/spark payloads in both flat map and wrapped spark.result formats', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const timestamps = Array.from({ length: 12 }, (_, i) => nowSec - (11 - i) * 86400);
    const closes = [100, 102, 101, 104, 106, 105, 108, 109, 107, 110, 112, 115];

    // Live Yahoo flat dictionary format
    const flatPayload = {
      INTC: {
        symbol: 'INTC',
        timestamp: timestamps,
        close: closes,
        fulldayPrice: 115,
        fulldayChange: 3,
        fulldayChangePercent: 2.68,
        chartPreviousClose: 99,
      },
    };
    const flatParsed = parseYahooSparkPayload(flatPayload);
    const intc = flatParsed.get('INTC');
    assert.ok(intc);
    assert.equal(intc.price, 115);
    assert.equal(intc.changeAmount, 3);
    assert.equal(intc.changePercent, 2.68);
    assert.equal(intc.bars.length, 12);
    assert.ok(intc.bars.every((b) => b.h >= b.c && b.l <= b.c && b.l > 0));
    assert.equal(intc.high52w, 115);
    assert.equal(intc.low52w, 100);

    // Wrapped spark.result[] format
    const wrappedPayload = {
      spark: {
        result: [
          {
            symbol: 'MU',
            response: [
              {
                meta: {
                  symbol: 'MU',
                  currency: 'USD',
                  regularMarketPrice: 115,
                  regularMarketChange: 3,
                  regularMarketChangePercent: 2.68,
                  fiftyTwoWeekHigh: 130,
                  fiftyTwoWeekLow: 85,
                },
                timestamp: timestamps,
                indicators: { quote: [{ close: closes }] },
              },
            ],
          },
        ],
      },
    };
    const wrappedParsed = parseYahooSparkPayload(wrappedPayload);
    const mu = wrappedParsed.get('MU');
    assert.ok(mu);
    assert.equal(mu.price, 115);
    assert.equal(mu.bars.length, 12);
    assert.equal(mu.high52w, 130);
    assert.equal(mu.low52w, 85);
  });

  it('keeps cold getMarketOverview(true) strictly <= 35 outbound fetch() calls (Cloudflare Free safe)', async () => {
    assert.equal(TOP_20_FULL_OHLCV_SYMBOLS.size, 20);
    assert.equal(FLAGSHIP_LIVE_NEWS_SYMBOLS.size, 5);

    let fetchCount = 0;
    let sparkCalls = 0;
    let chartCalls = 0;
    let newsCalls = 0;

    const nowSec = Math.floor(Date.now() / 1000);
    const sparkTimestamps = Array.from({ length: 65 }, (_, i) => nowSec - (64 - i) * 86400);

    const mockFetch: typeof fetch = async (input) => {
      fetchCount++;
      const url = String(input);

      if (url.includes('/v8/finance/spark')) {
        sparkCalls++;
        const parsedUrl = new URL(url);
        const symbolsParam = parsedUrl.searchParams.get('symbols') || '';
        const syms = symbolsParam
          .split(',')
          .map((s) => decodeURIComponent(s).trim())
          .filter(Boolean);

        const body: Record<string, unknown> = {};
        for (const sym of syms) {
          const base = sym === '^VIX' ? 18 : 140;
          const closes = sparkTimestamps.map((_, idx) =>
            Math.round((base + Math.sin(idx * 0.25) * 4 + idx * 0.1) * 100) / 100
          );
          const last = closes[closes.length - 1];
          const prev = closes[closes.length - 2];
          body[sym] = {
            symbol: sym,
            timestamp: sparkTimestamps,
            close: closes,
            fulldayPrice: last,
            fulldayChange: Math.round((last - prev) * 100) / 100,
            fulldayChangePercent: Math.round(((last - prev) / prev) * 10000) / 100,
            chartPreviousClose: closes[0],
          };
        }
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/v8/finance/chart/')) {
        chartCalls++;
        const symMatch = url.match(/\/v8\/finance\/chart\/([^?]+)/);
        const sym = symMatch ? decodeURIComponent(symMatch[1]) : 'NVDA';
        return new Response(JSON.stringify(buildMockYahooChartJson(sym, 70, 160)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/v1/finance/search')) {
        newsCalls++;
        return new Response(JSON.stringify({ news: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('Unexpected URL', { status: 404 });
    };

    const overview = await getMarketOverview(true, { fetchImpl: mockFetch });
    assert.equal(overview.stocks.length, 64);
    assert.ok(overview.macroRegime && overview.macroRegime.vixLevel > 0);
    assert.equal(chartCalls, 20, `Expected 20 full OHLCV /chart calls, got ${chartCalls}`);
    assert.equal(sparkCalls, 4, `Expected 4 batched /spark calls (1 macro + 3 ticker batches), got ${sparkCalls}`);
    assert.equal(newsCalls, 5, `Expected 5 flagship news calls, got ${newsCalls}`);
    assert.ok(
      fetchCount <= 35,
      `Cold getMarketOverview(true) must stay <= 35 fetch() calls for Cloudflare safety, got ${fetchCount}`
    );
  });

  it('wires xgb-quant-v4.0 live macro leadership, cross-sectional peer ranks, and regime-aware news fusion', async () => {
    // 1. Cross-sectional live peer ranking & quantile reference lookup
    const peers = [
      { symbol: 'LAGGARD', mom5: -6.0, mom21: -12.0, mom63: -20.0, vol20: 55, rvol20: 0.7 },
      { symbol: 'MEDIAN', mom5: 1.0, mom21: 3.0, mom63: 8.0, vol20: 32, rvol20: 1.1 },
      { symbol: 'LEADER', mom5: 9.5, mom21: 22.0, mom63: 45.0, vol20: 24, rvol20: 2.3 },
    ];
    const { ranksBySymbol, peerRef } = computeLiveCrossSectionalRanks(peers);
    assert.ok((ranksBySymbol.get('LEADER')!.csMom21Rank ?? 0) > 0.75);
    assert.ok((ranksBySymbol.get('LAGGARD')!.csMom21Rank ?? 1) < 0.25);

    const dynamicStrong = rankAgainstPeerDistribution(
      { mom5: 12.0, mom21: 30.0, mom63: 55.0, vol20: 20, rvol20: 2.8 },
      peerRef
    );
    const dynamicWeak = rankAgainstPeerDistribution(
      { mom5: -10.0, mom21: -20.0, mom63: -30.0, vol20: 70, rvol20: 0.4 },
      peerRef
    );
    assert.ok((dynamicStrong.csMom21Rank ?? 0) > (dynamicWeak.csMom21Rank ?? 1));

    // 2. Regime-aware news fusion (sell-the-news damping 0.55x vs breakout confirmation 1.15x)
    const nowIso = new Date().toISOString();
    const bullFusion = computeStockNewsFusionSignal([
      {
        id: 'hard-1',
        title: 'NVIDIA beats estimates and raises guidance on record Blackwell AI chip demand',
        snippet: 'Q4 revenue beat consensus with strong hyperscaler orders.',
        sourceName: 'Reuters',
        publishedAt: nowIso,
        authorityWeight: 1.25,
        matchType: 'DIRECT',
      },
      {
        id: 'hard-2',
        title: 'NVIDIA tops expectations as data center revenue surges',
        snippet: 'Management raised full-year outlook.',
        sourceName: 'Bloomberg',
        publishedAt: nowIso,
        authorityWeight: 1.25,
        matchType: 'DIRECT',
      },
    ]);
    assert.ok(bullFusion.calibratedLogOddsDelta > 0);

    const damped = applyRegimeAwareNewsFusion(bullFusion, {
      zRet5: 2.6,
      bbPctB: 1.05,
      volCompression: 1.1,
      rsi14: 79,
    });
    assert.equal(damped.regimeDelta.regimeEffect, 'SELL_THE_NEWS_DAMPED');
    assert.equal(damped.regimeDelta.multiplier, 0.55);
    assert.ok(damped.newsFusion.calibratedLogOddsDelta < bullFusion.calibratedLogOddsDelta);

    const breakout = applyRegimeAwareNewsFusion(bullFusion, {
      zRet5: 0.4,
      bbPctB: 0.58,
      volCompression: 0.62,
      rsi14: 54,
    });
    assert.equal(breakout.regimeDelta.regimeEffect, 'BREAKOUT_CONFIRMATION');
    assert.equal(breakout.regimeDelta.multiplier, 1.15);
    assert.ok(breakout.newsFusion.calibratedLogOddsDelta > bullFusion.calibratedLogOddsDelta);

    // 3. End-to-end getMarketOverview -> caches live peer distribution -> getStockDetail uses v4 + live peers + macro
    const nowSec = Math.floor(Date.now() / 1000);
    const sparkTimestamps = Array.from({ length: 85 }, (_, i) => nowSec - (84 - i) * 86400);

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/v8/finance/spark')) {
        const parsedUrl = new URL(url);
        const syms = (parsedUrl.searchParams.get('symbols') || '')
          .split(',')
          .map((s) => decodeURIComponent(s).trim())
          .filter(Boolean);
        const body: Record<string, unknown> = {};
        for (const sym of syms) {
          const slope = sym === 'SMH' ? 0.45 : sym === 'QQQ' ? 0.25 : sym === '^VIX' ? -0.02 : 0.15;
          const base = sym === '^VIX' ? 18 : 200;
          const closes = sparkTimestamps.map((_, idx) =>
            Math.round((base + idx * slope + Math.sin(idx * 0.2) * 2) * 100) / 100
          );
          const last = closes[closes.length - 1];
          const prev = closes[closes.length - 2];
          body[sym] = {
            symbol: sym,
            timestamp: sparkTimestamps,
            close: closes,
            fulldayPrice: last,
            fulldayChange: Math.round((last - prev) * 100) / 100,
            fulldayChangePercent: Math.round(((last - prev) / prev) * 10000) / 100,
            chartPreviousClose: closes[0],
          };
        }
        return new Response(JSON.stringify(body), { status: 200 });
      }
      if (url.includes('/v8/finance/chart/')) {
        const symMatch = url.match(/\/v8\/finance\/chart\/([^?]+)/);
        const sym = symMatch ? decodeURIComponent(symMatch[1]) : 'NVDA';
        return new Response(JSON.stringify(buildMockYahooChartJson(sym, 90, 150)), { status: 200 });
      }
      if (url.includes('/v1/finance/search')) {
        return new Response(
          JSON.stringify({
            quotes: [
              {
                symbol: 'ACME',
                longname: 'Acme Robotics Corp.',
                exchDisp: 'NYSE',
                quoteType: 'EQUITY',
                sector: 'Technology',
              },
            ],
            news: [
              {
                uuid: 'acme-1',
                title: 'Acme Robotics beats estimates and raises guidance on strong AI demand',
                publisher: 'Reuters',
                link: 'https://www.reuters.com/tech/acme-beats',
                providerPublishTime: Math.floor(Date.now() / 1000) - 1800,
                relatedTickers: ['ACME'],
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('<rss><channel></channel></rss>', { status: 200 });
    };

    const overview = await getMarketOverview(true, { fetchImpl: mockFetch });
    assert.equal(overview.modelValidation?.modelVersion, 'xgb-quant-v4.0');
    const nvda = overview.stocks.find((s) => s.symbol === 'NVDA')!;
    assert.ok(typeof nvda.prediction.upProbability5dPct === 'number');
    assert.ok(typeof nvda.prediction.upProbability21dPct === 'number');
    assert.ok(nvda.prediction.convictionTier === 'HIGH' || nvda.prediction.convictionTier === 'MODERATE' || nvda.prediction.convictionTier === 'LOW');
    assert.ok(typeof nvda.prediction.betaAdjAlpha21d === 'number');
    assert.ok(typeof nvda.prediction.ibs === 'number');

    const detail = await getStockDetail('ACME', '1Y', true, { fetchImpl: mockFetch });
    assert.ok(detail);
    assert.equal(detail.modelValidation?.modelVersion, 'xgb-quant-v4.0');
    assert.ok(typeof detail.stock.prediction.upProbability5dPct === 'number');
    assert.ok(typeof detail.stock.prediction.upProbability21dPct === 'number');
    assert.ok(typeof detail.stock.prediction.signalAgreementScore === 'number');
    assert.ok(typeof detail.stock.prediction.betaAdjAlpha21d === 'number');
    assert.ok(detail.stock.correlatedArticles.length >= 1);
  });
});
