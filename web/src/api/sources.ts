import type { Filters, Genre, Item, MediaType, UiLang } from '../domain/types'
import { artistSource } from './music'
import { podcastSource } from './podcasts'
import { movieSource, tvSource } from './tmdb'

export interface Source {
  type: MediaType
  popular(lang: UiLang, page: number): Promise<Item[]>
  search(q: string, lang: UiLang): Promise<Item[]>
  similar(item: Item, lang: UiLang): Promise<Item[]>
  byGenres(genres: Genre[], lang: UiLang, page: number, filters?: Filters): Promise<Item[]>
  providers?(item: Item): Promise<number[]> // only tv/movie: ES provider ids with flatrate|free|ads
}

export const sources: Record<MediaType, Source> = {
  tv: tvSource,
  movie: movieSource,
  artist: artistSource,
  podcast: podcastSource,
}
