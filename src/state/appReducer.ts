import { DEFAULT_COMMUTE_MINUTES, type CommuteLookup } from '../services/commute'
import type { FocusZip, WorkLocation } from '../types'

export type CommuteState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'loaded'; lookup: CommuteLookup }

export interface AppState {
  stateGeoJson: GeoJSON.FeatureCollection | null
  zcta: { loading: boolean; geoJson: GeoJSON.FeatureCollection | null; error: string | null }
  selection: {
    state: string | null
    zip: string | null
    highlightedZip: string | null
    focusZip: FocusZip | null
    /** The state is only the closest view for a work ZIP, so it must not set the tax residence. */
    stateIsWorkFallback: boolean
  }
  work: { location: WorkLocation | null; minutes: number; rushHour: boolean; commute: CommuteState }
  showUnaffordable: boolean
}

export type AppAction =
  | { type: 'OUTLINES_LOADED'; stateGeoJson: GeoJSON.FeatureCollection | null }
  | { type: 'ZCTA_LOADING' }
  | { type: 'ZCTA_LOADED'; geoJson: GeoJSON.FeatureCollection | null; error: string | null }
  | { type: 'ZCTA_CLEARED' }
  | { type: 'SELECT_STATE'; stateCode: string }
  | { type: 'BACK_TO_STATES' }
  | { type: 'SELECT_ZIP'; lat: number; lon: number; zip: string; nonce: number }
  | { type: 'CLICK_ZIP_MARKER'; zip: string }
  | { type: 'CLOSE_ZIP_INFO' }
  | { type: 'CLEAR_HIGHLIGHT' }
  | { type: 'SET_WORK_LOCATION'; location: WorkLocation }
  | { type: 'CLEAR_WORK_LOCATION' }
  | { type: 'COMMUTE_LOADED'; zip: string; lookup: CommuteLookup; nonce: number }
  | { type: 'SET_COMMUTE_MINUTES'; minutes: number }
  | { type: 'SET_RUSH_HOUR'; value: boolean }
  | { type: 'SET_SHOW_UNAFFORDABLE'; value: boolean }

export const initialAppState: AppState = {
  stateGeoJson: null,
  zcta: { loading: false, geoJson: null, error: null },
  selection: { state: null, zip: null, highlightedZip: null, focusZip: null, stateIsWorkFallback: false },
  work: { location: null, minutes: DEFAULT_COMMUTE_MINUTES, rushHour: true, commute: { status: 'idle' } },
  showUnaffordable: true,
}

const NO_ZIP_SELECTION = { zip: null, highlightedZip: null } as const

function clearSelection(selection: AppState['selection']): AppState['selection'] {
  return { ...selection, ...NO_ZIP_SELECTION }
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'OUTLINES_LOADED':
      return { ...state, stateGeoJson: action.stateGeoJson ?? state.stateGeoJson }

    case 'ZCTA_LOADING':
      return { ...state, zcta: { ...state.zcta, loading: true, error: null } }

    case 'ZCTA_LOADED':
      return { ...state, zcta: { loading: false, geoJson: action.geoJson, error: action.error } }

    case 'ZCTA_CLEARED':
      return { ...state, zcta: { loading: false, geoJson: null, error: null } }

    case 'SELECT_STATE':
      return {
        ...state,
        zcta: { ...state.zcta, error: null },
        selection: { ...clearSelection(state.selection), state: action.stateCode, stateIsWorkFallback: false },
      }

    case 'BACK_TO_STATES':
      return {
        ...state,
        zcta: { loading: false, geoJson: null, error: null },
        selection: { ...clearSelection(state.selection), state: null, stateIsWorkFallback: false },
      }

    case 'SELECT_ZIP':
      return {
        ...state,
        selection: {
          ...state.selection,
          zip: action.zip,
          highlightedZip: action.zip,
          focusZip: { lat: action.lat, lon: action.lon, zip: action.zip, _t: action.nonce },
        },
      }

    case 'CLICK_ZIP_MARKER':
      return { ...state, selection: { ...state.selection, zip: action.zip, highlightedZip: action.zip } }

    case 'CLOSE_ZIP_INFO':
      return { ...state, selection: { ...state.selection, zip: null } }

    case 'CLEAR_HIGHLIGHT':
      return state.selection.highlightedZip === null ? state : { ...state, selection: { ...state.selection, highlightedZip: null } }

    case 'SET_WORK_LOCATION':
      return {
        ...state,
        selection: clearSelection(state.selection),
        work: { ...state.work, location: action.location, commute: { status: 'loading' } },
      }

    case 'CLEAR_WORK_LOCATION':
      return {
        ...state,
        zcta: { loading: false, geoJson: null, error: null },
        selection: clearSelection(state.selection),
        work: { ...state.work, location: null, commute: { status: 'idle' } },
      }

    case 'COMMUTE_LOADED': {
      const location = state.work.location
      if (!location || location.zip !== action.zip) return state
      const work = { ...state.work, commute: { status: 'loaded', lookup: action.lookup } as const }
      if (action.lookup.status === 'ready' || !location.state) return { ...state, work }
      // Without commute times the work ZIP's own state is the closest useful view, unless a state is already open.
      const userChoseState = state.selection.state !== null && !state.selection.stateIsWorkFallback
      return {
        ...state,
        work,
        selection: {
          ...state.selection,
          state: userChoseState ? state.selection.state : location.state,
          stateIsWorkFallback: !userChoseState,
          focusZip: { lat: location.lat, lon: location.lon, zip: location.zip, _t: action.nonce },
        },
      }
    }

    case 'SET_COMMUTE_MINUTES':
      return { ...state, work: { ...state.work, minutes: action.minutes } }

    case 'SET_RUSH_HOUR':
      return { ...state, work: { ...state.work, rushHour: action.value } }

    case 'SET_SHOW_UNAFFORDABLE':
      return { ...state, showUnaffordable: action.value }
  }
}
