import { useEffect, useId, useRef, useState } from 'react'
import {
  BATH_OPTIONS,
  BED_OPTIONS,
  HOME_TYPES,
  LISTING_SITES,
  buildListingUrl,
  defaultMaxPrice,
  isValidZip,
  type HomeType,
} from '../services/listingLinks'

interface SearchHomesProps {
  zip: string
  /** Pre-fills the max price. Nothing is sent anywhere until a link is clicked. */
  comfortablePrice?: number | null
}

const fieldClass =
  'min-h-9 w-full rounded-md border border-edge bg-white placeholder:text-gray-500 px-2 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600 pointer-coarse:min-h-11'

function formatPriceInput(price: number | null): string {
  return price === null ? '' : price.toLocaleString('en-US')
}

function parsePrice(text: string): number | null {
  const digits = text.replace(/\D/g, '')
  return digits ? Number(digits) : null
}

export default function SearchHomes({ zip, comfortablePrice = null }: SearchHomesProps) {
  const id = useId()
  const [homeType, setHomeType] = useState<HomeType>('any')
  const [beds, setBeds] = useState(0)
  const [baths, setBaths] = useState(0)
  const [priceText, setPriceText] = useState(() => formatPriceInput(defaultMaxPrice(comfortablePrice)))
  const edited = useRef(false)

  // The typed text stays exactly as typed, so the default only follows the budget until the visitor edits it.
  useEffect(() => {
    if (!edited.current) setPriceText(formatPriceInput(defaultMaxPrice(comfortablePrice)))
  }, [comfortablePrice])

  if (!isValidZip(zip)) return null

  const filters = { zip, homeType, minBeds: beds, minBaths: baths, maxPrice: parsePrice(priceText) }

  return (
    <section aria-labelledby={`${id}-title`} data-testid="search-homes" className="@container text-left">
      <h3 id={`${id}-title`} className="!m-0 text-sm font-semibold text-gray-900">
        Search homes in {zip}
      </h3>
      <div className="mt-2 grid grid-cols-2 gap-2 @md:grid-cols-4">
        <label className="text-xs text-gray-700">
          Home type
          <select value={homeType} onChange={(e) => setHomeType(e.target.value as HomeType)} className={`${fieldClass} mt-0.5`}>
            {HOME_TYPES.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-700">
          Min beds
          <select value={beds} onChange={(e) => setBeds(Number(e.target.value))} className={`${fieldClass} mt-0.5`}>
            {BED_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'Any' : `${n}+`}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-700">
          Min baths
          <select value={baths} onChange={(e) => setBaths(Number(e.target.value))} className={`${fieldClass} mt-0.5`}>
            {BATH_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'Any' : `${n}+`}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-700">
          Max price
          <span className="relative mt-0.5 block">
            <span aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sm text-gray-700">$</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="No limit"
              value={priceText}
              onChange={(e) => {
                edited.current = true
                setPriceText(e.target.value)
              }}
              className={`${fieldClass} pl-5`}
            />
          </span>
        </label>
      </div>
      <ul className="!m-0 !mt-3 flex !list-none flex-wrap gap-2 !p-0">
        {LISTING_SITES.map((site) => (
          <li key={site.id} className="!m-0">
            <a
              href={buildListingUrl(site.id, filters)}
              target="_blank"
              rel="noopener noreferrer nofollow"
              data-site={site.id}
              className="inline-flex min-h-9 items-center rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-blue-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-blue-600 pointer-coarse:min-h-11"
            >
              {site.name}
              <span aria-hidden="true" className="ml-1 text-xs">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="!mb-0 !mt-2 text-xs text-gray-600">
        Opens each site in a new tab. Redfin and Realtor.com get these filters; Zillow opens the ZIP. Not affiliated with Zillow, Redfin or Realtor.com.
      </p>
    </section>
  )
}
