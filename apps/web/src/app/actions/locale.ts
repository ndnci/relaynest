'use server'
import { cookies } from 'next/headers'
import { LOCALE_COOKIE, matchLocale } from '@/i18n/config'

/** Persists the UI language in a cookie read by next-intl's request config. */
export async function setLocale(locale: string) {
  const supported = matchLocale(locale)
  if (!supported || supported !== locale) return
  ;(await cookies()).set(LOCALE_COOKIE, supported, { path: '/', maxAge: 365 * 24 * 3600, sameSite: 'lax' })
}
