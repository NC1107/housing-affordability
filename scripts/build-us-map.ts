/**
 * Draws the state outlines as one small SVG path per state, so the first view can show a map
 * before the interactive map library and the full-resolution outlines have loaded.
 *
 * Usage: npm run build-us-map   (reads public/data/us-states, writes src/data/usMap.json)
 */
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { resolveDataFile } from '../src/shared/dataContract'
import { readManifest } from './lib/dataFiles'

const ROOT = join(import.meta.dirname, '..')
const OUTPUT = join(ROOT, 'src', 'data', 'usMap.json')
const WIDTH = 960
const HEIGHT = 600
const SIMPLIFY_TOLERANCE = 0.7
const MIN_RING_AREA = 3

type Point = [number, number]
type Projection = (lon: number, lat: number) => Point

const RAD = Math.PI / 180

/** Albers equal-area conic with unit scale; callers place and scale the result. */
function albers(centerLon: number, centerLat: number, parallel1: number, parallel2: number): Projection {
  const n = (Math.sin(parallel1 * RAD) + Math.sin(parallel2 * RAD)) / 2
  const c = Math.cos(parallel1 * RAD) ** 2 + 2 * n * Math.sin(parallel1 * RAD)
  const rho = (lat: number) => Math.sqrt(c - 2 * n * Math.sin(lat * RAD)) / n
  const rho0 = rho(centerLat)
  return (lon, lat) => {
    const theta = n * (lon - centerLon) * RAD
    return [rho(lat) * Math.sin(theta), -(rho0 - rho(lat) * Math.cos(theta))]
  }
}

const lower48 = albers(-96, 37.5, 29.5, 45.5)
const alaska = albers(-154, 50, 55, 65)
const hawaii = albers(-157, 3, 8, 18)

interface Placement {
  projection: Projection
  /** Canvas box [left, top, right, bottom] the state is fitted into, under the Southwest where the map has no land. */
  box: [number, number, number, number]
}

const PLACEMENTS: Record<string, Placement> = {
  AK: { projection: alaska, box: [12, 440, 192, 590] },
  HI: { projection: hawaii, box: [204, 520, 290, 590] },
}

function areaOf(ring: Point[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[(i + 1) % ring.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points
  let farthest = 0
  let index = 0
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distanceToSegment(points[i], points[0], points[points.length - 1])
    if (distance > farthest) {
      farthest = distance
      index = i
    }
  }
  if (farthest <= tolerance) return [points[0], points[points.length - 1]]
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)]
}

function simplifyRing(ring: Point[]): Point[] {
  const open = ring.slice(0, -1)
  const half = Math.floor(open.length / 2)
  const first = simplify(open.slice(0, half + 1), SIMPLIFY_TOLERANCE)
  const second = simplify([...open.slice(half), open[0]], SIMPLIFY_TOLERANCE)
  return [...first.slice(0, -1), ...second.slice(0, -1)]
}

function ringsOf(geometry: GeoJSON.Geometry): number[][][] {
  if (geometry.type === 'Polygon') return [geometry.coordinates[0]]
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((polygon) => polygon[0])
  return []
}

function pathFor(rings: Point[][]): string {
  return rings
    .map((ring) => {
      let previous: Point = [0, 0]
      const commands = ring.map(([x, y], i) => {
        const rx = Math.round(x * 10) / 10
        const ry = Math.round(y * 10) / 10
        const command = i === 0 ? `M${rx} ${ry}` : `l${Math.round((rx - previous[0]) * 10) / 10} ${Math.round((ry - previous[1]) * 10) / 10}`
        previous = [rx, ry]
        return command
      })
      return `${commands.join('')}z`
    })
    .join('')
}

function main() {
  const manifest = readManifest()
  const geo = JSON.parse(readFileSync(join(ROOT, 'public', 'data', resolveDataFile(manifest, 'us-states')), 'utf8')) as GeoJSON.FeatureCollection

  const projected = geo.features.flatMap((feature) => {
    const code = (feature.properties as { STUSPS?: string } | null)?.STUSPS
    if (!code || code === 'PR') return []
    const placement = PLACEMENTS[code]
    const project = placement?.projection ?? lower48
    // The Aleutians cross the antimeridian; projecting their eastern-hemisphere meridians as they are would throw them across the map.
    const wrap = (lon: number) => (code === 'AK' && lon > 0 ? lon - 360 : lon)
    const rings = ringsOf(feature.geometry).map((ring) => ring.map(([lon, lat]) => project(wrap(lon), lat)))
    return [{ code, rings, placement }]
  })

  const main = projected.filter((state) => !state.placement)
  const xs = main.flatMap((state) => state.rings.flat().map((p) => p[0]))
  const ys = main.flatMap((state) => state.rings.flat().map((p) => p[1]))
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const scale = Math.min((WIDTH - 20) / (maxX - minX), (HEIGHT - 20) / (maxY - minY))
  const originX = (WIDTH - (maxX - minX) * scale) / 2 - minX * scale
  const originY = (HEIGHT - (maxY - minY) * scale) / 2 - minY * scale
  const toCanvas = ([x, y]: Point): Point => [x * scale + originX, y * scale + originY]

  const states = projected.map(({ code, rings, placement }) => {
    let placed: Point[][]
    if (!placement) {
      placed = rings.map((ring) => ring.map(toCanvas))
    } else {
      const flat = rings.flat()
      const [left, top, right, bottom] = placement.box
      const [minX, maxX] = [Math.min(...flat.map((p) => p[0])), Math.max(...flat.map((p) => p[0]))]
      const [minY, maxY] = [Math.min(...flat.map((p) => p[1])), Math.max(...flat.map((p) => p[1]))]
      const fit = Math.min((right - left) / (maxX - minX), (bottom - top) / (maxY - minY))
      placed = rings.map((ring) => ring.map(([x, y]) => [left + (x - minX) * fit, top + (y - minY) * fit] as Point))
    }
    const kept = placed.filter((ring) => areaOf(ring) >= MIN_RING_AREA).map(simplifyRing).filter((ring) => ring.length >= 3)
    return { code, d: pathFor(kept) }
  })

  states.sort((a, b) => a.code.localeCompare(b.code))
  writeFileSync(OUTPUT, `${JSON.stringify({ viewBox: [WIDTH, HEIGHT], states })}\n`)
  console.log(`Wrote ${states.length} states to src/data/usMap.json (${Buffer.byteLength(JSON.stringify(states))} bytes of paths)`)
}

main()
