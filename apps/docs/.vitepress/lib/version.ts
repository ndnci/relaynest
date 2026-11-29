import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Relaynest version shown in the navigation, read from the API package so it never drifts. */
export function getRelaynestVersion(): string {
  const path = fileURLToPath(new URL('../../../api/package.json', import.meta.url))
  return (JSON.parse(readFileSync(path, 'utf8')) as { version: string }).version
}
