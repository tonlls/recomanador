import type { Candidate, Genre, Item } from './types'

/** Genres ranked by frequency across `liked`; ties keep first-seen order. */
export function topGenres(liked: Item[], n: number): Genre[] {
  const counts = new Map<Genre, number>()
  for (const it of liked) for (const g of it.genres) counts.set(g, (counts.get(g) ?? 0) + 1)
  // Map preserves insertion (first-seen) order and Array.sort is stable.
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([g]) => g)
}

export function scoreCandidates(
  liked: Item[],
  similarByLiked: Map<string, Item[]>,
  dismissed: Set<string>,
): Candidate[] {
  const likedKeys = new Set(liked.map(l => l.key))
  const acc = new Map<string, Candidate>()
  for (const l of liked) {
    const list = similarByLiked.get(l.key) ?? []
    list.forEach((c, i) => {
      if (likedKeys.has(c.key) || dismissed.has(c.key)) return
      let cand = acc.get(c.key)
      if (!cand) {
        cand = { item: c, score: 0, because: [] }
        acc.set(c.key, cand)
      }
      cand.score += 1 / (1 + i * 0.1)
      if (!cand.because.includes(l.key)) cand.because.push(l.key)
    })
  }
  for (const cand of acc.values()) cand.score += 0.3 * cand.item.popularity + 0.02 * (cand.item.rating ?? 5)
  return [...acc.values()].sort((a, b) => b.score - a.score || (a.item.key < b.item.key ? -1 : a.item.key > b.item.key ? 1 : 0))
}
