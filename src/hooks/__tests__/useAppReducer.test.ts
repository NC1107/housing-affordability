import { describe, expect, it } from 'vitest'
import { appReducer, initialAppState, type AppState } from '../useAppReducer'
import type { WorkLocation } from '../../types'

const denver: WorkLocation = { zip: '80202', lat: 39.75, lon: -104.99, state: 'CO', name: 'Denver, CO' }

const drilled: AppState = {
  ...initialAppState,
  searched: true,
  selectedState: 'CA',
  selectedZip: '90001',
  highlightedZip: '90001',
  zctaGeoJson: { type: 'FeatureCollection', features: [] },
}

describe('appReducer work location', () => {
  it('setting a work ZIP leaves any state drill-down and starts loading commute times', () => {
    const next = appReducer(drilled, { type: 'SET_WORK_LOCATION', location: denver })
    expect(next.workLocation).toEqual(denver)
    expect(next.commute).toEqual({ status: 'loading' })
    expect(next.selectedState).toBeNull()
    expect(next.selectedZip).toBeNull()
    expect(next.zctaGeoJson).toBeNull()
    expect(next.focusZip?.zip).toBe('80202')
  })

  it('clearing the work ZIP resets the commute state but keeps the search', () => {
    const withWork = appReducer(drilled, { type: 'SET_WORK_LOCATION', location: denver })
    const next = appReducer(withWork, { type: 'CLEAR_WORK_LOCATION' })
    expect(next.workLocation).toBeNull()
    expect(next.commute).toEqual({ status: 'idle' })
    expect(next.searched).toBe(true)
  })

  it('keeps the commute minutes across work ZIP changes', () => {
    const adjusted = appReducer(initialAppState, { type: 'PATCH', patch: { commuteMinutes: 45 } })
    const next = appReducer(adjusted, { type: 'SET_WORK_LOCATION', location: denver })
    expect(next.commuteMinutes).toBe(45)
  })
})

describe('appReducer drill-down', () => {
  it('selecting a state clears the selected ZIP', () => {
    const next = appReducer({ ...initialAppState, selectedZip: '90001' }, { type: 'SELECT_STATE', stateCode: 'CO' })
    expect(next.selectedState).toBe('CO')
    expect(next.selectedZip).toBeNull()
  })

  it('going back to all states clears the polygons and selection', () => {
    const next = appReducer(drilled, { type: 'BACK_TO_STATES' })
    expect(next.selectedState).toBeNull()
    expect(next.zctaGeoJson).toBeNull()
    expect(next.highlightedZip).toBeNull()
  })

  it('closing the ZIP info keeps the map highlight', () => {
    const next = appReducer(drilled, { type: 'CLOSE_ZIP_INFO' })
    expect(next.selectedZip).toBeNull()
    expect(next.highlightedZip).toBe('90001')
  })
})
