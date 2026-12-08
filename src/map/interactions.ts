import { Popup } from 'maplibre-gl'
import type { Map as MapLibreMap, MapGeoJSONFeature, MapLayerMouseEvent } from 'maplibre-gl'
import type { StateAffordability, ZipTier } from '../types'
import { FIELD_LAYER, SOURCE } from './constants'
import { statePopupContent, zipPopupContent } from './popupContent'
import type { MapViewProps } from './types'

export interface InteractionContext {
  props: MapViewProps
  tierByZip: Map<string, ZipTier>
  stateByCode: Map<string, StateAffordability>
  fieldTiers: Map<string, ZipTier>
}

export interface Interactions {
  popup: Popup
  clearHover: () => void
}

interface HoverTracker {
  set: (id: string | null) => boolean
  clear: () => void
}

function createHoverTracker(map: MapLibreMap, source: string): HoverTracker {
  let current: string | null = null
  const set = (id: string | null) => {
    if (id === current) return false
    if (current !== null) map.setFeatureState({ source, id: current }, { hover: false })
    if (id !== null) map.setFeatureState({ source, id }, { hover: true })
    current = id
    return true
  }
  return { set, clear: () => { set(null) } }
}

function featureId(feature: MapGeoJSONFeature | undefined): string | null {
  return feature?.id === undefined ? null : String(feature.id)
}

export function bindInteractions(map: MapLibreMap, context: { current: InteractionContext }): Interactions {
  const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'affordzip-popup' })
  const stateHover = createHoverTracker(map, SOURCE.states)
  const zipHover = createHoverTracker(map, SOURCE.zcta)
  const fieldHover = createHoverTracker(map, SOURCE.field)

  const setPointer = () => { map.getCanvas().style.cursor = 'pointer' }
  const resetPointer = () => { map.getCanvas().style.cursor = '' }
  const hidePopup = () => { popup.remove() }

  const showPopup = (e: MapLayerMouseEvent, content: HTMLElement | null) => {
    if (!content || context.current.props.suppressPopup) {
      hidePopup()
      return
    }
    popup.setLngLat(e.lngLat).setDOMContent(content).addTo(map)
  }

  // Overlapping layers all receive the same pointer event, so the layer drawn on top takes it and the rest stand down.
  const hitsLayer = (e: MapLayerMouseEvent, layer: string) =>
    map.getLayer(layer) !== undefined && map.queryRenderedFeatures(e.point, { layers: [layer] }).length > 0
  const dotHidesState = (e: MapLayerMouseEvent) => hitsLayer(e, FIELD_LAYER)

  map.on('mousemove', 'states-fill', (e) => {
    const code = featureId(e.features?.[0])
    if (!code || dotHidesState(e)) return
    if (stateHover.set(code)) {
      const info = context.current.stateByCode.get(code)
      showPopup(e, info ? statePopupContent(info) : null)
    } else if (popup.isOpen()) {
      popup.setLngLat(e.lngLat)
    }
  })
  map.on('mouseleave', 'states-fill', () => {
    stateHover.clear()
    hidePopup()
    resetPointer()
  })
  map.on('mouseenter', 'states-fill', setPointer)
  map.on('click', 'states-fill', (e) => {
    const code = featureId(e.features?.[0])
    if (code && !dotHidesState(e) && (context.current.stateByCode.size === 0 || context.current.stateByCode.has(code))) context.current.props.onStateClick(code)
  })

  map.on('mousemove', 'zcta-fill', (e) => {
    const zip = featureId(e.features?.[0])
    if (!zip) return
    if (zipHover.set(zip)) {
      const { props, tierByZip } = context.current
      showPopup(e, zipPopupContent({
        zip,
        name: props.entryByZip.get(zip)?.name,
        tier: tierByZip.get(zip),
        minutes: props.commuteTimes?.[zip],
        rushHour: props.rushHour,
      }))
    } else if (popup.isOpen()) {
      popup.setLngLat(e.lngLat)
    }
  })
  map.on('mouseleave', 'zcta-fill', () => {
    zipHover.clear()
    hidePopup()
    resetPointer()
  })
  map.on('mouseenter', 'zcta-fill', setPointer)
  map.on('click', 'zcta-fill', (e) => {
    const zip = featureId(e.features?.[0])
    if (zip) context.current.props.onZipClick(zip)
  })

  const fieldZipAt = (e: MapLayerMouseEvent) => (hitsLayer(e, 'zcta-fill') ? null : featureId(e.features?.[0]))

  map.on('mousemove', FIELD_LAYER, (e) => {
    const zip = fieldZipAt(e)
    if (!zip) return
    if (fieldHover.set(zip)) {
      const { props, fieldTiers } = context.current
      showPopup(e, zipPopupContent({ zip, name: props.entryByZip.get(zip)?.name, tier: fieldTiers.get(zip), minutes: undefined }))
    } else if (popup.isOpen()) {
      popup.setLngLat(e.lngLat)
    }
  })
  map.on('mouseleave', FIELD_LAYER, () => {
    fieldHover.clear()
    hidePopup()
    resetPointer()
  })
  map.on('mouseenter', FIELD_LAYER, setPointer)
  map.on('click', FIELD_LAYER, (e) => {
    const zip = fieldZipAt(e)
    if (zip) context.current.props.onZipClick(zip)
  })

  map.on('click', 'zip-dots', (e) => {
    const zip = e.features?.[0]?.properties?.zip as string | undefined
    if (zip) context.current.props.onZipClick(zip)
  })
  map.on('mouseenter', 'zip-dots', setPointer)
  map.on('mouseleave', 'zip-dots', resetPointer)

  return {
    popup,
    clearHover: () => {
      stateHover.clear()
      zipHover.clear()
      fieldHover.clear()
      hidePopup()
    },
  }
}
