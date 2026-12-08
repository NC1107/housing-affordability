interface MapNoticesProps {
  stateName: string | null
  onBackToStates: () => void
  message: string | null
  /** When set, the message offers a button that asks for the failed data again. */
  onRetry?: () => void
  /** A phone puts the legend chip in the top-right corner, so the notices stop short of it. */
  reserveLegend?: boolean
}

/** The breadcrumb and a toast under it. Neither sits where the area column or the sheet is. */
export default function MapNotices({ stateName, onBackToStates, message, onRetry, reserveLegend = false }: MapNoticesProps) {
  if (!stateName && !message) return null
  return (
    <div className={`pointer-events-none absolute left-3 top-3 z-10 flex flex-col items-start gap-2 ${reserveLegend ? 'right-32' : 'right-14'}`}>
      {stateName && (
        <nav
          aria-label="Map location"
          className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-gray-300 bg-white/95 py-0.5 pl-1 pr-1 text-sm shadow-md"
        >
          <button type="button" onClick={onBackToStates} className="ctl shrink-0 whitespace-nowrap rounded-full px-2.5 text-gray-800 hover:bg-gray-100">
            All states
          </button>
          <span aria-hidden="true" className="shrink-0 text-gray-500">/</span>
          <span aria-current="page" title={stateName} className="min-w-0 truncate rounded-full bg-blue-50 px-2.5 py-1 font-medium text-blue-800">{stateName}</span>
        </nav>
      )}
      {message && (
        <div
          role="status"
          data-testid="map-empty-state"
          className="max-w-sm rounded-xl border border-gray-300 bg-white/95 px-3 py-2 text-sm text-gray-900 shadow-lg"
        >
          {message}
          {onRetry && (
            <button type="button" onClick={onRetry} className="ctl pointer-events-auto mt-1 block rounded-md border border-gray-300 bg-white px-3 font-medium text-blue-800 hover:bg-gray-100">
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  )
}
