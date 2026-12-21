import type { Genre } from './types'

/** TMDB genre ids (movie + tv) -> canonical genres. */
export const tmdbGenreToCanonical: Record<number, Genre[]> = {
  // movie
  28: ['action'], 12: ['adventure'], 16: ['animation'], 35: ['comedy'], 80: ['crime'],
  99: ['documentary'], 18: ['drama'], 10751: ['family'], 14: ['fantasy'], 36: ['history'],
  27: ['horror'], 10402: ['music'], 9648: ['mystery'], 10749: ['romance'], 878: ['scifi'],
  10770: [], 53: ['thriller'], 10752: ['war'], 37: ['western'],
  // tv
  10759: ['action', 'adventure'], 10762: ['family'], 10763: ['news'], 10764: [],
  10765: ['scifi', 'fantasy'], 10766: ['drama'], 10767: [], 10768: ['war'],
}

const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s_-]+/g, '')

const LASTFM: Record<string, Genre> = {
  rock: 'rock', hardrock: 'rock', alternativerock: 'rock', alternative: 'rock', punk: 'rock', punkrock: 'rock', classicrock: 'rock', progressiverock: 'rock', grunge: 'rock', britpop: 'rock',
  pop: 'pop', popmusic: 'pop', synthpop: 'pop', kpop: 'pop', dancepop: 'pop', electropop: 'pop',
  hiphop: 'hiphop', rap: 'hiphop', trap: 'hiphop', hiphoprap: 'hiphop',
  electronic: 'electronic', electronica: 'electronic', house: 'electronic', techno: 'electronic', edm: 'electronic', dance: 'electronic', ambient: 'electronic', trance: 'electronic', dubstep: 'electronic', drumandbass: 'electronic',
  jazz: 'jazz', bebop: 'jazz', smoothjazz: 'jazz',
  classical: 'classical', baroque: 'classical', opera: 'classical', orchestral: 'classical',
  folk: 'folk', folkrock: 'folk', country: 'folk', singersongwriter: 'folk', acoustic: 'folk',
  metal: 'metal', heavymetal: 'metal', deathmetal: 'metal', blackmetal: 'metal', thrashmetal: 'metal', metalcore: 'metal',
  indie: 'indie', indierock: 'indie', indiepop: 'indie', indiefolk: 'indie', lofi: 'indie',
  latin: 'latin', reggaeton: 'latin', salsa: 'latin', bachata: 'latin', latinpop: 'latin', flamenco: 'latin', rumba: 'latin', bossanova: 'latin',
  rnb: 'rnb', 'r&b': 'rnb', soul: 'rnb', funk: 'rnb', neosoul: 'rnb', rhythmandblues: 'rnb',
  soundtrack: 'soundtrack', score: 'soundtrack', ost: 'soundtrack', filmscore: 'soundtrack',
}
export function lastfmTagToGenre(tag: string): Genre | undefined {
  return LASTFM[norm(tag)]
}

const PODCAST: Record<string, Genre> = {
  science: 'science', society: 'society', culture: 'society', technology: 'tech', tech: 'tech',
  business: 'business', sports: 'sports', news: 'news', religion: 'religion', spirituality: 'religion',
  health: 'health', fitness: 'health', education: 'education', comedy: 'comedy', history: 'history',
  true: 'crime', crime: 'crime', music: 'music', documentary: 'documentary', fiction: 'drama',
  kids: 'family', family: 'family', politics: 'news', government: 'news',
}
/** Maps a Podcast Index / iTunes category name (e.g. "Society & Culture") by its first known word. */
export function podcastCategoryToGenre(cat: string): Genre | undefined {
  for (const w of cat.toLowerCase().split(/[^a-z]+/)) if (w && PODCAST[w]) return PODCAST[w]
  return undefined
}

const LANG: Record<string, string> = {
  catalan: 'ca', catala: 'ca', spanish: 'es', espanol: 'es', english: 'en', british: 'en', american: 'en',
  french: 'fr', italian: 'it', german: 'de', portuguese: 'pt', brazilian: 'pt', japanese: 'ja', korean: 'ko', kpop: 'ko',
}
export function languageFromTags(tags: string[]): string | undefined {
  for (const t of tags) {
    const l = LANG[norm(t)]
    if (l) return l
  }
  return undefined
}

export const genreQueries: Record<Genre, { tmdb?: number[]; lastfmTag?: string; podcastCategory?: string }> = {
  action: { tmdb: [28, 10759] },
  adventure: { tmdb: [12, 10759] },
  animation: { tmdb: [16] },
  comedy: { tmdb: [35], podcastCategory: 'Comedy' },
  crime: { tmdb: [80], podcastCategory: 'True Crime' },
  documentary: { tmdb: [99], podcastCategory: 'Documentary' },
  drama: { tmdb: [18, 10766], podcastCategory: 'Fiction' },
  family: { tmdb: [10751, 10762], podcastCategory: 'Kids' },
  fantasy: { tmdb: [14, 10765] },
  history: { tmdb: [36], podcastCategory: 'History' },
  horror: { tmdb: [27] },
  music: { tmdb: [10402], podcastCategory: 'Music' },
  mystery: { tmdb: [9648] },
  romance: { tmdb: [10749] },
  scifi: { tmdb: [878, 10765] },
  thriller: { tmdb: [53] },
  war: { tmdb: [10752, 10768] },
  western: { tmdb: [37] },
  science: { podcastCategory: 'Science' },
  society: { podcastCategory: 'Society' },
  tech: { podcastCategory: 'Technology' },
  business: { podcastCategory: 'Business' },
  sports: { podcastCategory: 'Sports' },
  news: { tmdb: [10763], podcastCategory: 'News' },
  religion: { podcastCategory: 'Religion' },
  health: { podcastCategory: 'Health' },
  education: { podcastCategory: 'Education' },
  rock: { lastfmTag: 'rock' },
  pop: { lastfmTag: 'pop' },
  hiphop: { lastfmTag: 'hip-hop' },
  electronic: { lastfmTag: 'electronic' },
  jazz: { lastfmTag: 'jazz' },
  classical: { lastfmTag: 'classical' },
  folk: { lastfmTag: 'folk' },
  metal: { lastfmTag: 'metal' },
  indie: { lastfmTag: 'indie' },
  latin: { lastfmTag: 'latin' },
  rnb: { lastfmTag: 'rnb' },
  soundtrack: { lastfmTag: 'soundtrack' },
}
