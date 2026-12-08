import { afterEach, describe, it, expect, vi } from 'vitest'
import { NO_FILTERS, buildListingUrl, buildZipOnlyUrl, defaultMaxPrice, ignoredFilters, isRangeInverted, isValidZip, type HomeSearchFilters } from '../listingLinks'

const base: HomeSearchFilters = { zip: '80202', ...NO_FILTERS }
const with_ = (patch: Partial<HomeSearchFilters>): HomeSearchFilters => ({ ...base, ...patch })

function zillowState(url: string): { filterState: Record<string, unknown> } & Record<string, unknown> {
  const raw = new URL(url).searchParams.get('searchQueryState')
  return JSON.parse(raw!)
}

describe('ZIP-only fallback', () => {
  it('builds a plain search for each site', () => {
    expect(buildZipOnlyUrl('zillow', '80202')).toBe('https://www.zillow.com/homes/80202_rb/')
    expect(buildZipOnlyUrl('redfin', '80202')).toBe('https://www.redfin.com/zipcode/80202')
    expect(buildZipOnlyUrl('realtor', '80202')).toBe('https://www.realtor.com/realestateandhomes-search/80202')
  })

  it('is returned when no filter is set', () => {
    for (const site of ['zillow', 'redfin', 'realtor'] as const) {
      expect(buildListingUrl(site, base)).toBe(buildZipOnlyUrl(site, '80202'))
    }
  })

  it('rejects anything that is not a five digit ZIP', () => {
    for (const zip of ['8020', '802021', '8020a', '', '80202/../x', '80202?x=1']) {
      expect(isValidZip(zip)).toBe(false)
      expect(() => buildListingUrl('redfin', { ...base, zip })).toThrow()
      expect(() => buildZipOnlyUrl('zillow', zip)).toThrow()
    }
  })
})

describe('Redfin', () => {
  it('matches the format confirmed by the owner', () => {
    const url = buildListingUrl('redfin', with_({ homeTypes: ['house'], minBeds: 3, minBaths: 2, maxPrice: 500_000 }))
    expect(url).toBe('https://www.redfin.com/zipcode/80202/filter/property-type=house,max-price=500k,min-beds=3,min-baths=2')
  })

  it('joins several types with a plus, using the values from real Redfin searches', () => {
    expect(buildListingUrl('redfin', with_({ homeTypes: ['townhome', 'house', 'multifamily', 'condo', 'manufactured', 'land'] }))).toBe(
      'https://www.redfin.com/zipcode/80202/filter/property-type=house+townhouse+condo+multifamily+land+manufactured',
    )
    expect(buildListingUrl('redfin', with_({ homeTypes: ['land'] }))).toBe('https://www.redfin.com/zipcode/80202/filter/property-type=land')
  })

  it('asks for single-story homes with a max of one story, and for taller ones with a minimum', () => {
    expect(buildListingUrl('redfin', with_({ stories: 1 }))).toBe('https://www.redfin.com/zipcode/80202/filter/max-stories=1')
    expect(buildListingUrl('redfin', with_({ stories: 2 }))).toBe('https://www.redfin.com/zipcode/80202/filter/min-stories=2')
  })

  it('writes every other filter with the names a real Redfin search uses', () => {
    const everything = with_({ minBeds: 2, maxBeds: 4, minBaths: 2, minPrice: 200_000, maxPrice: 5_000_000, minSqft: 1100, maxSqft: 10_000, minLotSqft: 2000, minGarage: 1, stories: 1, minYearBuilt: 1970, maxHoa: 25 })
    expect(buildListingUrl('redfin', everything)).toBe(
      'https://www.redfin.com/zipcode/80202/filter/min-price=200k,max-price=5M,min-beds=2,max-beds=4,min-baths=2,min-sqft=1.1k-sqft,max-sqft=10k-sqft,min-year-built=1970,min-parking=1,min-lot-size=2k-sqft,hoa=25,max-stories=1',
    )
  })

  it('writes lots from a quarter acre up in acres', () => {
    expect(buildListingUrl('redfin', with_({ minLotSqft: 10890 }))).toContain('min-lot-size=0.25-acre')
    expect(buildListingUrl('redfin', with_({ minLotSqft: 43560 }))).toContain('min-lot-size=1-acre')
    expect(buildListingUrl('redfin', with_({ minLotSqft: 4500 }))).toContain('min-lot-size=4.5k-sqft')
  })
})

describe('Realtor.com', () => {
  it('puts each filter in its own path segment', () => {
    const url = buildListingUrl('realtor', with_({ homeTypes: ['house'], minBeds: 3, minBaths: 2, maxPrice: 500_000 }))
    expect(url).toBe('https://www.realtor.com/realestateandhomes-search/80202/type-single-family-home/beds-3/baths-2/price-na-500000')
  })

  it('joins several types with a comma using the values from a real Realtor.com search, and skips type when none is chosen', () => {
    expect(buildListingUrl('realtor', with_({ homeTypes: ['townhome', 'house', 'condo', 'multifamily', 'land', 'manufactured'], maxPrice: 300_000 }))).toBe(
      'https://www.realtor.com/realestateandhomes-search/80202/type-single-family-home,townhome,condo,multi-family-home,land,mfd-mobile-home/price-na-300000',
    )
    expect(buildListingUrl('realtor', with_({ homeTypes: ['condo'], minBeds: 1 }))).toContain('/type-condo/beds-1')
    expect(buildListingUrl('realtor', with_({ minBeds: 2 }))).not.toContain('type-')
  })

  it('writes beds and price ranges', () => {
    expect(buildListingUrl('realtor', with_({ minBeds: 2, maxBeds: 4, minPrice: 100_000, maxPrice: 410_000 }))).toBe(
      'https://www.realtor.com/realestateandhomes-search/80202/beds-2-4/price-100000-410000',
    )
    expect(buildListingUrl('realtor', with_({ maxBeds: 3, minPrice: 100_000 }))).toBe(
      'https://www.realtor.com/realestateandhomes-search/80202/beds-na-3/price-100000-na',
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes every More filter in the order a real Realtor.com search does, with year built as a home age', () => {
    vi.useFakeTimers({ now: new Date('2026-12-08T12:00:00Z'), toFake: ['Date'] })
    const more = with_({ minSqft: 500, maxSqft: 3250, minLotSqft: 10890, minGarage: 2, stories: 2, minYearBuilt: 1990, maxHoa: 300, maxPrice: 410_000 })
    expect(buildListingUrl('realtor', more)).toBe(
      'https://www.realtor.com/realestateandhomes-search/80202/sqft-500-3250/lot-sqft-10890-na/age-0+36/hoa-300/features-g2s2/price-na-410000',
    )
  })

  it('asks for single story with ss and has no code for three or more stories', () => {
    expect(buildListingUrl('realtor', with_({ stories: 1 }))).toBe('https://www.realtor.com/realestateandhomes-search/80202/features-ss')
    expect(buildListingUrl('realtor', with_({ stories: 3 }))).toBe(buildZipOnlyUrl('realtor', '80202'))
  })
})

describe('Zillow', () => {
  it('opens the ZIP alone when no filter is set', () => {
    expect(buildListingUrl('zillow', base)).toBe('https://www.zillow.com/homes/80202_rb/')
  })

  it('carries filters in searchQueryState keyed on the ZIP search term, never mapBounds', () => {
    const url = buildListingUrl('zillow', with_({ homeTypes: ['house'], minBeds: 2, minBaths: 1, maxPrice: 410_000 }))
    expect(url.startsWith('https://www.zillow.com/homes/for_sale/80202_rb/?searchQueryState=%7B')).toBe(true)
    expect(zillowState(url)).toEqual({
      pagination: {},
      usersSearchTerm: '80202',
      filterState: {
        price: { max: 410_000 },
        beds: { min: 2 },
        baths: { min: 1 },
        sf: { value: true },
        tow: { value: false },
        con: { value: false },
        mf: { value: false },
        land: { value: false },
        manu: { value: false },
        apa: { value: false },
      },
      isListVisible: true,
    })
    expect(url).not.toContain('mapBounds')
    expect(url).not.toContain('regionSelection')
  })

  it('selects several types, writes ranges and sets no type keys for any type', () => {
    const state = zillowState(
      buildListingUrl('zillow', with_({ homeTypes: ['townhome', 'manufactured'], minBeds: 2, maxBeds: 4, minPrice: 100_000, maxPrice: 410_000 })),
    )
    expect(state.filterState).toMatchObject({
      price: { min: 100_000, max: 410_000 },
      beds: { min: 2, max: 4 },
      tow: { value: true },
      manu: { value: true },
      sf: { value: false },
    })
    const anyType = zillowState(buildListingUrl('zillow', with_({ minBeds: 3 })))
    expect(Object.keys(anyType.filterState)).toEqual(['beds'])
  })

  it('carries the More filters with the keys Zillow itself writes, and stories only as single story', () => {
    const more = with_({ minSqft: 1000, maxSqft: 3000, minLotSqft: 5000, minGarage: 1, stories: 1, minYearBuilt: 1940, maxHoa: 200 })
    expect(zillowState(buildListingUrl('zillow', more)).filterState).toEqual({
      sqft: { min: 1000, max: 3000 },
      lot: { min: 5000 },
      parks: { min: 1 },
      sto: { value: true },
      built: { min: 1940 },
      hoa: { max: 200 },
    })
    expect(zillowState(buildListingUrl('zillow', with_({ stories: 2, minBeds: 2 }))).filterState).toEqual({ beds: { min: 2 } })
  })
})

describe('filter cleaning', () => {
  it('rounds the price to the nearest thousand and ignores junk numbers', () => {
    expect(buildListingUrl('realtor', with_({ maxPrice: 487_320 }))).toContain('price-na-487000')
    expect(buildListingUrl('realtor', with_({ maxPrice: -5 }))).toBe(buildZipOnlyUrl('realtor', '80202'))
    expect(buildListingUrl('realtor', with_({ maxPrice: Number.NaN }))).toBe(buildZipOnlyUrl('realtor', '80202'))
    expect(buildListingUrl('realtor', with_({ minBeds: 0, minBaths: 0 }))).toBe(buildZipOnlyUrl('realtor', '80202'))
  })

  it('caps counts and price', () => {
    expect(buildListingUrl('redfin', with_({ minBeds: 99, minBaths: 99 }))).toContain('min-beds=5,min-baths=4')
    expect(buildListingUrl('realtor', with_({ maxPrice: 9e12 }))).toContain('price-na-100000000')
  })

  it('drops a max that is below its min on every site', () => {
    const inverted = with_({ minBeds: 4, maxBeds: 2, minPrice: 500_000, maxPrice: 300_000, minSqft: 3000, maxSqft: 1000 })
    expect(buildListingUrl('redfin', inverted)).toBe('https://www.redfin.com/zipcode/80202/filter/min-price=500k,min-beds=4,min-sqft=3k-sqft')
    expect(buildListingUrl('realtor', inverted)).toBe('https://www.realtor.com/realestateandhomes-search/80202/beds-4/sqft-3000-na/price-500000-na')
    expect(zillowState(buildListingUrl('zillow', inverted)).filterState).toEqual({ price: { min: 500_000 }, beds: { min: 4 }, sqft: { min: 3000 } })
  })

  it('detects inverted ranges', () => {
    expect(isRangeInverted(4, 2)).toBe(true)
    expect(isRangeInverted(2, 2)).toBe(false)
    expect(isRangeInverted(null, 2)).toBe(false)
    expect(isRangeInverted(3, 0)).toBe(false)
  })
})

describe('ignoredFilters', () => {
  it('names nothing when every set filter reaches every site', () => {
    expect(ignoredFilters(with_({ homeTypes: ['house'], minBeds: 2, minBaths: 1, maxPrice: 400_000 }))).toEqual({})
  })

  it('names what each site leaves out, in the words the form uses', () => {
    expect(ignoredFilters(with_({ homeTypes: ['house', 'land'], minPrice: 100_000, maxBeds: 4, minGarage: 2, stories: 2, minYearBuilt: 1990, maxHoa: 200 }))).toEqual({
      zillow: ['stories'],
    })
    expect(ignoredFilters(with_({ stories: 1 }))).toEqual({})
    expect(ignoredFilters(with_({ stories: 3 }))).toEqual({ zillow: ['stories'], realtor: ['stories'] })
  })
})

describe('defaultMaxPrice', () => {
  it('rounds to $5,000 and returns null when there is no price', () => {
    expect(defaultMaxPrice(412_340)).toBe(410_000)
    expect(defaultMaxPrice(0)).toBeNull()
    expect(defaultMaxPrice(null)).toBeNull()
    expect(defaultMaxPrice(undefined)).toBeNull()
    expect(defaultMaxPrice(Number.NaN)).toBeNull()
  })
})
