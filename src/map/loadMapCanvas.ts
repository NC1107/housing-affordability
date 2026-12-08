import mapStylesheetUrl from 'maplibre-gl/dist/maplibre-gl.css?url'
import { importChunk } from '../utils/importChunk'

// The map's stylesheet is fetched with its code, not with the page: it is large and only matters once the map exists.
function loadMapStylesheet(): Promise<void> {
  return new Promise((resolve) => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = mapStylesheetUrl
    link.onload = () => resolve()
    // A missing stylesheet leaves the map unstyled but usable, which beats never showing it.
    link.onerror = () => {
      // Dropped so that a retry fetches it again instead of finding a dead link.
      link.remove()
      resolve()
    }
    document.head.append(link)
  })
}

export async function loadMapCanvas() {
  const [module] = await Promise.all([importChunk('map-canvas', () => import('./MapCanvas')), loadMapStylesheet()])
  return module
}
