import { Unauthorized } from '../api/client'
import { artistsByTag } from '../api/music'
import { ensureDuration } from '../api/podcasts'
import { sources, type Source } from '../api/sources'
import { ensureDetails } from '../api/tmdb'
import { applyFilters, filterCapabilities } from './filters'
import { crossTargets, relevantGenres } from './cross'
import { scoreCandidates, topGenres } from './score'
import type { Candidate, Filters, Genre, Item, MediaType, Prefs, UiLang } from './types'

export interface Deps {
  sources: Record<MediaType, Source>
  ensureDetails: (item: Item) => Promise<Item>
  ensureDuration: (item: Item) => Promise<Item>
  artistsByTag?: (tag: string, language?: string) => Promise<Item[]>
}
const defaultDeps: Deps = { sources, ensureDetails, ensureDuration, artistsByTag: (t, l) => artistsByTag(t, l) }

const WINDOW = 40
const MAX_EXTRA_ROUNDS = 3
const CONCURRENCY = 5
const CROSS_PER_TYPE = 4
const LANG_TAG: Record<string, string> = {
  ca: 'catalan', es: 'spanish', en: 'english', fr: 'french', it: 'italian', de: 'german', pt: 'portuguese', ja: 'japanese', ko: 'korean',
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    }),
  )
  return out
}

/** Runs fn; swallows non-auth errors (returns undefined), rethrows Unauthorized. */
async function soft<T>(p: () => Promise<T>): Promise<T | undefined> {
  try {
    return await p()
  } catch (e) {
    if (e instanceof Unauthorized) throw e
    return undefined
  }
}

/** Candidates without similarity info: small score from popularity and list position. */
function positional(items: Item[], base: number, exclude: Set<string>): Candidate[] {
  const list = items.filter((i) => !exclude.has(i.key))
  return list.map((item, i) => ({ item, score: base * (0.3 * item.popularity + 0.1 * (1 - i / list.length)), because: [] }))
}

/** Filters as they apply to `type`: genres intersected with the type's own genres, year only where supported. */
export function effectiveFilters(type: MediaType, f: Filters): Filters {
  const cap = filterCapabilities[type]
  return {
    ...f,
    genres: relevantGenres(type, f.genres),
    yearFrom: cap.has('yearFrom') ? f.yearFrom : undefined,
    yearTo: cap.has('yearTo') ? f.yearTo : undefined,
  }
}

const isEmptyFilters = (f: Filters) =>
  !f.languages.length && !f.genres.length && !f.providers.length &&
  f.yearFrom === undefined && f.yearTo === undefined && f.minRating === undefined && !f.duration
const argsKey = (genres: Genre[], f?: Filters) => JSON.stringify([genres, f && !isEmptyFilters(f) ? f : null])

export async function recommend(
  type: MediaType,
  prefs: Prefs,
  lang: UiLang,
  want = 20,
  deps: Deps = defaultDeps,
): Promise<{ items: Candidate[]; exhausted: boolean }> {
  const { liked } = prefs
  const filters = effectiveFilters(type, prefs.filters)
  const src = deps.sources[type]
  const exclude = new Set([...liked.map((l) => l.key), ...prefs.dismissed])
  const likedOfType = liked.filter((l) => l.type === type)
  const allGenres = topGenres(liked, 3)

  // 1. candidates
  let pool: Candidate[] = []
  let fetchedPage1: string | undefined
  let allFailed = false
  if (likedOfType.length) {
    const results = await mapLimit(likedOfType, CONCURRENCY, async (l) => [l.key, await soft(() => src.similar(l, lang))] as const)
    const map = new Map<string, Item[]>()
    for (const [k, v] of results) if (v) map.set(k, v)
    allFailed = map.size === 0
    pool = scoreCandidates(likedOfType, map, new Set(prefs.dismissed))
  } else {
    const viaGenres = allGenres.length ? await soft(() => src.byGenres(allGenres, lang, 1)) : undefined
    if (viaGenres) fetchedPage1 = argsKey(allGenres)
    let items = viaGenres ?? []
    if (!items.length) items = await src.popular(lang, 1)
    pool = positional(items, 1, exclude)
  }
  if (type === 'artist' && filters.languages.length && deps.artistsByTag) {
    const fetchTag = deps.artistsByTag
    const have = new Set(pool.map((c) => c.item.key))
    for (const code of filters.languages) {
      const tag = LANG_TAG[code]
      if (!tag) continue
      const items = await soft(() => fetchTag(tag, code))
      if (!items) continue
      const fresh = items.filter((i) => !have.has(i.key)).map((i) => ({ ...i, language: i.language ?? code }))
      fresh.forEach((i) => have.add(i.key))
      pool.push(...positional(fresh, 0.2, exclude))
    }
    pool.sort((a, b) => b.score - a.score)
  }
  if (allFailed && !pool.length) throw new Error(`similar() failed for every liked ${type}`)

  // 2. enrich + filter one batch at a time
  const providerMap = new Map<string, number[]>()
  const durationActive = !!filters.duration
  const providersActive = filters.providers.length > 0 && (type === 'tv' || type === 'movie')
  const processBatch = async (batch: Candidate[]): Promise<Candidate[]> => {
    let head = batch.slice(0, WINDOW)
    const tail = batch.slice(WINDOW)
    if (durationActive && type !== 'artist') {
      const ensure = type === 'podcast' ? deps.ensureDuration : deps.ensureDetails
      head = await mapLimit(head, CONCURRENCY, async (c) => {
        const item = await soft(() => ensure(c.item))
        return item ? { ...c, item } : c
      })
    }
    if (providersActive && src.providers) {
      const prov = src.providers.bind(src)
      await mapLimit(head, CONCURRENCY, async (c) => {
        const ids: number[] | undefined = await soft(() => prov(c.item))
        if (ids) providerMap.set(c.item.key, ids)
      })
    }
    return applyFilters([...head, ...tail], filters, (k) => providerMap.get(k))
  }

  const seen = new Set(pool.map((c) => c.item.key))
  const result = await processBatch(pool)

  // 3. extra rounds
  const roundGenres: Genre[] = filters.genres.length ? filters.genres : allGenres
  // Round 1 fetches page 1 of the filtered discover, unless the fallback already fetched it with the same arguments.
  const startPage = fetchedPage1 !== undefined && fetchedPage1 === argsKey(roundGenres, filters) ? 2 : 1
  let round = 0
  while (result.length < want && round < MAX_EXTRA_ROUNDS) {
    round++
    const items = roundGenres.length ? await soft(() => src.byGenres(roundGenres, lang, startPage + round - 1, filters)) : undefined
    const fresh = (items ?? []).filter((i) => !seen.has(i.key))
    fresh.forEach((i) => seen.add(i.key))
    result.push(...(await processBatch(positional(fresh, 1, exclude))))
  }
  return { items: result.slice(0, want), exhausted: result.length < want }
}

export async function recommendCross(prefs: Prefs, lang: UiLang, deps: Deps = defaultDeps): Promise<Candidate[]> {
  const exclude = new Set([...prefs.liked.map((l) => l.key), ...prefs.dismissed])
  const types: MediaType[] = ['tv', 'movie', 'artist', 'podcast']
  // Cross-type suggestions honour only language, year and rating (not providers, duration or genres).
  const { languages, minRating } = prefs.filters
  const perType = await Promise.all(
    types.map(async (type) => {
      const targets = crossTargets(prefs.liked, type)
      if (!targets.length) return []
      const { yearFrom, yearTo } = effectiveFilters(type, prefs.filters)
      const crossFilters: Filters = { languages, genres: [], providers: [], yearFrom, yearTo, minRating }
      const items = await soft(() => deps.sources[type].byGenres(targets, lang, 1, crossFilters))
      const kept = applyFilters(positional(items ?? [], 1, exclude), crossFilters, () => undefined)
      const cands = kept.slice(0, CROSS_PER_TYPE)
      return cands.map((c) => ({ ...c, because: targets.map((g) => `genre:${g}`) }))
    }),
  )
  return perType.flat()
}
