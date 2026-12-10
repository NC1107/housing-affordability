import { describe, expect, it } from 'vitest'
import { appReducer, initialAppState, type AppState } from './appReducer'
import type { WorkLocation } from '../types'

const denver: WorkLocation = { zip: '80202', lat: 39.75, lon: -104.99, state: 'CO', name: 'Denver, CO' }

const drilled: AppState = {
  ...initialAppState,
  selection: { state: 'CA', zip: '90001', highlightedZip: '90001', focusZip: null, stateIsWorkFallback: false },
  zcta: { loading: false, geoJson: { type: 'FeatureCollection', features: [] }, error: null },
}

describe('appReducer work location', () => {
  it('setting a work ZIP keeps the open state, closes the ZIP info, starts loading commute times and does not fly yet', () => {
    const next = appReducer(drilled, { type: 'SET_WORK_LOCATION', location: denver })
    expect(next.work.location).toEqual(denver)
    expect(next.work.commute).toEqual({ status: 'loading' })
    expect(next.selection.state).toBe('CA')
    expect(next.selection.zip).toBeNull()
    expect(next.selection.focusZip).toBeNull()
    expect(next.zcta.geoJson).toBe(drilled.zcta.geoJson)
  })

  it('clearing the work ZIP resets the commute state but keeps the state outlines', () => {
    const outlined = appReducer(drilled, { type: 'OUTLINES_LOADED', stateGeoJson: { type: 'FeatureCollection', features: [] } })
    const withWork = appReducer(outlined, { type: 'SET_WORK_LOCATION', location: denver })
    const next = appReducer(withWork, { type: 'CLEAR_WORK_LOCATION' })
    expect(next.work.location).toBeNull()
    expect(next.work.commute).toEqual({ status: 'idle' })
    expect(next.stateGeoJson).toBe(outlined.stateGeoJson)
  })

  it('keeps the commute minutes across work ZIP changes', () => {
    const adjusted = appReducer(initialAppState, { type: 'SET_COMMUTE_MINUTES', minutes: 45 })
    const next = appReducer(adjusted, { type: 'SET_WORK_LOCATION', location: denver })
    expect(next.work.minutes).toBe(45)
  })

  it('keeps the rush hour choice across work ZIP changes and clearing', () => {
    expect(initialAppState.work.rushHour).toBe(true)
    const off = appReducer(initialAppState, { type: 'SET_RUSH_HOUR', value: false })
    const withWork = appReducer(off, { type: 'SET_WORK_LOCATION', location: denver })
    expect(withWork.work.rushHour).toBe(false)
    expect(appReducer(withWork, { type: 'CLEAR_WORK_LOCATION' }).work.rushHour).toBe(false)
    expect(appReducer(withWork, { type: 'SET_RUSH_HOUR', value: true }).work.rushHour).toBe(true)
  })

  it('available commute times keep the commute view without selecting a state', () => {
    const nationwide = { ...drilled, selection: { ...drilled.selection, state: null } }
    const withWork = appReducer(nationwide, { type: 'SET_WORK_LOCATION', location: denver })
    const next = appReducer(withWork, { type: 'COMMUTE_LOADED', zip: '80202', lookup: { status: 'ready', times: { '80202': 0 } }, nonce: 1 })
    expect(next.work.commute.status).toBe('loaded')
    expect(next.selection.state).toBeNull()
    expect(next.selection.focusZip).toBeNull()
  })

  it('missing commute times fall back to the work ZIP state view, flagged so it never sets the residence', () => {
    const nationwide = { ...drilled, selection: { ...drilled.selection, state: null } }
    const withWork = appReducer(nationwide, { type: 'SET_WORK_LOCATION', location: denver })
    const next = appReducer(withWork, { type: 'COMMUTE_LOADED', zip: '80202', lookup: { status: 'unavailable' }, nonce: 7 })
    expect(next.selection.state).toBe('CO')
    expect(next.selection.stateIsWorkFallback).toBe(true)
    expect(next.selection.focusZip).toEqual({ lat: 39.75, lon: -104.99, zip: '80202', _t: 7 })
  })

  it('missing commute times keep a state the user opened and stay out of the residence rule', () => {
    const withWork = appReducer(drilled, { type: 'SET_WORK_LOCATION', location: denver })
    const next = appReducer(withWork, { type: 'COMMUTE_LOADED', zip: '80202', lookup: { status: 'unavailable' }, nonce: 7 })
    expect(next.selection.state).toBe('CA')
    expect(next.selection.stateIsWorkFallback).toBe(false)
  })

  it('choosing a state clears the work fallback flag', () => {
    const fallback = { ...drilled, selection: { ...drilled.selection, state: 'CO', stateIsWorkFallback: true } }
    expect(appReducer(fallback, { type: 'SELECT_STATE', stateCode: 'CO' }).selection.stateIsWorkFallback).toBe(false)
    expect(appReducer(fallback, { type: 'BACK_TO_STATES' }).selection.stateIsWorkFallback).toBe(false)
  })

  it('ignores commute results for a work ZIP that is no longer set', () => {
    const withWork = appReducer(drilled, { type: 'SET_WORK_LOCATION', location: denver })
    const cleared = appReducer(withWork, { type: 'CLEAR_WORK_LOCATION' })
    expect(appReducer(cleared, { type: 'COMMUTE_LOADED', zip: '80202', lookup: { status: 'unavailable' }, nonce: 1 })).toBe(cleared)
  })
})

describe('appReducer drill-down', () => {
  it('selecting a state clears the selected ZIP', () => {
    const next = appReducer(drilled, { type: 'SELECT_STATE', stateCode: 'CO' })
    expect(next.selection.state).toBe('CO')
    expect(next.selection.zip).toBeNull()
    expect(next.selection.highlightedZip).toBeNull()
  })

  it('going back to all states clears the polygons and selection', () => {
    const next = appReducer(drilled, { type: 'BACK_TO_STATES' })
    expect(next.selection.state).toBeNull()
    expect(next.zcta.geoJson).toBeNull()
    expect(next.selection.highlightedZip).toBeNull()
  })

  it('closing the ZIP info keeps the map highlight', () => {
    const next = appReducer(drilled, { type: 'CLOSE_ZIP_INFO' })
    expect(next.selection.zip).toBeNull()
    expect(next.selection.highlightedZip).toBe('90001')
  })

  it('selecting a ZIP focuses it with the caller nonce', () => {
    const next = appReducer(drilled, { type: 'SELECT_ZIP', lat: 1, lon: 2, zip: '90002', nonce: 5 })
    expect(next.selection.focusZip).toEqual({ lat: 1, lon: 2, zip: '90002', _t: 5 })
    expect(next.selection.zip).toBe('90002')
  })
})

describe('appReducer state outlines and ZIP boundaries', () => {
  it('keeps the previous state outlines when a load returns none', () => {
    const geo: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
    const first = appReducer(initialAppState, { type: 'OUTLINES_LOADED', stateGeoJson: geo })
    expect(appReducer(first, { type: 'OUTLINES_LOADED', stateGeoJson: null }).stateGeoJson).toBe(geo)
  })

  it('loads and clears ZIP boundaries', () => {
    const loading = appReducer(initialAppState, { type: 'ZCTA_LOADING' })
    expect(loading.zcta.loading).toBe(true)
    const geo: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
    const loaded = appReducer(loading, { type: 'ZCTA_LOADED', geoJson: geo, error: 'partial' })
    expect(loaded.zcta).toEqual({ loading: false, geoJson: geo, error: 'partial' })
    expect(appReducer(loaded, { type: 'ZCTA_CLEARED' }).zcta).toEqual({ loading: false, geoJson: null, error: null })
  })

  it('toggles unaffordable ZIPs', () => {
    expect(appReducer(initialAppState, { type: 'SET_SHOW_UNAFFORDABLE', value: false }).showUnaffordable).toBe(false)
  })
})

describe('appReducer highlight', () => {
  it('clearing the highlight keeps the selection and returns the same state when nothing is highlighted', () => {
    const next = appReducer(drilled, { type: 'CLEAR_HIGHLIGHT' })
    expect(next.selection.highlightedZip).toBeNull()
    expect(next.selection.zip).toBe('90001')
    expect(appReducer(next, { type: 'CLEAR_HIGHLIGHT' })).toBe(next)
  })
})
