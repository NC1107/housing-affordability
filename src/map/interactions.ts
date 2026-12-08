import { Popup } from 'maplibre-gl'
import type { Map as MapLibreMap, MapGeoJSONFeature, MapLayerMouseEvent } from 'maplibre-gl'
import type { StateAffordability, ZipTier } from '../types'
import { SOURCE } from './constants'
import { statePopupContent, zipPopupContent } from './popupContent'
import type { MapViewProps } from './types'

export interface InteractionContext {
  props: MapViewProps
  tierByZip: Map<string, ZipTier>
  stateByCode: Map<string, StateAffordability>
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

  map.on('mousemove', 'states-fill', (e) => {
    const code = featureId(e.features?.[0])
    if (!code) return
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
    if (code && context.current.stateByCode.has(code)) context.current.props.onStateClick(code)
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
      hidePopup()
    },
  }
}
