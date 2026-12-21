import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sources } from '../api/sources'
import type { Item, MediaType, UiLang } from '../domain/types'
import ItemCard from './ItemCard'

export const STEPS: MediaType[] = ['tv', 'movie', 'artist', 'podcast']
const DEBOUNCE_MS = 300

export interface OnboardingProps {
  initial: Item[]
  onDone: (liked: Item[]) => void
  /** When set (edit-tastes mode), shows a Cancel button that leaves without changes. */
  onCancel?: () => void
}

export function Onboarding({ initial, onDone, onCancel }: OnboardingProps) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as UiLang
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState<Item[]>(initial)
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')
  const type = STEPS[step]!
  const q = text.trim()

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [q])

  const popular = useQuery({ queryKey: ['popular', type, lang], queryFn: () => sources[type].popular(lang, 1) })
  const search = useQuery({
    queryKey: ['search', type, lang, debounced],
    queryFn: () => sources[type].search(debounced, lang),
    enabled: debounced !== '',
  })

  const searching = q !== ''
  const active = searching ? search : popular
  const pending = searching ? debounced !== q || search.isPending : popular.isPending
  const items = searching && debounced === q ? (search.data ?? []) : searching ? [] : (popular.data ?? [])

  const toggle = (item: Item) =>
    setSelected((cur) => (cur.some((i) => i.key === item.key) ? cur.filter((i) => i.key !== item.key) : [...cur, item]))
  const go = (n: number) => {
    setStep(n)
    setText('')
    setDebounced('')
  }
  const last = step === STEPS.length - 1

  return (
    <section className="onboarding">
      <p className="onboarding__progress">{t('onboarding.progress', { current: step + 1, total: STEPS.length })}</p>
      <h2>{t(`types.${type}`)}</h2>
      <p>{t('onboarding.tastesHint', { count: 1 })}</p>

      <input
        type="search"
        className="search"
        value={text}
        placeholder={t('onboarding.search')}
        aria-label={t('onboarding.search')}
        onChange={(e) => setText(e.target.value)}
      />

      {pending ? (
        <p role="status">{t('onboarding.loading')}</p>
      ) : active.isError ? (
        <div role="alert" className="notice">
          <p>{t('onboarding.loadError')}</p>
          <button type="button" onClick={() => void active.refetch()}>
            {t('actions.retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <p>{t('onboarding.noResults')}</p>
      ) : (
        <ul className="grid" aria-label={t(`types.${type}`)}>
          {items.map((item) => (
            <ItemCard key={item.key} item={item} selected={selected.some((i) => i.key === item.key)} onToggle={toggle} />
          ))}
        </ul>
      )}

      <div className="strip">
        <h3>
          {t('onboarding.selected')} <span aria-live="polite">({t('onboarding.selectedCount', { count: selected.length })})</span>
        </h3>
        {selected.length === 0 ? (
          <p>{t('onboarding.nothingSelected')}</p>
        ) : (
          <ul className="chips" aria-label={t('onboarding.selected')}>
            {selected.map((item) => (
              <li key={item.key} className="chip">
                <span>{item.title}</span>
                <button type="button" aria-label={`${t('onboarding.remove')} ${item.title}`} onClick={() => toggle(item)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="nav">
        <button type="button" disabled={step === 0} onClick={() => go(step - 1)}>
          {t('actions.back')}
        </button>
        {!last && (
          <>
            <button type="button" onClick={() => go(step + 1)}>
              {t('actions.skip')}
            </button>
            <button type="button" onClick={() => go(step + 1)}>
              {t('actions.next')}
            </button>
          </>
        )}
        {onCancel && (
          <button type="button" onClick={onCancel}>
            {t('actions.cancel')}
          </button>
        )}
        <button type="button" className="primary" disabled={selected.length < 1} onClick={() => onDone(selected)}>
          {t('actions.finish')}
        </button>
      </div>
    </section>
  )
}

export default Onboarding
