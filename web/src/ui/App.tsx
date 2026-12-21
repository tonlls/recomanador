import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Unauthorized, setOnUnauthorized } from '../api/client'
import type { Prefs, UiLang } from '../domain/types'
import { initI18n } from '../i18n'
import { loadPrefs, savePrefs } from '../state/prefs'
import AccessGate from './AccessGate'
import Onboarding from './Onboarding'

const LANGS: UiLang[] = ['ca', 'es', 'en']

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: (n, err) => !(err instanceof Unauthorized) && n < 1, staleTime: 5 * 60_000 },
    },
  })
}

// Task 8 replaces this with <Recommendations prefs onPrefsChange />.
function RecommendationsPlaceholder({ onEdit }: { onEdit: () => void }) {
  const { t } = useTranslation()
  return (
    <section>
      <h2>{t('rec.title')}</h2>
      <button type="button" onClick={onEdit}>
        {t('actions.editTastes')}
      </button>
    </section>
  )
}

export default function App({ queryClient }: { queryClient?: QueryClient } = {}) {
  const [client] = useState(() => queryClient ?? makeClient())
  const [prefs, setPrefs] = useState<Prefs>(() => {
    const p = loadPrefs()
    initI18n(p.uiLang)
    return p
  })
  const [expired, setExpired] = useState(false)
  const [editing, setEditing] = useState(false)
  const { t } = useTranslation()

  const updatePrefs = (next: Prefs) => {
    savePrefs(next)
    setPrefs(next)
  }

  useEffect(() => {
    setOnUnauthorized(() => {
      setExpired(true)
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
        expired={expired}
        onSubmit={(accessCode) => {
          setExpired(false)
          updatePrefs({ ...prefs, accessCode })
        }}
      />
    )
  } else if (!prefs.onboarded || editing) {
    body = (
      <Onboarding
        initial={prefs.liked}
        onDone={(liked) => {
          setEditing(false)
          updatePrefs({ ...prefs, liked, onboarded: true })
        }}
      />
    )
  } else {
    body = <RecommendationsPlaceholder onEdit={() => setEditing(true)} />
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
    </QueryClientProvider>
  )
}
