import { beforeEach, describe, expect, it, vi } from 'vitest'
import discover from './__fixtures__/tmdb-movie-discover.json'
import caEmpty from './__fixtures__/tmdb-movie-ca-empty.json'
import en from './__fixtures__/tmdb-movie-en.json'
import providers from './__fixtures__/tmdb-watch-providers.json'

vi.mock('./client', async (orig) => ({ ...(await orig<typeof import('./client')>()), apiGet: vi.fn() }))
import { apiGet } from './client'
import { ensureDetails, listProviders, movieSource, tvSource } from './tmdb'

const get = vi.mocked(apiGet)
beforeEach(() => { get.mockReset() })

describe('tmdb', () => {
  it('tmdb maps movie result to Item with canonical genres, year, rating, poster url', async () => {
    get.mockResolvedValue(discover)
    const [m, sw] = await movieSource.popular('ca', 1)
    expect(get.mock.calls[0][0]).toBe('/api/tmdb/trending/movie/week')
    expect(get.mock.calls[0][1]).toMatchObject({ language: 'ca-ES', page: 1 })
    expect(m).toMatchObject({
      key: 'movie:603', type: 'movie', id: '603', title: 'Matrix', year: 1999, rating: 8.2, language: 'en',
      image: 'https://image.tmdb.org/t/p/w342/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg',
      url: 'https://www.themoviedb.org/movie/603', popularity: 1,
    })
    expect(m.genres).toEqual(['action', 'scifi'])
    expect(sw.image).toBeUndefined()
    expect(sw.popularity).toBeCloseTo(0.5)
  })

  it('tmdb falls back to en-US when ca-ES title is empty', async () => {
    get.mockImplementation(async (_p, params) => (params?.language === 'en-US' ? en : caEmpty))
    const [it1] = await movieSource.search('fight', 'ca')
    expect(it1.title).toBe('Fight Club')
    expect(get.mock.calls.map((c) => c[1]?.language)).toEqual(['ca-ES', 'en-US'])
  })

  it('tmdb providers returns only flatrate/free/ads ids for ES', async () => {
    get.mockResolvedValue(providers)
    const ids = await movieSource.providers!({ key: 'movie:603', type: 'movie', id: '603', title: 'x', genres: [], popularity: 0, url: '' })
    expect(get.mock.calls[0][0]).toBe('/api/tmdb/movie/603/watch/providers')
    expect(ids.sort((a, b) => a - b)).toEqual([8, 119, 300, 541])
  })

  it('similar adds /similar when recommendations are fewer than 10, excluding self', async () => {
    get.mockImplementation(async (p) => (p.endsWith('/recommendations') ? discover : { results: [{ id: 603, name: 'self', first_air_date: '2000-01-01', genre_ids: [], popularity: 1 }, { id: 9, name: 'Other', first_air_date: '', genre_ids: [10759], popularity: 2 }] }))
    const res = await tvSource.similar({ key: 'tv:603', type: 'tv', id: '603', title: 't', genres: [], popularity: 0, url: '' }, 'en')
    expect(get.mock.calls.map((c) => c[0])).toEqual(['/api/tmdb/tv/603/recommendations', '/api/tmdb/tv/603/similar'])
    expect(res.map((r) => r.id)).toEqual(['11', '9'])
    expect(res.find((r) => r.id === '603')).toBeUndefined()
    expect(res.find((r) => r.id === '9')?.year).toBeUndefined()
  })

  it('byGenres uses discover with provider params', async () => {
    get.mockResolvedValue({ results: [] })
    await tvSource.byGenres(['action'], 'es', 2, { languages: [], genres: [], providers: [8, 119] })
    const [path, params] = get.mock.calls[0]
    expect(path).toBe('/api/tmdb/discover/tv')
    expect(params).toMatchObject({ with_genres: '28|10759', page: 2, language: 'es-ES', watch_region: 'ES', with_watch_providers: '8|119', with_watch_monetization_types: 'flatrate|free|ads' })
  })

  it('ensureDetails sets runtime for movie and seasons for tv', async () => {
    const base = { title: 'x', genres: [], popularity: 0, url: '' }
    get.mockResolvedValueOnce({ runtime: 136 })
    const m = await ensureDetails({ ...base, key: 'movie:603', type: 'movie', id: '603' })
    expect(get.mock.calls[0][0]).toBe('/api/tmdb/movie/603')
    expect(m.durationMin).toBe(136)
    get.mockResolvedValueOnce({ number_of_seasons: 4 })
    const t = await ensureDetails({ ...base, key: 'tv:1', type: 'tv', id: '1' })
    expect(get.mock.calls[1][0]).toBe('/api/tmdb/tv/1')
    expect(t.seasons).toBe(4)
    expect(await ensureDetails(m)).toBe(m)
    expect(get).toHaveBeenCalledTimes(2)
    get.mockRejectedValueOnce(new Error('x'))
    const bad = { ...base, key: 'movie:2', type: 'movie' as const, id: '2' }
    expect(await ensureDetails(bad)).toBe(bad)
  })

  it('movie byGenres maps duration to with_runtime params', async () => {
    get.mockResolvedValue({ results: [] })
    const f = (duration: 'short' | 'medium' | 'long') => ({ languages: [], genres: [], providers: [], duration })
    await movieSource.byGenres(['action'], 'en', 1, f('short'))
    await movieSource.byGenres(['action'], 'en', 1, f('medium'))
    await movieSource.byGenres(['action'], 'en', 1, f('long'))
    const p = get.mock.calls.map((c) => c[1])
    expect(p[0]).toMatchObject({ 'with_runtime.lte': 89 })
    expect(p[0]).not.toHaveProperty('with_runtime.gte')
    expect(p[1]).toMatchObject({ 'with_runtime.gte': 90, 'with_runtime.lte': 120 })
    expect(p[2]).toMatchObject({ 'with_runtime.gte': 121 })
    expect(p[2]).not.toHaveProperty('with_runtime.lte')
  })

  it('byGenres with no mappable genre returns empty', async () => {
    expect(await tvSource.byGenres(['rock'], 'en', 1)).toEqual([])
    expect(get).not.toHaveBeenCalled()
  })

  it('listProviders maps ES watch providers with logo url', async () => {
    get.mockResolvedValue({ results: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/n.png' }, { provider_id: 9, provider_name: 'NoLogo' }] })
    const r = await listProviders('ca')
    expect(get.mock.calls[0][0]).toBe('/api/tmdb/watch/providers/tv')
    expect(get.mock.calls[0][1]).toMatchObject({ watch_region: 'ES', language: 'ca-ES' })
    expect(r).toEqual([
      { id: 8, name: 'Netflix', logo: 'https://image.tmdb.org/t/p/w92/n.png' },
      { id: 9, name: 'NoLogo', logo: undefined },
    ])
  })
})
