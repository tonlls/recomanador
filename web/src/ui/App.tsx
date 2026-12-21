import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Unauthorized, setOnUnauthorized, type UnauthorizedReason } from '../api/client'
import type { Prefs, UiLang } from '../domain/types'
import { initI18n } from '../i18n'
import { loadPrefs, savePrefs } from '../state/prefs'
import AccessGate from './AccessGate'
import Onboarding from './Onboarding'
import Recommendations from './Recommendations'

const LANGS: UiLang[] = ['ca', 'es', 'en']

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: (n, err) => !(err instanceof Unauthorized) && n < 1, staleTime: 5 * 60_000 },
    },
  })
}

export default function App({ queryClient }: { queryClient?: QueryClient } = {}) {
  const [client] = useState(() => queryClient ?? makeClient())
  const [prefs, setPrefs] = useState<Prefs>(() => {
    const p = loadPrefs()
    initI18n(p.uiLang)
    return p
  })
  const [accessError, setAccessError] = useState<UnauthorizedReason | undefined>()
  const { t } = useTranslation()

  const updatePrefs = (next: Prefs) => {
    savePrefs(next)
    setPrefs(next)
  }

  useEffect(() => {
    setOnUnauthorized((reason) => {
      setAccessError(reason)
      setPrefs(loadPrefs())
    })
    return () => setOnUnauthorized(() => {})
  }, [])

  useEffect(() => {
    initI18n(prefs.uiLang)
  }, [prefs.uiLang])

  const changeLang = (uiLang: UiLang) => {
    initI18n(uiLang)
    updatePrefs({ ...prefs, uiLang })
  }

  let body
  if (!prefs.accessCode) {
    body = (
      <AccessGate
        error={accessError}
        onSubmit={(accessCode) => {
          setAccessError(undefined)
          updatePrefs({ ...prefs, accessCode })
        }}
      />
    )
  } else if (!prefs.onboarded) {
    body = (
      <Onboarding
        initial={prefs.liked}
        onDone={(liked) => {
          updatePrefs({ ...prefs, liked, onboarded: true })
        }}
      />
    )
  } else {
    body = <Recommendations prefs={prefs} onPrefsChange={updatePrefs} />
  }

  return (
    <QueryClientProvider client={client}>
      <header className="topbar">
        <h1>{t('app.title')}</h1>
        <label className="lang">
          <span className="visually-hidden">{t('app.language')}</span>
          <select value={prefs.uiLang} onChange={(e) => changeLang(e.target.value as UiLang)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {t(`lang.${l}`)}
              </option>
            ))}
          </select>
        </label>
      </header>
      <main>{body}</main>
      <footer className="footer">
        <small>{t('app.attribution')}</small>
      </footer>
    </QueryClientProvider>
  )
}
