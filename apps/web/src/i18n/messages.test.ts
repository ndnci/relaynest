import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LOCALES, locales } from './config'

type Messages = { [key: string]: string | Messages }
type Plural = { name: string; categories: string[] }
type Parsed = { args: Set<string>; plurals: Plural[] }

const dir = join(__dirname, '../../messages')
const load = (locale: string) => JSON.parse(readFileSync(join(dir, `${locale}.json`), 'utf8')) as Messages

function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flatten(value, path)) out.set(k, v)
  }
  return out
}

/**
 * Minimal ICU MessageFormat walker: collects argument names and the categories of every plural.
 * It follows the ICU quoting rule ('{' … ' quotes syntax characters, '' is a literal quote) and
 * throws on unbalanced braces, which is what a broken translation usually looks like.
 */
function parse(message: string): Parsed {
  const parsed: Parsed = { args: new Set(), plurals: [] }
  let i = 0

  const body = (nested: boolean, inPlural: boolean) => {
    while (i < message.length) {
      const c = message[i]!
      if (c === "'") {
        const next = message[i + 1]
        if (next === "'") i += 2
        else if (next === '{' || next === '}' || (inPlural && next === '#')) {
          const end = message.indexOf("'", i + 1)
          if (end < 0) throw new Error('unterminated quote')
          i = end + 1
        } else i++
      } else if (c === '{') {
        i++
        argument()
      } else if (c === '}') {
        if (!nested) throw new Error(`unexpected "}" at ${i}`)
        return
      } else i++
    }
    if (nested) throw new Error('unbalanced "{"')
  }

  const token = (stops: string) => {
    const start = i
    while (i < message.length && !stops.includes(message[i]!)) i++
    return message.slice(start, i).trim()
  }

  const argument = () => {
    const name = token(',}')
    if (!/^[A-Za-z_][\w]*$/.test(name)) throw new Error(`bad argument name "${name}"`)
    parsed.args.add(name)
    if (message[i] === '}') return void i++
    i++ // ,
    const type = token(',}')
    if (message[i] === '}') return void i++
    i++ // ,
    if (type === 'plural' || type === 'selectordinal' || type === 'select') {
      const categories: string[] = []
      while (i < message.length) {
        while (/\s/.test(message[i] ?? '')) i++
        if (message[i] === '}') {
          i++
          if (type !== 'select') parsed.plurals.push({ name, categories })
          return
        }
        const selector = token('{')
        if (message[i] !== '{') throw new Error(`missing "{" after "${selector}"`)
        if (!selector.startsWith('offset:')) categories.push(selector)
        i++
        body(true, type !== 'select')
        i++ // closing }
      }
      throw new Error(`unterminated ${type}`)
    }
    // number/date/time with a style: skip to the matching brace.
    let depth = 1
    while (i < message.length && depth > 0) {
      if (message[i] === '{') depth++
      else if (message[i] === '}') depth--
      i++
    }
    if (depth) throw new Error('unterminated argument')
  }

  body(false, false)
  return parsed
}

const english = flatten(load('en'))
const cache = new Map<string, Map<string, string>>()
/** Loaded inside each test, so a missing or broken file only fails its own locale. */
const messagesOf = (locale: string) => cache.get(locale) ?? cache.set(locale, flatten(load(locale))).get(locale)!

describe('messages', () => {
  it('has one file per registered locale', () => {
    const files = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort()
    expect(files).toEqual([...locales].sort())
  })

  it('english messages all parse', () => {
    for (const [key, value] of english) expect(() => parse(value), key).not.toThrow()
  })

  describe.each(locales.filter((l) => l !== 'en'))('%s', (locale) => {
    const required = [...new Intl.PluralRules(locale).resolvedOptions().pluralCategories].sort()

    it('has exactly the english keys', () => {
      const messages = messagesOf(locale)
      expect([...messages.keys()].filter((k) => !english.has(k)), 'unknown keys').toEqual([])
      expect([...english.keys()].filter((k) => !messages.has(k)), 'missing keys').toEqual([])
    })

    it('keeps arguments, plural forms and syntax', () => {
      const messages = messagesOf(locale)
      for (const [key, source] of english) {
        const value = messages.get(key)
        if (value === undefined) continue
        expect(value.trim(), `${key} is empty`).not.toBe('')
        const reference = parse(source)
        let translated: Parsed
        try {
          translated = parse(value)
        } catch (error) {
          throw new Error(`${locale}:${key}: ${(error as Error).message}`)
        }
        expect([...translated.args].sort(), `${key} arguments`).toEqual([...reference.args].sort())
        for (const plural of translated.plurals) {
          const categories = plural.categories.filter((c) => !c.startsWith('=')).sort()
          expect(categories, `${key} plural categories of {${plural.name}}`).toEqual(required)
        }
      }
    })
  })

  it('declares a native label and a direction for every locale', () => {
    for (const locale of locales) expect(LOCALES[locale].label.length).toBeGreaterThan(1)
    expect(LOCALES.ar.dir).toBe('rtl')
  })
})
