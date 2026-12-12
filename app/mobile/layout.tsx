import type { Metadata } from 'next'
import { MobileLanguageProvider } from '@/components/mobile/MobileLanguage'
import { isMobileLanguage } from '@/lib/mobile-language'
import { createSupabaseServerClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: "D'LEON Mobile",
  viewport: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no',
}

export default async function MobileLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  const preference = user?.user_metadata.mobile_language
  const language = isMobileLanguage(preference) ? preference : 'pt'

  return (
    <div style={{
      maxWidth: '430px',
      margin: '0 auto',
      minHeight: '100dvh',
      background: '#0D0D0D',
      color: '#F0EEE9',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      position: 'relative',
    }}>
      <MobileLanguageProvider key={user?.id} initialLanguage={language}>{children}</MobileLanguageProvider>
    </div>
  )
}
