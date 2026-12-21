# Recomanador de sèries, pel·lícules, música i podcasts — Disseny

Data: 2026-12-21

## Intenció i per què

Una web per a ús personal i per compartir amb amics que, a partir del que t'ha agradat, et recomana sèries, pel·lícules, música (artistes) i podcasts. La prioritat és que funcioni bé i sigui còmoda d'utilitzar, no que escali ni que tingui comptes d'usuari.

## Objectius

- **Diàleg inicial (onboarding)** per triar el que t'agrada, organitzat per tipus: Sèries → Pel·lícules → Música → Podcasts.
  - Cada pas té una graella de portades populars on pots clicar per seleccionar, i un cercador per trobar qualsevol títol o artista.
  - Tot és opcional: pots saltar tipus sencers. Només cal un element seleccionat en total.
  - El diàleg es pot tornar a obrir més tard per editar els gustos.
- **Pantalla de recomanacions**:
  - Pestanyes o seccions per tipus amb recomanacions del mateix tipus.
  - Una secció "També et pot agradar" amb elements d'altres tipus, calculada amb un mapa de gèneres i etiquetes (sense IA).
  - Cada recomanació mostra portada, títol, any, gèneres, un motiu breu ("Perquè t'agrada X") i un enllaç extern (TMDB, Last.fm/Deezer o Apple Podcasts).
  - Accions per element: "M'agrada" (s'afegeix als gustos i recalcula) i "No m'interessa" (s'amaga per sempre).
- **Filtres**, aplicats en directe:
  - Idioma original
  - Gènere
  - On es pot veure a Espanya (Netflix, HBO Max, Prime Video, Disney+, Filmin, Movistar+, Apple TV+...), només per a sèries i pel·lícules
  - Any o dècada (rang)
  - Valoració mínima
  - Durada: pel·lícules curtes/llargues, sèries per nombre de temporades, podcasts per durada mitjana dels episodis
  - Els filtres que no tenen sentit per a un tipus es desactiven per a aquell tipus.
- **Interfície en català, castellà i anglès**, amb selector d'idioma. El català és l'idioma per defecte. Les dades de TMDB es demanen en l'idioma de la interfície (`ca-ES`, `es-ES`, `en-US`), amb l'anglès com a alternativa si falten.
- **Persistència al navegador** (localStorage): gustos, elements descartats, filtres i idioma. No hi ha comptes.

## No objectius

- No hi ha comptes, login ni sincronització entre dispositius.
- No es fan recomanacions amb IA ni LLM.
- No es fa recomanació a nivell de cançó individual: la unitat de música és l'artista.
- No es reprodueix contingut, més enllà de les previsualitzacions de 30 s de Deezer si estan disponibles.

## Anti-objectius (seria un fracàs encara que funcionés)

- Que les claus d'API siguin visibles al navegador o estiguin al repositori.
- Que el diàleg sigui llarg o obligatori: s'ha de poder arribar a recomanacions en menys d'un minut.
- Que la web quedi trencada en blanc si una API falla. Cada tipus ha de fallar per separat, amb un missatge.

## Restriccions

- **Frontend**: lloc estàtic a GitHub Pages, desplegat amb GitHub Actions.
- **Claus**: viuen a GitHub Secrets i s'injecten al Cloudflare Worker durant el desplegament (`wrangler secret`). El navegador només parla amb el Worker i mai veu les claus. El build del frontend no conté cap clau, només l'URL del Worker.
- **Cost**: zero. Es fan servir els plans gratuïts de TMDB, Last.fm, Podcast Index, Cloudflare Workers i GitHub Pages.
- **Spotify ha retirat les recomanacions i els artistes relacionats** per a apps noves (novembre de 2024), així que no s'utilitza.

## Fonts de dades

| Tipus | Catàleg i cerca | Semblants | Imatges | Filtres disponibles |
|---|---|---|---|---|
| Sèries / Pel·lícules | TMDB `search`, `trending`, `discover` | TMDB `/{id}/recommendations` i `/similar` | Pòsters de TMDB | idioma (`original_language`), gèneres, any, `vote_average`, durada (`runtime` / `number_of_seasons`), plataformes ES (`watch/providers`, regió `ES`) |
| Música (artistes) | Last.fm `artist.search`, `chart.getTopArtists` (i `geo.getTopArtists` per a Espanya) | Last.fm `artist.getSimilar` | Deezer `search/artist` (Last.fm ja no dona fotos) | gènere (`toptags` de Last.fm), idioma aproximat (etiquetes "catalan", "spanish", "english"...), dècada (etiquetes "80s"... o el primer àlbum de Deezer) |
| Podcasts | Podcast Index `search/byterm`, `podcasts/trending` (amb iTunes Search com a alternativa) | No hi ha endpoint de "semblants": mateixa categoria i idioma, ordenats per popularitat | Imatge del feed | idioma (`language`), categoria, durada mitjana dels episodis (`episodes/byfeedid`) |

**Limitacions que cal mostrar a la interfície:** a música, l'idioma és aproximat. El filtre de plataformes només s'aplica a sèries i pel·lícules.

## Algorisme de recomanació

1. **Dins del mateix tipus.** Per a cada element que t'agrada, es demanen els seus semblants a la font corresponent. Es puntuen agregant: un candidat que surt per a diversos dels teus gustos puja. Se sumen també la seva puntuació i la popularitat, amb poc pes. Es treuen els que ja t'agraden i els descartats. Es guarda quin dels teus gustos l'ha originat, per mostrar el motiu.
2. **Si un tipus està buit** (no hi has triat res), es fa servir `discover` o la cerca per categoria a partir dels gèneres que dominen en els altres tipus. Si tampoc n'hi ha, es mostren els populars.
3. **Entre tipus diferents ("També et pot agradar").** Hi ha una taula estàtica (`genreMap`) que relaciona gèneres de TMDB, etiquetes de Last.fm i categories de podcasts. Per exemple: Crime/Thriller → true crime; Sci-Fi → synthwave, electronic i podcasts de ciència; Documentary → podcasts de societat i història. Els teus gèneres més freqüents es tradueixen a consultes dels altres tipus.
4. **Els filtres s'apliquen després de puntuar.** Si en queden pocs, es demanen més pàgines o candidats.
5. **Memòria cau.** Les respostes es guarden al Worker (Cache API, uns 24 h) i també al client (sessionStorage) per no esgotar els límits de les APIs.

## Filtre de plataformes (decisió de l'usuari)

- Un títol compta com a disponible a Espanya si apareix a TMDB `watch/providers` (regió `ES`) com a **`flatrate`** (inclòs en una subscripció) o **`free`/`ads`** (gratis, amb anuncis o sense). El lloguer i la compra no compten.
- Quan el filtre està actiu, s'amaguen els títols sense dades de plataforma per a Espanya.
- Implementació (decisió del constructor): els proveïdors es consulten només per als candidats que es mostraran, amb memòria cau. Si en queden pocs, es completa amb `discover` fent servir `with_watch_providers` + `watch_region=ES` + `with_watch_monetization_types=flatrate|free|ads`, a partir dels gèneres dels teus gustos.

## Accés al Worker (decisió de l'usuari)

- El Worker demana un **codi d'accés compartit** a la capçalera `X-Access-Code`. El codi es guarda com a secret del Worker, i qualsevol petició sense el codi correcte rep un `401`.
- La web el demana una sola vegada (pantalla senzilla abans del diàleg inicial), el guarda a localStorage i el torna a demanar si rep un `401`.

## Configuració inicial (s'ha de preveure al pla)

No consta que existeixin el repositori de GitHub, el compte de Cloudflare ni les claus d'API. El pla ha d'incloure un pas guiat per crear-los: TMDB (Read Access Token), Last.fm (API key), Podcast Index (key + secret) i Cloudflare (API token per a wrangler). També cal desar-los a GitHub Secrets juntament amb el codi d'accés. La web es publica a `<usuari>.github.io/<repo>`: la base de Vite i l'origen permès al CORS es configuren a partir del nom del repositori.

## Arquitectura

```
Navegador (React SPA a GitHub Pages)
   │  fetch https://<worker>/api/{tmdb|lastfm|deezer|podcasts}/...
   ▼
Cloudflare Worker (proxy)
   - afegeix les claus (TMDB bearer, clau de Last.fm, signatura de Podcast Index)
   - llista blanca de rutes permeses (no és un proxy obert)
   - CORS limitat a l'origen de GitHub Pages (i a localhost per desenvolupar)
   - memòria cau
   ▼
TMDB · Last.fm · Deezer · Podcast Index / iTunes
```

**Monorepo**: `web/` (Vite + React + TypeScript) i `worker/` (Cloudflare Worker en TypeScript amb wrangler). Hi ha un workflow d'Actions per a cada part.

## Enfocaments considerats

- **React + Vite + TypeScript (triat).** Encaixa bé amb el diàleg de diversos passos, els filtres en directe i la internacionalització. És l'ecosistema més gran i el més fàcil de fer créixer.
- **HTML + JS sense framework.** Ocupa menys, però gestionar a mà l'estat, els filtres i les traduccions es complica ràpid. Descartat.
- **Svelte + Vite.** Requereix menys codi, però hi ha menys llibreries i exemples. Descartat a favor de React.

Per a les claus es van considerar dues opcions. Injectar-les al build des de GitHub Secrets era més senzill, però les deixava visibles al navegador, i per això es va descartar. Es va triar el Worker com a proxy.

## Decisions preses per l'usuari

- Ús personal i amb amics. Dades d'APIs reals. Recomanacions dins del mateix tipus més "També et pot agradar" entre tipus.
- Persistència al navegador. Diàleg amb cercador i populars, tot opcional.
- Filtres: idioma, gènere, plataforma, any o dècada, valoració i durada. Entre tipus es fa per gèneres, no amb IA.
- Interfície en ca/es/en. Allotjament a GitHub Pages amb un Cloudflare Worker. Frontend amb React + Vite.

## Decisions preses pel dissenyador (revisa-les)

- **Música**: Last.fm per a la similitud i Deezer per a les imatges, perquè Spotify ja no ofereix recomanacions a apps noves.
- **Podcasts**: Podcast Index com a font principal i iTunes Search com a alternativa.
- **Català per defecte**, amb TMDB en l'idioma de la interfície i l'anglès com a alternativa.
- **Accions "M'agrada" i "No m'interessa"** a cada recomanació.
- **Memòria cau** de 24 h al Worker.
- **Pas de configuració inicial** inclòs al pla, perquè no consta que hi hagi comptes creats.

## Decisions que queden per al constructor

- La llibreria d'estat i de dades (per exemple TanStack Query) i la d'internacionalització (per exemple i18next).
- L'estil visual i la llibreria de components, amb un disseny fosc tipus "catàleg de portades" com a punt de partida suggerit.
- El contingut detallat de `genreMap` i els pesos exactes de la puntuació.
- L'estructura de tests: lògica de puntuació i filtres amb tests unitaris, i el Worker amb tests de les rutes.
- Les mides de pàgina i quants candidats es demanen per element.
