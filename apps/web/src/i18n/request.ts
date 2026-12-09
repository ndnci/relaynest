import { cookies, headers } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'
import { defaultLocale, LOCALE_COOKIE, matchLocale } from './config'

/** Locale from the user's cookie, then Accept-Language, then the default. */
export default getRequestConfig(async () => {
  const cookieLocale = matchLocale((await cookies()).get(LOCALE_COOKIE)?.value)
  const accept = (await headers()).get('accept-language') ?? ''
  const headerLocale = accept.split(',').map((l) => matchLocale(l.split(';')[0])).find(Boolean) ?? null
  const locale = cookieLocale ?? headerLocale ?? defaultLocale
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default, timeZone: 'UTC' }
})
