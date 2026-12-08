import { SITE } from '../data/site'

export interface MetroSchemaInput {
  slug: string
  label: string
  title: string
  description: string
  dataDate: string | null
  temporalCoverage: string | null
}

const SOURCES = [
  { '@type': 'Dataset', name: 'American Community Survey 5-year estimates', url: 'https://www.census.gov/programs-surveys/acs' },
  { '@type': 'Dataset', name: 'FHFA House Price Index', url: 'https://www.fhfa.gov/data/hpi' },
]

export function metroUrl(slug: string): string {
  return `${SITE.url}/metro/${slug}`
}

export function breadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SITE.url}${item.path}`,
    })),
  }
}

export function metroDatasetSchema(input: MetroSchemaInput) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: input.title,
    description: input.description,
    url: metroUrl(input.slug),
    isAccessibleForFree: true,
    license: 'https://www.usa.gov/government-works',
    creator: { '@type': 'Organization', name: SITE.name, url: SITE.url },
    spatialCoverage: input.label,
    variableMeasured: ['Median home value', 'Median gross rent', 'Share of ZIP codes affordable at set incomes, single and married filing jointly'],
    isBasedOn: SOURCES,
    ...(input.dataDate ? { dateModified: input.dataDate } : {}),
    ...(input.temporalCoverage ? { temporalCoverage: input.temporalCoverage } : {}),
  }
}

/** Serializes JSON-LD so a value can never close the surrounding script element. */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
