import { createHash } from 'crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { DataManifest } from '../../src/shared/dataContract'

const ROOT = join(import.meta.dirname, '..', '..')
export const PUBLIC_DATA_DIR = join(ROOT, 'public', 'data')
export const BUILD_DATA_DIR = join(ROOT, 'build-data')
export const MANIFEST_PATH = join(ROOT, 'src', 'data', 'dataManifest.json')

const FINGERPRINT_LENGTH = 10

export function fingerprint(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex').slice(0, FINGERPRINT_LENGTH)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Writes public/data/<key>.<hash>.json, removes older fingerprints of the same key and returns
 * the file name relative to public/data. The name changes only when the content does, so the
 * file can be cached forever.
 */
export function writeFingerprinted(key: string, content: string): string {
  const name = `${key}.${fingerprint(content)}.json`
  const target = join(PUBLIC_DATA_DIR, name)
  mkdirSync(dirname(target), { recursive: true })

  const base = key.split('/').pop()!
  const stale = new RegExp(`^${escapeRegExp(base)}\\.[0-9a-f]{${FINGERPRINT_LENGTH}}\\.json$`)
  for (const file of readdirSync(dirname(target))) {
    if (stale.test(file) && join(dirname(target), file) !== target) unlinkSync(join(dirname(target), file))
  }
  writeFileSync(target, content)
  return name
}

export function readManifest(): DataManifest {
  return existsSync(MANIFEST_PATH) ? (JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as DataManifest) : { files: {} }
}

/** Merges the given keys into the manifest, first dropping keys under removeKeyPrefix and any key listed in removeKeys. */
export function updateManifest(files: Record<string, string>, removeKeyPrefix?: string, removeKeys: readonly string[] = []): void {
  const current = readManifest().files
  const kept = Object.entries(current).filter(([key]) => !(removeKeyPrefix && key.startsWith(removeKeyPrefix)) && !removeKeys.includes(key))
  const merged = Object.fromEntries([...kept, ...Object.entries(files)].sort(([a], [b]) => a.localeCompare(b)))
  mkdirSync(dirname(MANIFEST_PATH), { recursive: true })
  writeFileSync(MANIFEST_PATH, `${JSON.stringify({ files: merged }, null, 2)}\n`)
}
