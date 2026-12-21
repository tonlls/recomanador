import { screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../i18n'
import type { MediaType } from '../domain/types'
import { sources } from '../api/sources'
import { Onboarding } from './Onboarding'
import { makeItem, renderWithClient } from './testUtils'

vi.mock('../api/sources', () => {
  const mk = (type: string) => ({ type, popular: vi.fn(), search: vi.fn(), similar: vi.fn(), byGenres: vi.fn() })
  return { sources: { tv: mk('tv'), movie: mk('movie'), artist: mk('artist'), podcast: mk('podcast') } }
})

const types: MediaType[] = ['tv', 'movie', 'artist', 'podcast']
const popular = (t: MediaType) => vi.mocked(sources[t].popular)
const search = (t: MediaType) => vi.mocked(sources[t].search)

beforeEach(() => {
  initI18n('ca')
  for (const t of types) {
    popular(t).mockReset().mockResolvedValue([makeItem(t, `${t}1`, `Popular ${t} 1`), makeItem(t, `${t}2`, `Popular ${t} 2`)])
    search(t).mockReset().mockResolvedValue([makeItem(t, `${t}s`, `Found ${t}`)])
  }
})

const finish = () => screen.getByRole('button', { name: 'Acaba' })

describe('Onboarding', () => {
  it('steps tv→movie→artist→podcast, each skippable', async () => {
    const user = userEvent.setup()
    renderWithClient(<Onboarding initial={[]} onDone={() => {}} />)
    expect(await screen.findByRole('heading', { name: 'Sèries' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Omet' }))
    expect(await screen.findByRole('heading', { name: 'Pel·lícules' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Omet' }))
    expect(await screen.findByRole('heading', { name: 'Artistes' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Omet' }))
    expect(await screen.findByRole('heading', { name: 'Podcasts' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Enrere' }))
    expect(await screen.findByRole('heading', { name: 'Artistes' })).toBeTruthy()
  })

  it('finish disabled until at least 1 item selected in total', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    renderWithClient(<Onboarding initial={[]} onDone={onDone} />)
    expect((finish() as HTMLButtonElement).disabled).toBe(true)
    await user.click(await screen.findByRole('button', { name: /^Popular tv 1/ }))
    expect((finish() as HTMLButtonElement).disabled).toBe(false)
    await user.click(finish())
    expect(onDone).toHaveBeenCalledWith([expect.objectContaining({ key: 'tv:tv1' })])
  })

  it('search results replace popular grid while query non-empty (debounced 300ms)', async () => {
    renderWithClient(<Onboarding initial={[]} onDone={() => {}} />)
    await screen.findByRole('button', { name: /^Popular tv 1/ })
    const box = screen.getByRole('searchbox')
    const t0 = Date.now()
    fireEvent.change(box, { target: { value: 'abc' } })
    await new Promise((r) => setTimeout(r, 100))
    expect(search('tv')).not.toHaveBeenCalled()
    await screen.findByRole('button', { name: /Found tv/ })
    expect(Date.now() - t0).toBeGreaterThanOrEqual(290)
    expect(search('tv')).toHaveBeenCalledTimes(1)
    expect(search('tv')).toHaveBeenCalledWith('abc', 'ca')
    expect(screen.queryByRole('button', { name: /^Popular tv 1/ })).toBeNull()
    fireEvent.change(box, { target: { value: '' } })
    expect(await screen.findByRole('button', { name: /^Popular tv 1/ })).toBeTruthy()
  })

  it('selection persists when moving between steps and when reopening with initial', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const view = renderWithClient(<Onboarding initial={[makeItem('podcast', 'p9', 'Old podcast')]} onDone={onDone} />)
    const tile = await screen.findByRole('button', { name: /^Popular tv 1/ })
    await user.click(tile)
    expect(tile.getAttribute('aria-pressed')).toBe('true')
    await user.click(screen.getByRole('button', { name: 'Següent' }))
    await screen.findByRole('heading', { name: 'Pel·lícules' })
    await user.click(screen.getByRole('button', { name: 'Enrere' }))
    const back = await screen.findByRole('button', { name: /^Popular tv 1/ })
    expect(back.getAttribute('aria-pressed')).toBe('true')
    const strip = screen.getByRole('list', { name: 'Seleccionats' })
    expect(within(strip).getByText('Old podcast')).toBeTruthy()
    expect(within(strip).getByText('Popular tv 1')).toBeTruthy()
    view.unmount()
    renderWithClient(<Onboarding initial={[makeItem('tv', 'tv1', 'Popular tv 1')]} onDone={onDone} />)
    const again = await screen.findByRole('button', { name: /^Popular tv 1/ })
    expect(again.getAttribute('aria-pressed')).toBe('true')
  })

  it('shows inline error with retry instead of crashing', async () => {
    const user = userEvent.setup()
    popular('tv').mockRejectedValueOnce(new Error('boom'))
    renderWithClient(<Onboarding initial={[]} onDone={() => {}} />)
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Torna-ho a provar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Popular tv 1/ })).toBeTruthy())
  })
})
