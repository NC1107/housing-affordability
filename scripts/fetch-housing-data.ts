/**
 * Builds the public-domain housing dataset and static map layers:
 *   public/data/housing/<national|tiers|search|ST>.<hash>.json (columnar, split by what each view loads: Census ACS 5-year + FHFA HPI + Gazetteer centroids)
 *   public/data/us-states.<hash>.json
 *   src/data/dataManifest.json            (fingerprinted file names the app loads)
 *   build-data/metros.json                (CBSA -> ZIPs, read at build time only)
 *
 * Usage: npm run fetch-data
 *        npm run build-metros   (rebuilds only metros.json from the existing housing data)
 * Everything comes from keyless public files: Census table-based ACS summary files, FHFA,
 * and the BLS public data API (no key needed for the few series used here).
 */
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import * as XLSX from 'xlsx'
import { acsWindow, HPI_LEVELS, type DataMeta, type HpiLevel } from '../src/shared/dataContract'
import { readHousingData } from '../src/data/housingFile'
import {
  buildHousingRecords,
  buildTaxRates,
  GEO_PREFIX,
  parseAcsBulkGeos,
  zctaRows,
  type AcsEstimate,
  buildCountyByZip,
  buildHpiSeries,
  buildPlacements,
  hasAcsValues,
  mergeAcsFields,
  normalizeCbsaCode,
  normalizeCountyFips,
  normalizeStateAbbr,
  normalizeZip,
  normalizeZip3,
  parseCbsaCrosswalk,
  type AcsField,
  type Centroid,
  type HpiIndex,
} from './lib/housing-data'
import { buildMetros, parseCbsaTitles } from './lib/metros'
import { BUILD_DATA_DIR, PUBLIC_DATA_DIR, updateManifest, writeFingerprinted } from './lib/dataFiles'
import { writeHousingFiles } from './lib/housingFiles'
import { downloadBuffer, downloadJson, downloadText, MB, type DownloadOptions } from './lib/download'
import { readZipText } from './lib/safeZip'
import { STATE_BY_FIPS } from './lib/stateFips'
import { allSeriesIds, BLS_API_URL, buildRentAdjustment, parseBlsResponse } from './lib/cpi'
import { INSURANCE_SOURCE, NATIONAL_AVERAGE_INSURANCE, STATE_INSURANCE } from './lib/insurance'

const ACS_BULK_URL = (vintage: number, table: string) =>
  `https://www2.census.gov/programs-surveys/acs/summary_file/${vintage}/table-based-SF/data/5YRData/acsdt5y${vintage}-${table}.dat`
const ACS_TABLES = {
  homeValue: 'b25077',
  rent: 'b25064',
  income: 'b19013',
  population: 'b01003',
  taxes: 'b25103',
  tenure: 'b25003',
  age: 'b01002',
} as const

// Census 2020 ZCTA relationship files supply each ZIP's state and place name
const REL_BASE = 'https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520'
const REL_COUNTY_URL = `${REL_BASE}/tab20_zcta520_county20_natl.txt`
const REL_PLACE_URL = `${REL_BASE}/tab20_zcta520_place20_natl.txt`

// Census July 2023 CBSA delineation (latest), maps each county to its CBSA
const CBSA_DELINEATION_URL = 'https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx'

// Census Bureau ZCTA Gazetteer (tab-delimited inside a ZIP archive, has lat/lon centroids)
const GAZETTEER_URL = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_zcta_national.zip'
const GAZETTEER_FALLBACK = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_Gaz_zcta_national.zip'

// US state boundaries, pinned to an exact us-atlas release so the output is reproducible
const US_STATES_URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json'

const MIN_ZCTA_COUNT = 30000

const SMALL: Omit<DownloadOptions, 'label'> = { maxBytes: 20 * MB, timeoutMs: 60_000 }
const LARGE: Omit<DownloadOptions, 'label'> = { maxBytes: 300 * MB, timeoutMs: 600_000 }

const fetchText = (url: string, label: string, limits = LARGE) => {
  console.log(`Downloading ${label}...`)
  return downloadText(url, { ...limits, label })
}
const fetchJson = (url: string, label: string, limits = SMALL) => {
  console.log(`Downloading ${label}...`)
  return downloadJson(url, { ...limits, label })
}
const fetchBuffer = (url: string, label: string, limits = LARGE) => {
  console.log(`Downloading ${label}...`)
  return downloadBuffer(url, { ...limits, label })
}

async function acsVintageExists(vintage: number): Promise<boolean> {
  try {
    const head = await downloadBuffer(ACS_BULK_URL(vintage, ACS_TABLES.homeValue), {
      ...SMALL,
      label: `ACS ${vintage} probe`,
      headers: { Range: 'bytes=0-63' },
    })
    // The Census CDN answers unknown paths with an HTML 200 page, so check the file header too
    return head.toString('utf8').startsWith('GEO_ID')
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

type AcsRows = Map<string, AcsEstimate>

async function fetchAcsTable(vintage: number, table: string, prefixes: readonly string[], variable = 0): Promise<AcsRows[]> {
  const text = await fetchText(ACS_BULK_URL(vintage, table), `ACS ${vintage} 5-year table ${table.toUpperCase()}`)
  return prefixes.map((prefix) => parseAcsBulkGeos(text, prefix, variable))
}

function zipEstimates(rows: AcsRows, label: string, field: 'estimate' | 'moe'): Map<string, number | null> {
  const zips = zctaRows(rows)
  if (zips.length < MIN_ZCTA_COUNT) throw new Error(`ACS table ${label} has only ${zips.length} ZCTA rows; expected at least ${MIN_ZCTA_COUNT}`)
  return new Map(zips.map(([zip, value]) => [zip, value[field]]))
}

async function fetchAcs(vintage: number) {
  const { zcta, county, state, nation } = GEO_PREFIX
  const [valueZips, valueCounties, valueStates, valueNation] = await fetchAcsTable(vintage, ACS_TABLES.homeValue, [zcta, county, state, nation])
  const [rentZips, rentCounties] = await fetchAcsTable(vintage, ACS_TABLES.rent, [zcta, county])
  const [incomeZips] = await fetchAcsTable(vintage, ACS_TABLES.income, [zcta])
  const [populationZips] = await fetchAcsTable(vintage, ACS_TABLES.population, [zcta])
  const [taxCounties, taxStates, taxNation] = await fetchAcsTable(vintage, ACS_TABLES.taxes, [county, state, nation])
  const [ownerZips] = await fetchAcsTable(vintage, ACS_TABLES.tenure, [zcta], 1)
  const [ageZips] = await fetchAcsTable(vintage, ACS_TABLES.age, [zcta])

  const fields = new Map<AcsField, Map<string, number | null>>([
    ['medianHomeValue', zipEstimates(valueZips, 'B25077', 'estimate')],
    ['homeValueMoe', zipEstimates(valueZips, 'B25077', 'moe')],
    ['medianRent', zipEstimates(rentZips, 'B25064', 'estimate')],
    ['rentMoe', zipEstimates(rentZips, 'B25064', 'moe')],
    ['medianHouseholdIncome', zipEstimates(incomeZips, 'B19013', 'estimate')],
    ['population', zipEstimates(populationZips, 'B01003', 'estimate')],
    ['ownerOccupiedHomes', zipEstimates(ownerZips, 'B25003', 'estimate')],
    ['medianAge', zipEstimates(ageZips, 'B01002', 'estimate')],
  ])
  const nationalRate = (taxNation.get('')?.estimate ?? 0) / (valueNation.get('')?.estimate ?? 1) * 100
  const medianOf = (rows: AcsRows) => new Map([...rows].flatMap(([key, { estimate }]): Array<[string, number]> => (estimate ? [[key, estimate]] : [])))
  const countyMedians = { value: medianOf(valueCounties), rent: medianOf(rentCounties) }
  return { acs: mergeAcsFields(fields), tax: { taxCounties, valueCounties, taxStates, valueStates, nationalRate: Math.round(nationalRate * 100) / 100 }, countyMedians }
}

async function fetchRentAdjustment(vintage: number, midpointYear: number) {
  console.log('Downloading BLS CPI rent of primary residence and all-items series...')
  const body = await downloadJson(BLS_API_URL, {
    ...SMALL,
    label: 'BLS CPI',
    method: 'POST',
    body: JSON.stringify({ seriesid: allSeriesIds(), startyear: String(midpointYear), endyear: String(new Date().getFullYear()) }),
    headers: { 'Content-Type': 'application/json' },
  })
  return buildRentAdjustment(parseBlsResponse(body), vintage, midpointYear)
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

function parseGazetteerText(text: string): Map<string, Centroid> {
  const centroids = new Map<string, Centroid>()
  const lines = text.split('\n').filter((line) => line.trim())
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t')
    if (cols.length < 7) continue
    const zip = normalizeZip(cols[0])
    const lat = parseFloat(cols[cols.length - 2]?.trim())
    const lon = parseFloat(cols[cols.length - 1]?.trim())
    if (zip && Number.isFinite(lat) && Number.isFinite(lon)) centroids.set(zip, { lat, lon })
  }
  return centroids
}

async function fetchCentroids(): Promise<Map<string, Centroid>> {
  for (const url of [GAZETTEER_URL, GAZETTEER_FALLBACK]) {
    try {
      const archive = await fetchBuffer(url, 'Census ZCTA Gazetteer', SMALL)
      const entryName = `${url.split('/').pop()!.replace(/\.zip$/, '')}.txt`
      const centroids = parseGazetteerText(readZipText(archive, entryName, { maxEntryBytes: 50 * MB }))
      if (centroids.size >= MIN_ZCTA_COUNT) return centroids
      console.warn(`  Gazetteer ${url} has only ${centroids.size} ZCTAs`)
    } catch (err) {
      console.warn(`  Warning: Could not fetch from ${url}:`, (err as Error).message)
    }
  }
  throw new Error('Could not fetch Gazetteer ZCTA centroids from any source')
}

function logCoverage(label: string, count: number, total: number) {
  console.log(`  ${label}: ${count}/${total}`)
}

function writeMetros(metros: ReturnType<typeof buildMetros>) {
  mkdirSync(BUILD_DATA_DIR, { recursive: true })
  const path = join(BUILD_DATA_DIR, 'metros.json')
  const serialized = JSON.stringify(metros)
  writeFileSync(path, serialized)
  console.log(`Wrote ${metros.length} metro areas to ${path} (~${(Buffer.byteLength(serialized) / 1024).toFixed(0)} KB)`)
}

async function buildMetrosFromExistingData() {
  const zips = readHousingData().records.filter(hasAcsValues).map((record) => record.zip)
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
  mkdirSync(PUBLIC_DATA_DIR, { recursive: true })
  if (process.argv.includes('--metros-only')) {
    await buildMetrosFromExistingData()
    return
  }

  // --- 1. Census ACS 5-year ---
  const acsVintage = await findLatestAcsVintage()
  const window = acsWindow(acsVintage)
  console.log(`Latest ACS 5-year vintage: ${acsVintage} (${window.start}-${window.end})`)
  const { acs, tax, countyMedians } = await fetchAcs(acsVintage)
  const rentAdjustment = await fetchRentAdjustment(acsVintage, window.midpoint)
  console.log(`  Rent factors to ${rentAdjustment.toYear}: national ${rentAdjustment.nationalFactor}, ${JSON.stringify(rentAdjustment.factorByRegion)}`)
  console.log(`  Parsed ${acs.size} ZCTAs`)

  // --- 2. FHFA ZIP5 house price index ---
  const { index: hpi, latestYear: hpiYear } = await fetchHpi()

  // The county price index brings published tax rates from their own year up to the present
  const taxRates = buildTaxRates(tax.taxCounties, tax.valueCounties, tax.taxStates, tax.valueStates, tax.nationalRate, { latestYear: hpiYear, countyHpi: hpi.county })
  console.log(`  Property tax rates: ${taxRates.county.size} counties, ${taxRates.state.size} states, ${taxRates.place.size} cities, national ${taxRates.national}%`)

  // --- 3. State and place per ZIP ---
  const placements = buildPlacements(
    await fetchText(REL_COUNTY_URL, 'Census ZCTA-county relationship file'),
    await fetchText(REL_PLACE_URL, 'Census ZCTA-place relationship file'),
  )

  const delineation = await fetchWorkbookRows(CBSA_DELINEATION_URL, 'Census CBSA delineation file')
  const cbsaByCounty = parseCbsaCrosswalk(delineation)
  console.log(`  Mapped ${cbsaByCounty.size} counties to CBSAs`)

  // --- 4. Gazetteer centroids ---
  const centroids = await fetchCentroids()
  console.log(`  Parsed ${centroids.size} ZCTA centroids`)

  // --- 5. Merge into the columnar housing data ---
  const records = buildHousingRecords({ acs, taxRates, countyMedians, rentAdjustment, hpi, placements, centroids, cbsaByCounty, acsVintage, hpiYear })
  const withAcs = records.filter(hasAcsValues)
  console.log('\nCoverage')
  logCoverage('ZIPs written', records.length, centroids.size)
  logCoverage('ACS ZIPs without a centroid (dropped)', [...acs.keys()].filter((zip) => !centroids.has(zip)).length, acs.size)
  logCoverage('with home value', records.filter((r) => r.medianHomeValue !== null).length, records.length)
  logCoverage('with rent', records.filter((r) => r.medianRent !== null).length, records.length)
  logCoverage('with household income', records.filter((r) => r.medianHouseholdIncome !== undefined).length, records.length)
  const withValue = records.filter((r) => r.medianHomeValue !== null)
  for (const level of HPI_LEVELS) {
    logCoverage(`home value adjusted at ${level}`, withValue.filter((r) => r.hpiLevel === level).length, withValue.length)
  }
  logCoverage('home value unadjusted', withValue.filter((r) => r.hpiLevel === undefined).length, withValue.length)
  logCoverage('with 5-year appreciation', records.filter((r) => r.appreciation5yr !== undefined).length, records.length)
  logCoverage('with a lower-bound property tax rate (top-coded county)', records.filter((r) => ((r.quality ?? 0) & 32) !== 0).length, records.length)
  logCoverage('with an estimated property tax rate (top-coded county)', records.filter((r) => ((r.quality ?? 0) & 64) !== 0).length, records.length)
  logCoverage('flagged as retirement communities', records.filter((r) => ((r.quality ?? 0) & 128) !== 0).length, records.length)
  logCoverage('with local property tax rate', records.filter((r) => r.propertyTaxRate !== undefined).length, records.length)
  logCoverage('flagged by margin of error or population', records.filter((r) => ((r.quality ?? 0) & 7) !== 0).length, records.length)
  logCoverage('with state', records.filter((r) => r.state).length, records.length)
  logCoverage('with place name', records.filter((r) => r.name).length, records.length)

  const meta: DataMeta = {
    acsVintage,
    acsMidpointYear: window.midpoint,
    hpiYear,
    fetchedAt: new Date().toISOString(),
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
      {
        name: `ACS tables B25103 (median real estate taxes paid) and B25077 (median value) for counties and states, ${window.start}-${window.end}`,
        url: 'https://www.census.gov/programs-surveys/acs',
        license: 'Public domain (U.S. Government work)',
      },
      {
        name: `BLS Consumer Price Index, rent of primary residence and all items, by region, ${rentAdjustment.fromYear} to ${rentAdjustment.toYear}`,
        url: 'https://www.bls.gov/cpi/data.htm',
        license: 'Public domain (U.S. Government work)',
      },
      {
        name: 'Property tax new-buyer and top-coded county estimates: Florida Department of Revenue 2024 Statewide Property Tax Overview, Miami-Dade Property Appraiser 2024 millage chart, Michigan Treasury 2024 levy and total rate reports, Maryland Department of Legislative Services county rates and Board of Public Works State rate, New Jersey Division of Taxation 2024 MOD IV average residential tax, New York Department of Taxation and Finance full-value tax rates',
        url: 'https://floridarevenue.com/property/Documents/2024_County_Profiles.pdf',
        license: 'Public government publications; figures cited as facts',
      },
      {
        name: INSURANCE_SOURCE.name,
        url: INSURANCE_SOURCE.url,
        license: INSURANCE_SOURCE.license,
      },
    ],
    localCosts: {
      stateInsurance: { ...STATE_INSURANCE },
      stateTaxRate: Object.fromEntries([...taxRates.state].sort(([a], [b]) => a.localeCompare(b))),
      nationalInsurance: NATIONAL_AVERAGE_INSURANCE,
      nationalTaxRate: taxRates.national,
      insuranceSource: { ...INSURANCE_SOURCE },
    },
    rentAdjustment,
  }

  const sizes = writeHousingFiles(meta, records)
  console.log(`\nWrote ${records.length} ZIP codes in ${Object.keys(sizes).length} files (~${(Object.values(sizes).reduce((a, b) => a + b, 0) / 1024 / 1024).toFixed(2)} MB)`)

  writeMetros(buildMetros({
    titles: parseCbsaTitles(delineation),
    cbsaByCounty,
    countyByZip: new Map([...placements].map(([zip, placement]) => [zip, placement.countyFips])),
    zips: withAcs.map((record) => record.zip),
  }))

  // --- 6. US state boundaries (TopoJSON converted to GeoJSON) ---
  const topology = await fetchJson(US_STATES_URL, 'US state boundaries (TopoJSON)') as Topology<{ states: GeometryCollection }>
  const geoJson = feature(topology, topology.objects.states)
  for (const feat of geoJson.features) {
    const stateInfo = STATE_BY_FIPS[String(feat.id).padStart(2, '0')]
    if (stateInfo) feat.properties = { ...feat.properties, STUSPS: stateInfo.abbr, NAME: stateInfo.name }
  }
  const statesName = writeFingerprinted('us-states', JSON.stringify(geoJson))
  console.log(`Wrote ${geoJson.features.length} state boundaries to ${statesName}`)

  updateManifest({ 'us-states': statesName })
  removeLegacyFiles()
  console.log('\nDone! Housing data is ready in public/data/')
}

function removeLegacyFiles() {
  for (const legacy of ['housing-data.json', 'zip-centroids.json', 'metros.json', 'us-states.json']) {
    const path = join(PUBLIC_DATA_DIR, legacy)
    if (existsSync(path)) unlinkSync(path)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
