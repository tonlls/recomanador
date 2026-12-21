import type { Filters, Prefs } from '../domain/types'

export const STORAGE_KEY = 'recomanador:v1'

export function defaultPrefs(): Prefs {
  return {
    version: 1,
    uiLang: 'ca',
    liked: [],
    dismissed: [],
    filters: { languages: [], genres: [], providers: [] } satisfies Filters,
    onboarded: false,
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function isValid(v: unknown): v is Prefs {
  if (!isObj(v) || v.version !== 1) return false
  if (v.uiLang !== 'ca' && v.uiLang !== 'es' && v.uiLang !== 'en') return false
  if (!Array.isArray(v.liked) || !Array.isArray(v.dismissed)) return false
  if (typeof v.onboarded !== 'boolean') return false
  if (v.accessCode !== undefined && typeof v.accessCode !== 'string') return false
  const f = v.filters
  return isObj(f) && Array.isArray(f.languages) && Array.isArray(f.genres) && Array.isArray(f.providers)
}

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return defaultPrefs()
    const parsed: unknown = JSON.parse(raw)
    return isValid(parsed) ? parsed : defaultPrefs()
  } catch {
    return defaultPrefs()
  }
}

let onAccessCodeChange: (() => void) | undefined
/** Registered by the API client: called when a different, non-empty access code is saved. */
export function setOnAccessCodeChange(cb: (() => void) | undefined): void {
  onAccessCodeChange = cb
}

export function savePrefs(p: Prefs): void {
  const before = loadPrefs().accessCode
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p))
  } catch {
    // storage full or unavailable: keep running without persistence
  }
  if (p.accessCode && p.accessCode !== before) onAccessCodeChange?.()
}
