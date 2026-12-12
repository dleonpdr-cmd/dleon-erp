'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { saveMobileLanguage } from '@/app/api/roles/mobile-language'
import { writeLanguageCookie } from '@/lib/app-language'
import { isMobileLanguage, mobileCopy, mobileLanguages, type MobileLanguage } from '@/lib/mobile-language'

const LanguageContext = createContext<{
  language: MobileLanguage
  setLanguage: (language: MobileLanguage) => void
}>({ language: 'pt', setLanguage: () => {} })

export function MobileLanguageProvider({ initialLanguage, children }: {
  initialLanguage: MobileLanguage
  children: ReactNode
}) {
  const [language, setLanguage] = useState(initialLanguage)
  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      <div lang={language === 'pt' ? 'pt-BR' : language}>{children}</div>
    </LanguageContext.Provider>
  )
}

export function useMobileLanguage() {
  const context = useContext(LanguageContext)
  return { ...context, ...mobileCopy(context.language) }
}

export function MobileLanguageSelect() {
  const { language, t, setLanguage } = useMobileLanguage()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  async function changeLanguage(value: string) {
    if (!isMobileLanguage(value) || value === language || pending) return
    setPending(true)
    setError(false)
    try {
      const result = await saveMobileLanguage(value)
      if (result.success) {
        writeLanguageCookie(value)
        setLanguage(value)
      }
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <div>
      <label style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
        {t('language')}
        <select
          value={language}
          disabled={pending}
          onChange={event => void changeLanguage(event.target.value)}
          style={{ background: '#141414', border: '1px solid #3A3A3A', borderRadius: 8, color: '#F0EEE9', padding: '7px 8px', minHeight: 40 }}
        >
          {Object.entries(mobileLanguages).map(([code, label]) => (
            <option key={code} value={code} lang={code}>{label}</option>
          ))}
        </select>
      </label>
      {error && <p role="alert" style={{ fontSize: 12, color: '#F09595', marginTop: 6 }}>{t('languageError')}</p>}
    </div>
  )
}
