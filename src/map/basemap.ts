import type { StyleSpecification } from 'maplibre-gl'

export const BASEMAP_TIMEOUT_MS = 6000

/** Fetches the basemap style on its own so a slow or blocked tile host can never hold back the map. */
export async function fetchBasemapStyle(url: string, timeoutMs = BASEMAP_TIMEOUT_MS): Promise<StyleSpecification> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`Basemap style answered ${response.status}`)
    return (await response.json()) as StyleSpecification
  } finally {
    clearTimeout(timer)
  }
}
