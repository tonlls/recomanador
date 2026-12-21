import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

export default function AccessGate({ error, onSubmit }: { error?: 'invalid' | 'expired'; onSubmit: (code: string) => void }) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (code.trim()) onSubmit(code.trim())
  }
  return (
    <form className="gate" onSubmit={submit}>
      <h2>{t('access.title')}</h2>
      <p>{t('access.description')}</p>
      {error && (
        <p role="alert" className="notice">
          {t(error === 'invalid' ? 'access.invalid' : 'access.expired')}
        </p>
      )}
      <label>
        <span className="visually-hidden">{t('access.label')}</span>
        <input
          type="password"
          autoComplete="off"
          autoFocus
          value={code}
          placeholder={t('access.placeholder')}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <button type="submit" className="primary">
        {t('access.submit')}
      </button>
    </form>
  )
}
