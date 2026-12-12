'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { saveMobileLanguage } from '@/app/api/roles/mobile-language'
import { isMobileLanguage, mobileLanguages } from '@/lib/mobile-language'
import { DEFAULT_APP_LANGUAGE, readLanguageCookie, writeLanguageCookie, type AppLanguage } from '@/lib/app-language'
import { officeCopy } from '@/lib/office-language'

const Ctx = createContext<{ language: AppLanguage; setLanguage: (l: AppLanguage) => void }>({
  language: DEFAULT_APP_LANGUAGE,
  setLanguage: () => {},
})

/**
 * `language` vem do servidor (conta). Sem ele, usa o cookie espelho depois de montar.
 */
export function AppLanguageProvider({ language: serverLanguage, children }: { language?: AppLanguage; children: ReactNode }) {
  const [language, setLanguage] = useState<AppLanguage>(serverLanguage ?? DEFAULT_APP_LANGUAGE)

  useEffect(() => {
    if (serverLanguage) {
      setLanguage(serverLanguage)
      writeLanguageCookie(serverLanguage)
    } else {
      const fromCookie = readLanguageCookie()
      if (fromCookie) setLanguage(fromCookie)
    }
  }, [serverLanguage])

  const value = useMemo(() => ({ language, setLanguage }), [language])
  return (
    <Ctx.Provider value={value}>
      <div lang={language === 'pt' ? 'pt-BR' : language}>{children}</div>
    </Ctx.Provider>
  )
}

export function useAppLanguage() {
  const { language, setLanguage } = useContext(Ctx)
  const copy = useMemo(() => officeCopy(language), [language])
  return { ...copy, setLanguage }
}

export function AppLanguageSelect() {
  const { language, t, setLanguage } = useAppLanguage()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  async function change(value: string) {
    if (!isMobileLanguage(value) || value === language || pending) return
    setPending(true)
    setError(false)
    try {
      const result = await saveMobileLanguage(value)
      if (result.success) {
        writeLanguageCookie(value)
        setLanguage(value)
        router.refresh()
      } else setError(true)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <select
        aria-label={t('language')}
        title={t('language')}
        value={language}
        disabled={pending}
        onChange={e => void change(e.target.value)}
        style={{ background: '#141414', border: '1px solid #3A3A3A', borderRadius: 6, color: '#F0EEE9', padding: '4px 6px', fontSize: 12 }}
      >
        {Object.entries(mobileLanguages).map(([code, label]) => (
          <option key={code} value={code} lang={code}>{label}</option>
        ))}
      </select>
      {error && <span role="alert" style={{ fontSize: 12, color: '#F09595' }}>{t('languageError')}</span>}
    </span>
  )
}
