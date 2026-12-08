import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import AdmZip from 'adm-zip'

export interface ZipLimits {
  maxEntryBytes: number
}

function checkedData(zip: AdmZip, entryName: string, limits: ZipLimits): Buffer {
  const entry = zip.getEntry(entryName)
  if (!entry || entry.isDirectory) throw new Error(`ZIP archive has no file named ${entryName}`)
  if (entry.header.size > limits.maxEntryBytes) {
    throw new Error(`ZIP entry ${entryName} is ${entry.header.size} bytes, over the ${limits.maxEntryBytes} byte cap`)
  }
  const data = entry.getData()
  if (data.length > limits.maxEntryBytes) throw new Error(`ZIP entry ${entryName} expands beyond the cap`)
  return data
}

/** Reads the one entry whose archive-relative name matches; nothing is written to disk. */
export function readZipText(archive: Buffer | string, entryName: string, limits: ZipLimits): string {
  return checkedData(new AdmZip(archive), entryName, limits).toString('utf8')
}

const PLAIN_FILE_NAME = /^[\w.-]+$/

/**
 * Writes only the listed top-level entries into destDir under their own names. Archive-supplied
 * paths are never joined to the destination, so path traversal entries cannot land anywhere.
 */
export function extractNamedEntries(archive: Buffer | string, entryNames: readonly string[], destDir: string, limits: ZipLimits): void {
  const zip = new AdmZip(archive)
  mkdirSync(destDir, { recursive: true })
  for (const name of entryNames) {
    if (!PLAIN_FILE_NAME.test(name) || name === '..') throw new Error(`Refusing unsafe ZIP entry name: ${name}`)
    writeFileSync(join(destDir, name), checkedData(zip, name, limits))
  }
}
