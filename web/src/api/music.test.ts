import { beforeEach, describe, expect, it, vi } from 'vitest'
import similarSingle from './__fixtures__/lastfm-similar-single.json'
import tags from './__fixtures__/lastfm-toptags.json'
import tagsNoLang from './__fixtures__/lastfm-toptags-nolang.json'
import dzSearch from './__fixtures__/deezer-search-artist.json'
import dzNo from './__fixtures__/deezer-search-nomatch.json'

vi.mock('./client', async (orig) => ({ ...(await orig<typeof import('./client')>()), apiGet: vi.fn() }))
import { apiGet } from './client'
import { artistSource } from './music'

const get = vi.mocked(apiGet)
const muse = { key: 'artist:Muse', type: 'artist' as const, id: 'Muse', title: 'Muse', genres: [], popularity: 0, url: '' }

function route(opts: { tags: unknown; dz: unknown }) {
  get.mockImplementation(async (path, params) => {
    if (path === '/api/lastfm') {
      if (params?.method === 'artist.getSimilar') return similarSingle
      if (params?.method === 'artist.getTopTags') return opts.tags
    }
    if (path === '/api/deezer/search/artist') return opts.dz
    throw new Error('unexpected ' + path)
  })
}
beforeEach(() => { get.mockReset() })

describe('artistSource', () => {
  it('lastfm error body throws', async () => {
    get.mockResolvedValue({ error: 6, message: 'Artist not found' })
    await expect(artistSource.similar(muse, 'ca')).rejects.toThrow(/Last\.fm error 6/)
  })

  it('lastfm single-object response is treated as array', async () => {
    route({ tags, dz: dzSearch })
    const res = await artistSource.similar(muse, 'ca')
    expect(res).toHaveLength(1)
    expect(res[0]).toMatchObject({ key: 'artist:Radiohead', id: 'Radiohead', title: 'Radiohead', url: 'https://www.last.fm/music/Radiohead' })
    expect(res[0].genres).toEqual(['rock'])
    expect(res[0].image).toBe('https://cdn.deezer.com/images/artist/radiohead/250x250.jpg')
  })

  it('artist language comes from tags; unknown when no language tag', async () => {
    route({ tags, dz: dzSearch })
    expect((await artistSource.similar(muse, 'ca'))[0].language).toBe('en')
    route({ tags: tagsNoLang, dz: dzSearch })
    const r = (await artistSource.similar(muse, 'ca'))[0]
    expect(r.language).toBeUndefined()
    expect(r.genres).toEqual(['electronic'])
  })

  it('artist without deezer match has no image', async () => {
    route({ tags, dz: dzNo })
    const r = (await artistSource.similar(muse, 'ca'))[0]
    expect(r.image).toBeUndefined()
  })

  it('degrades gracefully when enrichment fails', async () => {
    get.mockImplementation(async (path, params) => {
      if (params?.method === 'artist.getSimilar') return similarSingle
      throw new Error('boom ' + path)
    })
    const r = await artistSource.similar(muse, 'ca')
    expect(r[0].genres).toEqual([])
    expect(r[0].image).toBeUndefined()
  })

  it('artist byGenres does not call getTopTags and caps at 20', async () => {
    const mk = (p: string) => Array.from({ length: 15 }, (_, i) => ({ name: `${p}${i}` }))
    let active = 0, peak = 0
    get.mockImplementation(async (path, params) => {
      if (params?.method === 'tag.getTopArtists') return { topartists: { artist: params.tag === 'rock' ? [...mk('A'), { name: 'A0' }] : mk('B') } }
      if (path === '/api/deezer/search/artist') {
        active++; peak = Math.max(peak, active)
        await new Promise((r) => setTimeout(r, 1))
        active--
        return dzNo
      }
      throw new Error('unexpected ' + path)
    })
    const res = await artistSource.byGenres(['rock', 'jazz'], 'ca', 1)
    expect(res).toHaveLength(20)
    expect(new Set(res.map((r) => r.id)).size).toBe(20)
    expect(res[0].genres).toEqual(['rock'])
    expect(get.mock.calls.some((c) => c[1]?.method === 'artist.getTopTags')).toBe(false)
    expect(peak).toBeLessThanOrEqual(5)
  })

  it('byGenres with no mappable genre returns empty', async () => {
    expect(await artistSource.byGenres(['action'], 'ca', 1)).toEqual([])
    expect(get).not.toHaveBeenCalled()
  })

  it('byGenres survives one failed tag', async () => {
    get.mockImplementation(async (_path, params) => {
      if (params?.tag === 'jazz') throw new Error('500')
      if (params?.method === 'tag.getTopArtists') return { topartists: { artist: { name: 'Solo' } } }
      return dzNo
    })
    expect((await artistSource.byGenres(['rock', 'jazz'], 'ca', 1)).map((r) => r.id)).toEqual(['Solo'])
  })
})
