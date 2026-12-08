import { normalizeCbsaCode } from './housing-data'

export interface CbsaTitle {
  title: string
  type: 'Metropolitan Statistical Area' | 'Micropolitan Statistical Area'
}

export interface Metro {
  cbsaCode: string
  name: string
  slug: string
  principalCity: string
  states: string[]
  zips: string[]
}

/** City names whose hyphen is part of the name, not a separator between principal cities. */
const HYPHENATED_CITIES = ['Winston-Salem', 'Wilkes-Barre']

const MARK = '\u0000'

/** Reads CBSA titles and types from the Census delineation file (list 1). */
export function parseCbsaTitles(rows: Array<Array<unknown>>): Map<string, CbsaTitle> {
  const headerIndex = rows.findIndex((row) => row.includes('CBSA Code'))
  if (headerIndex < 0) throw new Error('CBSA delineation header row not found')
  const header = rows[headerIndex].map((cell) => String(cell ?? ''))
  const codeCol = header.indexOf('CBSA Code')
  const titleCol = header.indexOf('CBSA Title')
  const typeCol = header.indexOf('Metropolitan/Micropolitan Statistical Area')
  if (titleCol < 0 || typeCol < 0) throw new Error('CBSA delineation file is missing title columns')

  const titles = new Map<string, CbsaTitle>()
  for (const row of rows.slice(headerIndex + 1)) {
    const code = normalizeCbsaCode(String(row[codeCol] ?? ''))
    const title = String(row[titleCol] ?? '').trim()
    const type = String(row[typeCol] ?? '').trim()
    if (!code || !title) continue
    if (type !== 'Metropolitan Statistical Area' && type !== 'Micropolitan Statistical Area') continue
    titles.set(code, { title, type })
  }
  return titles
}

/** Splits "Denver-Aurora-Centennial, CO" into its principal city and state list. */
export function parseCbsaTitle(title: string): { principalCity: string; states: string[] } {
  const comma = title.lastIndexOf(',')
  const cityPart = comma < 0 ? title : title.slice(0, comma)
  const statePart = comma < 0 ? '' : title.slice(comma + 1)

  let masked = cityPart
  HYPHENATED_CITIES.forEach((city, i) => {
    masked = masked.replace(city, `${MARK}${i}${MARK}`)
  })
  const cities = masked
    .split(/-+/)
    .map((piece) => piece.replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, i) => HYPHENATED_CITIES[Number(i)]).trim())
    .filter(Boolean)
  const states = statePart.split('-').map((s) => s.trim()).filter((s) => /^[A-Z]{2}$/.test(s))
  return { principalCity: cities[0] ?? title, states }
}

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface BuildMetrosInput {
  titles: Map<string, CbsaTitle>
  cbsaByCounty: Map<string, string>
  countyByZip: Map<string, string>
  zips: Iterable<string>
}

/**
 * Groups ZIPs into CBSAs through each ZIP's dominant county. Slugs are
 * principal city plus first state, with the CBSA code appended on collision.
 */
export function buildMetros(input: BuildMetrosInput): Metro[] {
  const { titles, cbsaByCounty, countyByZip } = input
  const zipsByCbsa = new Map<string, string[]>()
  for (const zip of [...input.zips].sort()) {
    const county = countyByZip.get(zip)
    const cbsa = county ? cbsaByCounty.get(county) : undefined
    if (!cbsa) continue
    const list = zipsByCbsa.get(cbsa) ?? []
    list.push(zip)
    zipsByCbsa.set(cbsa, list)
  }

  const used = new Set<string>()
  const metros: Metro[] = []
  for (const cbsaCode of [...zipsByCbsa.keys()].sort()) {
    const entry = titles.get(cbsaCode)
    if (!entry) continue
    const { principalCity, states } = parseCbsaTitle(entry.title)
    const base = slugify(`${principalCity} ${states[0] ?? ''}`)
    const slug = used.has(base) ? `${base}-${cbsaCode}` : base
    used.add(slug)
    metros.push({ cbsaCode, name: entry.title, slug, principalCity, states, zips: zipsByCbsa.get(cbsaCode)! })
  }
  return metros
}
