import app from '@adonisjs/core/services/app'
import { defineConfig, formatters, loaders } from '@adonisjs/i18n'

/**
 * API-side internationalization (error and validation messages).
 * English is the only shipped locale; add files under resources/lang/<locale>/.
 */
const i18nConfig = defineConfig({
  defaultLocale: 'en',
  supportedLocales: ['en'],
  fallbackLocales: {},
  formatter: formatters.icu(),
  loaders: [loaders.fs({ location: app.languageFilesPath() })],
})

export default i18nConfig
