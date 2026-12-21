import { describe, it, expect } from 'vitest'
import { scoreCandidates, topGenres } from './score'
import { crossTargets } from './cross'
import type { Item, MediaType, Genre } from './types'

const mk = (type: MediaType, id: string, genres: Genre[] = [], extra: Partial<Item> = {}): Item => ({
  key: `${type}:${id}`, type, id, title: id, genres, popularity: 0.5, url: 'u', ...extra,
})

describe('scoreCandidates', () => {
  it('candidate similar to two liked items outranks one similar to one', () => {
    const l1 = mk('tv', 'l1'), l2 = mk('tv', 'l2')
    const a = mk('tv', 'a'), b = mk('tv', 'b')
    const out = scoreCandidates([l1, l2], new Map([[l1.key, [b, a]], [l2.key, [a]]]), new Set())
    expect(out.map(c => c.item.key)).toEqual(['tv:a', 'tv:b'])
    expect(out[0].score).toBeGreaterThan(out[1].score)
  })
  it('liked and dismissed items are excluded', () => {
    const l1 = mk('tv', 'l1'), l2 = mk('tv', 'l2'), d = mk('tv', 'd'), ok = mk('tv', 'ok')
    const out = scoreCandidates([l1, l2], new Map([[l1.key, [l2, d, ok]]]), new Set([d.key]))
    expect(out.map(c => c.item.key)).toEqual(['tv:ok'])
  })
  it('because lists every liked item that produced the candidate', () => {
    const l1 = mk('tv', 'l1'), l2 = mk('tv', 'l2'), a = mk('tv', 'a')
    const out = scoreCandidates([l1, l2], new Map([[l1.key, [a]], [l2.key, [a]]]), new Set())
    expect(out[0].because).toEqual(['tv:l1', 'tv:l2'])
  })
  it('empty liked returns empty candidates and no cross targets', () => {
    expect(scoreCandidates([], new Map(), new Set())).toEqual([])
    expect(crossTargets([], 'podcast')).toEqual([])
    expect(topGenres([], 3)).toEqual([])
  })
  it('equal scores tie-break by key', () => {
    const l = mk('tv', 'l'), x = mk('tv', 'x'), y = mk('tv', 'y')
    const out = scoreCandidates([l], new Map([[l.key, [x]], ['other', [y]]]), new Set())
    expect(out.length).toBe(1)
    const l2 = mk('tv', 'l2')
    const o2 = scoreCandidates([l, l2], new Map([[l.key, [y]], [l2.key, [x]]]), new Set())
    expect(o2.map(c => c.item.key)).toEqual(['tv:x', 'tv:y'])
  })
})

describe('topGenres', () => {
  it('ranks by frequency, ties by first-seen', () => {
    const liked = [mk('tv', 'a', ['drama', 'crime']), mk('tv', 'b', ['crime', 'comedy'])]
    expect(topGenres(liked, 2)).toEqual(['crime', 'drama'])
  })
})

describe('crossTargets', () => {
  it('crossTargets for liked crime tv returns crime for podcast', () => {
    expect(crossTargets([mk('tv', 'a', ['crime'])], 'podcast')).toEqual(['crime'])
  })
  it('crossTargets ignores liked items of the target type itself', () => {
    expect(crossTargets([mk('podcast', 'p', ['crime'])], 'podcast')).toEqual([])
  })
  it('caps at 3 and skips genres without a query for the target', () => {
    const liked = [mk('tv', 'a', ['crime', 'comedy', 'history', 'science', 'rock'])]
    const r = crossTargets(liked, 'podcast')
    expect(r.length).toBe(3)
    expect(r).not.toContain('rock')
  })
})
