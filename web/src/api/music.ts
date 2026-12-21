import { genreQueries, languageFromTags, lastfmTagToGenre } from '../domain/genres'
import type { Genre, Item } from '../domain/types'
import { apiGet } from './client'
import type { Source } from './sources'

interface LfmArtist { name: string; url?: string; listeners?: string; match?: string }
type OneOrMany<T> = T | T[] | undefined
const arr = <T,>(v: OneOrMany<T>): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v])

const LIMIT = 20
/** Last.fm answers errors with HTTP 200 and an `{error, message}` body: surface them as failures. */
async function lfm<T>(method: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const r = await apiGet<T>('/api/lastfm', { method, ...params })
  if (r && typeof r === 'object' && 'error' in r) {
    const b = r as { error: unknown; message?: unknown }
    throw new Error(`Last.fm error ${String(b.error)}${b.message ? `: ${String(b.message)}` : ''}`)
  }
  return r
}

/**
 * Popularity: log10(listeners)/7 clamped to 0-1 (10M listeners = 1). When Last.fm
 * gives no listeners (similar -> `match`, tag top lists -> rank) we use `match`
 * or the relative position in the list (1 for first, descending).
 */
function popularity(a: LfmArtist, idx: number, n: number): number {
  const l = Number(a.listeners)
  if (l > 0) return Math.min(1, Math.log10(l) / 7)
  const m = Number(a.match)
  if (m > 0) return Math.min(1, m)
  return n > 0 ? 1 - idx / n : 0
}

/** Runs fn over items with at most `limit` in flight, preserving order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i], i)
      }
    }),
  )
  return out
}

/** `knownGenre`: genre already known from the queried tag; skips the getTopTags call. */
async function enrich(a: LfmArtist, idx: number, n: number, knownGenre?: Genre): Promise<Item> {
  const [tagsRes, dzRes] = await Promise.allSettled([
    knownGenre
      ? Promise.resolve(undefined)
      : lfm<{ toptags?: { tag?: OneOrMany<{ name: string }> } }>('artist.getTopTags', { artist: a.name }),
    deezer(a.name),
  ])
  const names = tagsRes.status === 'fulfilled' && tagsRes.value ? arr(tagsRes.value.toptags?.tag).slice(0, 10).map((t) => t.name) : []
  const genres = knownGenre ? [knownGenre] : [...new Set(names.map(lastfmTagToGenre).filter((g): g is Genre => !!g))]
  const dz = dzRes.status === 'fulfilled' ? dzRes.value : {}
  return {
    key: `artist:${a.name}`, type: 'artist', id: a.name, title: a.name,
    genres, language: languageFromTags(names),
    popularity: popularity(a, idx, n),
    image: dz.image,
    url: a.url || `https://www.last.fm/music/${encodeURIComponent(a.name)}`,
  }
}

async function deezer(name: string): Promise<{ image?: string }> {
  const res = await apiGet<{ data?: { name: string; picture_medium?: string; picture_big?: string }[] }>(
    '/api/deezer/search/artist', { q: name, limit: 5 },
  )
  const hit = (res.data ?? []).find((d) => d.name.toLowerCase() === name.toLowerCase())
  return { image: hit?.picture_medium || hit?.picture_big || undefined }
}

const toItems = (list: LfmArtist[]) => mapLimit(list, 5, (a, i) => enrich(a, i, list.length))

/** Top artists for a Last.fm tag (used for language tags); `language` is assigned when the tags don't reveal one. */
export async function artistsByTag(tag: string, language?: string, page = 1): Promise<Item[]> {
  const r = await lfm<{ topartists?: { artist?: OneOrMany<LfmArtist> } }>('tag.getTopArtists', { tag, page, limit: LIMIT })
  const items = await toItems(arr(r.topartists?.artist))
  return items.map((i) => ({ ...i, language: i.language ?? language }))
}

export const artistSource: Source = {
  type: 'artist',
  async popular(_lang, page) {
    const r = await lfm<{ artists?: { artist?: OneOrMany<LfmArtist> } }>('chart.getTopArtists', { page, limit: LIMIT })
    return toItems(arr(r.artists?.artist))
  },
  async search(q) {
    const r = await lfm<{ results?: { artistmatches?: { artist?: OneOrMany<LfmArtist> } } }>('artist.search', { artist: q, limit: LIMIT })
    return toItems(arr(r.results?.artistmatches?.artist))
  },
  async similar(item) {
    const r = await lfm<{ similarartists?: { artist?: OneOrMany<LfmArtist> } }>('artist.getSimilar', { artist: item.id, limit: LIMIT })
    return toItems(arr(r.similarartists?.artist))
  },
  async byGenres(genres, _lang, page) {
    const pairs = [...new Map(genres.filter((g) => genreQueries[g].lastfmTag).map((g) => [genreQueries[g].lastfmTag!, g])).entries()]
    if (!pairs.length) return []
    const settled = await Promise.allSettled(
      pairs.map(([tag]) => lfm<{ topartists?: { artist?: OneOrMany<LfmArtist> } }>('tag.getTopArtists', { tag, page, limit: LIMIT })),
    )
    const ok = settled.flatMap((r, i) => (r.status === 'fulfilled' ? [{ list: arr(r.value.topartists?.artist), genre: pairs[i][1] }] : []))
    if (!ok.length) throw (settled[0] as PromiseRejectedResult).reason
    const seen = new Set<string>()
    const merged: { a: LfmArtist; genre: Genre }[] = []
    for (const { list, genre } of ok) for (const a of list) if (!seen.has(a.name)) { seen.add(a.name); merged.push({ a, genre }) }
    const capped = merged.slice(0, LIMIT)
    return mapLimit(capped, 5, ({ a, genre }, i) => enrich(a, i, capped.length, genre))
  },
}
