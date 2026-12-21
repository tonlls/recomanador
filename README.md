# Recomanador

Web estàtica (GitHub Pages) que recomana sèries, pel·lícules, artistes i podcasts a partir dels teus gustos. Les claus de les APIs viuen en un Cloudflare Worker (`worker/`) i el navegador no les veu mai. La web (`web/`) és una SPA en React.

Tot funciona amb plans gratuïts.

## Configuració pas a pas

### 1. Crear el repositori

Crea un repositori a GitHub (per exemple `recomanador`) i puja-hi aquest codi a la branca `main`.

### 2. Obtenir les claus de les APIs

- **TMDB**: crea un compte a themoviedb.org i ves a *Settings → API*. Copia el **"API Read Access Token"** (el token llarg, no la "API Key"). Serà `TMDB_TOKEN`.
- **Last.fm**: crea una aplicació a <https://www.last.fm/api/account/create>. Copia l'**API key**. Serà `LASTFM_KEY`.
- **Podcast Index**: registra't a <https://api.podcastindex.org> i rebràs una **key** i un **secret** per correu. Seran `PODCASTINDEX_KEY` i `PODCASTINDEX_SECRET`.

### 3. Compte de Cloudflare

1. Crea un compte gratuït a cloudflare.com.
2. Ves a *My Profile → API Tokens → Create Token* i tria la plantilla **"Edit Cloudflare Workers"**. Copia el token. Serà `CLOUDFLARE_API_TOKEN`.
3. Troba l'**Account ID** (barra lateral de *Workers & Pages*, o a la pàgina principal del compte). Serà `CLOUDFLARE_ACCOUNT_ID`.

### 4. Afegir els secrets a GitHub

Al repositori: *Settings → Secrets and variables → Actions → New repository secret*. Crea aquests set secrets:

| Secret | Valor |
| --- | --- |
| `TMDB_TOKEN` | API Read Access Token de TMDB |
| `LASTFM_KEY` | API key de Last.fm |
| `PODCASTINDEX_KEY` | key de Podcast Index |
| `PODCASTINDEX_SECRET` | secret de Podcast Index |
| `ACCESS_CODE` | el codi d'accés (vegeu el pas 7) |
| `CLOUDFLARE_API_TOKEN` | token de Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID de Cloudflare |

### 5. Primer desplegament del Worker

1. Ves a *Actions → Deploy Worker → Run workflow* (o fes un push a `main` que toqui `worker/`).
2. El workflow executa els tests, desplega el Worker i en puja els secrets. Permet els orígens `https://<propietari>.github.io` i `http://localhost:5173`.
3. Copia l'URL del Worker (surt als logs de `wrangler deploy`, del tipus `https://recomanador-proxy.<subdomini>.workers.dev`).
4. Desa'l a *Settings → Secrets and variables → Actions → Variables* com a variable de repositori `WORKER_URL`.

Nota: el primer push a `main` pot fallar mentre no existeixin tots els secrets i la variable `WORKER_URL`. Quan els tinguis, torna a executar el workflow amb *Run workflow* (`workflow_dispatch`).

Si uses un domini propi per a la web, actualitza `ALLOWED_ORIGINS` (a `worker.yml`) perquè inclogui aquest origen.

### 6. Activar GitHub Pages

*Settings → Pages → Build and deployment → Source: **GitHub Actions***. Després executa *Actions → Deploy Pages → Run workflow* (o fes un push a `main` que toqui `web/`). La web quedarà a `https://<propietari>.github.io/<repositori>/`. Si el repositori es diu `<propietari>.github.io`, es serveix a l'arrel (`https://<propietari>.github.io/`).

### 7. Compartir l'URL i el codi d'accés

Tria un `ACCESS_CODE` llarg i difícil d'endevinar (per exemple 4 paraules aleatòries) i desa'l com a secret (pas 4). Comparteix amb les persones de confiança l'URL de la web i el codi, per un canal privat. Cada persona l'introdueix una sola vegada: el navegador el recorda. Per canviar-lo, actualitza el secret `ACCESS_CODE` i torna a executar *Deploy Worker*; tothom haurà d'introduir el nou codi.

### 8. Desenvolupament local

Worker: crea `worker/.dev.vars` (està al `.gitignore`):

```
TMDB_TOKEN=...
LASTFM_KEY=...
PODCASTINDEX_KEY=...
PODCASTINDEX_SECRET=...
ACCESS_CODE=...
```

```
cd worker && npm ci && npx wrangler dev   # escolta a http://localhost:8787
```

Web: crea `web/.env.local`:

```
VITE_WORKER_URL=http://localhost:8787
```

```
cd web && npm ci && npm run dev           # http://localhost:5173
```

Tests: `npx vitest run` a `worker/` i a `web/`.

## Limitacions

- L'idioma de la música és aproximat: es dedueix de les etiquetes (tags) de Last.fm.
- El filtre de plataformes només s'aplica a sèries i pel·lícules.
- Les recomanacions de podcasts es basen en categoria i idioma.
- La memòria cau de la vora de Cloudflare (`caches.default`) no fa res als subdominis `*.workers.dev`; només funciona amb un domini propi. Amb `workers.dev`, qui t'estalvia quota és la memòria cau del navegador.

## Atribució

This product uses the TMDB API but is not endorsed or certified by TMDB.
