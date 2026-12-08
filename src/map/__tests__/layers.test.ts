import { describe, expect, it } from 'vitest'
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import { overlayLayers, overlaySources } from '../layers'
import { zipFillOpacity, zipOutlineColor, zipOutlineOpacity } from '../../utils/mapExpressions'

function styleWith(layers: ReturnType<typeof overlayLayers>) {
  return { version: 8, sources: overlaySources(), layers }
}

describe('overlay style', () => {
  it('passes MapLibre style validation', () => {
    expect(validateStyleMin(styleWith(overlayLayers()) as never)).toEqual([])
  })

  it('keeps commute-mode expressions valid', () => {
    const layers = overlayLayers().map((layer) => {
      if (layer.id === 'zcta-fill') return { ...layer, paint: { ...layer.paint, 'fill-opacity': zipFillOpacity(true) } }
      if (layer.id === 'zcta-line') {
        return { ...layer, paint: { ...layer.paint, 'line-color': zipOutlineColor(true), 'line-opacity': zipOutlineOpacity(true) } }
      }
      return layer
    })
    expect(validateStyleMin(styleWith(layers as never) as never)).toEqual([])
  })

  it('promotes the ZIP and state ids that feature-state relies on', () => {
    const sources = overlaySources()
    expect(sources.states).toMatchObject({ promoteId: 'STUSPS' })
    expect(sources.zcta).toMatchObject({ promoteId: 'zip' })
    expect(sources['zip-field']).toMatchObject({ promoteId: 'zip' })
  })

  it('draws neighboring ZIPs on a layer that starts hidden', () => {
    const field = overlayLayers().find((layer) => layer.id === 'zip-field')
    expect(field).toMatchObject({ type: 'circle', source: 'zip-field', layout: { visibility: 'none' } })
  })
})
