import { SELF, fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { podcastIndexHeaders } from '../src/podcastindex';

const ORIGIN = 'http://localhost:5173';
const auth = { 'X-Access-Code': 'good-code', Origin: ORIGIN };
const BASE = 'https://proxy.test';

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('access and CORS', () => {
  it('OPTIONS from allowed origin returns 204 with CORS allowing X-Access-Code', async () => {
    const res = await SELF.fetch(`${BASE}/api/tmdb/search/tv`, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET' },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Access-Code');
  });

  it('missing or wrong X-Access-Code returns 401', async () => {
    const none = await SELF.fetch(`${BASE}/api/tmdb/search/tv`, { headers: { Origin: ORIGIN } });
    expect(none.status).toBe(401);
    const wrong = await SELF.fetch(`${BASE}/api/tmdb/search/tv`, {
      headers: { Origin: ORIGIN, 'X-Access-Code': 'nope' },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('disallowed origin gets no Access-Control-Allow-Origin', async () => {
    const res = await SELF.fetch(`${BASE}/api/tmdb/search/tv`, {
      headers: { 'X-Access-Code': 'good-code', Origin: 'https://evil.example' },
    });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const pre = await SELF.fetch(`${BASE}/api/tmdb/search/tv`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('routing', () => {
  it('unknown route returns 404', async () => {
    for (const p of [
      '/api/tmdb/account/1',
      '/api/lastfm?method=user.getInfo',
      '/api/deezer/user/1',
      '/api/nothing',
      '/api/tmdb/search/../account/1',
    ]) {
      const res = await SELF.fetch(`${BASE}${p}`, { headers: auth });
      expect(res.status, p).toBe(404);
    }
  });

  it('tmdb route forwards with Bearer token and never echoes token in response', async () => {
    let seenAuth: string | null = null;
    fetchMock
      .get('https://api.themoviedb.org')
      .intercept({ path: '/3/search/tv?query=dark', method: 'GET' })
      .reply(200, (opts) => {
        seenAuth = (opts.headers as Record<string, string>).authorization ?? (opts.headers as Record<string, string>).Authorization;
        return { results: [] };
      });
    const res = await SELF.fetch(`${BASE}/api/tmdb/search/tv?query=dark`, { headers: auth });
    expect(res.status).toBe(200);
    expect(seenAuth).toBe('Bearer fake-tmdb-token');
    const body = await res.text();
    expect(body).not.toContain('fake-tmdb-token');
    for (const [, v] of res.headers) expect(v).not.toContain('fake-tmdb-token');
  });

  it('lastfm route appends api_key and format=json', async () => {
    fetchMock
      .get('https://ws.audioscrobbler.com')
      .intercept({
        path: (p) => {
          const u = new URL(p, 'https://x');
          return (
            u.pathname === '/2.0/' &&
            u.searchParams.get('api_key') === 'fake-lastfm-key' &&
            u.searchParams.get('format') === 'json' &&
            u.searchParams.get('method') === 'artist.search' &&
            u.searchParams.get('artist') === 'radiohead'
          );
        },
        method: 'GET',
      })
      .reply(200, { results: {} });
    const res = await SELF.fetch(`${BASE}/api/lastfm?method=artist.search&artist=radiohead`, { headers: auth });
    expect(res.status).toBe(200);
  });
});

describe('hardening', () => {
  it('duplicate lastfm method param is rejected', async () => {
    const res = await SELF.fetch(`${BASE}/api/lastfm?method=artist.search&method=user.getInfo`, { headers: auth });
    expect(res.status).toBe(404);
  });

  it('percent-encoded traversal is rejected', async () => {
    for (const p of [
      '/api/tmdb/search/..%2f..%2faccount/x',
      '/api/tmdb/search/%2e%2e/account',
      '/api/tmdb/search/..%5caccount',
      '/api/deezer/artist/..%2fuser/1',
    ]) {
      const res = await SELF.fetch(`${BASE}${p}`, { headers: auth });
      expect(res.status, p).toBe(404);
    }
  });

  it('lastfm 200 error body is not cached', async () => {
    const q = '/api/lastfm?method=artist.getInfo&artist=err-case';
    const mock = () =>
      fetchMock
        .get('https://ws.audioscrobbler.com')
        .intercept({ path: (p) => p.includes('err-case'), method: 'GET' });
    mock().reply(200, { error: 6, message: 'not found' });
    const a = await SELF.fetch(`${BASE}${q}`, { headers: auth });
    expect(a.status).toBe(200);
    await a.text();
    mock().reply(200, { artist: {} });
    const b = await SELF.fetch(`${BASE}${q}`, { headers: auth });
    expect(await b.json()).toEqual({ artist: {} });
  });

  it('hits and misses send the same short Cache-Control', async () => {
    fetchMock
      .get('https://api.deezer.com')
      .intercept({ path: '/artist/cc', method: 'GET' })
      .reply(200, { ok: 1 });
    const a = await SELF.fetch(`${BASE}/api/deezer/artist/cc`, { headers: auth });
    await a.text();
    const b = await SELF.fetch(`${BASE}/api/deezer/artist/cc`, { headers: auth });
    expect(a.headers.get('Cache-Control')).toBe('max-age=300');
    expect(b.headers.get('Cache-Control')).toBe('max-age=300');
  });
});

describe('podcastindex', () => {
  it('podcastindex headers: Authorization == sha1(key+secret+date)', async () => {
    const h = await podcastIndexHeaders('k', 's', 1700000000);
    const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode('ks1700000000'));
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(h.Authorization).toBe(hex);
    expect(h['X-Auth-Date']).toBe('1700000000');
    expect(h['X-Auth-Key']).toBe('k');
    expect(h['User-Agent']).toBeTruthy();
  });
});

describe('cache', () => {
  it('second identical request is served from cache', async () => {
    fetchMock
      .get('https://api.deezer.com')
      .intercept({ path: '/search/artist?q=cache-me', method: 'GET' })
      .reply(200, { data: [1] })
      .times(1);
    const a = await SELF.fetch(`${BASE}/api/deezer/search/artist?q=cache-me`, { headers: auth });
    expect(a.status).toBe(200);
    await a.text();
    const b = await SELF.fetch(`${BASE}/api/deezer/search/artist?q=cache-me`, { headers: auth });
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ data: [1] });
  });

  it('upstream 5xx is passed through with status, not cached', async () => {
    fetchMock
      .get('https://api.deezer.com')
      .intercept({ path: '/artist/500', method: 'GET' })
      .reply(503, 'down');
    const a = await SELF.fetch(`${BASE}/api/deezer/artist/500`, { headers: auth });
    expect(a.status).toBe(503);
    await a.text();
    fetchMock
      .get('https://api.deezer.com')
      .intercept({ path: '/artist/500', method: 'GET' })
      .reply(200, { ok: true });
    const b = await SELF.fetch(`${BASE}/api/deezer/artist/500`, { headers: auth });
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual({ ok: true });
  });
});
