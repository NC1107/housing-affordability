/**
 * Builds the public-domain housing dataset and static map layers:
 *   public/data/housing-data.json  (Census ACS 5-year + FHFA ZIP5 HPI)
 *   public/data/metros.json        (CBSA -> ZIPs, from the Census delineation and ZCTA-county relationship)
 *   public/data/zip-centroids.json (Census ZCTA Gazetteer)
 *   public/data/us-states.json
 *
 * Usage: npm run fetch-data
 *        npm run build-metros   (rebuilds only metros.json from the existing housing-data.json)
 * Optional: CENSUS_API_KEY switches the ACS download from the keyless
 * table-based summary files to the Census Data API.
 */
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import AdmZip from 'adm-zip'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import * as XLSX from 'xlsx'
import {
  ACS_VARIABLES,
  acsWindow,
  buildHousingRecords,
  buildCountyByZip,
  buildHpiSeries,
  buildPlacements,
  HPI_LEVELS,
  mergeAcsFields,
  normalizeCbsaCode,
  normalizeCountyFips,
  normalizeStateAbbr,
  normalizeZip,
  normalizeZip3,
  parseAcsApiResponse,
  parseAcsBulkTable,
  parseCbsaCrosswalk,
  type AcsField,
  type HpiIndex,
  type HpiLevel,
} from './lib/housing-data'
import { buildMetros, parseCbsaTitles } from './lib/metros'

const OUT_DIR = join(import.meta.dirname, '..', 'public', 'data')

const CENSUS_API_KEY = process.env.CENSUS_API_KEY
const ACS_API_URL = (vintage: number) => `https://api.census.gov/data/${vintage}/acs/acs5`
const ACS_BULK_URL = (vintage: number, table: string) =>
  `https://www2.census.gov/programs-surveys/acs/summary_file/${vintage}/table-based-SF/data/5YRData/acsdt5y${vintage}-${table}.dat`
const ACS_TABLES: Record<AcsField, string> = {
  medianHomeValue: 'b25077',
  medianRent: 'b25064',
  medianHouseholdIncome: 'b19013',
}

// Census 2020 ZCTA relationship files supply each ZIP's state and place name
const REL_BASE = 'https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520'
const REL_COUNTY_URL = `${REL_BASE}/tab20_zcta520_county20_natl.txt`
const REL_PLACE_URL = `${REL_BASE}/tab20_zcta520_place20_natl.txt`

// Census July 2023 CBSA delineation (latest), maps each county to its CBSA
const CBSA_DELINEATION_URL = 'https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx'

// Census Bureau ZCTA Gazetteer (tab-delimited inside a ZIP archive, has lat/lon centroids)
const GAZETTEER_URL = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_zcta_national.zip'
const GAZETTEER_FALLBACK = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_Gaz_zcta_national.zip'

// US state boundaries GeoJSON (20m resolution - lightweight, ~1.2 MB)
const US_STATES_URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json'

const MAX_ATTEMPTS = 4
const MIN_ZCTA_COUNT = 30000
const USER_AGENT = 'affordzip-data-pipeline'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

class NonRetryableError extends Error {}

async function fetchWithRetry(url: string, label: string, init: RequestInit = {}): Promise<Response> {
  let lastError: Error | undefined
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT, ...init.headers },
      })
      if (res.ok) return res
      lastError = new Error(`${label}: HTTP ${res.status} ${res.statusText} (${url})`)
      const retryable = res.status === 429 || res.status >= 500
      if (!retryable) throw new NonRetryableError(lastError.message)
    } catch (err) {
      if (err instanceof NonRetryableError) throw err
      lastError = err as Error
    }
    if (attempt < MAX_ATTEMPTS) {
      const delay = 1000 * 2 ** (attempt - 1)
      console.warn(`  ${label} failed (${lastError?.message}); retry ${attempt}/${MAX_ATTEMPTS - 1} in ${delay} ms`)
      await sleep(delay)
    }
  }
  throw new Error(`Giving up on ${label} after ${MAX_ATTEMPTS} attempts: ${lastError?.message}`)
}

async function fetchText(url: string, label: string): Promise<string> {
  console.log(`Downloading ${label}...`)
  return (await fetchWithRetry(url, label)).text()
}

async function fetchJson(url: string, label: string): Promise<unknown> {
  console.log(`Downloading ${label}...`)
  return (await fetchWithRetry(url, label)).json()
}

async function fetchBuffer(url: string, label: string): Promise<Buffer> {
  console.log(`Downloading ${label}...`)
  return Buffer.from(await (await fetchWithRetry(url, label)).arrayBuffer())
}

function censusApiUrl(vintage: number, query: string): string {
  return `${ACS_API_URL(vintage)}?${query}&key=${CENSUS_API_KEY}`
}

async function acsVintageExists(vintage: number): Promise<boolean> {
  try {
    if (CENSUS_API_KEY) {
      await fetchWithRetry(censusApiUrl(vintage, 'get=B25077_001E&for=state:01'), `ACS ${vintage} probe`)
    } else {
      const res = await fetchWithRetry(ACS_BULK_URL(vintage, ACS_TABLES.medianHomeValue), `ACS ${vintage} probe`, {
        headers: { Range: 'bytes=0-63' },
      })
      // The Census CDN answers unknown paths with an HTML 200 page, so check the file header too
      return (await res.text()).startsWith('GEO_ID')
    }
    return true
  } catch {
    return false
  }
}

async function findLatestAcsVintage(): Promise<number> {
  const thisYear = new Date().getFullYear()
  for (let vintage = thisYear; vintage >= thisYear - 4; vintage--) {
    if (await acsVintageExists(vintage)) return vintage
  }
  throw new Error('Could not find an available ACS 5-year vintage')
}

async function fetchAcs(vintage: number) {
  if (CENSUS_API_KEY) {
    const variables = Object.values(ACS_VARIABLES).join(',')
    const rows = await fetchJson(
      censusApiUrl(vintage, `get=${variables}&for=zip%20code%20tabulation%20area:*`),
      `ACS ${vintage} 5-year via Census API`,
    )
    return mergeAcsFields(parseAcsApiResponse(rows))
  }
  const fields = new Map<AcsField, Map<string, number | null>>()
  for (const field of Object.keys(ACS_TABLES) as AcsField[]) {
    const table = ACS_TABLES[field].toUpperCase()
    const text = await fetchText(ACS_BULK_URL(vintage, ACS_TABLES[field]), `ACS ${vintage} 5-year table ${table}`)
    const values = parseAcsBulkTable(text)
    if (values.size < MIN_ZCTA_COUNT) throw new Error(`ACS table ${table} has only ${values.size} ZCTA rows; expected at least ${MIN_ZCTA_COUNT}`)
    fields.set(field, values)
  }
  return mergeAcsFields(fields)
}

interface HpiFile {
  url: string
  label: string
  keyHeader: string
  normalizeKey: (raw: string) => string | null
}

const HPI_FILES: Record<HpiLevel, HpiFile> = {
  zip5: { url: 'https://www.fhfa.gov/hpi/download/annual/hpi_at_zip5.xlsx', label: 'five-digit ZIP', keyHeader: 'Five-Digit ZIP Code', normalizeKey: normalizeZip },
  zip3: { url: 'https://www.fhfa.gov/hpi/download/annual/hpi_at_zip3.xlsx', label: 'three-digit ZIP', keyHeader: 'Three-Digit ZIP Code', normalizeKey: normalizeZip3 },
  county: { url: 'https://www.fhfa.gov/hpi/download/annual/hpi_at_county.xlsx', label: 'county', keyHeader: 'FIPS code', normalizeKey: normalizeCountyFips },
  cbsa: { url: 'https://www.fhfa.gov/hpi/download/annual/hpi_at_cbsa.xlsx', label: 'metro area (CBSA)', keyHeader: 'CBSA', normalizeKey: normalizeCbsaCode },
  state: { url: 'https://www.fhfa.gov/hpi/download/annual/hpi_at_state.xlsx', label: 'state', keyHeader: 'Abbreviation', normalizeKey: normalizeStateAbbr },
}

async function fetchWorkbookRows(url: string, label: string): Promise<unknown[][]> {
  const buffer = await fetchBuffer(url, label)
  const workbook = XLSX.read(buffer, { type: 'buffer' })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false })
}

async function fetchHpiLevel(file: HpiFile) {
  const rows = await fetchWorkbookRows(file.url, `FHFA annual ${file.label} HPI`)
  const headerIndex = rows.findIndex((r) => r.includes(file.keyHeader))
  if (headerIndex < 0) throw new Error(`FHFA ${file.label} workbook header row not found`)
  const header = rows[headerIndex] as string[]
  const columns = { key: header.indexOf(file.keyHeader), year: header.indexOf('Year'), hpi: header.indexOf('HPI') }
  if (columns.year < 0 || columns.hpi < 0) throw new Error(`FHFA ${file.label} workbook is missing Year or HPI columns`)
  const { series, latestYear } = buildHpiSeries(rows.slice(headerIndex + 1), columns, file.normalizeKey)
  if (latestYear === null) throw new Error(`FHFA ${file.label} workbook contained no HPI rows`)
  return { series, latestYear }
}

async function fetchHpi(): Promise<{ index: HpiIndex; latestYear: number }> {
  const loaded = {} as HpiIndex
  let latestYear = Infinity
  for (const level of HPI_LEVELS) {
    const result = await fetchHpiLevel(HPI_FILES[level])
    loaded[level] = result.series
    latestYear = Math.min(latestYear, result.latestYear)
    console.log(`  ${level}: ${result.series.size} geographies, latest year ${result.latestYear}`)
  }
  return { index: loaded, latestYear }
}

function parseGazetteerText(text: string) {
  const lines = text.split('\n').filter((l) => l.trim())
  const features: Array<{
    type: 'Feature'
    properties: { ZCTA5CE20: string }
    geometry: { type: 'Point'; coordinates: [number, number] }
  }> = []

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t')
    if (cols.length < 7) continue
    const geoid = cols[0].trim()
    const lat = parseFloat(cols[cols.length - 2]?.trim())
    const lon = parseFloat(cols[cols.length - 1]?.trim())

    if (geoid && !isNaN(lat) && !isNaN(lon)) {
      features.push({
        type: 'Feature',
        properties: { ZCTA5CE20: geoid.padStart(5, '0') },
        geometry: { type: 'Point', coordinates: [lon, lat] },
      })
    }
  }
  return features
}

// FIPS code → state abbreviation + name mapping
const STATE_FIPS: Record<string, { abbr: string; name: string }> = {
  '01': { abbr: 'AL', name: 'Alabama' }, '02': { abbr: 'AK', name: 'Alaska' },
  '04': { abbr: 'AZ', name: 'Arizona' }, '05': { abbr: 'AR', name: 'Arkansas' },
  '06': { abbr: 'CA', name: 'California' }, '08': { abbr: 'CO', name: 'Colorado' },
  '09': { abbr: 'CT', name: 'Connecticut' }, '10': { abbr: 'DE', name: 'Delaware' },
  '11': { abbr: 'DC', name: 'District of Columbia' }, '12': { abbr: 'FL', name: 'Florida' },
  '13': { abbr: 'GA', name: 'Georgia' }, '15': { abbr: 'HI', name: 'Hawaii' },
  '16': { abbr: 'ID', name: 'Idaho' }, '17': { abbr: 'IL', name: 'Illinois' },
  '18': { abbr: 'IN', name: 'Indiana' }, '19': { abbr: 'IA', name: 'Iowa' },
  '20': { abbr: 'KS', name: 'Kansas' }, '21': { abbr: 'KY', name: 'Kentucky' },
  '22': { abbr: 'LA', name: 'Louisiana' }, '23': { abbr: 'ME', name: 'Maine' },
  '24': { abbr: 'MD', name: 'Maryland' }, '25': { abbr: 'MA', name: 'Massachusetts' },
  '26': { abbr: 'MI', name: 'Michigan' }, '27': { abbr: 'MN', name: 'Minnesota' },
  '28': { abbr: 'MS', name: 'Mississippi' }, '29': { abbr: 'MO', name: 'Missouri' },
  '30': { abbr: 'MT', name: 'Montana' }, '31': { abbr: 'NE', name: 'Nebraska' },
  '32': { abbr: 'NV', name: 'Nevada' }, '33': { abbr: 'NH', name: 'New Hampshire' },
  '34': { abbr: 'NJ', name: 'New Jersey' }, '35': { abbr: 'NM', name: 'New Mexico' },
  '36': { abbr: 'NY', name: 'New York' }, '37': { abbr: 'NC', name: 'North Carolina' },
  '38': { abbr: 'ND', name: 'North Dakota' }, '39': { abbr: 'OH', name: 'Ohio' },
  '40': { abbr: 'OK', name: 'Oklahoma' }, '41': { abbr: 'OR', name: 'Oregon' },
  '42': { abbr: 'PA', name: 'Pennsylvania' }, '44': { abbr: 'RI', name: 'Rhode Island' },
  '45': { abbr: 'SC', name: 'South Carolina' }, '46': { abbr: 'SD', name: 'South Dakota' },
  '47': { abbr: 'TN', name: 'Tennessee' }, '48': { abbr: 'TX', name: 'Texas' },
  '49': { abbr: 'UT', name: 'Utah' }, '50': { abbr: 'VT', name: 'Vermont' },
  '51': { abbr: 'VA', name: 'Virginia' }, '53': { abbr: 'WA', name: 'Washington' },
  '54': { abbr: 'WV', name: 'West Virginia' }, '55': { abbr: 'WI', name: 'Wisconsin' },
  '56': { abbr: 'WY', name: 'Wyoming' }, '72': { abbr: 'PR', name: 'Puerto Rico' },
}

function logCoverage(label: string, count: number, total: number) {
  console.log(`  ${label}: ${count}/${total}`)
}

function writeMetros(metros: ReturnType<typeof buildMetros>) {
  const path = join(OUT_DIR, 'metros.json')
  const serialized = JSON.stringify(metros)
  writeFileSync(path, serialized)
  console.log(`Wrote ${metros.length} metro areas to ${path} (~${(Buffer.byteLength(serialized) / 1024).toFixed(0)} KB)`)
}

async function buildMetrosFromExistingData() {
  const raw = JSON.parse(readFileSync(join(OUT_DIR, 'housing-data.json'), 'utf8')) as Record<string, unknown>
  const zips = Object.keys(raw).filter((key) => key !== '_meta')
  const countyByZip = buildCountyByZip(await fetchText(REL_COUNTY_URL, 'Census ZCTA-county relationship file'))
  const delineation = await fetchWorkbookRows(CBSA_DELINEATION_URL, 'Census CBSA delineation file')
  writeMetros(buildMetros({
    titles: parseCbsaTitles(delineation),
    cbsaByCounty: parseCbsaCrosswalk(delineation),
    countyByZip,
    zips,
  }))
}

async function main() {
  if (!existsSync(OUT_DIR)) {
    mkdirSync(OUT_DIR, { recursive: true })
  }
  if (process.argv.includes('--metros-only')) {
    await buildMetrosFromExistingData()
    return
  }

  // --- 1. Census ACS 5-year ---
  const acsVintage = await findLatestAcsVintage()
  const window = acsWindow(acsVintage)
  console.log(`Latest ACS 5-year vintage: ${acsVintage} (${window.start}-${window.end})`)
  const acs = await fetchAcs(acsVintage)
  console.log(`  Parsed ${acs.size} ZCTAs`)

  // --- 2. FHFA ZIP5 house price index ---
  const { index: hpi, latestYear: hpiYear } = await fetchHpi()

  // --- 3. State and place per ZIP ---
  const placements = buildPlacements(
    await fetchText(REL_COUNTY_URL, 'Census ZCTA-county relationship file'),
    await fetchText(REL_PLACE_URL, 'Census ZCTA-place relationship file'),
  )

  const delineation = await fetchWorkbookRows(CBSA_DELINEATION_URL, 'Census CBSA delineation file')
  const cbsaByCounty = parseCbsaCrosswalk(delineation)
  console.log(`  Mapped ${cbsaByCounty.size} counties to CBSAs`)

  // --- 4. Merge into housing-data.json ---
  const records = buildHousingRecords({ acs, hpi, placements, cbsaByCounty, acsVintage, hpiYear })
  const zips = Object.keys(records)
  const values = Object.values(records)
  console.log('\nCoverage')
  logCoverage('ZIPs written', zips.length, acs.size)
  logCoverage('with home value', values.filter((r) => r.medianHomeValue !== null).length, zips.length)
  logCoverage('with rent', values.filter((r) => r.medianRent !== null).length, zips.length)
  logCoverage('with household income', values.filter((r) => r.medianHouseholdIncome !== undefined).length, zips.length)
  const withValue = values.filter((r) => r.medianHomeValue !== null)
  for (const level of HPI_LEVELS) {
    logCoverage(`home value adjusted at ${level}`, withValue.filter((r) => r.hpiLevel === level).length, withValue.length)
  }
  logCoverage('home value unadjusted', withValue.filter((r) => r.hpiLevel === undefined).length, withValue.length)
  logCoverage('with 5-year appreciation', values.filter((r) => r.appreciation5yr !== undefined).length, zips.length)
  logCoverage('with state', values.filter((r) => r.state).length, zips.length)
  logCoverage('with place name', values.filter((r) => r.name).length, zips.length)

  const housingData = {
    _meta: {
      acsVintage,
      acsMidpointYear: window.midpoint,
      hpiYear,
      fetchedAt: new Date().toISOString().split('T')[0],
      sources: [
        {
          name: `U.S. Census Bureau, American Community Survey 5-year estimates ${window.start}-${window.end}`,
          url: 'https://www.census.gov/programs-surveys/acs',
          license: 'Public domain (U.S. Government work)',
        },
        {
          name: `FHFA House Price Index, annual ZIP5 with ZIP3, county, metro area and state fallbacks, through ${hpiYear}`,
          url: 'https://www.fhfa.gov/data/hpi/datasets',
          license: 'Public domain (U.S. Government work)',
        },
        {
          name: 'U.S. Census Bureau, 2020 ZCTA relationship files, 2023 CBSA delineation and Gazetteer',
          url: 'https://www.census.gov/geographies/reference-files.html',
          license: 'Public domain (U.S. Government work)',
        },
      ],
    },
    ...records,
  }

  const housingPath = join(OUT_DIR, 'housing-data.json')
  const serialized = JSON.stringify(housingData)
  writeFileSync(housingPath, serialized)
  console.log(`\nWrote ${zips.length} ZIP codes to ${housingPath} (~${(Buffer.byteLength(serialized) / 1024 / 1024).toFixed(1)} MB)`)

  writeMetros(buildMetros({
    titles: parseCbsaTitles(delineation),
    cbsaByCounty,
    countyByZip: new Map([...placements].map(([zip, placement]) => [zip, placement.countyFips])),
    zips,
  }))

  // --- 5. Fetch Census Gazetteer ZCTA centroids (ZIP archive) ---
  let centroidFeatures: ReturnType<typeof parseGazetteerText> = []

  for (const url of [GAZETTEER_URL, GAZETTEER_FALLBACK]) {
    try {
      const buf = await fetchBuffer(url, 'Census ZCTA Gazetteer')
      const zip = new AdmZip(buf)
      const entries = zip.getEntries()

      // Find the text file inside the ZIP
      const textEntry = entries.find((e) => e.entryName.endsWith('.txt'))
      if (!textEntry) throw new Error('No .txt file found in ZIP archive')

      const gazText = textEntry.getData().toString('utf-8')
      centroidFeatures = parseGazetteerText(gazText)

      if (centroidFeatures.length > 0) {
        console.log(`  Parsed ${centroidFeatures.length} ZCTA centroids`)
        break
      }
    } catch (err) {
      console.warn(`  Warning: Could not fetch from ${url}:`, (err as Error).message)
    }
  }

  if (centroidFeatures.length === 0) {
    console.error('Could not fetch Gazetteer data from any source.')
    console.log('Download manually from: https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html')
  } else {
    const centroidGeoJson = { type: 'FeatureCollection' as const, features: centroidFeatures }
    const centroidPath = join(OUT_DIR, 'zip-centroids.json')
    writeFileSync(centroidPath, JSON.stringify(centroidGeoJson))
    console.log(`Wrote ${centroidFeatures.length} ZIP centroids to ${centroidPath}`)
    const centroidSize = (Buffer.byteLength(JSON.stringify(centroidGeoJson)) / 1024 / 1024).toFixed(1)
    console.log(`  File size: ~${centroidSize} MB`)
  }

  // --- 6. Fetch US state boundaries (TopoJSON, converted to GeoJSON) ---
  try {
    const topology = await fetchJson(US_STATES_URL, 'US state boundaries (TopoJSON)') as Topology<{ states: GeometryCollection }>
    const geoJson = feature(topology, topology.objects.states)
    for (const feat of geoJson.features) {
      const stateInfo = STATE_FIPS[String(feat.id).padStart(2, '0')]
      if (stateInfo) {
        const props = (feat.properties ?? {}) as Record<string, string>
        props.STUSPS = stateInfo.abbr
        props.NAME = stateInfo.name
        feat.properties = props
      }
    }

    const statesPath = join(OUT_DIR, 'us-states.json')
    const statesJson = JSON.stringify(geoJson)
    writeFileSync(statesPath, statesJson)
    console.log(`Wrote ${geoJson.features.length} state boundaries to ${statesPath} (~${(Buffer.byteLength(statesJson) / 1024 / 1024).toFixed(1)} MB)`)
  } catch (err) {
    console.warn('  Warning: Could not fetch US state boundaries:', (err as Error).message)
    console.warn('  Choropleth map will not be available.')
  }

  console.log('\nDone! Housing data is ready in public/data/')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
