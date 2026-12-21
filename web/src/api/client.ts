import { loadPrefs, savePrefs, setOnAccessCodeChange } from '../state/prefs'

export class Unauthorized extends Error {
  constructor() {
    super('Unauthorized')
    this.name = 'Unauthorized'
  }
}

export type UnauthorizedReason = 'invalid' | 'expired'
let onUnauthorized: (reason: UnauthorizedReason) => void = () => {}
export function setOnUnauthorized(cb: (reason: UnauthorizedReason) => void): void {
  onUnauthorized = cb
}

// Burst guard: the first 401 clears the code and fires the callback; further 401s
// (e.g. concurrent requests) only throw. The guard is re-armed when savePrefs stores
// a new non-empty access code (see setOnAccessCodeChange in prefs.ts).
let unauthorizedFired = false
// True once the current access code has had a successful request: a later 401 then means "expired", not "wrong code".
let codeVerified = false
export const isCodeVerified = (): boolean => codeVerified
setOnAccessCodeChange(() => {
  unauthorizedFired = false
  codeVerified = false
})

export async function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
): Promise<T> {
  const base = String(import.meta.env.VITE_WORKER_URL ?? '').replace(/\/+$/, '')
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined) qs.set(k, String(v))
  const query = qs.toString()
  const url = `${base}${path}${query ? `?${query}` : ''}`

  const sentCode = loadPrefs().accessCode
  const headers: Record<string, string> = {}
  if (sentCode) headers['X-Access-Code'] = sentCode

  const res = await fetch(url, { headers })
  if (res.status === 401) {
    const prefs = loadPrefs()
    // Ignore stale 401s: if the code changed while this request was in flight, keep the new one.
    if (prefs.accessCode === sentCode && !unauthorizedFired) {
      unauthorizedFired = true
      const reason: UnauthorizedReason = codeVerified ? 'expired' : 'invalid'
      codeVerified = false
      const { accessCode: _drop, ...rest } = prefs
      void _drop
      savePrefs(rest)
      onUnauthorized(reason)
    }
    throw new Unauthorized()
  }
  if (!res.ok) throw new Error(`Request failed: ${res.status}`)
  if (sentCode && sentCode === loadPrefs().accessCode) codeVerified = true
  return (await res.json()) as T
}
