import { podcastIndexHeaders } from './podcastindex';
import { resolveRoute, type Env } from './routes';

const CACHE_SECONDS = 86400; // edge cache TTL
const BROWSER_SECONDS = 300; // short, so rotating the access code takes effect quickly
const CLIENT_CACHE = `max-age=${BROWSER_SECONDS}`;

function allowedOrigin(req: Request, env: Env): string | null {
  const origin = req.headers.get('Origin');
  if (!origin) return null;
  const list = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
}

function corsHeaders(origin: string | null): Headers {
  const h = new Headers();
  if (origin) {
    h.set('Access-Control-Allow-Origin', origin);
    h.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    h.set('Access-Control-Allow-Headers', 'X-Access-Code, Content-Type');
    h.set('Access-Control-Max-Age', '86400');
  }
  h.append('Vary', 'Origin');
  return h;
}

function respond(body: BodyInit | null, status: number, origin: string | null, extra?: HeadersInit): Response {
  const h = corsHeaders(origin);
  if (extra) new Headers(extra).forEach((v, k) => h.set(k, v));
  return new Response(body, { status, headers: h });
}

/** Constant-time comparison of SHA-256 digests (length-independent). */
async function codeMatches(given: string | null, expected: string): Promise<boolean> {
  if (!given || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Some APIs (Last.fm) report errors with HTTP 200 and a top-level `error` key. */
function hasTopLevelError(body: ArrayBuffer, contentType: string): boolean {
  if (!contentType.includes('json')) return false;
  try {
    const j = JSON.parse(new TextDecoder().decode(body));
    return typeof j === 'object' && j !== null && !Array.isArray(j) && 'error' in j;
  } catch {
    return false;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = allowedOrigin(req, env);

    if (req.method === 'OPTIONS') return respond(null, 204, origin);
    if (req.method !== 'GET') return respond('Method not allowed', 405, origin);

    if (!(await codeMatches(req.headers.get('X-Access-Code'), env.ACCESS_CODE))) {
      return respond('Unauthorized', 401, origin);
    }

    const url = new URL(req.url);
    const route = resolveRoute(url, env);
    if (!route) return respond('Not found', 404, origin);

    // Cache key: upstream URL without secrets. Last.fm carries api_key in the query, so strip it.
    const keyUrl = new URL(route.target);
    keyUrl.searchParams.delete('api_key');
    const cacheKey = new Request(keyUrl.toString(), { method: 'GET' });
    const cache = (caches as unknown as { default: Cache }).default;

    const hit = await cache.match(cacheKey);
    if (hit) return respond(hit.body, hit.status, origin, {
      'Content-Type': hit.headers.get('Content-Type') ?? 'application/json',
      'Cache-Control': CLIENT_CACHE,
    });

    const headers = { ...route.headers };
    if (url.pathname.startsWith('/api/podcasts/')) {
      Object.assign(
        headers,
        await podcastIndexHeaders(env.PODCASTINDEX_KEY, env.PODCASTINDEX_SECRET, Math.floor(Date.now() / 1000)),
      );
    }

    let upstream: Response;
    try {
      upstream = await fetch(route.target, { headers });
    } catch {
      return respond('Bad gateway', 502, origin);
    }

    const contentType = upstream.headers.get('Content-Type') ?? 'application/json';
    const body = await upstream.arrayBuffer();

    if (upstream.status === 200 && !hasTopLevelError(body, contentType)) {
      await cache.put(
        cacheKey,
        new Response(body, {
          status: 200,
          headers: { 'Content-Type': contentType, 'Cache-Control': `max-age=${CACHE_SECONDS}` },
        }),
      );
    }
    return respond(body, upstream.status, origin, {
      'Content-Type': contentType,
      ...(upstream.status === 200 ? { 'Cache-Control': CLIENT_CACHE } : {}),
    });
  },
} satisfies ExportedHandler<Env>;
