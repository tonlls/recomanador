import { useTranslation } from 'react-i18next'
import type { Candidate, Item } from '../domain/types'

export interface ItemCardProps {
  item: Item
  candidate?: Candidate
  selected?: boolean
  onToggle?: (item: Item) => void
  onLike?: (item: Item) => void
  onDismiss?: (item: Item) => void
  /** Line shown under the card, e.g. why it was recommended. */
  because?: string
}

function Cover({ item }: { item: Item }) {
  const { t } = useTranslation()
  return item.image ? (
    <img className="cover" src={item.image} alt="" loading="lazy" />
  ) : (
    <div className="cover cover--empty" aria-hidden="true" title={t('rec.noImage')}>
      <span>{item.title.slice(0, 1).toUpperCase()}</span>
    </div>
  )
}

const MAX_GENRES = 3

function Meta({ item }: { item: Item }) {
  const { t } = useTranslation()
  const bits: string[] = []
  if (item.year) bits.push(String(item.year))
  if (item.seasons) bits.push(t('rec.seasons', { count: item.seasons }))
  if (item.durationMin) bits.push(t('rec.minutes', { count: item.durationMin }))
  if (item.rating !== undefined) bits.push(`★ ${item.rating.toFixed(1)}`)
  const genres = item.genres.slice(0, MAX_GENRES).map((g) => t(`genres.${g}`))
  if (!bits.length && !genres.length) return null
  return (
    <>
      {bits.length > 0 && <p className="tile__meta">{bits.join(' · ')}</p>}
      {genres.length > 0 && <p className="tile__genres">{genres.join(', ')}</p>}
    </>
  )
}

export default function ItemCard({ item, selected, onToggle, onLike, onDismiss, because }: ItemCardProps) {
  const { t } = useTranslation()
  const body = (
    <>
      <Cover item={item} />
      <span className="tile__title">{item.title}</span>
      <Meta item={item} />
    </>
  )
  return (
    <li className={`tile${selected ? ' tile--selected' : ''}`}>
      {onToggle ? (
        <button type="button" className="tile__button" aria-pressed={!!selected} onClick={() => onToggle(item)}>
          {body}
          {selected && <span className="tile__check" aria-hidden="true">✓</span>}
        </button>
      ) : (
        <a className="tile__link" href={item.url} target="_blank" rel="noreferrer">
          {body}
        </a>
      )}
      {because && <p className="tile__because">{because}</p>}
      {(onLike || onDismiss) && (
        <div className="tile__actions">
          {onLike && (
            <button type="button" onClick={() => onLike(item)}>
              {t('actions.like')}
            </button>
          )}
          {onDismiss && (
            <button type="button" onClick={() => onDismiss(item)}>
              {t('actions.dismiss')}
            </button>
          )}
        </div>
      )}
    </li>
  )
}
