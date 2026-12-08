import type { HpiLevel } from '../types'

/** Levels whose price trend is local enough to show as the ZIP's own appreciation. */
export function showsAppreciation(level: HpiLevel | undefined): boolean {
  return level === 'zip5' || level === 'zip3' || level === 'county'
}

export function appreciationLabel(level: HpiLevel | undefined): string {
  return level === 'county' ? '5-year change (county trend)' : '5-year change'
}

export function hpiNote(level: HpiLevel | undefined): string | null {
  switch (level) {
    case 'cbsa':
      return 'Home value estimated from a metro-wide price trend; local prices may differ.'
    case 'state':
      return 'Home value estimated from a statewide price trend; local prices may differ.'
    case undefined:
      return 'Home value is a survey figure not adjusted to current prices; local prices may differ.'
    default:
      return null
  }
}
