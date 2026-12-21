import { genreQueries } from './genres'
import { topGenres } from './score'
import type { Genre, Item, MediaType } from './types'

export function hasQuery(g: Genre, target: MediaType): boolean {
  const q = genreQueries[g]
  if (target === 'tv' || target === 'movie') return !!q.tmdb?.length
  if (target === 'artist') return !!q.lastfmTag
  return !!q.podcastCategory
}

export function genresFor(type: MediaType): Genre[] {
  return (Object.keys(genreQueries) as Genre[]).filter((g) => hasQuery(g, type))
}

/** Selected genres that exist for `type`; empty means no genre filter for that type. */
export function relevantGenres(type: MediaType, genres: Genre[]): Genre[] {
  const avail = new Set(genresFor(type))
  return genres.filter((g) => avail.has(g))
}

/** Most frequent genres from liked items of other types that can be queried for `target` (max 3). */
export function crossTargets(liked: Item[], target: MediaType): Genre[] {
  const others = liked.filter(l => l.type !== target)
  return topGenres(others, Object.keys(genreQueries).length).filter(g => hasQuery(g, target)).slice(0, 3)
}
