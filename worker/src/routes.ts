export interface Env {
  TMDB_TOKEN: string;
  LASTFM_KEY: string;
  PODCASTINDEX_KEY: string;
  PODCASTINDEX_SECRET: string;
  ACCESS_CODE: string;
  ALLOWED_ORIGINS: string;
}

export interface Resolved {
  target: string;
  headers: Record<string, string>;
}

const TMDB_PREFIXES = ['search/', 'trending/', 'discover/', 'movie/', 'tv/', 'genre/', 'watch/providers/'];
const LASTFM_METHODS = new Set([
  'artist.search',
  'artist.getSimilar',
  'artist.getTopTags',
  'artist.getInfo',
  'chart.getTopArtists',
  'geo.getTopArtists',
  'tag.getTopArtists',
]);
const DEEZER_PREFIXES = ['search/artist', 'artist/'];
const PODCAST_PREFIXES = ['search/byterm', 'podcasts/trending', 'podcasts/byfeedid', 'episodes/byfeedid'];

function safePath(p: string): boolean {
  return p.length > 0 && !p.includes('%') && !p.split('/').some((s) => s === '..' || s === '.') && !p.includes('\\') && !p.includes('//');
}

function allowed(p: string, prefixes: string[]): boolean {
  return safePath(p) && prefixes.some((x) => p.startsWith(x));
}

/**
 * Maps an incoming proxy URL to an upstream URL (without secrets in the query
 * unless the upstream needs them) plus headers to send. Null if not allowed.
 * Podcast Index signed headers are added by the caller (async).
 */
export function resolveRoute(url: URL, env: Env): Resolved | null {
  const m = /^\/api\/([a-z]+)(?:\/(.*))?$/.exec(url.pathname);
  if (!m) return null;
  const [, api, rest = ''] = m;
  const search = url.search;

  switch (api) {
    case 'tmdb':
      if (!allowed(rest, TMDB_PREFIXES)) return null;
      return {
        target: `https://api.themoviedb.org/3/${rest}${search}`,
        headers: { Authorization: `Bearer ${env.TMDB_TOKEN}`, Accept: 'application/json' },
      };
    case 'lastfm': {
      if (rest !== '') return null;
      if (url.searchParams.getAll('method').length !== 1) return null;
      const method = url.searchParams.get('method');
      if (!method || !LASTFM_METHODS.has(method)) return null;
      const params = new URLSearchParams(url.searchParams);
      params.delete('api_key');
      params.set('format', 'json');
      params.set('api_key', env.LASTFM_KEY);
      return { target: `https://ws.audioscrobbler.com/2.0/?${params}`, headers: {} };
    }
    case 'deezer':
      if (!allowed(rest, DEEZER_PREFIXES)) return null;
      return { target: `https://api.deezer.com/${rest}${search}`, headers: {} };
    case 'podcasts':
      if (!allowed(rest, PODCAST_PREFIXES)) return null;
      return { target: `https://api.podcastindex.org/api/1.0/${rest}${search}`, headers: {} };
    case 'itunes':
      if (rest !== 'search') return null;
      return { target: `https://itunes.apple.com/search${search}`, headers: {} };
    default:
      return null;
  }
}
