import { isMobileLanguage, type MobileLanguage } from '@/lib/mobile-language'

/**
 * Idioma da interface (celular e escritório): UMA preferência por conta, salva em
 * user_metadata.mobile_language (mesma chave do celular, sem migration).
 * Não confundir com o idioma do orçamento, que é escolhido por documento.
 */
export type AppLanguage = MobileLanguage

/** Padrão para quem ainda não escolheu. */
export const DEFAULT_APP_LANGUAGE: AppLanguage = 'pt'

export function accountLanguage(user: { user_metadata?: Record<string, unknown> } | null | undefined): AppLanguage {
  const preference = user?.user_metadata?.mobile_language
  return isMobileLanguage(preference) ? preference : DEFAULT_APP_LANGUAGE
}

/** Tag BCP-47 usada para datas e números. */
export const localeTag: Record<AppLanguage, string> = { pt: 'pt-BR', ja: 'ja-JP', en: 'en-US' }

// ─── Cookie de espelho (só para o menu das telas que ainda não recebem o idioma do servidor) ──

export const LANGUAGE_COOKIE = 'app_language'

export function readLanguageCookie(): AppLanguage | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.split('; ').find(c => c.startsWith(LANGUAGE_COOKIE + '='))
  const value = match?.split('=')[1]
  return isMobileLanguage(value) ? value : null
}

export function writeLanguageCookie(language: AppLanguage) {
  if (typeof document === 'undefined') return
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=31536000; samesite=lax`
}
