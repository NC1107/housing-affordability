import { useId, useState } from 'react'
import {
  BATH_OPTIONS,
  BED_OPTIONS,
  GARAGE_OPTIONS,
  HOA_OPTIONS,
  HOME_TYPES,
  LISTING_SITES,
  LOT_OPTIONS,
  SQFT_OPTIONS,
  STORY_OPTIONS,
  YEAR_BUILT_OPTIONS,
  buildListingUrl,
  defaultMaxPrice,
  ignoredFilters,
  isRangeInverted,
  isValidZip,
  type HomeType,
} from '../services/listingLinks'
import { resetSearch, updateCriteria, updateSearch, useSearchState, type SearchCriteria } from '../state/homeSearchStore'
import { MAX_MONEY_INPUT, parseMoney } from '../utils/parseMoney'
import { formatCurrency } from '../utils/format'
import Chevron from './Chevron'

interface SearchHomesProps {
  zip: string
  /** Pre-fills the max price. Nothing is sent anywhere until a link is clicked. */
  comfortablePrice?: number | null
}

const fieldClass =
  'min-h-9 w-full rounded-md border border-edge bg-white placeholder:text-gray-500 px-2 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600 aria-invalid:border-red-600 pointer-coarse:min-h-11'

function formatPriceInput(price: number | null): string {
  return price === null ? '' : price.toLocaleString('en-US')
}

function parsePrice(text: string): number | null {
  const parsed = parseMoney(text)
  return parsed.kind === 'value' ? parsed.value : null
}

type PriceKey = 'min' | 'max'

/** The message for text the price filter cannot use, naming the figure its links still carry. */
function priceError(label: string, draft: string, kept: number | null): string | null {
  const parsed = parseMoney(draft)
  if (parsed.kind !== 'error') return null
  const problem = parsed.reason === 'too-big' ? `${label} must be ${formatCurrency(MAX_MONEY_INPUT)} or less.` : `${label} must be an amount like 450,000 or 450k.`
  return kept === null ? problem : `${problem} Still using ${formatCurrency(kept)}.`
}

type NumericKey = Exclude<keyof SearchCriteria, 'homeTypes'>

interface SelectFieldProps {
  label: string
  value: number | null
  onChange: (value: number | null) => void
  options: ReadonlyArray<{ value: number; label: string }>
  invalid?: boolean
  describedBy?: string
}

function SelectField({ label, value, onChange, options, invalid, describedBy }: SelectFieldProps) {
  return (
    <label className="min-w-0 text-xs text-gray-700">
      {label}
      <select
        value={value ?? 0}
        onChange={(e) => onChange(Number(e.target.value) || null)}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? describedBy : undefined}
        className={`${fieldClass} mt-0.5`}
      >
        <option value={0}>Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

const plus = (values: ReadonlyArray<number>) => values.map((n) => ({ value: n, label: `${n}+` }))
const grouped = (values: ReadonlyArray<number>, format: (n: number) => string) => values.map((n) => ({ value: n, label: format(n) }))

interface PriceFieldProps {
  label: string
  value: string
  onChange: (text: string) => void
  placeholder: string
  invalid: boolean
  describedBy: string
}

function PriceField({ label, value, onChange, placeholder, invalid, describedBy }: PriceFieldProps) {
  return (
    <label className="min-w-0 text-xs text-gray-700">
      {label}
      <span className="relative mt-0.5 block">
        <span aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sm text-gray-700">$</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? describedBy : undefined}
          className={`${fieldClass} pl-5`}
        />
      </span>
    </label>
  )
}

function TypeChips({ selected, onToggle }: { selected: ReadonlyArray<HomeType>; onToggle: (id: HomeType) => void }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="p-0 text-xs text-gray-700">
        Home type <span className="text-gray-600">({selected.length === 0 ? 'any' : `${selected.length} selected`})</span>
      </legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {HOME_TYPES.map((type) => {
          const on = selected.includes(type.id)
          return (
            <label key={type.id} className="relative">
              <input
                type="checkbox"
                checked={on}
                onChange={() => onToggle(type.id)}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
              />
              <span
                className={`flex min-h-8 items-center rounded-full border px-2.5 text-xs font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600 pointer-coarse:min-h-11 ${
                  on ? 'border-accent-hover bg-accent-hover text-on-accent' : 'border-edge bg-white text-gray-800 hover:bg-gray-50'
                }`}
              >
                {type.label}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

export default function SearchHomes({ zip, comfortablePrice = null }: SearchHomesProps) {
  const id = useId()
  const { criteria, minPriceText, maxPriceText, moreOpen } = useSearchState()
  const [drafts, setDrafts] = useState<Record<PriceKey, string | null>>({ min: null, max: null })

  if (!isValidZip(zip)) return null

  const maxText = maxPriceText ?? formatPriceInput(defaultMaxPrice(comfortablePrice))
  const filters = { zip, ...criteria, minPrice: parsePrice(minPriceText), maxPrice: parsePrice(maxText) }
  const ignored = ignoredFilters(filters)

  const set = (key: NumericKey) => (value: number | null) => updateCriteria({ [key]: value })
  const bedsBad = isRangeInverted(filters.minBeds, filters.maxBeds)
  const priceBad = isRangeInverted(filters.minPrice, filters.maxPrice)
  const sqftBad = isRangeInverted(filters.minSqft, filters.maxSqft)
  const minError = drafts.min === null ? null : priceError('Min price', drafts.min, filters.minPrice)
  const maxError = drafts.max === null ? null : priceError('Max price', drafts.max, filters.maxPrice)
  const errors: string[] = []
  if (minError) errors.push(minError)
  if (maxError) errors.push(maxError)
  if (bedsBad) errors.push('Min beds is above max beds.')
  if (priceBad) errors.push('Min price is above max price.')
  if (sqftBad) errors.push('Min square feet is above max square feet.')
  const errorId = `${id}-errors`
  const editPrice = (key: PriceKey) => (text: string) => {
    const unreadable = parseMoney(text).kind === 'error'
    setDrafts((current) => ({ ...current, [key]: unreadable ? text : null }))
    if (!unreadable) updateSearch(key === 'min' ? { minPriceText: text } : { maxPriceText: text })
  }
  const toggleType = (type: HomeType) =>
    updateCriteria({
      homeTypes: criteria.homeTypes.includes(type) ? criteria.homeTypes.filter((t) => t !== type) : [...criteria.homeTypes, type],
    })

  return (
    <section aria-labelledby={`${id}-title`} data-testid="search-homes" className="@container text-left">
      <h3 id={`${id}-title`} className="!m-0 text-sm font-semibold text-gray-900">
        Search homes in {zip}
      </h3>
      <div className="mt-2">
        <TypeChips selected={criteria.homeTypes} onToggle={toggleType} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 @md:grid-cols-4">
        <PriceField
          label="Min price"
          value={drafts.min ?? minPriceText}
          onChange={editPrice('min')}
          placeholder="No min"
          invalid={priceBad || minError !== null}
          describedBy={errorId}
        />
        <PriceField
          label="Max price"
          value={drafts.max ?? maxText}
          onChange={editPrice('max')}
          placeholder="No limit"
          invalid={priceBad || maxError !== null}
          describedBy={errorId}
        />
        <SelectField label="Min beds" value={criteria.minBeds} onChange={set('minBeds')} options={plus(BED_OPTIONS)} invalid={bedsBad} describedBy={errorId} />
        <SelectField label="Max beds" value={criteria.maxBeds} onChange={set('maxBeds')} options={grouped(BED_OPTIONS, String)} invalid={bedsBad} describedBy={errorId} />
        <SelectField label="Min baths" value={criteria.minBaths} onChange={set('minBaths')} options={plus(BATH_OPTIONS)} />
        <button
          type="button"
          onClick={() => {
            setDrafts({ min: null, max: null })
            resetSearch()
          }}
          className="touch-target self-end justify-self-start rounded px-1 text-xs font-medium text-blue-700 hover:text-blue-900"
        >
          Reset filters
        </button>
      </div>

      <button
        type="button"
        aria-expanded={moreOpen}
        aria-controls={`${id}-more`}
        onClick={() => updateSearch({ moreOpen: !moreOpen })}
        className="touch-target mt-2 inline-flex items-center gap-1.5 rounded text-xs font-medium text-blue-700 hover:text-blue-900"
      >
        More filters
        <Chevron direction={moreOpen ? 'up' : 'down'} />
      </button>
      <div id={`${id}-more`} className={moreOpen ? 'mt-1 grid grid-cols-2 gap-2 @md:grid-cols-3' : 'hidden'}>
        <SelectField label="Min sq ft" value={criteria.minSqft} onChange={set('minSqft')} options={grouped(SQFT_OPTIONS, (n) => n.toLocaleString('en-US'))} invalid={sqftBad} describedBy={errorId} />
        <SelectField label="Max sq ft" value={criteria.maxSqft} onChange={set('maxSqft')} options={grouped(SQFT_OPTIONS, (n) => n.toLocaleString('en-US'))} invalid={sqftBad} describedBy={errorId} />
        <SelectField label="Min lot size" value={criteria.minLotSqft} onChange={set('minLotSqft')} options={LOT_OPTIONS.map((o) => ({ value: o.sqft, label: o.label }))} />
        <SelectField label="Garage spots" value={criteria.minGarage} onChange={set('minGarage')} options={plus(GARAGE_OPTIONS)} />
        <SelectField label="Stories" value={criteria.stories} onChange={set('stories')} options={STORY_OPTIONS} />
        <SelectField label="Year built" value={criteria.minYearBuilt} onChange={set('minYearBuilt')} options={grouped(YEAR_BUILT_OPTIONS, (n) => `${n} or newer`)} />
        <SelectField label="Max HOA per month" value={criteria.maxHoa} onChange={set('maxHoa')} options={grouped(HOA_OPTIONS, (n) => `$${n}`)} />
      </div>

      <p id={errorId} role="alert" className={errors.length > 0 ? '!mb-0 !mt-2 text-xs font-medium text-red-700' : 'sr-only'}>
        {errors.join(' ')}
      </p>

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
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
      {LISTING_SITES.filter((site) => ignored[site.id]).map((site) => (
        <p key={site.id} data-testid={`ignored-${site.id}`} className="!mb-0 !mt-2 text-xs text-gray-600">
          {site.name} skips: {ignored[site.id]!.join(', ')}.
        </p>
      ))}
      <p data-testid="search-homes-note" className="!mb-0 !mt-2 text-xs text-gray-600">
        Not affiliated with Zillow, Redfin or Realtor.com.
      </p>
    </section>
  )
}
