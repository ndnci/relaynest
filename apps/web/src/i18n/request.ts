import { cookies, headers } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'
import { defaultLocale, locales, LOCALE_COOKIE, type Locale } from './config'

function pick(value: string | undefined | null): Locale | null {
  if (!value) return null
  const base = value.toLowerCase().split('-')[0]
  return (locales as readonly string[]).includes(base!) ? (base as Locale) : null
}

/** Locale from the user's cookie, then Accept-Language, then the default. */
export default getRequestConfig(async () => {
  const cookieLocale = pick((await cookies()).get(LOCALE_COOKIE)?.value)
  const accept = (await headers()).get('accept-language') ?? ''
  const headerLocale = accept.split(',').map((l) => pick(l.split(';')[0])).find(Boolean) ?? null
  const locale = cookieLocale ?? headerLocale ?? defaultLocale
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default, timeZone: 'UTC' }
})
