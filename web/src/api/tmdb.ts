import { tmdbLocale } from '../i18n'
import { genreQueries, tmdbGenreToCanonical } from '../domain/genres'
import type { Filters, Genre, Item, MediaType, UiLang } from '../domain/types'
import { apiGet, Unauthorized } from './client'
import type { Source } from './sources'

interface TmdbResult {
  id: number
  title?: string; name?: string
  original_title?: string; original_name?: string
  original_language?: string
  poster_path?: string | null
  release_date?: string; first_air_date?: string
  genre_ids?: number[]
  vote_average?: number; vote_count?: number
  popularity?: number
}
interface TmdbList { results?: TmdbResult[] }

const IMG = 'https://image.tmdb.org/t/p/w342'
const titleOf = (r: TmdbResult) => (r.title ?? r.name ?? '').trim()
const uniq = <T,>(a: T[]) => [...new Set(a)]

/**
 * Popularity: TMDB popularity divided by the max popularity within the same
 * response (0-1). Relative to the batch, so comparable only inside one list.
 */
function toItems(type: MediaType, results: TmdbResult[]): Item[] {
  const max = Math.max(0, ...results.map((r) => r.popularity ?? 0))
  return results.map((r) => {
    const date = type === 'movie' ? r.release_date : r.first_air_date
    const year = date ? Number(date.slice(0, 4)) : NaN
    const t = titleOf(r) || (r.original_title ?? r.original_name ?? '').trim()
    return {
      key: `${type}:${r.id}`, type, id: String(r.id), title: t,
      year: Number.isFinite(year) && year > 0 ? year : undefined,
      genres: uniq((r.genre_ids ?? []).flatMap((g) => tmdbGenreToCanonical[g] ?? [])),
      language: r.original_language || undefined,
      rating: r.vote_count ? r.vote_average : undefined,
      popularity: max > 0 ? (r.popularity ?? 0) / max : 0,
      image: r.poster_path ? `${IMG}${r.poster_path}` : undefined,
      url: `https://www.themoviedb.org/${type}/${r.id}`,
    }
  })
}

type Params = Record<string, string | number | undefined>

function makeSource(type: 'tv' | 'movie'): Source {
  /** Fetches a list; if any title is empty in the UI locale, refetches in en-US and fills the gaps. */
  async function list(path: string, params: Params, lang: UiLang): Promise<TmdbResult[]> {
    const data = await apiGet<TmdbList>(path, { ...params, language: tmdbLocale(lang) })
    const results = data.results ?? []
    if (lang === 'en' || results.every((r) => titleOf(r))) return results
    try {
      const en = await apiGet<TmdbList>(path, { ...params, language: 'en-US' })
      const byId = new Map((en.results ?? []).map((r) => [r.id, r]))
      return results.map((r) => (titleOf(r) ? r : { ...r, title: byId.get(r.id)?.title, name: byId.get(r.id)?.name }))
    } catch {
      return results
    }
  }
  const items = async (path: string, params: Params, lang: UiLang) => toItems(type, await list(path, params, lang))

  return {
    type,
    popular: (lang, page) => items(`/api/tmdb/trending/${type}/week`, { page }, lang),
    search: (q, lang) => items(`/api/tmdb/search/${type}`, { query: q }, lang),
    async similar(item, lang) {
      const rec = await items(`/api/tmdb/${type}/${item.id}/recommendations`, {}, lang)
      let all = rec
      if (rec.length < 10) {
        const sim = await items(`/api/tmdb/${type}/${item.id}/similar`, {}, lang)
        const seen = new Set(rec.map((r) => r.id))
        all = [...rec, ...sim.filter((s) => !seen.has(s.id))]
      }
      return all.filter((r) => r.id !== item.id)
    },
    byGenres(genres: Genre[], lang: UiLang, page: number, filters?: Filters) {
      const ids = uniq(genres.flatMap((g) => genreQueries[g].tmdb ?? []))
      if (genres.length && !ids.length) return Promise.resolve([])
      const params: Params = {
        page, sort_by: 'popularity.desc',
        with_genres: ids.length ? ids.join('|') : undefined,
      }
      if (filters?.providers.length) {
        params.with_watch_providers = filters.providers.join('|')
        params.watch_region = 'ES'
        params.with_watch_monetization_types = 'flatrate|free|ads'
      }
      if (filters?.languages.length) params.with_original_language = filters.languages.join('|')
      const dateKey = type === 'movie' ? 'primary_release_date' : 'first_air_date'
      if (filters?.yearFrom) params[`${dateKey}.gte`] = `${filters.yearFrom}-01-01`
      if (filters?.yearTo) params[`${dateKey}.lte`] = `${filters.yearTo}-12-31`
      if (type === 'movie' && filters?.duration) {
        if (filters.duration === 'short') params['with_runtime.lte'] = 89
        else if (filters.duration === 'medium') { params['with_runtime.gte'] = 90; params['with_runtime.lte'] = 120 }
        else params['with_runtime.gte'] = 121
      }
      if (filters?.minRating) { params['vote_average.gte'] = filters.minRating; params['vote_count.gte'] = 50 }
      return items(`/api/tmdb/discover/${type}`, params, lang)
    },
    async providers(item) {
      const data = await apiGet<{ results?: Record<string, Partial<Record<'flatrate' | 'free' | 'ads', { provider_id: number }[]>>> }>(
        `/api/tmdb/${type}/${item.id}/watch/providers`,
      )
      const es = data.results?.ES
      if (!es) return []
      return uniq([es.flatrate, es.free, es.ads].flatMap((l) => (l ?? []).map((p) => p.provider_id)))
    },
  }
}

export const tvSource = makeSource('tv')
export const movieSource = makeSource('movie')

/** Lazily fills movie runtime (durationMin) or tv number of seasons from the details endpoint. */
export async function ensureDetails(item: Item): Promise<Item> {
  if (item.type !== 'movie' && item.type !== 'tv') return item
  if (item.type === 'movie' ? item.durationMin !== undefined : item.seasons !== undefined) return item
  try {
    if (item.type === 'movie') {
      const d = await apiGet<{ runtime?: number | null }>(`/api/tmdb/movie/${item.id}`)
      return d.runtime ? { ...item, durationMin: d.runtime } : item
    }
    const d = await apiGet<{ number_of_seasons?: number | null }>(`/api/tmdb/tv/${item.id}`)
    return d.number_of_seasons ? { ...item, seasons: d.number_of_seasons } : item
  } catch (e) {
    if (e instanceof Unauthorized) throw e
    return item
  }
}

/** Streaming providers available in Spain (TMDB watch/providers/tv), for the filter chips. */
export async function listProviders(lang: UiLang): Promise<{ id: number; name: string; logo?: string }[]> {
  const data = await apiGet<{ results?: { provider_id: number; provider_name: string; logo_path?: string | null }[] }>(
    '/api/tmdb/watch/providers/tv',
    { watch_region: 'ES', language: tmdbLocale(lang) },
  )
  return (data.results ?? []).map((p) => ({
    id: p.provider_id,
    name: p.provider_name,
    logo: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : undefined,
  }))
}
