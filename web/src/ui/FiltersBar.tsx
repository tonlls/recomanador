import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { listProviders } from '../api/tmdb'
import { hasQuery } from '../domain/cross'
import { filterCapabilities } from '../domain/filters'
import { genreQueries } from '../domain/genres'
import type { Duration, Filters, Genre, MediaType, UiLang } from '../domain/types'

export const FILTER_LANGUAGES = ['ca', 'es', 'en', 'fr', 'it', 'de', 'pt', 'ja', 'ko'] as const
const RATINGS = [5, 6, 7, 8]
const DURATIONS: Duration[] = ['short', 'medium', 'long']

export function genresFor(type: MediaType): Genre[] {
  return (Object.keys(genreQueries) as Genre[]).filter((g) => hasQuery(g, type))
}

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

const YEAR_DEBOUNCE_MS = 400
const parseYear = (v: string): number | undefined | null =>
  v.trim() === '' ? undefined : /^\d{4}$/.test(v.trim()) && Number(v) >= 1800 && Number(v) <= 2100 ? Number(v) : null

/** Keeps a local draft; commits a full valid year (or empty) on blur, Enter or after a pause. */
function YearInput({ value, onCommit }: { value: number | undefined; onCommit: (v: number | undefined) => void }) {
  const [text, setText] = useState(value === undefined ? '' : String(value))
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => setText(value === undefined ? '' : String(value)), [value])
  useEffect(() => () => clearTimeout(timer.current), [])
  const commit = (v: string) => {
    clearTimeout(timer.current)
    const parsed = parseYear(v)
    if (parsed !== null && parsed !== value) onCommit(parsed)
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={4}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        clearTimeout(timer.current)
        const v = e.target.value
        timer.current = setTimeout(() => commit(v), YEAR_DEBOUNCE_MS)
      }}
      onBlur={() => {
        commit(text)
        if (parseYear(text) === null) setText(value === undefined ? '' : String(value))
      }}
      onKeyDown={(e) => e.key === 'Enter' && commit(text)}
    />
  )
}

export interface FiltersBarProps {
  type: MediaType
  filters: Filters
  onChange: (f: Filters) => void
}

export default function FiltersBar({ type, filters, onChange }: FiltersBarProps) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as UiLang
  const cap = filterCapabilities[type]
  const providersOk = cap.has('providers')
  const providers = useQuery({ queryKey: ['providers', lang], queryFn: () => listProviders(lang), staleTime: 24 * 3_600_000 })
  const num = (v: string): number | undefined => (v === '' ? undefined : Number(v))
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const hasAny =
    filters.languages.length > 0 || filters.genres.length > 0 || filters.providers.length > 0 ||
    filters.yearFrom !== undefined || filters.yearTo !== undefined || filters.minRating !== undefined || !!filters.duration

  return (
    <section className="filters" aria-label={t('filters.title')}>
      <h3>{t('filters.title')}</h3>

      <details>
        <summary>
          {t('filters.languages')}
          {filters.languages.length > 0 && ` (${filters.languages.length})`}
        </summary>
        <ul className="options">
          {FILTER_LANGUAGES.map((code) => (
            <li key={code}>
              <label>
                <input
                  type="checkbox"
                  checked={filters.languages.includes(code)}
                  onChange={() => set({ languages: toggle(filters.languages, code) })}
                />{' '}
                {t(`lang.${code}`)}
              </label>
            </li>
          ))}
        </ul>
      </details>

      <details>
        <summary>
          {t('filters.genres')}
          {filters.genres.length > 0 && ` (${filters.genres.length})`}
        </summary>
        <ul className="options">
          {genresFor(type).map((g) => (
            <li key={g}>
              <label>
                <input type="checkbox" checked={filters.genres.includes(g)} onChange={() => set({ genres: toggle(filters.genres, g) })} />{' '}
                {t(`genres.${g}`)}
              </label>
            </li>
          ))}
        </ul>
      </details>

      <fieldset className="providers" disabled={!providersOk}>
        <legend>{t('filters.providers')}</legend>
        {providers.isPending ? (
          <span role="status">{t('filters.providersLoading')}</span>
        ) : providers.isError ? (
          <span>{t('filters.providersError')}</span>
        ) : (
          <ul className="chips">
            {providers.data.map((p) => (
              <li key={p.id}>
                <label className="chip chip--provider">
                  <input
                    type="checkbox"
                    disabled={!providersOk}
                    checked={filters.providers.includes(p.id)}
                    onChange={() => set({ providers: toggle(filters.providers, p.id) })}
                  />
                  {p.logo && <img src={p.logo} alt="" width={24} height={24} loading="lazy" />}
                  <span>{p.name}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {!providersOk && <p className="hint">{t('hints.providersOnlyTvMovie')}</p>}
      </fieldset>

      <fieldset>
        <legend>{t('filters.year')}</legend>
        <label>
          {t('filters.yearFrom')}{' '}
          <YearInput value={filters.yearFrom} onCommit={(yearFrom) => set({ yearFrom })} />
        </label>{' '}
        <label>
          {t('filters.yearTo')}{' '}
          <YearInput value={filters.yearTo} onCommit={(yearTo) => set({ yearTo })} />
        </label>
      </fieldset>

      <label>
        {t('filters.minRating')}{' '}
        <select
          disabled={!cap.has('minRating')}
          value={filters.minRating ?? ''}
          onChange={(e) => set({ minRating: num(e.target.value) })}
        >
          <option value="">{t('filters.any')}</option>
          {RATINGS.map((r) => (
            <option key={r} value={r}>
              {r}+
            </option>
          ))}
        </select>
      </label>

      <label>
        {t('filters.duration')}{' '}
        <select
          disabled={!cap.has('duration')}
          value={filters.duration ?? ''}
          onChange={(e) => set({ duration: (e.target.value || undefined) as Duration | undefined })}
        >
          <option value="">{t('filters.any')}</option>
          {DURATIONS.map((d) => (
            <option key={d} value={d}>
              {t(`duration.${d}`)}
            </option>
          ))}
        </select>
      </label>

      {type === 'artist' && filters.languages.length > 0 && <p className="hint">{t('hints.musicLanguageApprox')}</p>}
      {hasAny && (
        <button type="button" onClick={() => onChange({ languages: [], genres: [], providers: [] })}>
          {t('filters.clear')}
        </button>
      )}
    </section>
  )
}
