import { Component, useEffect, type ReactNode } from 'react'

interface MapLoadBoundaryProps {
  children: ReactNode
  onRetry: () => void
}

interface MapLoadBoundaryState {
  failed: boolean
}

function MapLoadNotice({ onRetry }: { onRetry: () => void }) {
  // A failed import stays failed until it is asked for again, so the return of the connection is the cue to ask.
  useEffect(() => {
    window.addEventListener('online', onRetry)
    return () => window.removeEventListener('online', onRetry)
  }, [onRetry])

  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center p-4">
      <div
        role="alert"
        data-testid="map-load-error"
        className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 rounded-lg border border-edge bg-white p-4 text-center shadow-md"
      >
        <p className="text-sm text-balance text-gray-800">The map could not load. Check your connection.</p>
        <button
          type="button"
          onClick={onRetry}
          className="ctl rounded-lg bg-blue-600 px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover active:bg-accent-active"
        >
          Retry
        </button>
      </div>
    </div>
  )
}

/** Keeps a map that fails to load from taking the inputs and results down with it. */
export default class MapLoadBoundary extends Component<MapLoadBoundaryProps, MapLoadBoundaryState> {
  state: MapLoadBoundaryState = { failed: false }

  static getDerivedStateFromError(): MapLoadBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.warn('AffordZip map failed to load', error)
  }

  render() {
    if (this.state.failed) return <MapLoadNotice onRetry={this.props.onRetry} />
    return this.props.children
  }
}
