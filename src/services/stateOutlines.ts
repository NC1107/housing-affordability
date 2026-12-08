let outlinesPromise: Promise<GeoJSON.FeatureCollection | null> | null = null

/** State outlines for the choropleth. Resolves to null when the file cannot be loaded. */
export function loadStateOutlines(): Promise<GeoJSON.FeatureCollection | null> {
  outlinesPromise ??= fetch(`${import.meta.env.BASE_URL}data/us-states.json`)
    .then((res) => (res.ok ? (res.json() as Promise<GeoJSON.FeatureCollection>) : null))
    .catch(() => null)
  return outlinesPromise
}
