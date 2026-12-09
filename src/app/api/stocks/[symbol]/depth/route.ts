import { NextRequest, NextResponse } from 'next/server';
import { getStockOrderFlowDepth } from '@/lib/order-flow-client';
import { normalizeAndValidateSymbol } from '@/lib/stocks-client';
import { checkEdgeRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/stocks/[symbol]/depth
 * Returns intraday order flow & volume depth ladder derived from real 5m/1h traded bars.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ symbol: string }> }
) {
  const ip = getClientIp(request);
  const rl = await checkEdgeRateLimit('stock_depth_api', ip, 60, 60_000);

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

  const isFreshRequested = request.nextUrl.searchParams.get('fresh') === '1';

  try {
    const depth = await getStockOrderFlowDepth(validSymbol, {
      forceFresh: isFreshRequested,
    });
    if (!depth) {
      return NextResponse.json(
        { error: 'Order flow depth unavailable for ticker', symbol: validSymbol },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(depth, {
      headers: {
        'X-Stocks-Schema': 'v3',
        'Cache-Control': isFreshRequested
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=15, s-maxage=30, stale-while-revalidate=60',
      },
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to retrieve stock order flow depth', {
      symbol: validSymbol,
      error,
    });
    return NextResponse.json(
      { error: 'Failed to retrieve order flow depth' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
