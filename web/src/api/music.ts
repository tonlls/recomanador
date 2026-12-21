import { genreQueries, languageFromTags, lastfmTagToGenre } from '../domain/genres'
import type { Genre, Item } from '../domain/types'
import { apiGet } from './client'
import type { Source } from './sources'

interface LfmArtist { name: string; url?: string; listeners?: string; match?: string }
type OneOrMany<T> = T | T[] | undefined
const arr = <T,>(v: OneOrMany<T>): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v])

const LIMIT = 20
const lfm = <T,>(method: string, params: Record<string, string | number | undefined> = {}) =>
  apiGet<T>('/api/lastfm', { method, ...params })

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

async function enrich(a: LfmArtist, idx: number, n: number): Promise<Item> {
  const [tagsRes, dzRes] = await Promise.allSettled([
    lfm<{ toptags?: { tag?: OneOrMany<{ name: string }> } }>('artist.getTopTags', { artist: a.name }),
    deezer(a.name),
  ])
  const names = tagsRes.status === 'fulfilled' ? arr(tagsRes.value.toptags?.tag).slice(0, 10).map((t) => t.name) : []
  const genres = [...new Set(names.map(lastfmTagToGenre).filter((g): g is Genre => !!g))]
  const dz = dzRes.status === 'fulfilled' ? dzRes.value : {}
  return {
    key: `artist:${a.name}`, type: 'artist', id: a.name, title: a.name,
    genres, language: languageFromTags(names),
    popularity: popularity(a, idx, n),
    image: dz.image, previewUrl: dz.previewUrl,
    url: a.url || `https://www.last.fm/music/${encodeURIComponent(a.name)}`,
  }
}

async function deezer(name: string): Promise<{ image?: string; previewUrl?: string }> {
  const res = await apiGet<{ data?: { id: number; name: string; picture_medium?: string; picture_big?: string }[] }>(
    '/api/deezer/search/artist', { q: name, limit: 5 },
  )
  const hit = (res.data ?? []).find((d) => d.name.toLowerCase() === name.toLowerCase())
  if (!hit) return {}
  const image = hit.picture_medium || hit.picture_big || undefined
  let previewUrl: string | undefined
  try {
    const top = await apiGet<{ data?: { preview?: string }[] }>(`/api/deezer/artist/${hit.id}/top`, { limit: 1 })
    previewUrl = top.data?.[0]?.preview || undefined
  } catch { /* preview is optional */ }
  return { image, previewUrl }
}

const toItems = (list: LfmArtist[]) => Promise.all(list.map((a, i) => enrich(a, i, list.length)))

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
    const tags = [...new Set(genres.map((g) => genreQueries[g].lastfmTag).filter((t): t is string => !!t))]
    const lists = await Promise.all(
      tags.map((tag) => lfm<{ topartists?: { artist?: OneOrMany<LfmArtist> } }>('tag.getTopArtists', { tag, page, limit: LIMIT })),
    )
    const seen = new Set<string>()
    const merged = lists.flatMap((l) => arr(l.topartists?.artist)).filter((a) => !seen.has(a.name) && !!seen.add(a.name))
    return toItems(merged)
  },
}
