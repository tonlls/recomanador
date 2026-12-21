import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiGet, setOnUnauthorized, Unauthorized } from './client'
import { defaultPrefs, loadPrefs, savePrefs } from '../state/prefs'

const fetchMock = vi.fn()

beforeEach(() => {
  localStorage.clear()
  fetchMock.mockReset()
  vi.stubEnv('VITE_WORKER_URL', 'https://w.example')
  vi.stubGlobal('fetch', fetchMock)
  setOnUnauthorized(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('apiGet', () => {
  it('sends X-Access-Code header', async () => {
    savePrefs({ ...defaultPrefs(), accessCode: 'secret' })
    fetchMock.mockResolvedValue(ok({ a: 1 }))
    expect(await apiGet('/api/x')).toEqual({ a: 1 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://w.example/api/x')
    expect(new Headers(init.headers).get('X-Access-Code')).toBe('secret')
  })

  it('undefined params are omitted from query string', async () => {
    fetchMock.mockResolvedValue(ok({}))
    await apiGet('/api/x', { a: 1, b: undefined, c: 'z w' })
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://w.example/api/x?a=1&c=z+w')
  })

  it('throws Error on non-OK status', async () => {
    fetchMock.mockResolvedValue(new Response('x', { status: 502 }))
    await expect(apiGet('/api/x')).rejects.toThrow(/502/)
  })

  it('401 clears code and emits unauthorized once', async () => {
    savePrefs({ ...defaultPrefs(), accessCode: 'bad', onboarded: true, dismissed: ['a'] })
    const cb = vi.fn()
    setOnUnauthorized(cb)
    fetchMock.mockImplementation(async () => new Response('no', { status: 401 }))
    const results = await Promise.allSettled([apiGet('/api/a'), apiGet('/api/b')])
    for (const r of results) {
      expect(r.status).toBe('rejected')
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(Unauthorized)
    }
    expect(cb).toHaveBeenCalledTimes(1)
    const p = loadPrefs()
    expect(p.accessCode).toBeUndefined()
    expect(p.onboarded).toBe(true)
    expect(p.dismissed).toEqual(['a'])
  })

  it('401 on a never-verified code reports invalid; after a success reports expired', async () => {
    const cb = vi.fn()
    setOnUnauthorized(cb)
    savePrefs({ ...defaultPrefs(), accessCode: 'wrong' })
    fetchMock.mockImplementation(async () => new Response('no', { status: 401 }))
    await apiGet('/api/a').catch(() => {})
    expect(cb).toHaveBeenLastCalledWith('invalid')
    savePrefs({ ...defaultPrefs(), accessCode: 'good' })
    fetchMock.mockImplementation(async () => ok({}))
    await apiGet('/api/a')
    fetchMock.mockImplementation(async () => new Response('no', { status: 401 }))
    await apiGet('/api/a').catch(() => {})
    expect(cb).toHaveBeenLastCalledWith('expired')
  })

  it('saving a new access code re-arms the unauthorized callback', async () => {
    savePrefs({ ...defaultPrefs(), accessCode: 'bad' })
    const cb = vi.fn()
    setOnUnauthorized(cb)
    fetchMock.mockImplementation(async () => new Response('no', { status: 401 }))
    await expect(apiGet('/api/a')).rejects.toBeInstanceOf(Unauthorized)
    await expect(apiGet('/api/a')).rejects.toBeInstanceOf(Unauthorized)
    expect(cb).toHaveBeenCalledTimes(1)
    savePrefs({ ...loadPrefs(), accessCode: 'bad2' })
    await expect(apiGet('/api/a')).rejects.toBeInstanceOf(Unauthorized)
    expect(cb).toHaveBeenCalledTimes(2)
  })

  it('stale 401 for an old code does not clear a newer code', async () => {
    savePrefs({ ...defaultPrefs(), accessCode: 'old' })
    const cb = vi.fn()
    setOnUnauthorized(cb)
    fetchMock.mockImplementation(async () => {
      savePrefs({ ...loadPrefs(), accessCode: 'new' })
      return new Response('no', { status: 401 })
    })
    await expect(apiGet('/api/a')).rejects.toBeInstanceOf(Unauthorized)
    expect(loadPrefs().accessCode).toBe('new')
    expect(cb).not.toHaveBeenCalled()
  })
})
