import StaticUsMap from './StaticUsMap'

const PROMPT = 'Enter your income to see where you can afford'

/**
 * What the home page shows from the first byte, until the tool mounts over it: the header, the verdict
 * prompt and the static map, laid out like the tool's own columns so nothing jumps when it arrives.
 */
export default function HomeSkeleton() {
  return (
    <div data-testid="home-skeleton" className="relative flex h-full flex-col overflow-hidden bg-white">
      <header className="flex h-[var(--topbar-height)] shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3 md:px-4">
        <h1 className="shrink-0 text-lg font-bold leading-none text-gray-900">AffordZip</h1>
        <div className="relative flex h-9 min-w-0 flex-1 items-center rounded-lg border border-gray-300 pl-8 text-sm text-gray-500 md:max-w-sm md:flex-none md:basis-96">
          <svg className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          Jump to a ZIP or place
        </div>
        <span aria-hidden="true" className="size-9 shrink-0 md:hidden" />
      </header>
      <main id="main" className="flex min-h-0 flex-1">
        <section aria-label="Your budget" className="hidden w-[var(--column-left)] shrink-0 flex-col gap-3 border-r border-gray-200 p-4 md:flex">
          <h2 className="text-base font-bold text-gray-900">You</h2>
          <p className="text-sm text-gray-700">{PROMPT}</p>
        </section>
        <div className="min-w-0 flex-1">
          <StaticUsMap />
        </div>
      </main>
      <p className="shrink-0 rounded-t-2xl border-t border-gray-200 bg-white px-4 py-4 text-sm font-semibold text-gray-900 md:hidden">{PROMPT}</p>
    </div>
  )
}
