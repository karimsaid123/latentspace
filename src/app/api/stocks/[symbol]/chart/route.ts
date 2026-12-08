import { NextRequest, NextResponse } from 'next/server';
import {
  VALID_CHART_TIMEFRAMES,
  getStockChart,
  isValidChartTimeframe,
  normalizeAndValidateSymbol,
} from '@/lib/stocks-client';
import { checkEdgeRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/stocks/[symbol]/chart?timeframe=1D|1W|1M|3M|6M|1Y|5Y
 * Returns OHLCV candle series for interactive Trading212-style stock charts.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ symbol: string }> }
) {
  const ip = getClientIp(request);
  const rl = await checkEdgeRateLimit('stock_chart_api', ip, 120, 60_000);

  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const { symbol: rawSymbol } = await context.params;
  const validSymbol = normalizeAndValidateSymbol(rawSymbol);
  if (!validSymbol) {
    return NextResponse.json(
      { error: 'Invalid ticker symbol' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawTimeframe = (request.nextUrl.searchParams.get('timeframe') || '1Y')
    .trim()
    .toUpperCase();
  if (!isValidChartTimeframe(rawTimeframe)) {
    return NextResponse.json(
      {
        error: `Invalid timeframe. Must be one of: ${VALID_CHART_TIMEFRAMES.join(', ')}`,
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const isFreshRequested = request.nextUrl.searchParams.get('fresh') === '1';

  try {
    const chart = await getStockChart(validSymbol, rawTimeframe, {
      forceFresh: isFreshRequested,
    });
    if (!chart) {
      return NextResponse.json(
        { error: 'Chart data not found for ticker', symbol: validSymbol },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const cacheControl = isFreshRequested
      ? 'no-cache, no-store, must-revalidate'
      : rawTimeframe === '1D' || rawTimeframe === '1W'
        ? 'public, max-age=30, s-maxage=60, stale-while-revalidate=120'
        : 'public, max-age=60, s-maxage=300, stale-while-revalidate=300';

    return NextResponse.json(chart, {
      headers: {
        'X-Stocks-Schema': 'v3',
        'Cache-Control': cacheControl,
      },
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to retrieve stock chart', {
      symbol: validSymbol,
      timeframe: rawTimeframe,
      error,
    });
    return NextResponse.json(
      { error: 'Failed to retrieve stock chart' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
