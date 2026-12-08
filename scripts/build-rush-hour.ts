/**
 * Maps every ZIP to its urban area's Travel Time Index from the Texas A&M Transportation Institute Urban Mobility Report:
 *   public/data/rush-hour.<hash>.json   (urban area table and ZIP runs)
 *   src/data/dataManifest.json          (fingerprinted name the app loads)
 *
 *   npm run build-rush-hour   (needs the shipped housing data and build-data/metros.json)
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import * as XLSX from 'xlsx'
import { readHousingData } from '../src/data/housingFile'
import { BUILD_DATA_DIR, updateManifest, writeFingerprinted } from './lib/dataFiles'
import { downloadBuffer, MB } from './lib/download'
import { parseCbsaTitles, type Metro } from './lib/metros'
import { buildRushHourFile, parseUmrWorkbook } from './lib/rushHour'

const UMR_EDITION = '2025 Urban Mobility Report'
const UMR_DATA_URL = 'https://tti.tamu.edu/documents/umr/data/complete-data-2025-umr-by-tti.xlsx'
const CBSA_DELINEATION_URL = 'https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx'

async function workbook(url: string, label: string): Promise<XLSX.WorkBook> {
  console.log(`Downloading ${label}...`)
  return XLSX.read(await downloadBuffer(url, { label, maxBytes: 20 * MB, timeoutMs: 120_000 }), { type: 'buffer' })
}

const rows = (book: XLSX.WorkBook, sheet: string) => XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sheet], { header: 1, defval: null })

async function main() {
  const umr = await workbook(UMR_DATA_URL, 'Urban Mobility Report complete data')
  const table = parseUmrWorkbook(rows(umr, 'urban areas'), rows(umr, 'summaries'))

  const delineation = await workbook(CBSA_DELINEATION_URL, 'Census CBSA delineation file')
  const titles = parseCbsaTitles(XLSX.utils.sheet_to_json<unknown[]>(delineation.Sheets[delineation.SheetNames[0]], { header: 1, blankrows: false }))
  const metropolitan = new Set([...titles].filter(([, { type }]) => type === 'Metropolitan Statistical Area').map(([code]) => code))

  const metros = JSON.parse(readFileSync(join(BUILD_DATA_DIR, 'metros.json'), 'utf8')) as Metro[]
  const allZips = readHousingData().records.map((record) => record.zip)

  const file = buildRushHourFile({ table, metros, allZips, metropolitan, edition: `${UMR_EDITION}, ${table.year} data` })
  const name = writeFingerprinted('rush-hour', JSON.stringify(file))
  updateManifest({ 'rush-hour': name })
  const covered = file.runs.reduce((sum, [first, last]) => sum + (last - first + 1), 0)
  console.log(`Wrote ${name}: ${file.areas.length} urban areas, ${file.runs.length} ZIP runs spanning ${covered} ZIP numbers`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
