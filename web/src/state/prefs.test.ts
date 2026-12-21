import { beforeEach, describe, expect, it } from 'vitest'
import { defaultPrefs, loadPrefs, savePrefs } from './prefs'

const KEY = 'recomanador:v1'

describe('prefs storage', () => {
  beforeEach(() => localStorage.clear())

  it('defaults', () => {
    const d = defaultPrefs()
    expect(d).toMatchObject({ version: 1, uiLang: 'ca', onboarded: false, liked: [], dismissed: [] })
    expect(d.filters).toEqual({ languages: [], genres: [], providers: [] })
  })

  it('corrupt storage returns defaults', () => {
    localStorage.setItem(KEY, '{not json')
    expect(loadPrefs()).toEqual(defaultPrefs())
    localStorage.setItem(KEY, JSON.stringify({ ...defaultPrefs(), version: 0 }))
    expect(loadPrefs()).toEqual(defaultPrefs())
    localStorage.setItem(KEY, JSON.stringify({ version: 1, uiLang: 'es' }))
    expect(loadPrefs()).toEqual(defaultPrefs())
    localStorage.setItem(KEY, JSON.stringify({ ...defaultPrefs(), uiLang: 'fr' }))
    expect(loadPrefs()).toEqual(defaultPrefs())
    localStorage.setItem(KEY, JSON.stringify({ ...defaultPrefs(), liked: 'x' }))
    expect(loadPrefs()).toEqual(defaultPrefs())
    localStorage.setItem(KEY, 'null')
    expect(loadPrefs()).toEqual(defaultPrefs())
  })

  it('save then load roundtrips', () => {
    const p = {
      ...defaultPrefs(),
      uiLang: 'en' as const,
      onboarded: true,
      accessCode: 'abc',
      dismissed: ['tv:1'],
      filters: { languages: ['ca'], genres: ['comedy' as const], providers: [8], yearFrom: 2000, minRating: 7 },
    }
    savePrefs(p)
    expect(loadPrefs()).toEqual(p)
  })
})
