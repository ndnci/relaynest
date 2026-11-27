'use server'
import { cookies } from 'next/headers'
import { locales, LOCALE_COOKIE } from '@/i18n/config'

/** Persists the UI language in a cookie read by next-intl's request config. */
export async function setLocale(locale: string) {
  if (!(locales as readonly string[]).includes(locale)) return
  ;(await cookies()).set(LOCALE_COOKIE, locale, { path: '/', maxAge: 365 * 24 * 3600, sameSite: 'lax' })
}
