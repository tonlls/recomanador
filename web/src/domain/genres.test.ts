import { describe, expect, it } from 'vitest'
import { genreQueries, languageFromTags, lastfmTagToGenre, podcastCategoryToGenre, tmdbGenreToCanonical } from './genres'
import type { Genre } from './types'

const ALL: Genre[] = ['action','adventure','animation','comedy','crime','documentary','drama','family','fantasy','history','horror','music','mystery','romance','scifi','thriller','war','western','science','society','tech','business','sports','news','religion','health','education','rock','pop','hiphop','electronic','jazz','classical','folk','metal','indie','latin','rnb','soundtrack']

describe('genres', () => {
  it('every Genre has an entry in genreQueries with at least one target', () => {
    for (const g of ALL) {
      const q = genreQueries[g]
      expect(q, g).toBeDefined()
      expect(Boolean(q.tmdb?.length || q.lastfmTag || q.podcastCategory), g).toBe(true)
    }
  })
  it('maps tmdb tv and movie genre ids', () => {
    expect(tmdbGenreToCanonical[10759]).toEqual(['action', 'adventure'])
    expect(tmdbGenreToCanonical[10765]).toEqual(['scifi', 'fantasy'])
    expect(tmdbGenreToCanonical[878]).toEqual(['scifi'])
  })
  it('normalizes lastfm tags', () => {
    expect(lastfmTagToGenre('Hip-Hop')).toBe('hiphop')
    expect(lastfmTagToGenre('hip hop')).toBe('hiphop')
    expect(lastfmTagToGenre('Alternative Rock')).toBe('rock')
    expect(lastfmTagToGenre('seen live')).toBeUndefined()
  })
  it('maps podcast categories', () => {
    expect(podcastCategoryToGenre('Society & Culture')).toBe('society')
    expect(podcastCategoryToGenre('Technology')).toBe('tech')
    expect(podcastCategoryToGenre('Nope')).toBeUndefined()
  })
  it('detects language from tags', () => {
    expect(languageFromTags(['rock', 'Catalan'])).toBe('ca')
    expect(languageFromTags(['español'])).toBe('es')
    expect(languageFromTags(['k-pop'])).toBe('ko')
    expect(languageFromTags(['rock'])).toBeUndefined()
  })
})
