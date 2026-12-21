import { relevantGenres } from './cross'
import type { Candidate, Duration, Filters, Item, MediaType } from './types'

const ALL: (keyof Filters)[] = ['languages', 'genres']
const YEARS: (keyof Filters)[] = ['yearFrom', 'yearTo']
export const filterCapabilities: Record<MediaType, Set<keyof Filters>> = {
  tv: new Set<keyof Filters>([...ALL, ...YEARS, 'providers', 'minRating', 'duration']),
  movie: new Set<keyof Filters>([...ALL, ...YEARS, 'providers', 'minRating', 'duration']),
  artist: new Set<keyof Filters>(ALL),
  podcast: new Set<keyof Filters>([...ALL, 'duration']),
}

export function durationBucket(item: Item): Duration | undefined {
  if (item.type === 'movie') {
    const m = item.durationMin
    if (m === undefined) return undefined
    return m < 90 ? 'short' : m > 120 ? 'long' : 'medium'
  }
  if (item.type === 'tv') {
    const s = item.seasons
    if (s === undefined) return undefined
    return s <= 2 ? 'short' : s >= 5 ? 'long' : 'medium'
  }
  if (item.type === 'podcast') {
    const m = item.durationMin
    if (m === undefined) return undefined
    return m < 30 ? 'short' : m > 60 ? 'long' : 'medium'
  }
  return undefined
}

/** Unsupported filters are ignored; an item missing a field is excluded only when that filter is active. */
export function applyFilters(
  cands: Candidate[],
  f: Filters,
  providersOf: (key: string) => number[] | undefined,
): Candidate[] {
  return cands.filter(({ item }) => {
    const cap = filterCapabilities[item.type]
    if (f.languages.length && cap.has('languages') && !(item.language && f.languages.includes(item.language))) return false
    const genres = cap.has('genres') ? relevantGenres(item.type, f.genres) : []
    if (genres.length && !item.genres.some((g) => genres.includes(g))) return false
    if (f.yearFrom !== undefined && cap.has('yearFrom') && (item.year === undefined || item.year < f.yearFrom)) return false
    if (f.yearTo !== undefined && cap.has('yearTo') && (item.year === undefined || item.year > f.yearTo)) return false
    if (f.minRating !== undefined && cap.has('minRating') && (item.rating === undefined || item.rating < f.minRating)) return false
    if (f.duration && cap.has('duration') && durationBucket(item) !== f.duration) return false
    if (f.providers.length && cap.has('providers')) {
      const p = providersOf(item.key)
      if (!p || !p.some((id) => f.providers.includes(id))) return false
    }
    return true
  })
}
