import { describe, it, expect } from 'vitest'
import { buildListingUrl, buildZipOnlyUrl, defaultMaxPrice, isValidZip, type HomeSearchFilters } from '../listingLinks'

const base: HomeSearchFilters = { zip: '80202', homeType: 'any', minBeds: null, minBaths: null, maxPrice: null }

function zillowState(url: string) {
  const raw = new URL(url).searchParams.get('searchQueryState')
  return raw ? JSON.parse(raw) : null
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
  it('matches the format verified in a real browser', () => {
    const url = buildListingUrl('redfin', { zip: '80202', homeType: 'house', minBeds: 3, minBaths: 2, maxPrice: 500_000 })
    expect(url).toBe('https://www.redfin.com/zipcode/80202/filter/property-type=house,max-price=500k,min-beds=3,min-baths=2')
  })

  it('writes millions with an M suffix', () => {
    expect(buildListingUrl('redfin', { ...base, maxPrice: 1_250_000, minBeds: 4, minBaths: 3 })).toBe(
      'https://www.redfin.com/zipcode/80202/filter/max-price=1.25M,min-beds=4,min-baths=3',
    )
    expect(buildListingUrl('redfin', { ...base, maxPrice: 2_000_000 })).toContain('max-price=2M')
  })

  it('maps townhome and condo', () => {
    expect(buildListingUrl('redfin', { ...base, homeType: 'townhome' })).toContain('property-type=townhouse')
    expect(buildListingUrl('redfin', { ...base, homeType: 'condo' })).toContain('property-type=condo')
  })
})

describe('Realtor.com', () => {
  it('puts each filter in its own path segment', () => {
    const url = buildListingUrl('realtor', { zip: '80202', homeType: 'house', minBeds: 3, minBaths: 2, maxPrice: 500_000 })
    expect(url).toBe('https://www.realtor.com/realestateandhomes-search/80202/type-single-family-home/beds-3/baths-2/price-na-500000')
  })

  it('maps townhome and condo and skips type for any', () => {
    expect(buildListingUrl('realtor', { ...base, homeType: 'townhome', maxPrice: 300_000 })).toBe(
      'https://www.realtor.com/realestateandhomes-search/80202/type-townhomes/price-na-300000',
    )
    expect(buildListingUrl('realtor', { ...base, homeType: 'condo', minBeds: 1 })).toContain('/type-condos/beds-1')
    expect(buildListingUrl('realtor', { ...base, minBeds: 2 })).not.toContain('type-')
  })
})

describe('Zillow', () => {
  it('carries price, beds and baths in searchQueryState', () => {
    const url = buildListingUrl('zillow', { zip: '80202', homeType: 'any', minBeds: 3, minBaths: 2, maxPrice: 500_000 })
    expect(url.startsWith('https://www.zillow.com/homes/80202_rb/?searchQueryState=')).toBe(true)
    expect(zillowState(url)).toEqual({
      usersSearchTerm: '80202',
      filterState: { price: { max: 500_000 }, beds: { min: 3 }, baths: { min: 2 } },
    })
  })

  it('selects a home type by switching the others off', () => {
    const house = zillowState(buildListingUrl('zillow', { ...base, homeType: 'house' })).filterState
    expect(house.sf).toBeUndefined()
    expect(house.tow).toEqual({ value: false })
    expect(house.con).toEqual({ value: false })
    const condo = zillowState(buildListingUrl('zillow', { ...base, homeType: 'condo' })).filterState
    expect(condo.con).toBeUndefined()
    expect(condo.sf).toEqual({ value: false })
    const town = zillowState(buildListingUrl('zillow', { ...base, homeType: 'townhome' })).filterState
    expect(town.tow).toBeUndefined()
    expect(town.sf).toEqual({ value: false })
  })
})

describe('filter cleaning', () => {
  it('rounds the price to the nearest thousand and ignores junk numbers', () => {
    expect(buildListingUrl('realtor', { ...base, maxPrice: 487_320 })).toContain('price-na-487000')
    expect(buildListingUrl('realtor', { ...base, maxPrice: -5 })).toBe(buildZipOnlyUrl('realtor', '80202'))
    expect(buildListingUrl('realtor', { ...base, maxPrice: Number.NaN })).toBe(buildZipOnlyUrl('realtor', '80202'))
    expect(buildListingUrl('realtor', { ...base, minBeds: 0, minBaths: 0 })).toBe(buildZipOnlyUrl('realtor', '80202'))
  })

  it('caps counts and price', () => {
    expect(buildListingUrl('redfin', { ...base, minBeds: 99, minBaths: 99 })).toContain('min-beds=5,min-baths=4')
    expect(buildListingUrl('realtor', { ...base, maxPrice: 9e12 })).toContain('price-na-100000000')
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
