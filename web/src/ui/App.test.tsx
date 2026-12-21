import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiGet } from '../api/client'
import { sources } from '../api/sources'
import { defaultPrefs, loadPrefs, savePrefs, STORAGE_KEY } from '../state/prefs'
import App from './App'
import { freshClient, makeItem, renderWithClient } from './testUtils'

vi.mock('../api/sources', () => {
  const mk = (type: string) => ({ type, popular: vi.fn(), search: vi.fn(), similar: vi.fn(), byGenres: vi.fn() })
  return { sources: { tv: mk('tv'), movie: mk('movie'), artist: mk('artist'), podcast: mk('podcast') } }
})

beforeEach(() => {
  localStorage.clear()
  for (const t of ['tv', 'movie', 'artist', 'podcast'] as const) {
    vi.mocked(sources[t].popular).mockReset().mockResolvedValue([makeItem(t, `${t}1`, `Popular ${t}`)])
    vi.mocked(sources[t].search).mockReset().mockResolvedValue([])
  }
})
afterEach(() => vi.unstubAllGlobals())

describe('App', () => {
  it('access gate stores code and proceeds; unauthorized event returns to gate', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    renderWithClient(<App />, freshClient())
    await user.type(screen.getByLabelText("Codi d'accés"), 'sesam')
    await user.click(screen.getByRole('button', { name: 'Entra' }))
    expect(await screen.findByRole('heading', { name: 'Sèries' })).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).accessCode).toBe('sesam')
    await act(async () => {
      await apiGet('/ok')
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 401 })))

    await act(async () => {
      await apiGet('/anything').catch(() => {})
    })
    expect(await screen.findByText("El codi d'accés ha deixat de ser vàlid. Introdueix-lo de nou.")).toBeTruthy()
    expect(loadPrefs().accessCode).toBeUndefined()
  })

  it('401 on a code that never worked shows access.invalid', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 401 })))
    renderWithClient(<App />, freshClient())
    await user.type(screen.getByLabelText("Codi d'accés"), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Entra' }))
    await act(async () => {
      await apiGet('/anything').catch(() => {})
    })
    expect(await screen.findByText(/no és correcte/)).toBeTruthy()
    expect(screen.queryByText(/ha deixat de ser vàlid/)).toBeNull()
  })

  it('language selector switches UI text', async () => {
    const user = userEvent.setup()
    renderWithClient(<App />)
    expect(screen.getByRole('button', { name: 'Entra' })).toBeTruthy()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Idioma' }), 'en')
    expect(await screen.findByRole('button', { name: 'Enter' })).toBeTruthy()
    expect(document.documentElement.lang).toBe('en')
    expect(loadPrefs().uiLang).toBe('en')
  })

  it('onboarded users see the recommendations area and can edit tastes', async () => {
    const user = userEvent.setup()
    savePrefs({ ...defaultPrefs(), accessCode: 'x', onboarded: true, liked: [makeItem('tv', 'tv1', 'Popular tv')] })
    renderWithClient(<App />)
    await user.click(await screen.findByRole('button', { name: 'Edita els gustos' }))
    const tile = await screen.findByRole('button', { name: /^Popular tv/ })
    await waitFor(() => expect(tile.getAttribute('aria-pressed')).toBe('true'))
  })
})
