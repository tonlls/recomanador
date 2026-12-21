import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listProviders } from '../api/tmdb'
import { recommend, recommendCross } from '../domain/recommend'
import type { Candidate, MediaType, Prefs } from '../domain/types'
import { initI18n } from '../i18n'
import { defaultPrefs, loadPrefs, savePrefs } from '../state/prefs'
import Recommendations from './Recommendations'
import { makeItem, renderWithClient } from './testUtils'

vi.mock('../domain/recommend', () => ({ recommend: vi.fn(), recommendCross: vi.fn() }))
vi.mock('../api/tmdb', () => ({ listProviders: vi.fn() }))
vi.mock('../api/sources', () => {
  const mk = (type: string) => ({ type, popular: vi.fn(async () => []), search: vi.fn(async () => []), similar: vi.fn(), byGenres: vi.fn() })
  return { sources: { tv: mk('tv'), movie: mk('movie'), artist: mk('artist'), podcast: mk('podcast') } }
})

const cand = (type: MediaType, id: string, title: string, because: string[] = []): Candidate => ({
  item: makeItem(type, id, title), score: 1, because,
})
const recMock = vi.mocked(recommend)
const crossMock = vi.mocked(recommendCross)

function Harness({ initial }: { initial: Prefs }) {
  const [prefs, setPrefs] = useState(initial)
  return (
    <Recommendations
      prefs={prefs}
      onPrefsChange={(p) => {
        savePrefs(p)
        setPrefs(p)
      }}
    />
  )
}
const base = (o: Partial<Prefs> = {}): Prefs => ({ ...defaultPrefs(), accessCode: 'x', onboarded: true, ...o })

beforeEach(() => {
  localStorage.clear()
  initI18n('ca')
  recMock.mockReset().mockImplementation(async (type, prefs) => ({
    items: [cand(type, `${type}1`, `Rec ${type} 1`), cand(type, `${type}2`, `Rec ${type} 2`)].filter((c) => !prefs.dismissed.includes(c.item.key)),
    exhausted: false,
  }))
  crossMock.mockReset().mockResolvedValue([])
  vi.mocked(listProviders).mockReset().mockResolvedValue([{ id: 8, name: 'Netflix', logo: 'https://image.tmdb.org/t/p/w92/n.png' }])
})

describe('Recommendations', () => {
  it('shows per-type error while others render', async () => {
    const user = userEvent.setup()
    recMock.mockImplementation(async (type) => {
      if (type === 'artist') throw new Error('lastfm 503')
      return { items: [cand(type, `${type}1`, `Rec ${type} 1`)], exhausted: false }
    })
    renderWithClient(<Harness initial={base()} />)
    expect(await screen.findByText('Rec tv 1')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Artistes' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('artistes')
    recMock.mockImplementation(async (type) => ({ items: [cand(type, `${type}1`, `Rec ${type} 1`)], exhausted: false }))
    await user.click(within(alert).getByRole('button', { name: 'Torna-ho a provar' }))
    expect(await screen.findByText('Rec artist 1')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Sèries' }))
    expect(await screen.findByText('Rec tv 1')).toBeTruthy()
  })

  it('like adds item to liked, persists, and refetches', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    const tile = (await screen.findByText('Rec tv 1')).closest('li')!
    await user.click(within(tile).getByRole('button', { name: "M'agrada" }))
    await waitFor(() => expect(loadPrefs().liked.map((i) => i.key)).toEqual(['tv:tv1']))
    await waitFor(() => expect(recMock.mock.calls.some((c) => c[1].liked.some((i) => i.key === 'tv:tv1'))).toBe(true))
  })

  it('dismiss hides item and persists across reload', async () => {
    const user = userEvent.setup()
    const first = renderWithClient(<Harness initial={base()} />)
    const tile = (await screen.findByText('Rec tv 1')).closest('li')!
    await user.click(within(tile).getByRole('button', { name: 'Descarta' }))
    await waitFor(() => expect(screen.queryByText('Rec tv 1')).toBeNull())
    expect(loadPrefs().dismissed).toEqual(['tv:tv1'])
    first.unmount()
    renderWithClient(<Harness initial={loadPrefs()} />)
    expect(await screen.findByText('Rec tv 2')).toBeTruthy()
    expect(screen.queryByText('Rec tv 1')).toBeNull()
  })

  it('filter controls not applicable to current type are disabled with hint', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    const chip = await screen.findByRole('checkbox', { name: /Netflix/ })
    expect((chip as HTMLInputElement).disabled).toBe(false)
    await user.click(screen.getByRole('tab', { name: 'Artistes' }))
    await waitFor(() => expect((screen.getByRole('checkbox', { name: /Netflix/ }) as HTMLInputElement).disabled).toBe(true))
    expect(screen.getByText("Les plataformes només s'apliquen a sèries i pel·lícules.")).toBeTruthy()
    expect((screen.getByLabelText('Nota mínima') as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByLabelText('Durada') as HTMLSelectElement).disabled).toBe(true)
    await user.click(screen.getByRole('tab', { name: 'Podcasts' }))
    await waitFor(() => expect((screen.getByLabelText('Durada') as HTMLSelectElement).disabled).toBe(false))
  })

  it('shows approximate-language hint on artists when a language filter is set', async () => {
    const user = userEvent.setup()
    const p = base({ filters: { languages: ['ca'], genres: [], providers: [] } })
    renderWithClient(<Harness initial={p} />)
    expect(screen.queryByText(/aproximat/)).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'Artistes' }))
    expect(await screen.findByText(/aproximat/)).toBeTruthy()
  })

  it('selecting a language and a rating persists filters', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    await user.click(await screen.findByRole('checkbox', { name: 'Català' }))
    await user.selectOptions(screen.getByLabelText('Nota mínima'), '7')
    await waitFor(() => expect(loadPrefs().filters).toMatchObject({ languages: ['ca'], minRating: 7 }))
  })

  it('empty state lists active filters', async () => {
    const user = userEvent.setup()
    recMock.mockResolvedValue({ items: [], exhausted: true })
    const p = base({ filters: { languages: ['ca'], genres: [], providers: [], minRating: 7 } })
    renderWithClient(<Harness initial={p} />)
    const list = await screen.findByRole('list', { name: 'Filtres actius' })
    expect(within(list).getByText('Idioma original')).toBeTruthy()
    expect(within(list).getByText('Nota mínima')).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Treu els filtres' })[0]!)
    await waitFor(() => expect(loadPrefs().filters).toEqual({ languages: [], genres: [], providers: [] }))
  })

  it('because line shows liked title(s)', async () => {
    const liked = [makeItem('tv', 'dark', 'Dark'), makeItem('tv', 'ozark', 'Ozark'), makeItem('tv', 'lost', 'Lost')]
    recMock.mockResolvedValue({ items: [cand('tv', 'x', 'Suggested', ['tv:dark', 'tv:ozark', 'tv:lost'])], exhausted: false })
    renderWithClient(<Harness initial={base({ liked })} />)
    expect(await screen.findByText("Perquè t'agrada Dark, Ozark")).toBeTruthy()
  })

  it('cross section shows items of other types', async () => {
    const m = cand('movie', 'm1', 'Cross movie', ['genre:crime'])
    crossMock.mockResolvedValue([m])
    renderWithClient(<Harness initial={base()} />)
    const section = (await screen.findByRole('heading', { name: 'També et pot agradar' })).closest('section')!
    expect(await within(section).findByText('Cross movie')).toBeTruthy()
    expect(within(section).getByText("Perquè t'agraden els gèneres Crim")).toBeTruthy()
  })

  it('edit tastes reopens onboarding with current liked', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base({ liked: [makeItem('tv', 'tv1', 'Popular tv 1')] })} />)
    await user.click(await screen.findByRole('button', { name: 'Edita els gustos' }))
    expect(await screen.findByRole('button', { name: 'Treu Popular tv 1' })).toBeTruthy()
  })

  it('edit tastes can be cancelled', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base({ liked: [makeItem('tv', 'tv1', 'Popular tv 1')] })} />)
    await user.click(await screen.findByRole('button', { name: 'Edita els gustos' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel·la' }))
    expect(await screen.findByRole('tab', { name: 'Sèries' })).toBeTruthy()
  })

  it('dismiss removes item immediately without loading state', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    const tile = (await screen.findByText('Rec tv 1')).closest('li')!
    recMock.mockImplementation(() => new Promise(() => {})) // refetch never resolves
    await user.click(within(tile).getByRole('button', { name: 'Descarta' }))
    expect(screen.queryByText('Rec tv 1')).toBeNull()
    expect(screen.queryByText('Carregant…')).toBeNull()
    expect(screen.getByText('Rec tv 2')).toBeTruthy()
  })

  it('liked item disappears from the visible list immediately', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    const tile = (await screen.findByText('Rec tv 1')).closest('li')!
    recMock.mockImplementation(() => new Promise(() => {}))
    await user.click(within(tile).getByRole('button', { name: "M'agrada" }))
    expect(screen.queryByText('Rec tv 1')).toBeNull()
    expect(screen.getByText('Rec tv 2')).toBeTruthy()
  })

  it('empty state ignores year and foreign genres on artists', async () => {
    const user = userEvent.setup()
    recMock.mockResolvedValue({ items: [], exhausted: true })
    const p = base({ filters: { languages: [], genres: ['drama'], providers: [], yearFrom: 2000 } })
    renderWithClient(<Harness initial={p} />)
    const tv = await screen.findByRole('list', { name: 'Filtres actius' })
    expect(within(tv).getByText('Any')).toBeTruthy()
    expect(within(tv).getByText('Gèneres')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Artistes' }))
    await waitFor(() => expect(screen.getByText('Cap resultat').closest('div')).toBeTruthy())
    expect(screen.queryByRole('list', { name: 'Filtres actius' })).toBeNull()
  })

  it('year fieldset is disabled on artist and podcast tabs', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    await screen.findByText('Rec tv 1')
    expect(screen.getByLabelText('Des de').matches(':disabled')).toBe(false)
    await user.click(screen.getByRole('tab', { name: 'Artistes' }))
    await waitFor(() => expect(screen.getByLabelText('Des de').matches(':disabled')).toBe(true))
  })

  it('genre badge counts only genres relevant to the tab', async () => {
    const user = userEvent.setup()
    const p = base({ filters: { languages: [], genres: ['drama', 'comedy', 'rock'], providers: [] } })
    renderWithClient(<Harness initial={p} />)
    await screen.findByText('Rec tv 1')
    expect(screen.getByText('Gèneres (2)')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Artistes' }))
    await waitFor(() => expect(screen.getByText('Gèneres (1)')).toBeTruthy())
  })

  it('switching tabs shows loading, not previous tab items', async () => {
    const user = userEvent.setup()
    renderWithClient(<Harness initial={base()} />)
    await screen.findByText('Rec tv 1')
    recMock.mockImplementation(() => new Promise(() => {}))
    await user.click(screen.getByRole('tab', { name: 'Pel·lícules' }))
    expect(screen.queryByText('Rec tv 1')).toBeNull()
    expect(screen.getByText('Carregant…')).toBeTruthy()
  })
})
