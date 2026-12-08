interface MapNoticesProps {
  stateName: string | null
  onBackToStates: () => void
  message: string | null
}

export default function MapNotices({ stateName, onBackToStates, message }: MapNoticesProps) {
  if (!stateName && !message) return null
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-start gap-2">
      {stateName && (
        <nav
          aria-label="Map location"
          className="pointer-events-auto flex items-center gap-1 rounded-full border border-gray-200 bg-white/95 py-1 pl-3 pr-1 text-sm shadow-md"
        >
          <button
            type="button"
            onClick={onBackToStates}
            className="rounded-full px-1.5 py-0.5 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          >
            All states
          </button>
          <span aria-hidden="true" className="text-gray-400">/</span>
          <span aria-current="page" className="rounded-full bg-blue-50 px-2.5 py-0.5 font-medium text-blue-800">{stateName}</span>
        </nav>
      )}
      {message && (
        <div
          role="status"
          data-testid="map-empty-state"
          className="max-w-md rounded-lg border border-gray-200 bg-white/95 px-3 py-2 text-sm text-gray-700 shadow-md"
        >
          {message}
        </div>
      )}
    </div>
  )
}
