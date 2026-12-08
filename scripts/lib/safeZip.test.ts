import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import AdmZip from 'adm-zip'
import { afterEach, describe, expect, it } from 'vitest'
import { extractNamedEntries, readZipText } from './safeZip'

const limits = { maxEntryBytes: 1000 }
const dirs: string[] = []

function archive(entries: Record<string, string>): Buffer {
  const zip = new AdmZip()
  for (const [name, content] of Object.entries(entries)) zip.addFile(name, Buffer.from(content))
  return zip.toBuffer()
}

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'safe-zip-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('readZipText', () => {
  it('reads the named entry only', () => {
    expect(readZipText(archive({ 'a.txt': 'one', 'b.txt': 'two' }), 'b.txt', limits)).toBe('two')
  })

  it('fails when the entry is absent', () => {
    expect(() => readZipText(archive({ 'a.txt': 'one' }), 'missing.txt', limits)).toThrow(/no file named/)
  })

  it('rejects entries over the size cap', () => {
    expect(() => readZipText(archive({ 'big.txt': 'x'.repeat(2000) }), 'big.txt', limits)).toThrow(/cap/)
  })
})

describe('extractNamedEntries', () => {
  it('writes only the requested entries and ignores traversal entries in the archive', () => {
    const dest = scratch()
    const zip = archive({ 'keep.shp': 'shape', '../evil.txt': 'owned', 'other.dbf': 'skip' })
    extractNamedEntries(zip, ['keep.shp'], dest, limits)
    expect(readdirSync(dest)).toEqual(['keep.shp'])
    expect(readFileSync(join(dest, 'keep.shp'), 'utf8')).toBe('shape')
  })

  it('refuses requested names that are paths', () => {
    expect(() => extractNamedEntries(archive({ 'a.txt': 'x' }), ['../a.txt'], scratch(), limits)).toThrow(/unsafe/)
    expect(() => extractNamedEntries(archive({ 'a.txt': 'x' }), ['dir/a.txt'], scratch(), limits)).toThrow(/unsafe/)
  })
})
