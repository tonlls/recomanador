import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { relevantGenres } from '../domain/cross'
import { filterCapabilities } from '../domain/filters'
import { recommend, recommendCross } from '../domain/recommend'
import type { Candidate, Filters, Item, MediaType, Prefs, UiLang } from '../domain/types'
import FiltersBar from './FiltersBar'
import ItemCard from './ItemCard'
import Onboarding from './Onboarding'

const TYPES: MediaType[] = ['tv', 'movie', 'artist', 'podcast']
const MAX_BECAUSE = 2

export interface RecommendationsProps {
  prefs: Prefs
  onPrefsChange: (next: Prefs) => void
}

function useBecause(prefs: Prefs) {
  const { t } = useTranslation()
  const titles = new Map(prefs.liked.map((i) => [i.key, i.title]))
  return (c: Candidate): string | undefined => {
    const genres = c.because.filter((b) => b.startsWith('genre:')).map((b) => t(`genres.${b.slice(6)}`))
    if (genres.length) return t('rec.becauseGenres', { genres: genres.join(', ') })
    const names = c.because.flatMap((k) => (titles.has(k) ? [titles.get(k)!] : [])).slice(0, MAX_BECAUSE)
    return names.length ? t('rec.because', { titles: names.join(', ') }) : undefined
  }
}

function activeFilterLabels(type: MediaType, f: Filters, t: (k: string) => string): string[] {
  const cap = filterCapabilities[type]
  const out: string[] = []
  if (f.languages.length) out.push(t('filters.languages'))
  if (relevantGenres(type, f.genres).length) out.push(t('filters.genres'))
  if (f.providers.length && cap.has('providers')) out.push(t('filters.providers'))
  if (cap.has('yearFrom') && (f.yearFrom !== undefined || f.yearTo !== undefined)) out.push(t('filters.year'))
  if (f.minRating !== undefined && cap.has('minRating')) out.push(t('filters.minRating'))
  if (f.duration && cap.has('duration')) out.push(t('filters.duration'))
  return out
}

/** Drops filters that do not apply to the type, so changing them does not refetch. */
function normalizeFilters(type: MediaType, f: Filters): Filters {
  const cap = filterCapabilities[type]
  return {
    languages: f.languages, genres: relevantGenres(type, f.genres),
    yearFrom: cap.has('yearFrom') ? f.yearFrom : undefined, yearTo: cap.has('yearTo') ? f.yearTo : undefined,
    providers: cap.has('providers') ? f.providers : [],
    minRating: cap.has('minRating') ? f.minRating : undefined,
    duration: cap.has('duration') ? f.duration : undefined,
  }
}

export default function Recommendations({ prefs, onPrefsChange }: RecommendationsProps) {
  const { t } = useTranslation()
  const [type, setType] = useState<MediaType>('tv')
  const [editing, setEditing] = useState(false)
  const lang: UiLang = prefs.uiLang
  const because = useBecause(prefs)
  const likedKeys = prefs.liked.map((i) => i.key)
  const { filters } = prefs

  const rec = useQuery({
    queryKey: ['rec', type, lang, likedKeys, prefs.dismissed, normalizeFilters(type, filters)],
    queryFn: () => recommend(type, prefs, lang),
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === type ? prev : undefined),
  })
  const crossFilters = { languages: filters.languages, yearFrom: filters.yearFrom, yearTo: filters.yearTo, minRating: filters.minRating }
  const cross = useQuery({
    queryKey: ['cross', lang, likedKeys, prefs.dismissed, crossFilters],
    queryFn: () => recommendCross(prefs, lang),
    placeholderData: keepPreviousData,
  })

  const like = (item: Item) =>
    onPrefsChange({ ...prefs, liked: prefs.liked.some((i) => i.key === item.key) ? prefs.liked : [...prefs.liked, item] })
  const dismiss = (item: Item) =>
    onPrefsChange({ ...prefs, dismissed: prefs.dismissed.includes(item.key) ? prefs.dismissed : [...prefs.dismissed, item.key] })
  const clearFilters = () => onPrefsChange({ ...prefs, filters: { languages: [], genres: [], providers: [] } })

  if (editing) {
    return (
      <Onboarding
        initial={prefs.liked}
        onCancel={() => setEditing(false)}
        onDone={(liked) => {
          setEditing(false)
          onPrefsChange({ ...prefs, liked, onboarded: true })
        }}
      />
    )
  }

  const typeName = t(`types.${type}`)
  const cards = (list: Candidate[], label: string) => (
    <ul className="grid" aria-label={label}>
      {list.map((c) => (
        <ItemCard key={c.item.key} item={c.item} candidate={c} because={because(c)} onLike={like} onDismiss={dismiss} />
      ))}
    </ul>
  )

  const hidden = new Set([...prefs.dismissed, ...likedKeys])
  const shown = rec.data ? rec.data.items.filter((c) => !hidden.has(c.item.key)) : []
  const crossShown = (cross.data ?? []).filter((c) => !hidden.has(c.item.key))
  let body
  if (rec.isPending) {
    body = <p role="status">{t('rec.loading')}</p>
  } else if (rec.isError) {
    body = (
      <div role="alert" className="notice">
        <p>{t('errors.type', { type: typeName.toLowerCase() })}</p>
        <button type="button" onClick={() => void rec.refetch()}>
          {t('actions.retry')}
        </button>
      </div>
    )
  } else if (shown.length === 0) {
    const active = activeFilterLabels(type, filters, t)
    body = (
      <div className="empty">
        <h3>{t('empty.title')}</h3>
        {active.length > 0 ? (
          <>
            <p>{t('empty.withFilters')}</p>
            <ul aria-label={t('filters.activeList')}>
              {active.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            <button type="button" onClick={clearFilters}>
              {t('filters.clear')}
            </button>
          </>
        ) : (
          <p>{t('empty.noTastes')}</p>
        )}
      </div>
    )
  } else {
    body = cards(shown, typeName)
  }

  return (
    <section className="recommendations">
      <div className="rec-head">
        <h2>{t('rec.title')}</h2>
        <button type="button" onClick={() => setEditing(true)}>
          {t('actions.editTastes')}
        </button>
      </div>

      <div role="tablist" aria-label={t('rec.title')} className="tabs">
        {TYPES.map((ty) => (
          <button key={ty} type="button" role="tab" aria-selected={ty === type} onClick={() => setType(ty)}>
            {t(`types.${ty}`)}
          </button>
        ))}
      </div>

      <FiltersBar type={type} filters={filters} onChange={(f) => onPrefsChange({ ...prefs, filters: f })} />

      <div role="tabpanel" aria-label={typeName}>
        {body}
      </div>

      {(cross.isError || crossShown.length > 0) && (
        <section className="cross">
          <h3>{t('rec.alsoLike')}</h3>
          {cross.isError ? (
            <div role="alert" className="notice">
              <p>{t('errors.generic')}</p>
              <button type="button" onClick={() => void cross.refetch()}>
                {t('actions.retry')}
              </button>
            </div>
          ) : (
            cards(crossShown, t('rec.alsoLike'))
          )}
        </section>
      )}
    </section>
  )
}
