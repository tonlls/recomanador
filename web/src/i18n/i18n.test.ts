import { describe, expect, it } from 'vitest'
import ca from './ca.json'
import es from './es.json'
import en from './en.json'
import { tmdbLocale } from './index'

function keys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return [prefix]
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    keys(v, prefix ? `${prefix}.${k}` : k),
  )
}

describe('i18n', () => {
  it('all locales have exactly the same keys as ca.json', () => {
    const base = keys(ca).sort()
    expect(keys(es).sort()).toEqual(base)
    expect(keys(en).sort()).toEqual(base)
  })

  it('tmdbLocale maps ca→ca-ES, es→es-ES, en→en-US', () => {
    expect(tmdbLocale('ca')).toBe('ca-ES')
    expect(tmdbLocale('es')).toBe('es-ES')
    expect(tmdbLocale('en')).toBe('en-US')
  })
})
