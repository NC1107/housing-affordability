import { describe, expect, it } from 'vitest'
import { boundsOfPositions, geometryBounds } from '../geometry'

describe('geometryBounds', () => {
  it('handles polygons', () => {
    const polygon: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[[-105, 39], [-104, 39], [-104, 40], [-105, 40], [-105, 39]]] }
    expect(geometryBounds(polygon)).toEqual([[-105, 39], [-104, 40]])
  })

  it('handles multipolygons', () => {
    const multi: GeoJSON.MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [
        [[[-105, 39], [-104, 39], [-104, 40], [-105, 39]]],
        [[[-100, 35], [-99, 35], [-99, 36], [-100, 35]]],
      ],
    }
    expect(geometryBounds(multi)).toEqual([[-105, 35], [-99, 40]])
  })

  it('handles points and missing geometry', () => {
    expect(geometryBounds({ type: 'Point', coordinates: [-105, 39] })).toEqual([[-105, 39], [-105, 39]])
    expect(geometryBounds(null)).toBeNull()
  })
})

describe('boundsOfPositions', () => {
  it('returns null for no positions', () => {
    expect(boundsOfPositions([])).toBeNull()
  })
})
