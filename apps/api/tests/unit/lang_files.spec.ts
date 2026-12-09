import { test } from '@japa/runner'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import app from '@adonisjs/core/services/app'
import { SUPPORTED_LOCALES } from '#config/i18n'

type Tree = { [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flatten(value, path)) out.set(k, v)
  }
  return out
}

const read = (locale: string, file: string) =>
  flatten(JSON.parse(readFileSync(join(app.languageFilesPath(), locale, file), 'utf8')) as Tree)

/** `{name}` placeholders (the API messages use no plural or select). */
const placeholders = (message: string) =>
  [...message.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

test.group('API language files', () => {
  test('one folder per supported locale', ({ assert }) => {
    assert.sameMembers(readdirSync(app.languageFilesPath()), SUPPORTED_LOCALES)
  })

  for (const locale of SUPPORTED_LOCALES.filter((l) => l !== 'en')) {
    for (const file of ['errors.json', 'validator.json']) {
      test(`${locale}/${file} matches English`, ({ assert }) => {
        const english = read('en', file)
        const translated = read(locale, file)
        assert.sameMembers([...translated.keys()], [...english.keys()])
        for (const [key, source] of english) {
          const value = translated.get(key) ?? ''
          assert.isAbove(value.trim().length, 0, `${key} is empty`)
          assert.deepEqual(placeholders(value), placeholders(source), `${locale}/${file}: ${key}`)
        }
      })
    }
  }
})
