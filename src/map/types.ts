import type {
  AffordabilityInputs,
  AffordabilityTier,
  FocusZip,
  HousingDataEntry,
  StateAffordability,
  Tenure,
  WorkLocation,
  ZipMarker,
} from '../types'
import type { LngLatBounds } from '../utils/geometry'

export interface MapInset {
  bottom: number
  right: number
}

export interface FitTarget {
  key: string
  bounds: LngLatBounds
}

export interface MapViewProps {
  stateGeoJson: GeoJSON.FeatureCollection | null
  stateData: StateAffordability[]
  showChoropleth: boolean
  onStateClick: (stateCode: string) => void
  selectedState: string | null
  zctaGeoJson: GeoJSON.FeatureCollection | null
  zipMarkers: ZipMarker[]
  entryByZip: Map<string, HousingDataEntry>
  reachable: Set<string> | null
  commuteTimes: Record<string, number> | null
  /** The drive times in commuteTimes are rush hour estimates. */
  rushHour: boolean
  highlightedZip: string | null
  onZipClick: (zip: string) => void
  workLocation: WorkLocation | null
  focusZip: FocusZip | null
  fitTarget: FitTarget | null
  affordability: AffordabilityInputs
  tenure?: Tenure
  suppressPopup?: boolean
  /** Pixels of the map hidden under a sheet or drawer, so the camera centers on what is visible. */
  inset?: MapInset
  /** Every ZIP, drawn as a faded dot so neighboring states stay visible and clickable beside an open state or commute zone. */
  fieldEntries: HousingDataEntry[]
  fieldTiers: Map<string, AffordabilityTier>
  fieldActive: boolean
  /** ZIPs the open state or commute zone already draws itself, so their field dots are hidden. */
  fieldScope: ReadonlySet<string> | null
  /** Called once the map has drawn its first complete view, or has failed to start, so a placeholder can step aside. */
  onSettled?: () => void
}

export type MapViewKind = 'choropleth' | 'zip-polygons' | 'zip-dots' | 'empty'
export type LegendMode = 'choropleth' | 'zip' | 'hidden'

export interface MapViewState {
  kind: MapViewKind
  legend: LegendMode
}

export function deriveMapView(
  showChoropleth: boolean,
  zctaGeoJson: GeoJSON.FeatureCollection | null,
  zipMarkerCount: number,
): MapViewState {
  const hasPolygons = !!zctaGeoJson?.features.length
  const kind: MapViewKind = showChoropleth
    ? 'choropleth'
    : hasPolygons
      ? 'zip-polygons'
      : zipMarkerCount > 0
        ? 'zip-dots'
        : 'empty'
  const legend: LegendMode = showChoropleth ? 'choropleth' : zipMarkerCount > 0 ? 'zip' : 'hidden'
  return { kind, legend }
}
