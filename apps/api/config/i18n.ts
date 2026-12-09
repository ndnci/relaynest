import app from '@adonisjs/core/services/app'
import { defineConfig, formatters, loaders } from '@adonisjs/i18n'

/**
 * API-side internationalization (error and validation messages), negotiated from
 * Accept-Language. The locales match the web UI; each one has resources/lang/<locale>/ files
 * with the same keys as English (tests/unit/lang_files.spec.ts checks them).
 */
export const SUPPORTED_LOCALES = [
  'en',
  'ar',
  'de',
  'es',
  'fr',
  'hi',
  'id',
  'it',
  'ja',
  'ko',
  'nl',
  'pl',
  'pt-BR',
  'ru',
  'tr',
  'uk',
  'vi',
  'zh-CN',
]

const i18nConfig = defineConfig({
  defaultLocale: 'en',
  supportedLocales: SUPPORTED_LOCALES,
  fallbackLocales: {},
  formatter: formatters.icu(),
  loaders: [loaders.fs({ location: app.languageFilesPath() })],
})

export default i18nConfig
