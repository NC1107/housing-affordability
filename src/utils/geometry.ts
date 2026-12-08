export type LngLatBounds = [[number, number], [number, number]]

function collectPositions(coordinates: unknown, out: [number, number][]): void {
  if (!Array.isArray(coordinates)) return
  if (typeof coordinates[0] === 'number') {
    out.push([coordinates[0] as number, coordinates[1] as number])
    return
  }
  for (const part of coordinates) collectPositions(part, out)
}

export function boundsOfPositions(positions: Iterable<[number, number]>): LngLatBounds | null {
  let minLon = Infinity
  let minLat = Infinity
  let maxLon = -Infinity
  let maxLat = -Infinity
  for (const [lon, lat] of positions) {
    if (lon < minLon) minLon = lon
    if (lon > maxLon) maxLon = lon
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }
  return minLon === Infinity ? null : [[minLon, minLat], [maxLon, maxLat]]
}

/** Bounding box of any GeoJSON geometry (Polygon, MultiPolygon, Point, ...). */
export function geometryBounds(geometry: GeoJSON.Geometry | null | undefined): LngLatBounds | null {
  if (!geometry || geometry.type === 'GeometryCollection') return null
  const positions: [number, number][] = []
  collectPositions(geometry.coordinates, positions)
  return boundsOfPositions(positions)
}
