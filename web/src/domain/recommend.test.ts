import { describe, it, expect, vi } from 'vitest'
import { recommend, recommendCross, type Deps } from './recommend'
import type { Item, MediaType, Prefs, Genre } from './types'
import type { Source } from '../api/sources'
import { Unauthorized } from '../api/client'

const mk = (type: MediaType, id: string, extra: Partial<Item> = {}): Item => ({
  key: `${type}:${id}`, type, id, title: id, genres: [], popularity: 0.5, url: 'u', ...extra,
})
const prefs = (liked: Item[], o: Partial<Prefs> = {}): Prefs => ({
  version: 1, uiLang: 'en', liked, dismissed: [], onboarded: true,
  filters: { languages: [], genres: [], providers: [] }, ...o,
})
const src = (type: MediaType, o: Partial<Source> = {}): Source => ({
  type,
  popular: vi.fn(async () => []), search: vi.fn(async () => []), similar: vi.fn(async () => []), byGenres: vi.fn(async () => []),
  ...o,
})
const deps = (o: Partial<Record<MediaType, Source>> = {}, extra: Partial<Deps> = {}): Deps => ({
  sources: { tv: src('tv'), movie: src('movie'), artist: src('artist'), podcast: src('podcast'), ...o },
  ensureDetails: async (i) => i, ensureDuration: async (i) => i, ...extra,
})

describe('recommend', () => {
  it("no liked of type falls back to byGenres of other types' top genres, then popular", async () => {
    const liked = [mk('movie', 'm', { genres: ['crime'] })]
    const byGenres = vi.fn(async (_g: Genre[]) => [mk("tv", "x"), mk("tv", "y")])
    const d = deps({ tv: src('tv', { byGenres }) })
    const r = await recommend('tv', prefs(liked), 'en', 2, d)
    expect(byGenres.mock.calls[0][0]).toEqual(['crime'])
    expect(r.items.map((c) => c.item.key)).toEqual(['tv:x', 'tv:y'])

    const popular = vi.fn(async () => [mk('tv', 'p')])
    const d2 = deps({ tv: src('tv', { popular }) })
    const r2 = await recommend('tv', prefs(liked), 'en', 1, d2)
    expect(popular).toHaveBeenCalled()
    expect(r2.items.map((c) => c.item.key)).toEqual(['tv:p'])
  })

  it('stops after 3 extra rounds', async () => {
    const liked = [mk('tv', 'l', { genres: ['drama'] })]
    const byGenres = vi.fn(async (_g: Genre[], _l: unknown, page: number) => [mk('tv', `n${page}`, { year: 1900 })])
    const similar = vi.fn(async () => [mk('tv', 's', { year: 1900 })])
    const p = prefs(liked, { filters: { languages: [], genres: [], providers: [], yearFrom: 2000 } })
    const r = await recommend('tv', p, 'en', 20, deps({ tv: src('tv', { byGenres, similar }) }))
    expect(byGenres).toHaveBeenCalledTimes(3)
    expect(r.exhausted).toBe(true)
  })

  it('excludes liked and dismissed from fallback', async () => {
    const liked = [mk('movie', 'm', { genres: ['crime'] })]
    const byGenres = async () => [mk('tv', 'x'), mk('tv', 'd'), mk('movie', 'm')]
    const r = await recommend('tv', prefs(liked, { dismissed: ['tv:d'] }), 'en', 5, deps({ tv: src('tv', { byGenres }) }))
    expect(r.items.map((c) => c.item.key)).toEqual(['tv:x'])
  })

  it('duration filter calls ensureDetails only when active', async () => {
    const liked = [mk('tv', 'l')]
    const similar = async () => [mk('tv', 'a'), mk('tv', 'b')]
    const ensureDetails = vi.fn(async (i: Item) => ({ ...i, seasons: i.id === 'a' ? 1 : 8 }))
    const d = deps({ tv: src('tv', { similar }) }, { ensureDetails })
    await recommend('tv', prefs(liked), 'en', 1, d)
    expect(ensureDetails).not.toHaveBeenCalled()
    const p = prefs(liked, { filters: { languages: [], genres: [], providers: [], duration: 'short' } })
    const r = await recommend('tv', p, 'en', 1, d)
    expect(r.items.map((c) => c.item.key)).toEqual(['tv:a'])
  })

  it('provider filter uses providers() for tv', async () => {
    const liked = [mk('tv', 'l')]
    const s = src('tv', {
      similar: async () => [mk('tv', 'a'), mk('tv', 'b')],
      providers: async (i) => (i.id === 'b' ? [8] : []),
    })
    const p = prefs(liked, { filters: { languages: [], genres: [], providers: [8] } })
    const r = await recommend('tv', p, 'en', 1, deps({ tv: s }))
    expect(r.items.map((c) => c.item.key)).toEqual(['tv:b'])
  })

  it('artist language filter pulls language-tag artists', async () => {
    const liked = [mk('artist', 'l')]
    const artistsByTag = vi.fn(async (_t: string) => [mk('artist', 'cat1'), mk('artist', 'cat2', { language: 'ca' })])
    const p = prefs(liked, { filters: { languages: ['ca'], genres: [], providers: [] } })
    const r = await recommend('artist', p, 'en', 2, deps({}, { artistsByTag }))
    expect(artistsByTag).toHaveBeenCalledWith('catalan', 'ca')
    expect(r.items.map((c) => c.item.key).sort()).toEqual(['artist:cat1', 'artist:cat2'])
    expect(r.items.every((c) => c.item.language === 'ca')).toBe(true)
  })

  it('throws when every similar() fails, propagates Unauthorized', async () => {
    const liked = [mk('tv', 'l')]
    const bad = deps({ tv: src('tv', { similar: async () => { throw new Error('boom') } }) })
    await expect(recommend('tv', prefs(liked), 'en', 5, bad)).rejects.toThrow(/similar/)
    const unauth = deps({ tv: src('tv', { similar: async () => { throw new Unauthorized() } }) })
    await expect(recommend('tv', prefs(liked), 'en', 5, unauth)).rejects.toBeInstanceOf(Unauthorized)
  })
})

describe('recommendCross', () => {
  it('4 per type, because = genre keys, excludes liked/dismissed', async () => {
    const liked = [mk('movie', 'm', { genres: ['crime'] })]
    const many = Array.from({ length: 8 }, (_, i) => mk('tv', `t${i}`))
    const d = deps({ tv: src('tv', { byGenres: async () => many }), podcast: src('podcast', { byGenres: async () => [mk('podcast', 'p')] }) })
    const r = await recommendCross(prefs(liked, { dismissed: ['tv:t0'] }), 'en', d)
    const tv = r.filter((c) => c.item.type === 'tv')
    expect(tv).toHaveLength(4)
    expect(tv.map((c) => c.item.key)).not.toContain('tv:t0')
    expect(tv[0].because).toEqual(['genre:crime'])
    expect(r.filter((c) => c.item.type === 'movie')).toHaveLength(0)
  })

  it('cross respects language filter', async () => {
    const liked = [mk('movie', 'm', { genres: ['crime'] })]
    const byGenres = vi.fn(async (_g: Genre[], _l: unknown, _p: number, _f?: unknown) => [
      mk('tv', 'ca1', { language: 'ca' }), mk('tv', 'en1', { language: 'en' }), mk('tv', 'none'),
    ])
    const d = deps({ tv: src('tv', { byGenres }) })
    const p = prefs(liked, { filters: { languages: ['ca'], genres: [], providers: [8], duration: 'short' } })
    const r = await recommendCross(p, 'en', d)
    expect(r.map((c) => c.item.key)).toEqual(['tv:ca1'])
    expect(byGenres.mock.calls[0][3]).toMatchObject({ languages: ['ca'] })
  })
})
