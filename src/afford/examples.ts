/** Canonical query strings of the worked examples in llms.txt and the sitemap; only these pages are offered to search engines. */
export const EXAMPLE_QUERIES: readonly string[] = [
  'income=95000&state=MD&filing=single&mode=buy&cash=40000',
  'income=160000&state=CO&filing=married&mode=buy&metro=denver-co',
  'income=75000&state=TX&filing=single&mode=rent',
]

export function isExampleQuery(canonicalQuery: string): boolean {
  return EXAMPLE_QUERIES.includes(canonicalQuery)
}
