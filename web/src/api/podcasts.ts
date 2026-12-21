import { genreQueries, podcastCategoryToGenre } from '../domain/genres'
import type { Filters, Genre, Item, UiLang } from '../domain/types'
import { apiGet, Unauthorized } from './client'
import type { Source } from './sources'

interface PiFeed {
  id: number; title?: string; url?: string; link?: string; image?: string; artwork?: string
  itunesId?: number | null; language?: string; trendScore?: number
  categories?: Record<string, string> | null
}
interface ItunesResult {
  collectionId: number; collectionName?: string; artworkUrl600?: string; artworkUrl100?: string
  collectionViewUrl?: string; feedUrl?: string; genres?: string[]
}

const PAGE = 20
const genresOf = (names: string[]): Genre[] => [...new Set(names.map(podcastCategoryToGenre).filter((g): g is Genre => !!g))]

/**
 * Popularity: Podcast Index trendScore / max trendScore in the response; when
 * absent (search results, iTunes) the relative list position (first = 1).
 */
function fromPi(feeds: PiFeed[]): Item[] {
  const max = Math.max(0, ...feeds.map((f) => f.trendScore ?? 0))
  return feeds.map((f, i) => ({
    key: `podcast:${f.id}`, type: 'podcast', id: String(f.id), title: f.title ?? '',
    genres: genresOf(Object.values(f.categories ?? {})),
    language: f.language ? f.language.toLowerCase().split(/[-_]/)[0] : undefined,
    popularity: max > 0 ? (f.trendScore ?? 0) / max : 1 - i / feeds.length,
    image: f.image || f.artwork || undefined,
    url: f.itunesId ? `https://podcasts.apple.com/podcast/id${f.itunesId}` : f.link || f.url || '',
  }))
}

// iTunes items get an `itunes:` id prefix: they have no Podcast Index feed id, so ensureDuration skips them.
function fromItunes(rs: ItunesResult[]): Item[] {
  return rs.map((r, i) => ({
    key: `podcast:itunes:${r.collectionId}`, type: 'podcast', id: `itunes:${r.collectionId}`, title: r.collectionName ?? '',
    genres: genresOf(r.genres ?? []),
    popularity: 1 - i / rs.length,
    image: r.artworkUrl600 || r.artworkUrl100 || undefined,
    url: r.collectionViewUrl || r.feedUrl || '',
  }))
}

async function withFallback(pi: () => Promise<Item[]>, term: string): Promise<Item[]> {
  try {
    return await pi()
  } catch (e) {
    if (e instanceof Unauthorized) throw e
    const r = await apiGet<{ results?: ItunesResult[] }>('/api/itunes/search', { term, media: 'podcast', entity: 'podcast', country: 'ES', limit: PAGE })
    return fromItunes(r.results ?? [])
  }
}

async function trending(page: number, cat?: string, lang?: string): Promise<Item[]> {
  // Podcast Index trending has no paging: ask for page*PAGE and slice the page.
  const r = await apiGet<{ feeds?: PiFeed[] }>('/api/podcasts/podcasts/trending', { max: page * PAGE, cat, lang })
  return fromPi(r.feeds ?? []).slice((page - 1) * PAGE)
}

export const podcastSource: Source = {
  type: 'podcast',
  popular: (_lang: UiLang, page) => withFallback(() => trending(page), 'podcast'),
  search: (q) =>
    withFallback(async () => {
      const r = await apiGet<{ feeds?: PiFeed[] }>('/api/podcasts/search/byterm', { q, max: PAGE })
      return fromPi(r.feeds ?? [])
    }, q),
  async byGenres(genres: Genre[], _lang: UiLang, page: number, filters?: Filters) {
    const cats = [...new Set(genres.map((g) => genreQueries[g].podcastCategory).filter((c): c is string => !!c))]
    if (genres.length && !cats.length) return []
    const lang = filters?.languages.length ? filters.languages.join(',') : undefined
    return withFallback(() => trending(page, cats.join(',') || undefined, lang), cats.join(' ') || 'podcast')
  },
  async similar(item, lang) {
    const found = item.genres.length
      ? await podcastSource.byGenres(item.genres, lang, 1, item.language ? { languages: [item.language], genres: [], providers: [] } : undefined)
      : await podcastSource.search(item.title, lang)
    return found.filter((p) => p.id !== item.id && (!item.language || p.language === item.language))
  },
}

/** Lazily fills durationMin with the average of the last 10 episodes' durations (minutes). */
export async function ensureDuration(item: Item): Promise<Item> {
  if (item.durationMin !== undefined || item.type !== 'podcast' || item.id.startsWith('itunes:')) return item
  try {
    const r = await apiGet<{ items?: { duration?: number | null }[] }>('/api/podcasts/episodes/byfeedid', { id: item.id, max: 10 })
    const ds = (r.items ?? []).map((e) => e.duration ?? 0).filter((d) => d > 0)
    if (!ds.length) return item
    return { ...item, durationMin: Math.round(ds.reduce((a, b) => a + b, 0) / ds.length / 60) }
  } catch (e) {
    if (e instanceof Unauthorized) throw e
    return item
  }
}
