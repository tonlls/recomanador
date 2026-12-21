import { beforeEach, describe, expect, it, vi } from 'vitest'
import trending from './__fixtures__/podcastindex-trending.json'
import episodes from './__fixtures__/podcastindex-episodes.json'
import itunes from './__fixtures__/itunes-search.json'

vi.mock('./client', async (orig) => ({ ...(await orig<typeof import('./client')>()), apiGet: vi.fn() }))
import { apiGet } from './client'
import { ensureDuration, podcastSource } from './podcasts'

const get = vi.mocked(apiGet)
beforeEach(() => { get.mockReset() })

describe('podcastSource', () => {
  it('podcast similar excludes source item and keeps language', async () => {
    get.mockResolvedValue(trending)
    const src = (await podcastSource.popular('ca', 1))[0]
    expect(src).toMatchObject({ id: '100', language: 'ca', genres: ['news', 'society'], url: 'https://podcasts.apple.com/podcast/id123456', popularity: 1 })
    get.mockClear()
    const res = await podcastSource.similar(src, 'ca')
    expect(res.map((r) => r.id)).toEqual(['102'])
    expect(res.every((r) => r.language === 'ca')).toBe(true)
  })

  it('normalizes language and falls back to feed link for url', async () => {
    get.mockResolvedValue(trending)
    const list = await podcastSource.popular('en', 1)
    expect(list[1]).toMatchObject({ language: 'en', url: 'https://tech.example', genres: ['tech'] })
  })

  it('podcastindex failure falls back to itunes', async () => {
    get.mockImplementation(async (path) => {
      if (path.startsWith('/api/podcasts/')) throw new Error('Request failed: 500')
      return itunes
    })
    const res = await podcastSource.search('tech', 'es')
    expect(get.mock.calls[1][0]).toBe('/api/itunes/search')
    expect(get.mock.calls[1][1]).toMatchObject({ media: 'podcast', country: 'ES', term: 'tech' })
    expect(res[0]).toMatchObject({ id: 'itunes:777', title: 'Podcast iTunes', genres: ['tech'], url: 'https://podcasts.apple.com/es/podcast/id777', image: 'https://img.example/it.jpg' })
  })

  it('ensureDuration averages the last episodes, ignoring empty durations', async () => {
    get.mockResolvedValue(episodes)
    const item = { key: 'podcast:100', type: 'podcast' as const, id: '100', title: 'x', genres: [], popularity: 0, url: '' }
    const out = await ensureDuration(item)
    expect(get.mock.calls[0]).toEqual(['/api/podcasts/episodes/byfeedid', { id: '100', max: 10 }])
    expect(out.durationMin).toBe(45)
    expect(await ensureDuration(out)).toBe(out)
  })

  it('ensureDuration leaves item untouched on failure', async () => {
    get.mockRejectedValue(new Error('x'))
    const item = { key: 'podcast:100', type: 'podcast' as const, id: '100', title: 'x', genres: [], popularity: 0, url: '' }
    expect(await ensureDuration(item)).toEqual(item)
  })

  it('byGenres with no mappable genre returns empty', async () => {
    expect(await podcastSource.byGenres(['rock'], 'en', 1)).toEqual([])
    expect(get).not.toHaveBeenCalled()
  })
})
