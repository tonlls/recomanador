import { beforeEach, describe, expect, it, vi } from 'vitest'
import similarSingle from './__fixtures__/lastfm-similar-single.json'
import tags from './__fixtures__/lastfm-toptags.json'
import tagsNoLang from './__fixtures__/lastfm-toptags-nolang.json'
import dzSearch from './__fixtures__/deezer-search-artist.json'
import dzNo from './__fixtures__/deezer-search-nomatch.json'
import dzTop from './__fixtures__/deezer-top.json'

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
    if (path.startsWith('/api/deezer/artist/')) return dzTop
    throw new Error('unexpected ' + path)
  })
}
beforeEach(() => { get.mockReset() })

describe('artistSource', () => {
  it('lastfm single-object response is treated as array', async () => {
    route({ tags, dz: dzSearch })
    const res = await artistSource.similar(muse, 'ca')
    expect(res).toHaveLength(1)
    expect(res[0]).toMatchObject({ key: 'artist:Radiohead', id: 'Radiohead', title: 'Radiohead', url: 'https://www.last.fm/music/Radiohead' })
    expect(res[0].genres).toEqual(['rock'])
    expect(res[0].image).toBe('https://cdn.deezer.com/images/artist/radiohead/250x250.jpg')
    expect(res[0].previewUrl).toBe('https://cdnt-preview.dzcdn.net/creep.mp3')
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
    expect(r.previewUrl).toBeUndefined()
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
})
