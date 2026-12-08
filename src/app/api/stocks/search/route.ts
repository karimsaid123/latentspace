import { NextRequest, NextResponse } from 'next/server';
import { searchStocks } from '@/lib/stocks-client';
import { checkEdgeRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/stocks/search?q=<query>
 * Combines instant 64-ticker curated tech matching with live Yahoo Finance equity/ETF search.
 */
export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = await checkEdgeRateLimit('stocks_search_api', ip, 90, 60_000);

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

  const rawQuery = request.nextUrl.searchParams.get('q') ?? '';
  const query = rawQuery.trim().slice(0, 64);

  try {
    const results = await searchStocks(query);
    return NextResponse.json(
      { query, results },
      {
        headers: {
          'X-Stocks-Schema': 'v3',
          'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=120',
        },
      }
    );
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to search stocks', { query, error });
    return NextResponse.json(
      { error: 'Failed to search stocks' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
