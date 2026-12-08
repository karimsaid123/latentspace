import { NextRequest, NextResponse } from 'next/server';
import {
  VALID_CHART_TIMEFRAMES,
  getStockDetail,
  isValidChartTimeframe,
  normalizeAndValidateSymbol,
} from '@/lib/stocks-client';
import { checkEdgeRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/stocks/[symbol]?timeframe=1Y&fresh=0
 * Universal on-demand deep stock analyzer for any curated or arbitrary publicly traded ticker.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ symbol: string }> }
) {
  const ip = getClientIp(request);
  const rl = await checkEdgeRateLimit('stock_detail_api', ip, 60, 60_000);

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
    const detail = await getStockDetail(validSymbol, rawTimeframe, isFreshRequested);
    if (!detail) {
      return NextResponse.json(
        { error: 'Ticker not found', symbol: validSymbol },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(detail, {
      headers: {
        'X-Stocks-Schema': 'v3',
        'Cache-Control': isFreshRequested
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=30, s-maxage=90, stale-while-revalidate=180',
      },
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to retrieve stock detail', { symbol: validSymbol, error });
    return NextResponse.json(
      { error: 'Failed to retrieve stock detail' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
