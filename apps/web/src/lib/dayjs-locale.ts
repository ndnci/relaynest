import dayjs from 'dayjs'
import 'dayjs/locale/ar'
import 'dayjs/locale/de'
import 'dayjs/locale/es'
import 'dayjs/locale/fr'
import 'dayjs/locale/hi'
import 'dayjs/locale/id'
import 'dayjs/locale/it'
import 'dayjs/locale/ja'
import 'dayjs/locale/ko'
import 'dayjs/locale/nl'
import 'dayjs/locale/pl'
import 'dayjs/locale/pt-br'
import 'dayjs/locale/ru'
import 'dayjs/locale/tr'
import 'dayjs/locale/uk'
import 'dayjs/locale/vi'
import 'dayjs/locale/zh-cn'

/**
 * Relative dates ("3 hours ago") follow the UI language. dayjs locales are ~1 KB each, so they
 * are bundled rather than loaded on demand. The locale is set during render so the first
 * paint is already translated.
 */
export function useDayjsLocale(locale: string) {
  const code = locale.toLowerCase()
  if (dayjs.locale() !== code) dayjs.locale(code)
}
