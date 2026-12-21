import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          bindings: {
            TMDB_TOKEN: 'fake-tmdb-token',
            LASTFM_KEY: 'fake-lastfm-key',
            PODCASTINDEX_KEY: 'fake-pi-key',
            PODCASTINDEX_SECRET: 'fake-pi-secret',
            ACCESS_CODE: 'good-code',
            ALLOWED_ORIGINS: 'http://localhost:5173,https://user.github.io',
          },
        },
      },
    },
  },
});
