import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listProviders } from '../api/tmdb'
import { initI18n } from '../i18n'
import FiltersBar from './FiltersBar'
import { renderWithClient } from './testUtils'

vi.mock('../api/tmdb', () => ({ listProviders: vi.fn() }))
beforeEach(() => {
  initI18n('ca')
  vi.mocked(listProviders).mockReset().mockResolvedValue([])
})

describe('FiltersBar', () => {
  it('year input commits once after typing a full year', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderWithClient(<FiltersBar type="tv" filters={{ languages: [], genres: [], providers: [] }} onChange={onChange} />)
    const from = screen.getByLabelText('Des de')
    await user.type(from, '1999')
    expect(onChange).not.toHaveBeenCalled()
    await user.tab()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0]).toMatchObject({ yearFrom: 1999 })
    await new Promise((r) => setTimeout(r, 500))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('ignores incomplete years', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderWithClient(<FiltersBar type="tv" filters={{ languages: [], genres: [], providers: [] }} onChange={onChange} />)
    const to = screen.getByLabelText('Fins a') as HTMLInputElement
    await user.type(to, '19')
    await user.tab()
    expect(to.value).toBe('')
    await new Promise((r) => setTimeout(r, 500))
    expect(onChange).not.toHaveBeenCalled()
  })
})
