import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { initI18n } from '../i18n'
import ItemCard from './ItemCard'
import { makeItem, renderWithClient } from './testUtils'

beforeEach(() => initI18n('ca'))

describe('ItemCard', () => {
  it('shows up to 3 translated genres', () => {
    const item = makeItem('tv', 'x', 'Dark', { year: 2017, genres: ['drama', 'crime', 'comedy', 'action'] })
    renderWithClient(<ul><ItemCard item={item} /></ul>)
    expect(screen.getByText('2017')).toBeTruthy()
    expect(screen.getByText('Drama, Crim, Comèdia')).toBeTruthy()
  })
})
