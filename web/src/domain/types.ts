export type MediaType = 'tv' | 'movie' | 'artist' | 'podcast';
export type Genre = 'action'|'adventure'|'animation'|'comedy'|'crime'|'documentary'|'drama'|'family'|'fantasy'|'history'|'horror'|'music'|'mystery'|'romance'|'scifi'|'thriller'|'war'|'western'|'science'|'society'|'tech'|'business'|'sports'|'news'|'religion'|'health'|'education'
  | 'rock'|'pop'|'hiphop'|'electronic'|'jazz'|'classical'|'folk'|'metal'|'indie'|'latin'|'rnb'|'soundtrack';
export type UiLang = 'ca' | 'es' | 'en';
export interface Item {
  key: string;            // `${type}:${id}`
  type: MediaType; id: string; title: string;
  year?: number; genres: Genre[]; language?: string; // ISO 639-1; artists: from tags
  rating?: number;        // 0–10
  popularity: number;     // 0–1, normalitzada per font
  durationMin?: number;   // pel·lícula: runtime; podcast: mitjana d'episodis
  seasons?: number; image?: string; url: string; previewUrl?: string;
}
export interface Candidate { item: Item; score: number; because: string[] } // keys dels gustos
export type Duration = 'short' | 'medium' | 'long';
export interface Filters { languages: string[]; genres: Genre[]; providers: number[]; yearFrom?: number; yearTo?: number; minRating?: number; duration?: Duration }
export interface Prefs { version: 1; uiLang: UiLang; liked: Item[]; dismissed: string[]; filters: Filters; accessCode?: string; onboarded: boolean }
