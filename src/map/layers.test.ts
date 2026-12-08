import { describe, expect, it } from 'vitest'
import type { StyleSpecification } from 'maplibre-gl'
import { tuneBasemap } from './layers'

const label = (id: string) => ({ id, type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name}' }, paint: {} })

describe('tuneBasemap', () => {
  it('thins out state and country names in both basemap styles so they stay off the choropleth', () => {
    const style = {
      version: 8,
      sources: { openmaptiles: { type: 'vector', url: 'x' } },
      layers: [label('label_state'), label('place_state'), label('place_country_major'), label('label_country_1')],
    } as unknown as StyleSpecification
    const tuned = tuneBasemap(style, 'dark', false)
    const minzoom = Object.fromEntries(tuned.layers.map((layer) => [layer.id, layer.minzoom]))
    expect(minzoom).toEqual({ label_state: 7, place_state: 7, place_country_major: 5, label_country_1: 5 })
  })
})
