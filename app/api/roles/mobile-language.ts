'use server'

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isMobileLanguage } from '@/lib/mobile-language'

export async function saveMobileLanguage(language: string) {
  if (!isMobileLanguage(language)) return { success: false }

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false }

  const { error } = await supabase.auth.updateUser({ data: { mobile_language: language } })
  return { success: !error }
}
