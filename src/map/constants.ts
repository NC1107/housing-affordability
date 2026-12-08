import type { LngLatBounds } from '../utils/geometry'

export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
export const OPENFREEMAP_DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'

export function basemapStyleUrl(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? OPENFREEMAP_DARK_STYLE_URL : OPENFREEMAP_STYLE_URL
}

export const CONTIGUOUS_US: LngLatBounds = [[-125, 24], [-66.5, 49.6]]

export const EMPTY_COLLECTION: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

export const SOURCE = {
  states: 'states',
  zcta: 'zcta',
  dots: 'zip-dots',
  field: 'zip-field',
  work: 'work-pin',
} as const

export const STATE_LAYERS = ['states-fill', 'states-line']
export const FIELD_LAYER = 'zip-field'
export const ZIP_LAYERS = ['zcta-fill', 'zcta-line', 'zcta-focus']
