import usMap from '../data/usMap.json'

const [WIDTH, HEIGHT] = usMap.viewBox

/**
 * Stands in for the interactive map until it has loaded. It is plain SVG built from the state outlines at
 * build time, so it paints with the page and needs no script.
 */
export default function StaticUsMap() {
  return (
    <div data-testid="static-map" className="grid h-full w-full place-items-center bg-gray-100">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Map of the United States"
        className="size-full max-h-full max-w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {usMap.states.map((state) => (
          <path key={state.code} d={state.d} className="fill-gray-300 stroke-gray-100" strokeWidth={1} strokeLinejoin="round" />
        ))}
      </svg>
    </div>
  )
}
