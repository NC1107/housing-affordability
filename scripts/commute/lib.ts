export interface Centroid {
  zip: string
  lat: number
  lon: number
}

/** Work ZIP -> (home ZIP -> free-flow driving minutes). */
export type CommuteShard = Record<string, Record<string, number>>

export function shardKey(zip: string): string {
  return zip.slice(0, 3)
}

export function haversineKm(a: Centroid, b: Centroid): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

export function candidateHomes(work: Centroid, all: Centroid[], radiusKm: number): Centroid[] {
  return all.filter((c) => c.zip !== work.zip && haversineKm(work, c) <= radiusKm)
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * Returns travel seconds per source for a many-sources-to-one-target matrix.
 * Valhalla answers in one of two shapes depending on version and the `verbose` flag.
 */
export function parseMatrixTimes(response: unknown, sourceCount: number): (number | null)[] {
  const matrix = (response as { sources_to_targets?: unknown }).sources_to_targets
  if (Array.isArray(matrix)) {
    return Array.from({ length: sourceCount }, (_, i) => {
      const cell = (matrix[i] as { time?: number | null }[] | undefined)?.[0]
      return typeof cell?.time === 'number' ? cell.time : null
    })
  }
  const durations = (matrix as { durations?: (number | null)[][] } | undefined)?.durations
  if (Array.isArray(durations)) {
    return Array.from({ length: sourceCount }, (_, i) => {
      const t = durations[i]?.[0]
      return typeof t === 'number' ? t : null
    })
  }
  throw new Error('Unrecognized Valhalla matrix response')
}
