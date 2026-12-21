import { describe, it, expect } from 'vitest'
import { applyFilters, durationBucket } from './filters'
import type { Candidate, Filters, Item, MediaType } from './types'

const mk = (type: MediaType, id: string, extra: Partial<Item> = {}): Candidate => ({
  item: { key: `${type}:${id}`, type, id, title: id, genres: [], popularity: 0.5, url: 'u', ...extra },
  score: 1, because: [],
})
const F = (o: Partial<Filters> = {}): Filters => ({ languages: [], genres: [], providers: [], ...o })
const none = () => undefined
const keys = (c: Candidate[]) => c.map((x) => x.item.key)

describe('applyFilters', () => {
  it('language filter keeps only matching; artist without language excluded only when filter active', () => {
    const c = [mk('artist', 'a', { language: 'ca' }), mk('artist', 'b', { language: 'en' }), mk('artist', 'c')]
    expect(keys(applyFilters(c, F({ languages: ['ca'] }), none))).toEqual(['artist:a'])
    expect(keys(applyFilters(c, F(), none))).toEqual(['artist:a', 'artist:b', 'artist:c'])
  })
  it('providers filter ignored for artist and podcast', () => {
    const c = [mk('artist', 'a'), mk('podcast', 'p')]
    expect(applyFilters(c, F({ providers: [8] }), none)).toHaveLength(2)
  })
  it('provider filter keeps tv with flatrate provider id, drops one with none', () => {
    const c = [mk('tv', 'a'), mk('tv', 'b'), mk('tv', 'c')]
    const prov = (k: string) => (k === 'tv:a' ? [8] : k === 'tv:b' ? [] : undefined)
    expect(keys(applyFilters(c, F({ providers: [8] }), prov))).toEqual(['tv:a'])
  })
  it('year filter ignored for artist and podcast', () => {
    const c = [mk('artist', 'a'), mk('podcast', 'p'), mk('tv', 't', { year: 1990 }), mk('tv', 'u', { year: 2010 })]
    expect(keys(applyFilters(c, F({ yearFrom: 2000, yearTo: 2020 }), none))).toEqual(['artist:a', 'podcast:p', 'tv:u'])
  })
  it('genre selected on tv does not filter artists', () => {
    const c = [mk('artist', 'a', { genres: ['rock'] }), mk('tv', 'x', { genres: ['comedy'] }), mk('tv', 'y', { genres: ['drama'] })]
    expect(keys(applyFilters(c, F({ genres: ['drama'] }), none))).toEqual(['artist:a', 'tv:y'])
  })
  it('durationBucket thresholds 89/90/120/121 minutes', () => {
    const b = (m: number) => durationBucket(mk('movie', 'x', { durationMin: m }).item)
    expect([b(89), b(90), b(120), b(121)]).toEqual(['short', 'medium', 'medium', 'long'])
    expect(durationBucket(mk('tv', 'x', { seasons: 2 }).item)).toBe('short')
    expect(durationBucket(mk('tv', 'x', { seasons: 5 }).item)).toBe('long')
    expect(durationBucket(mk('podcast', 'x', { durationMin: 29 }).item)).toBe('short')
    expect(durationBucket(mk('podcast', 'x', { durationMin: 61 }).item)).toBe('long')
    expect(durationBucket(mk('artist', 'x').item)).toBeUndefined()
  })
  it('year range inclusive', () => {
    const c = [1999, 2000, 2010, 2011].map((y) => mk('movie', String(y), { year: y })).concat(mk('movie', 'none'))
    expect(keys(applyFilters(c, F({ yearFrom: 2000, yearTo: 2010 }), none))).toEqual(['movie:2000', 'movie:2010'])
  })
})
