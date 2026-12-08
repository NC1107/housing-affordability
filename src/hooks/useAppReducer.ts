import { DEFAULT_COMMUTE_MINUTES, type CommuteLookup } from '../services/commute'
import type { FocusZip, HousingDataEntry, WorkLocation } from '../types'

export type CommuteState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'loaded'; lookup: CommuteLookup }

export interface AppState {
  searched: boolean
  loading: boolean
  zctaLoading: boolean
  allEntries: HousingDataEntry[]
  stateGeoJson: GeoJSON.FeatureCollection | null
  selectedState: string | null
  zctaGeoJson: GeoJSON.FeatureCollection | null
  error: string | null
  zctaError: string | null
  highlightedZip: string | null
  focusZip: FocusZip | null
  selectedZip: string | null
  showUnaffordable: boolean
  workLocation: WorkLocation | null
  commute: CommuteState
  commuteMinutes: number
}

export type AppAction =
  | { type: 'PATCH'; patch: Partial<AppState> }
  | { type: 'START_SEARCH' }
  | { type: 'SEARCH_DONE'; allEntries: HousingDataEntry[]; stateGeoJson?: GeoJSON.FeatureCollection }
  | { type: 'SELECT_STATE'; stateCode: string }
  | { type: 'SELECT_ZIP'; lat: number; lon: number; zip: string; _t: number }
  | { type: 'CLICK_ZIP_MARKER'; zip: string }
  | { type: 'CLOSE_ZIP_INFO' }
  | { type: 'BACK_TO_STATES' }
  | { type: 'SET_WORK_LOCATION'; location: WorkLocation }
  | { type: 'CLEAR_WORK_LOCATION' }

export const initialAppState: AppState = {
  searched: false,
  loading: false,
  zctaLoading: false,
  allEntries: [],
  stateGeoJson: null,
  selectedState: null,
  zctaGeoJson: null,
  error: null,
  zctaError: null,
  highlightedZip: null,
  focusZip: null,
  selectedZip: null,
  showUnaffordable: true,
  workLocation: null,
  commute: { status: 'idle' },
  commuteMinutes: DEFAULT_COMMUTE_MINUTES,
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'PATCH':
      return { ...state, ...action.patch }

    case 'START_SEARCH':
      return { ...state, loading: true, error: null }

    case 'SEARCH_DONE':
      return {
        ...state,
        loading: false,
        searched: true,
        allEntries: action.allEntries,
        stateGeoJson: action.stateGeoJson ?? state.stateGeoJson,
      }

    case 'SELECT_STATE':
      return {
        ...state,
        selectedState: action.stateCode,
        zctaError: null,
        selectedZip: null,
        highlightedZip: null,
      }

    case 'SELECT_ZIP':
      return {
        ...state,
        focusZip: { lat: action.lat, lon: action.lon, zip: action.zip, _t: action._t },
        highlightedZip: action.zip,
        selectedZip: action.zip,
      }

    case 'CLICK_ZIP_MARKER':
      return { ...state, highlightedZip: action.zip, selectedZip: action.zip }

    case 'CLOSE_ZIP_INFO':
      return { ...state, selectedZip: null }

    case 'BACK_TO_STATES':
      return {
        ...state,
        selectedState: null,
        zctaGeoJson: null,
        zctaError: null,
        selectedZip: null,
        highlightedZip: null,
      }

    case 'SET_WORK_LOCATION':
      return {
        ...state,
        workLocation: action.location,
        commute: { status: 'loading' },
        selectedState: null,
        zctaGeoJson: null,
        zctaError: null,
        selectedZip: null,
        highlightedZip: null,
        focusZip: { lat: action.location.lat, lon: action.location.lon, zip: action.location.zip, _t: Date.now() },
      }

    case 'CLEAR_WORK_LOCATION':
      return {
        ...state,
        workLocation: null,
        commute: { status: 'idle' },
        zctaGeoJson: null,
        zctaError: null,
        selectedZip: null,
        highlightedZip: null,
      }

    default:
      return state
  }
}
