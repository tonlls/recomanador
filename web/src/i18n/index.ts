import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { UiLang } from '../domain/types'
import ca from './ca.json'
import es from './es.json'
import en from './en.json'

export function initI18n(lang: UiLang): void {
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  const resources = {
    ca: { translation: ca },
    es: { translation: es },
    en: { translation: en },
  }
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources,
      lng: lang,
      fallbackLng: 'ca',
      interpolation: { escapeValue: false },
      initAsync: false,
    })
  } else {
    void i18n.changeLanguage(lang)
  }
}

export function tmdbLocale(lang: UiLang): 'ca-ES' | 'es-ES' | 'en-US' {
  return lang === 'ca' ? 'ca-ES' : lang === 'es' ? 'es-ES' : 'en-US'
}
