import type { ZipTier } from '../types'

export type MapTheme = 'light' | 'dark'

export interface ChoroplethStep {
  min: number
  color: string
  label: string
}

export interface MapPalette {
  tierFill: Record<ZipTier, string>
  tierLine: Record<ZipTier, string>
  noDataFill: string
  noDataLine: string
  stateNoDataFill: string
  reachLine: string
  focusLine: string
  selectedLine: string
  stateLine: string
  /** Sequential ramp from the lowest share to the highest. */
  choropleth: ChoroplethStep[]
}

const STEP_LABELS = ['0-9%', '10-19%', '20-39%', '40-59%', '60-79%', '80-100%']
const STEP_MINS = [0, 10, 20, 40, 60, 80]

function steps(colors: string[]): ChoroplethStep[] {
  return colors.map((color, i) => ({ min: STEP_MINS[i], color, label: STEP_LABELS[i] }))
}

// One ramp for both themes so a color means the same share everywhere. Its ends stay out of the extremes:
// the pale step still reads on a dark basemap and the deep step still reads on a light one, and the state outlines carry the rest.
const SHARE_RAMP = steps(['#ecd982', '#a8d38c', '#5fbfa5', '#2f9bb8', '#3a78c4', '#4a55b8'])

// Tiers differ in lightness as well as hue, so they stay apart under deuteranopia, protanopia and tritanopia.
const LIGHT: MapPalette = {
  tierFill: { affordable: '#2b8cbe', stretch: '#f6d04d', unaffordable: '#8c1c3e' },
  tierLine: { affordable: '#1f6f99', stretch: '#8a6a00', unaffordable: '#6b1530' },
  noDataFill: '#d1d5db',
  noDataLine: '#9ca3af',
  stateNoDataFill: '#e5e7eb',
  reachLine: '#60a5fa',
  focusLine: '#111827',
  selectedLine: '#1d4ed8',
  stateLine: '#374151',
  choropleth: SHARE_RAMP,
}

// On a dark basemap a darker fill disappears, so the tiers brighten.
const DARK: MapPalette = {
  tierFill: { affordable: '#4aa8de', stretch: '#f6d04d', unaffordable: '#d04a76' },
  tierLine: { affordable: '#8fd0f5', stretch: '#ffe58a', unaffordable: '#ff8fb0' },
  noDataFill: '#9ca3af',
  noDataLine: '#9aa4b5',
  stateNoDataFill: '#374151',
  reachLine: '#60a5fa',
  focusLine: '#f3f4f6',
  selectedLine: '#bfdbfe',
  stateLine: '#9ca3af',
  choropleth: SHARE_RAMP,
}

export const MAP_PALETTES: Record<MapTheme, MapPalette> = { light: LIGHT, dark: DARK }
