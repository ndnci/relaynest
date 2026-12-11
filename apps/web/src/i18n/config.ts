// Language names, each written in its own language. cspell:ignore Bahasa Español Français Italiano Nederlands Polski Português Tiếng Türkçe Việt Русский Українська العربية हिन्दी
/**
 * Supported UI locales, with their native name and writing direction. Adding a locale means
 * adding it here and adding messages/<locale>.json (the parity test checks every key).
 */
export const LOCALES = {
  en: { label: 'English', dir: 'ltr' },
  ar: { label: 'العربية', dir: 'rtl' },
  de: { label: 'Deutsch', dir: 'ltr' },
  es: { label: 'Español', dir: 'ltr' },
  fr: { label: 'Français', dir: 'ltr' },
  hi: { label: 'हिन्दी', dir: 'ltr' },
  id: { label: 'Bahasa Indonesia', dir: 'ltr' },
  it: { label: 'Italiano', dir: 'ltr' },
  ja: { label: '日本語', dir: 'ltr' },
  ko: { label: '한국어', dir: 'ltr' },
  nl: { label: 'Nederlands', dir: 'ltr' },
  pl: { label: 'Polski', dir: 'ltr' },
  'pt-BR': { label: 'Português (Brasil)', dir: 'ltr' },
  ru: { label: 'Русский', dir: 'ltr' },
  tr: { label: 'Türkçe', dir: 'ltr' },
  uk: { label: 'Українська', dir: 'ltr' },
  vi: { label: 'Tiếng Việt', dir: 'ltr' },
  'zh-CN': { label: '简体中文', dir: 'ltr' },
} as const satisfies Record<string, { label: string; dir: 'ltr' | 'rtl' }>

export type Locale = keyof typeof LOCALES
export const locales = Object.keys(LOCALES) as Locale[]
export const defaultLocale: Locale = 'en'
export const LOCALE_COOKIE = 'NEXT_LOCALE'

/** Maps a language tag (`pt-br`, `zh-Hans-CN`, `fr-CA`…) to a supported locale, or null. */
export function matchLocale(tag: string | undefined | null): Locale | null {
  if (!tag) return null
  const lower = tag.trim().toLowerCase()
  const exact = locales.find((l) => l.toLowerCase() === lower)
  if (exact) return exact
  const base = lower.split('-')[0]
  return (
    locales.find((l) => l.toLowerCase() === base || l.toLowerCase().split('-')[0] === base) ?? null
  )
}

export function localeDir(locale: string): 'ltr' | 'rtl' {
  return LOCALES[locale as Locale]?.dir ?? 'ltr'
}
