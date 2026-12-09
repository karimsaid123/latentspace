import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearOrderFlowDepthCache,
  computeIntradayOrderFlowDepth,
  getStockOrderFlowDepth,
  type IntradayOHLCVBar,
} from '../src/lib/order-flow-client';

describe('Order Flow & Volume Depth Engine', () => {
  beforeEach(() => {
    clearOrderFlowDepthCache();
  });

  it('buckets intraday volume into descending bids and ascending asks with monotonic cumulative curves', () => {
    const bars: IntradayOHLCVBar[] = [];
    const midPrice = 150.0;
    for (let i = 0; i < 40; i++) {
      const price = 144 + i * 0.3;
      bars.push({
        o: price - 0.15,
        h: price + 0.4,
        l: price - 0.4,
        c: price + 0.1,
        v: 100_000 + i * 5_000,
      });
    }

    const depth = computeIntradayOrderFlowDepth('NVDA', bars, midPrice);

    assert.equal(depth.symbol, 'NVDA');
    assert.equal(depth.midPrice, midPrice);
    assert.equal(depth.candlesAnalyzed, 40);
    assert.ok(depth.bids.length >= 1 && depth.bids.length <= 12);
    assert.ok(depth.asks.length >= 1 && depth.asks.length <= 12);

    // Bids strictly descending and <= midPrice, monotonic cumulativeSize
    for (let i = 0; i < depth.bids.length; i++) {
      const lvl = depth.bids[i];
      assert.equal(lvl.rank, i + 1);
      assert.ok(lvl.price <= midPrice);
      assert.ok(lvl.depthPct >= 0 && lvl.depthPct <= 100);
      assert.ok(lvl.cumPct >= 0 && lvl.cumPct <= 100);
      if (i > 0) {
        assert.ok(lvl.price < depth.bids[i - 1].price, 'Bids must be strictly descending');
        assert.ok(
          lvl.cumulativeSize > depth.bids[i - 1].cumulativeSize,
          'Bid cumulativeSize must be strictly increasing'
        );
      }
    }

    // Asks strictly ascending and > midPrice, monotonic cumulativeSize
    for (let i = 0; i < depth.asks.length; i++) {
      const lvl = depth.asks[i];
      assert.equal(lvl.rank, i + 1);
      assert.ok(lvl.price > midPrice);
      if (i > 0) {
        assert.ok(lvl.price > depth.asks[i - 1].price, 'Asks must be strictly ascending');
        assert.ok(
          lvl.cumulativeSize > depth.asks[i - 1].cumulativeSize,
          'Ask cumulativeSize must be strictly increasing'
        );
      }
    }

    assert.ok(depth.bidPrice !== undefined && depth.askPrice !== undefined);
    assert.ok(depth.askPrice > depth.bidPrice);
    assert.ok(depth.spread !== undefined && depth.spread > 0);
  });

  it('computes directional CLV buy/sell pressure summing to 100%', () => {
    const bullishBars: IntradayOHLCVBar[] = [
      { o: 100, h: 105, l: 100, c: 104.8, v: 500_000 },
      { o: 104.8, h: 108, l: 104, c: 107.9, v: 700_000 },
    ];
    const bull = computeIntradayOrderFlowDepth('AAPL', bullishBars, 107.9);
    assert.ok(bull.buyPressurePct > 70, `Expected bullish pressure > 70%, got ${bull.buyPressurePct}`);
    assert.equal(
      Math.round((bull.buyPressurePct + bull.sellPressurePct) * 10) / 10,
      100
    );

    const bearishBars: IntradayOHLCVBar[] = [
      { o: 108, h: 108, l: 102, c: 102.2, v: 600_000 },
      { o: 102.2, h: 103, l: 98, c: 98.1, v: 800_000 },
    ];
    const bear = computeIntradayOrderFlowDepth('AAPL', bearishBars, 98.1);
    assert.ok(bear.sellPressurePct > 70, `Expected bearish pressure > 70%, got ${bear.sellPressurePct}`);
    assert.equal(
      Math.round((bear.buyPressurePct + bear.sellPressurePct) * 10) / 10,
      100
    );
  });

  it('handles flat / zero-volume bars gracefully without NaN or empty crashes', () => {
    const zeroVolBars: IntradayOHLCVBar[] = [
      { o: 50, h: 50, l: 50, c: 50, v: 0 },
      { o: 50, h: 50, l: 50, c: 50, v: 0 },
    ];
    const depth = computeIntradayOrderFlowDepth('FLAT', zeroVolBars, 50);

    assert.equal(depth.totalBuyVolume, 0);
    assert.equal(depth.totalSellVolume, 0);
    assert.equal(depth.buyPressurePct, 50);
    assert.equal(depth.sellPressurePct, 50);
    assert.deepEqual(depth.bids, []);
    assert.deepEqual(depth.asks, []);
    assert.equal(depth.minPrice, 50);
    assert.equal(depth.maxPrice, 50);
  });

  it('rejects invalid symbols and falls back from 5m to 1h Yahoo intraday bars cleanly', async () => {
    assert.equal(await getStockOrderFlowDepth('../etc'), null);
    assert.equal(await getStockOrderFlowDepth('NVDA?bad=1'), null);
    assert.equal(await getStockOrderFlowDepth(''), null);

    const calledUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('interval=5m')) {
        return new Response(
          JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: 200 }, timestamp: [], indicators: { quote: [{}] } }] } }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: { regularMarketPrice: 200.5, previousClose: 199.0, currency: 'USD' },
                timestamp: [1733700000, 1733703600, 1733707200],
                indicators: {
                  quote: [
                    {
                      open: [199.0, 200.0, 201.0],
                      high: [200.5, 201.5, 202.0],
                      low: [198.5, 199.5, 200.0],
                      close: [200.0, 201.0, 200.5],
                      volume: [250_000, 300_000, 280_000],
                    },
                  ],
                },
              },
            ],
          },
        }),
        { status: 200 }
      );
    };

    const res = await getStockOrderFlowDepth('MSFT', { fetchImpl: mockFetch });
    assert.ok(res);
    assert.equal(res.symbol, 'MSFT');
    assert.equal(res.dataLabel, 'Intraday Depth · 1h');
    assert.equal(res.candlesAnalyzed, 3);
    assert.ok(calledUrls.some((u) => u.includes('range=5d&interval=5m')));
    assert.ok(calledUrls.some((u) => u.includes('range=1mo&interval=1h')));
  });
});
