# Recomanador Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir una web estàtica (GitHub Pages) que, a partir d'un diàleg inicial de gustos, recomana sèries, pel·lícules, artistes i podcasts amb filtres, a través d'un Cloudflare Worker que amaga les claus de les APIs.

**Architecture:** Monorepo amb `worker/` i `web/`. `worker/` és un proxy amb codi d'accés, una llista blanca de rutes, CORS, injecció de claus i memòria cau. `web/` és una SPA en React. La lògica de recomanació (adaptadors → model normalitzat `Item` → puntuació → filtres → creuament per gèneres canònics) està en mòduls TypeScript purs testats amb Vitest. La UI només hi connecta.

**Tech Stack:** TypeScript, Vite, React 18, TanStack Query, i18next + react-i18next, Vitest + Testing Library, Cloudflare Workers + wrangler + `@cloudflare/vitest-pool-workers`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-21-recomanador-design.md`

## Global Constraints

- El navegador mai rep ni conté claus d'API. El bundle de `web/` només coneix `VITE_WORKER_URL`.
- Totes les peticions al Worker porten la capçalera `X-Access-Code`. Si el codi no és correcte, el Worker respon `401` (excepte el preflight `OPTIONS`).
- Secrets del Worker: `TMDB_TOKEN`, `LASTFM_KEY`, `PODCASTINDEX_KEY`, `PODCASTINDEX_SECRET`, `ACCESS_CODE`. Variable: `ALLOWED_ORIGINS` (separades per comes).
- Memòria cau del Worker: 24 h (`86400` s).
- Idiomes de la interfície: `ca` (per defecte), `es`, `en`. L'idioma de TMDB és `ca-ES`, `es-ES` o `en-US`, amb `en-US` com a alternativa per als camps buits.
- Regió de plataformes: `ES`. Tipus de monetització vàlids: `flatrate`, `free`, `ads`. Lloguer i compra no compten.
- Persistència: només localStorage, amb una clau versionada `recomanador:v1`.
- Cost zero: només plans gratuïts. No s'utilitzen Spotify ni cap LLM.
- Cap text de la interfície escrit directament al codi: tot passa per i18next.

## Review Focus

1. **Una API caiguda** (Last.fm amb error 5xx, per exemple): només la secció d'aquell tipus mostra un error, amb l'opció de tornar-ho a provar. La resta de la pàgina funciona. → Task 8, test `shows per-type error while others render`.
2. **Codi d'accés canviat o incorrecte**: un `401` esborra el codi guardat i torna a la pantalla del codi una sola vegada, sense entrar en un bucle de peticions. → Task 3, test `401 clears code and emits unauthorized once`.
3. **Filtres que no deixen res**: es mostra un estat buit que diu quins filtres treure. La recàrrega de pàgines extra està limitada a 3 rondes. → Task 6, test `stops after 3 extra rounds`, i Task 8, test `empty state lists active filters`.
4. **localStorage corrupte o d'una versió antiga**: es tornen els valors per defecte sense petar. → Task 3, test `corrupt storage returns defaults`.
5. **Dades parcials**: Last.fm retorna un objecte en lloc d'un array quan només hi ha un resultat. TMDB en `ca-ES` pot tenir el títol o la sinopsi buits. Hi ha elements sense any, sense nota o sense imatge. Un element sense un camp només s'exclou si el filtre d'aquell camp està actiu. → Tasks 4 i 6.

---

## Estructura de fitxers

```
recomanador/
  worker/
    wrangler.toml
    src/index.ts            # fetch handler: preflight, accés, encaminament, cau
    src/routes.ts           # llista blanca i construcció de l'URL de destí + capçaleres
    src/podcastindex.ts     # signatura sha1 de Podcast Index
    test/index.test.ts
  web/
    index.html, vite.config.ts
    src/domain/types.ts     # Item, MediaType, Filters, Candidate, Prefs
    src/domain/genres.ts    # gèneres canònics + mapes de cada font (genreMap)
    src/domain/score.ts     # agregació de semblants
    src/domain/filters.ts   # aplicació de filtres + capacitats per tipus
    src/domain/cross.ts     # "També et pot agradar"
    src/api/client.ts       # fetch al Worker amb X-Access-Code, gestió del 401
    src/api/tmdb.ts         # adaptador → Item
    src/api/music.ts        # Last.fm + Deezer → Item
    src/api/podcasts.ts     # Podcast Index (+ iTunes) → Item
    src/api/sources.ts      # interfície Source comuna per tipus
    src/state/prefs.ts      # persistència a localStorage
    src/i18n/{index.ts,ca.json,es.json,en.json}
    src/ui/AccessGate.tsx, Onboarding.tsx, Recommendations.tsx, FiltersBar.tsx, ItemCard.tsx, App.tsx
    src/**/*.test.ts(x)
  .github/workflows/{pages.yml,worker.yml}
  README.md                 # guia de configuració de comptes, claus i secrets
```

## Tipus compartits (definits a la Task 3, a `web/src/domain/types.ts`)

```ts
export type MediaType = 'tv' | 'movie' | 'artist' | 'podcast';
export type Genre = 'action'|'adventure'|'animation'|'comedy'|'crime'|'documentary'|'drama'|'family'|'fantasy'|'history'|'horror'|'music'|'mystery'|'romance'|'scifi'|'thriller'|'war'|'western'|'science'|'society'|'tech'|'business'|'sports'|'news'|'religion'|'health'|'education'
  | 'rock'|'pop'|'hiphop'|'electronic'|'jazz'|'classical'|'folk'|'metal'|'indie'|'latin'|'rnb'|'soundtrack';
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
export interface Prefs { version: 1; uiLang: 'ca'|'es'|'en'; liked: Item[]; dismissed: string[]; filters: Filters; accessCode?: string; onboarded: boolean }
```

---

### Task 1: Inicialització del repo i Worker proxy

**Files:**
- Create: `.gitignore`, `worker/package.json`, `worker/wrangler.toml`, `worker/vitest.config.ts`, `worker/src/index.ts`, `worker/src/routes.ts`, `worker/src/podcastindex.ts`, `worker/test/index.test.ts`

**Interfaces:**
- Produces (HTTP, consumit per la Task 3):
  - `GET /api/tmdb/<path>?<query>` → `https://api.themoviedb.org/3/<path>`, amb `Authorization: Bearer TMDB_TOKEN`. Prefixos de `<path>` permesos: `search/`, `trending/`, `discover/`, `movie/`, `tv/`, `genre/`, `watch/providers/`.
  - `GET /api/lastfm?method=<m>&...` → `https://ws.audioscrobbler.com/2.0/`, afegint `api_key` i `format=json`. Mètodes permesos: `artist.search`, `artist.getSimilar`, `artist.getTopTags`, `artist.getInfo`, `chart.getTopArtists`, `geo.getTopArtists`, `tag.getTopArtists`.
  - `GET /api/deezer/<path>` → `https://api.deezer.com/<path>`. Prefixos: `search/artist`, `artist/`.
  - `GET /api/podcasts/<path>` → `https://api.podcastindex.org/api/1.0/<path>`, amb capçaleres signades. Prefixos: `search/byterm`, `podcasts/trending`, `podcasts/byfeedid`, `episodes/byfeedid`.
  - `GET /api/itunes/search?...` → `https://itunes.apple.com/search`.
  - Exports: `resolveRoute(url: URL, env: Env): { target: string; headers: Record<string,string> } | null` i `podcastIndexHeaders(key: string, secret: string, nowSec: number): Promise<Record<string,string>>`.

- [ ] **Step 1:** `git init` a `recomanador/` (si encara no existeix) i commit de l'spec i del pla. Crear `worker/` amb wrangler, vitest i `@cloudflare/vitest-pool-workers`. A `wrangler.toml`: `name = "recomanador-proxy"` i `[vars] ALLOWED_ORIGINS = "http://localhost:5173"`.
- [ ] **Step 2: Escriure els tests que fallen** a `worker/test/index.test.ts`, amb `fetchMock` per a les APIs externes:
  - `OPTIONS from allowed origin returns 204 with CORS allowing X-Access-Code` (no demana codi)
  - `missing or wrong X-Access-Code returns 401`
  - `disallowed origin gets no Access-Control-Allow-Origin`
  - `unknown route returns 404` (p. ex. `/api/tmdb/account/1`, `/api/lastfm?method=user.getInfo`)
  - `tmdb route forwards with Bearer token and never echoes token in response`
  - `lastfm route appends api_key and format=json`
  - `podcastindex headers: Authorization == sha1(key+secret+date)` (amb `nowSec=1700000000`, comparat amb el sha1 calculat al test, `X-Auth-Date == "1700000000"` i `User-Agent` present)
  - `second identical request is served from cache` (el mock rep una sola crida)
  - `upstream 5xx is passed through with status, not cached`
- [ ] **Step 3:** Executar `cd worker && npx vitest run`. Han de FALLAR.
- [ ] **Step 4:** Implementar `routes.ts`, `podcastindex.ts` (`crypto.subtle.digest('SHA-1')`) i `index.ts`. El codi es compara en temps constant. La clau de cau és l'URL de destí sense secrets, amb `caches.default` i `Cache-Control: max-age=86400`. Només es guarden en cau les respostes 200.
- [ ] **Step 5:** Executar `npx vitest run`. Ha de PASSAR.
- [ ] **Step 6:** Commit `feat(worker): authenticated caching API proxy`.

### Task 2: Esquelet web, i18n i tipus

**Files:**
- Create: `web/` (Vite React TS), `web/src/domain/types.ts` (contingut a dalt), `web/src/i18n/index.ts`, `ca.json`, `es.json`, `en.json`, `web/src/i18n/i18n.test.ts`

**Interfaces:**
- Produces: tots els tipus de `types.ts`. `initI18n(lang: 'ca'|'es'|'en'): void`. `tmdbLocale(lang): 'ca-ES'|'es-ES'|'en-US'`.

- [ ] **Step 1:** Crear el projecte amb `npm create vite@latest web -- --template react-ts`. Instal·lar `@tanstack/react-query i18next react-i18next` i, com a dependències de desenvolupament, `vitest @testing-library/react @testing-library/user-event jsdom`. A `vite.config.ts`: `base: process.env.VITE_BASE ?? '/'` i Vitest amb `environment: 'jsdom'`.
- [ ] **Step 2: Tests que fallen** a `i18n.test.ts`:
  - `all locales have exactly the same keys as ca.json`
  - `tmdbLocale maps ca→ca-ES, es→es-ES, en→en-US`
- [ ] **Step 3:** Executar `cd web && npx vitest run`. Ha de FALLAR.
- [ ] **Step 4:** Implementar-ho i omplir els tres JSON amb totes les claus de text de la UI que fan servir les Tasks 7 i 8: tipus, passos de l'onboarding, filtres, estats buits i d'error, codi d'accés, avisos de "idioma aproximat" (música) i "només sèries i pel·lícules" (plataformes).
- [ ] **Step 5:** Executar `npx vitest run`. Ha de PASSAR.
- [ ] **Step 6:** Commit `feat(web): scaffold, types, i18n`.

### Task 3: Client de l'API i persistència

**Files:**
- Create: `web/src/api/client.ts`, `web/src/state/prefs.ts`, i els seus `.test.ts`

**Interfaces:**
- Consumes: les rutes HTTP de la Task 1, i `Prefs` i `Filters` de la Task 2.
- Produces:
  - `class Unauthorized extends Error`
  - `apiGet<T>(path: string, params?: Record<string,string|number|undefined>): Promise<T>`: base `import.meta.env.VITE_WORKER_URL`, capçalera `X-Access-Code` llegida de les prefs. Si rep un `401`, esborra `accessCode`, crida `onUnauthorized` i llança `Unauthorized`. Si l'estat no és OK, llança `Error`.
  - `setOnUnauthorized(cb: () => void): void`
  - `loadPrefs(): Prefs`, `savePrefs(p: Prefs): void`, `defaultPrefs(): Prefs` (`uiLang` `'ca'`, `onboarded` false, filtres buits).

- [ ] **Step 1: Tests que fallen:**
  - `sends X-Access-Code header`
  - `401 clears code and emits unauthorized once` (amb dues crides concurrents que reben 401, el callback només es crida 1 vegada)
  - `undefined params are omitted from query string`
  - `corrupt storage returns defaults` (JSON invàlid, `version: 0`, camps que falten)
  - `save then load roundtrips`
- [ ] **Step 2:** Executar `npx vitest run src/api src/state`. Ha de FALLAR.
- [ ] **Step 3:** Implementar-ho.
- [ ] **Step 4:** Executar-ho de nou. Ha de PASSAR.
- [ ] **Step 5:** Commit `feat(web): api client and prefs storage`.

### Task 4: Gèneres canònics i adaptadors de les fonts

**Files:**
- Create: `web/src/domain/genres.ts`, `web/src/api/sources.ts`, `tmdb.ts`, `music.ts`, `podcasts.ts`, tests amb fixtures JSON a `web/src/api/__fixtures__/`

**Interfaces:**
- Consumes: `apiGet` i `tmdbLocale`.
- Produces:
  - `genres.ts`: `tmdbGenreToCanonical: Record<number, Genre[]>` (tots els gèneres de pel·lícula i sèrie de TMDB, inclosos els de TV com 10759 i 10765), `lastfmTagToGenre(tag: string): Genre | undefined` (normalitzant minúscules, guions i espais), `podcastCategoryToGenre(cat: string): Genre | undefined`, `languageFromTags(tags: string[]): string | undefined` (`catalan`→`ca`, `spanish`/`espanol`→`es`, `english`/`british`/`american`→`en`, `french`→`fr`, `italian`→`it`, `german`→`de`, `portuguese`/`brazilian`→`pt`, `japanese`→`ja`, `korean`/`k-pop`→`ko`), `genreQueries: Record<Genre, { tmdb?: number[]; lastfmTag?: string; podcastCategory?: string }>`.
  - `sources.ts`:
    ```ts
    export interface Source {
      type: MediaType;
      popular(lang: UiLang, page: number): Promise<Item[]>;
      search(q: string, lang: UiLang): Promise<Item[]>;
      similar(item: Item, lang: UiLang): Promise<Item[]>;
      byGenres(genres: Genre[], lang: UiLang, page: number, filters?: Filters): Promise<Item[]>;
      providers?(item: Item): Promise<number[]>; // només tv/movie: ids de provider ES amb flatrate|free|ads
    }
    export const sources: Record<MediaType, Source>;
    ```
  - `tmdb.ts`: `tvSource` i `movieSource`. `similar` = `/recommendations` i, si n'hi ha menys de 10, s'hi afegeix `/similar`. `byGenres` fa servir `discover`, i si hi ha `filters.providers` afegeix `with_watch_providers`, `watch_region=ES` i `with_watch_monetization_types=flatrate|free|ads`. Imatge: `https://image.tmdb.org/t/p/w342<poster_path>`. Si el títol arriba buit, es repeteix la crida amb `en-US`.
  - `music.ts`: `artistSource`. `id` = nom de l'artista (Last.fm). Gèneres i idioma a partir de `artist.getTopTags`. Imatge i `previewUrl` de Deezer `search/artist?q=`, agafant el primer resultat amb el nom exacte sense distingir majúscules, i sense imatge si no n'hi ha cap.
  - `podcasts.ts`: `podcastSource`. Podcast Index i, si falla, iTunes (`media=podcast&country=ES`). `durationMin` = mitjana de les durades dels 10 últims episodis, calculada de forma mandrosa (`ensureDuration(item): Promise<Item>`). `similar` = `byGenres(item.genres)` filtrat pel mateix idioma, traient-ne l'element original.
- [ ] **Step 1: Tests que fallen** (amb `apiGet` mockejat i fixtures):
  - `tmdb maps movie result to Item with canonical genres, year, rating, poster url`
  - `tmdb falls back to en-US when ca-ES title is empty`
  - `tmdb providers returns only flatrate/free/ads ids for ES`
  - `lastfm single-object response is treated as array` (`similarartists.artist` com a objecte)
  - `artist language comes from tags; unknown when no language tag`
  - `artist without deezer match has no image`
  - `podcast similar excludes source item and keeps language`
  - `podcastindex failure falls back to itunes`
  - `every Genre has an entry in genreQueries with at least one target`
- [ ] **Step 2:** Executar `npx vitest run src/api src/domain/genres`. Ha de FALLAR.
- [ ] **Step 3:** Implementar-ho.
- [ ] **Step 4:** Executar-ho de nou. Ha de PASSAR.
- [ ] **Step 5:** Commit `feat(web): source adapters and canonical genres`.

### Task 5: Puntuació i creuament entre tipus

**Files:**
- Create: `web/src/domain/score.ts`, `web/src/domain/cross.ts`, i els seus tests

**Interfaces:**
- Consumes: `Item`, `Candidate`, `Genre` i `genreQueries`.
- Produces:
  - `scoreCandidates(liked: Item[], similarByLiked: Map<string, Item[]>, dismissed: Set<string>): Candidate[]`, ordenat de més a menys puntuació.
  - `topGenres(liked: Item[], n: number): Genre[]`
  - `crossTargets(liked: Item[], target: MediaType): Genre[]`: els gèneres més freqüents dels gustos dels altres tipus que tenen una consulta per a `target` a `genreQueries`, com a màxim 3.

  Puntuació (algorisme que els tests no fixen del tot):
  ```
  per a cada liked L i cada candidat C a similarByLiked[L.key] en posició i (0-based):
      score[C] += 1 / (1 + i*0.1)        // aparicions repetides sumen
      because[C] ∪= L.key
  score[C] += 0.3 * C.popularity + 0.02 * (C.rating ?? 5)
  excloure C si C.key ∈ liked keys o ∈ dismissed
  ```
- [ ] **Step 1: Tests que fallen:**
  - `candidate similar to two liked items outranks one similar to one`
  - `liked and dismissed items are excluded`
  - `because lists every liked item that produced the candidate`
  - `crossTargets for liked crime tv returns crime for podcast`
  - `crossTargets ignores liked items of the target type itself`
  - `empty liked returns empty candidates and no cross targets`
- [ ] **Step 2:** Executar-los. Han de FALLAR.
- [ ] **Step 3:** Implementar-ho.
- [ ] **Step 4:** Executar-los de nou. Han de PASSAR.
- [ ] **Step 5:** Commit `feat(web): scoring and cross-type targets`.

### Task 6: Filtres i completar resultats

**Files:**
- Create: `web/src/domain/filters.ts`, `web/src/domain/recommend.ts`, i els seus tests

**Interfaces:**
- Consumes: `Candidate`, `Filters`, `Source` i `scoreCandidates`.
- Produces:
  - `filterCapabilities: Record<MediaType, Set<keyof Filters>>`. `providers` només per a tv i movie. `minRating` per a tv i movie. `duration` per a movie, tv i podcast. `languages`, `genres` i any per a tots.
  - `durationBucket(item: Item): Duration | undefined`. Pel·lícula: `<90` short, `>120` long, i medium entremig. Sèrie (per `seasons`): `≤2` short, `≥5` long. Podcast (`durationMin`): `<30` short, `>60` long. Artista: `undefined`.
  - `applyFilters(cands: Candidate[], f: Filters, providersOf: (key: string) => number[] | undefined): Candidate[]`. Els filtres que el tipus no admet s'ignoren. Un element sense el camp que el filtre necessita només s'exclou si aquell filtre està actiu.
  - `recommend(type: MediaType, prefs: Prefs, lang: UiLang, want = 20): Promise<{ items: Candidate[]; exhausted: boolean }>`. Flux:
    1. `similar` per a cada gust d'aquell tipus, amb `scoreCandidates`.
    2. Si no hi ha gustos d'aquell tipus, `byGenres(topGenres(liked de tots els tipus))`, i si encara està buit, `popular`.
    3. Es carreguen els proveïdors (només si el filtre està actiu) i les durades dels podcasts (només si el filtre està actiu) per als 40 primers.
    4. `applyFilters`.
    5. Si en queden menys de `want`, es fa una ronda més de `byGenres` (passant `filters` a TMDB) amb la pàgina següent, fins a **3 rondes**. Si no n'hi ha prou, `exhausted=true`.
  - `recommendCross(prefs, lang): Promise<Candidate[]>`: per a cada tipus amb `crossTargets` no buit, `byGenres`, i 4 elements per tipus, amb `because` = els gèneres.
- [ ] **Step 1: Tests que fallen** (amb fonts falses):
  - `language filter keeps only matching; artist without language excluded only when filter active`
  - `providers filter ignored for artist and podcast`
  - `provider filter keeps tv with flatrate provider id, drops one with none`
  - `durationBucket thresholds 89/90/120/121 minutes`
  - `year range inclusive`
  - `no liked of type falls back to byGenres of other types' top genres, then popular`
  - `stops after 3 extra rounds` (la font falsa sempre retorna elements que no passen el filtre: `byGenres` es crida exactament 3 vegades i `exhausted === true`)
- [ ] **Step 2:** Executar-los. Han de FALLAR.
- [ ] **Step 3:** Implementar-ho.
- [ ] **Step 4:** Executar-los de nou. Han de PASSAR.
- [ ] **Step 5:** Commit `feat(web): filters and recommendation pipeline`.

### Task 7: Pantalla del codi d'accés i diàleg inicial

**Files:**
- Create: `web/src/ui/App.tsx`, `AccessGate.tsx`, `Onboarding.tsx`, `ItemCard.tsx`, i els seus tests. Modify: `web/src/main.tsx`

**Interfaces:**
- Consumes: `loadPrefs`, `savePrefs`, `setOnUnauthorized`, `sources` i i18n.
- Produces: `<App/>`, que decideix què es mostra: sense `accessCode` → `AccessGate`; sense `onboarded` → `Onboarding`; en cas contrari → `Recommendations` (Task 8). `<Onboarding initial={Item[]} onDone={(liked: Item[]) => void} />`, reutilitzable per editar els gustos. `<ItemCard item candidate? selected? onToggle? onLike? onDismiss? />`.

- [ ] **Step 1: Tests que fallen** (Testing Library, amb les fonts mockejades):
  - `access gate stores code and proceeds; unauthorized event returns to gate`
  - `onboarding steps tv→movie→artist→podcast, each skippable`
  - `finish disabled until at least 1 item selected in total`
  - `search results replace popular grid while query non-empty (debounced 300ms)`
  - `selection persists when moving between steps and when reopening with initial`
  - `language selector switches UI text`
- [ ] **Step 2:** Executar-los. Han de FALLAR.
- [ ] **Step 3:** Implementar-ho. La graella de portades té selecció visible i el selector d'idioma és a la capçalera. L'estil (tema fosc, tipus catàleg) el decideix el constructor.
- [ ] **Step 4:** Executar-los de nou. Han de PASSAR.
- [ ] **Step 5:** Commit `feat(web): access gate and onboarding`.

### Task 8: Pantalla de recomanacions i filtres

**Files:**
- Create: `web/src/ui/Recommendations.tsx`, `FiltersBar.tsx`, i els seus tests

**Interfaces:**
- Consumes: `recommend`, `recommendCross`, `filterCapabilities`, `ItemCard`, `Onboarding`, prefs i TanStack Query (una query per tipus, `queryKey: ['rec', type, lang, likedKeys, dismissed, filters]`).
- Produces: `<Recommendations prefs onPrefsChange />`.

- [ ] **Step 1: Tests que fallen:**
  - `shows per-type error while others render` (la font d'artistes falla i la de sèries no)
  - `like adds item to liked, persists, and refetches`
  - `dismiss hides item and persists across reload`
  - `filter controls not applicable to current type are disabled with hint` (plataformes a música)
  - `empty state lists active filters` (quan `items` és buit i `exhausted`)
  - `because line shows liked title(s)`
  - `cross section shows items of other types`
  - `edit tastes reopens onboarding with current liked`
- [ ] **Step 2:** Executar-los. Han de FALLAR.
- [ ] **Step 3:** Implementar-ho. Hi ha pestanyes per tipus i la secció "També et pot agradar" a sota. `FiltersBar` té:
  - un selector múltiple d'idiomes i un de gèneres (els gèneres del tipus actual)
  - xips de plataforma amb els proveïdors ES de TMDB (`watch/providers/tv?watch_region=ES`) i el logo
  - un rang d'anys
  - una nota mínima
  - un selector de durada
  - un avís d'"idioma aproximat" a música
  
  Els filtres es guarden a les prefs.
- [ ] **Step 4:** Executar `npx vitest run`. Tota la suite ha de PASSAR. Després, `npm run build` sense errors.
- [ ] **Step 5:** Verificació manual: `npx wrangler dev` a `worker/` amb `.dev.vars` (al `.gitignore`), i `VITE_WORKER_URL=http://localhost:8787 npm run dev` a `web/`. Fer el recorregut complet: codi → diàleg → recomanacions → filtres. Comprovar també que el bundle no conté cap clau: `grep -r "<TMDB_TOKEN>" web/dist` no ha de trobar res.
- [ ] **Step 6:** Commit `feat(web): recommendations view and filters`.

### Task 9: Desplegament i guia de configuració

**Files:**
- Create: `.github/workflows/pages.yml`, `.github/workflows/worker.yml`, `README.md`

**Interfaces:**
- Consumes: GitHub Secrets `TMDB_TOKEN`, `LASTFM_KEY`, `PODCASTINDEX_KEY`, `PODCASTINDEX_SECRET`, `ACCESS_CODE`, `CLOUDFLARE_API_TOKEN` i `CLOUDFLARE_ACCOUNT_ID`, i la variable de repo `WORKER_URL`.

- [ ] **Step 1:** `worker.yml`. S'activa amb un push a `main` que toqui `worker/**`. Executa els tests, després `wrangler deploy --var ALLOWED_ORIGINS:https://<owner>.github.io,http://localhost:5173` (amb el propietari tret de `github.repository_owner`) i, finalment, `wrangler secret put` per a cada secret, llegint-lo de `secrets.*` per stdin.
- [ ] **Step 2:** `pages.yml`. S'activa amb un push a `main` que toqui `web/**`. Executa els tests i fa el build amb `VITE_BASE=/${{ github.event.repository.name }}/` i `VITE_WORKER_URL=${{ vars.WORKER_URL }}`. Després `actions/upload-pages-artifact` i `actions/deploy-pages`. Cal un `404.html` copiat de `index.html` (la SPA no té rutes, però així queda cobert).
- [ ] **Step 3:** `README.md` en català, amb una guia pas a pas:
  1. Crear el repo.
  2. Obtenir les claus: TMDB (Read Access Token), Last.fm (API key), Podcast Index (key + secret).
  3. Crear el compte de Cloudflare i un API token amb la plantilla "Edit Cloudflare Workers", i trobar l'Account ID.
  4. Afegir cada secret a GitHub.
  5. Fer el primer desplegament del Worker i desar el seu URL com a variable `WORKER_URL`.
  6. Activar Pages amb la font "GitHub Actions".
  7. Compartir l'URL i el codi d'accés.
  8. Desenvolupament local amb `.dev.vars`.
- [ ] **Step 4:** Verificar que els dos workflows són YAML vàlids (amb `npx --yes @action-validator/cli` o similar). Si no es pot executar, revisar-los a mà i dir-ho a l'usuari.
- [ ] **Step 5:** Commit `chore: deploy workflows and setup guide`.
