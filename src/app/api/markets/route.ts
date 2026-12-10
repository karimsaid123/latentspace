import { NextResponse, NextRequest } from 'next/server';
import { getMarketOverview } from '@/lib/stocks-client';
import { checkEdgeRateLimit, getClientIp } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const EDGE_MARKETS_LIVE_KEY = 'https://internal.latentspace/api-cache/markets-v3-live';
const EDGE_MARKETS_STALE_KEY = 'https://internal.latentspace/api-cache/markets-v3-stale';

function getEdgeCache(): Cache | null {
  if (typeof caches !== 'undefined' && 'default' in caches) {
    return (caches as unknown as { default: Cache }).default;
  }
  return null;
}

/**
 * GET /api/markets
 * Returns real-time 64-ticker tech stock telemetry, news catalyst fusion,
 * macro regime snapshot, and calibrated XGBoost v4 predictions.
 * Backed by Cloudflare `caches.default` across sibling Worker isolates + stale-on-error fallback.
 */
export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = await checkEdgeRateLimit('markets_api', ip, 60, 60_000);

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

  const isFreshRequested = request.nextUrl.searchParams.get('fresh') === '1';
  const edgeCache = getEdgeCache();

  // Fast-path: serve shared Cloudflare edge snapshot across sibling isolates (<1ms CPU, 0 upstream calls)
  if (!isFreshRequested && edgeCache) {
    try {
      const hit = await edgeCache.match(new Request(EDGE_MARKETS_LIVE_KEY));
      if (hit) {
        const body = await hit.text();
        return new NextResponse(body, {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Markets-Schema': 'v3',
            'X-Edge-Cache': 'HIT',
            'Cache-Control': 'public, max-age=30, s-maxage=120, stale-while-revalidate=180',
          },
        });
      }
    } catch {
      // Ignore edge cache read failures and compute fresh
    }
  }

  try {
    const data = await getMarketOverview(isFreshRequested);
    const serialized = JSON.stringify(data);

    if (edgeCache) {
      const liveResp = new Response(serialized, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=90',
        },
      });
      const staleResp = new Response(serialized, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=1800',
        },
      });
      await Promise.allSettled([
        edgeCache.put(new Request(EDGE_MARKETS_LIVE_KEY), liveResp),
        edgeCache.put(new Request(EDGE_MARKETS_STALE_KEY), staleResp),
      ]);
    }

    return new NextResponse(serialized, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'X-Markets-Schema': 'v3',
        'X-Edge-Cache': 'MISS',
        'Cache-Control': isFreshRequested
          ? 'no-cache, no-store, must-revalidate'
          : 'public, max-age=30, s-maxage=120, stale-while-revalidate=180',
      },
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : 'Unknown error';
    logger.error('Failed to retrieve market telemetry', { error });

    // Serve stale shared edge snapshot if available rather than returning HTTP 500
    if (edgeCache) {
      try {
        const staleHit = await edgeCache.match(new Request(EDGE_MARKETS_STALE_KEY));
        if (staleHit) {
          const body = await staleHit.text();
          return new NextResponse(body, {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-Markets-Schema': 'v3',
              'X-Edge-Cache': 'STALE',
              'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=60',
            },
          });
        }
      } catch {
        // Fall through to 500
      }
    }

    return NextResponse.json(
      { error: 'Failed to retrieve market telemetry' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
