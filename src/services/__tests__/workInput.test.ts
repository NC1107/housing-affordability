import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { housingStore } from '../housingData'
import { buildPlaceIndex, centreMostPoint, classifyWorkInput, isPoBox, matchPlaces, matchTypedPlace, nearestPoint, normalizePlaceName, preferredOrder, withoutPoBox } from '../workInput'
import { resolvePlaceOption, resolveWorkInput } from '../workLocation'

describe('classifyWorkInput', () => {
  it('treats nothing as empty', () => {
    expect(classifyWorkInput('   ')).toEqual({ kind: 'empty' })
  })

  it('reads a 5-digit code, with or without the plus four, as a ZIP', () => {
    expect(classifyWorkInput('20814')).toEqual({ kind: 'zip', zip: '20814' })
    expect(classifyWorkInput(' 20814-1234 ')).toEqual({ kind: 'zip', zip: '20814' })
  })

  it('explains a number that is not a ZIP', () => {
    expect(classifyWorkInput('2081')).toMatchObject({ kind: 'invalid', message: 'A ZIP code has 5 digits.' })
  })

  it('reads a city with and without a state', () => {
    expect(classifyWorkInput('Austin')).toEqual({ kind: 'place', name: 'Austin', state: null })
    expect(classifyWorkInput('Bethesda, MD')).toEqual({ kind: 'place', name: 'Bethesda', state: 'MD' })
    expect(classifyWorkInput('bethesda md')).toEqual({ kind: 'place', name: 'bethesda', state: 'MD' })
    expect(classifyWorkInput('Austin, Texas')).toEqual({ kind: 'place', name: 'Austin', state: 'TX' })
    expect(classifyWorkInput('St. Louis MO')).toEqual({ kind: 'place', name: 'St. Louis', state: 'MO' })
  })

  it('keeps a city that merely ends like a state word whole', () => {
    expect(classifyWorkInput('New York')).toEqual({ kind: 'place', name: 'New York', state: null })
    expect(classifyWorkInput('Washington DC')).toEqual({ kind: 'place', name: 'Washington', state: 'DC' })
  })

  it('sends anything with a number and letters to the address lookup', () => {
    expect(classifyWorkInput('4600 Silver  Hill Rd, Washington DC')).toEqual({ kind: 'address', address: '4600 Silver Hill Rd, Washington DC' })
    expect(classifyWorkInput('Bethesda, MD 20814')).toMatchObject({ kind: 'address' })
  })

  it('rejects punctuation soup and over-long text', () => {
    expect(classifyWorkInput('!!!')).toMatchObject({ kind: 'invalid' })
    expect(classifyWorkInput('a, b, c')).toMatchObject({ kind: 'invalid' })
    expect(classifyWorkInput('x'.repeat(200))).toMatchObject({ kind: 'invalid' })
  })
})

describe('typographic apostrophes and PO boxes', () => {
  it('folds a curly apostrophe in an address onto the plain one', () => {
    expect(classifyWorkInput('1 O\u2019Brien St, Boston')).toEqual({ kind: 'address', address: "1 O'Brien St, Boston" })
  })

  it('still reads a place name with a curly apostrophe', () => {
    expect(classifyWorkInput('Coeur d\u2019Alene, ID')).toEqual({ kind: 'place', name: "Coeur d'Alene", state: 'ID' })
  })

  it.each(['PO Box 123, Rockville, MD 20850', 'P.O. Box 9', 'p o box 77', 'Post Office Box 5, Austin', 'POBOX 12'])('recognises %j as a PO box', (text) => {
    expect(isPoBox(text)).toBe(true)
  })

  it.each(['1 Poplar Box Rd, Austin', '123 Rockville Pike', '9 Spo Boxer Ln'])('does not mistake %j for a PO box', (text) => {
    expect(isPoBox(text)).toBe(false)
  })

  it('leaves the city, state and ZIP after the box', () => {
    expect(withoutPoBox('PO Box 123, Rockville, MD 20850')).toBe('Rockville, MD 20850')
    expect(withoutPoBox('P.O. Box #45 Rockville MD')).toBe('Rockville MD')
  })
})

describe('normalizePlaceName', () => {
  it('folds common spellings onto the data names', () => {
    expect(normalizePlaceName('St. Louis')).toBe('saint louis')
    expect(normalizePlaceName('Mt Vernon')).toBe('mount vernon')
    expect(normalizePlaceName('West Springfield Town')).toBe('west springfield')
    expect(normalizePlaceName('San Germán Municipio')).toBe('san german')
  })
})

describe('matching places', () => {
  const index = buildPlaceIndex([
    { zip: '65801', name: 'Springfield, MO', state: 'MO' },
    { zip: '65802', name: 'Springfield, MO', state: 'MO' },
    { zip: '62701', name: 'Springfield, IL', state: 'IL' },
    { zip: '20814', name: 'Bethesda, MD', state: 'MD' },
    { zip: '20817', name: 'Bethesda, MD', state: 'MD' },
    { zip: '20852', name: 'North Bethesda, MD', state: 'MD' },
  ])

  it('returns every state that has the name, biggest first', () => {
    expect(matchPlaces(index, 'Springfield', null).map((group) => group.label)).toEqual(['Springfield, MO', 'Springfield, IL'])
  })

  it('narrows by state', () => {
    expect(matchPlaces(index, 'springfield', 'IL').map((group) => group.zips)).toEqual([['62701']])
  })

  it('does not reorder or change the index across calls', () => {
    matchPlaces(index, 'Springfield', null)
    expect(matchPlaces(index, 'Springfield', null)).toHaveLength(2)
  })

  it('falls back to a prefix only when nothing matches whole', () => {
    expect(matchPlaces(index, 'Bethes', null).map((group) => group.label)).toEqual(['Bethesda, MD'])
    expect(matchPlaces(index, 'Be', null)).toEqual([])
  })
})

describe('places whose name ends in a state name', () => {
  const index = buildPlaceIndex([
    { zip: '20744', name: 'Fort Washington, MD', state: 'MD' },
    { zip: '19034', name: 'Fort Washington, PA', state: 'PA' },
    { zip: '98433', name: 'Fort Lewis, WA', state: 'WA' },
    { zip: '98001', name: 'Auburn, WA', state: 'WA' },
    { zip: '98101', name: 'Seattle, WA', state: 'WA' },
  ])
  const typed = (text: string) => {
    const input = classifyWorkInput(text)
    if (input.kind !== 'place') throw new Error('not a place')
    return matchTypedPlace(index, input, text).map((group) => group.label)
  }

  it('finds the town instead of splitting off the state', () => {
    expect(classifyWorkInput('Fort Washington')).toEqual({ kind: 'place', name: 'Fort', state: 'WA' })
    expect(typed('Fort Washington')).toEqual(['Fort Washington, MD', 'Fort Washington, PA'])
  })

  it('retries the whole text when the state split matches nothing', () => {
    expect(typed('Unknown Washington')).toEqual([])
    const sparse = buildPlaceIndex([{ zip: '10001', name: 'Mount Washington, KY', state: 'KY' }])
    expect(matchTypedPlace(sparse, { name: 'Mt', state: 'WA' }, 'Mt Washington').map((group) => group.label)).toEqual(['Mount Washington, KY'])
  })

  it('still reads a real state after the city', () => {
    expect(typed('Seattle Washington')).toEqual(['Seattle, WA'])
    expect(typed('Seattle, Washington')).toEqual(['Seattle, WA'])
  })
})

describe('ordering same-named places', () => {
  const index = buildPlaceIndex([
    { zip: '65801', name: 'Springfield, MO', state: 'MO' },
    { zip: '65802', name: 'Springfield, MO', state: 'MO' },
    { zip: '62701', name: 'Springfield, IL', state: 'IL' },
    { zip: '97477', name: 'Springfield, OR', state: 'OR' },
    { zip: '97478', name: 'Springfield, OR', state: 'OR' },
    { zip: '97479', name: 'Springfield, OR', state: 'OR' },
    { zip: '01101', name: 'Springfield, MA', state: 'MA' },
  ])
  const centres = new Map([
    ['MO', { lat: 38.5, lon: -92.5 }],
    ['IL', { lat: 40, lon: -89 }],
    ['OR', { lat: 44, lon: -120.5 }],
    ['MA', { lat: 42.3, lon: -71.8 }],
  ])
  const labels = (order?: ReturnType<typeof preferredOrder>) => matchPlaces(index, 'Springfield', null, { order }).map((group) => group.label)
  const centreOf = (state: string) => centres.get(state) ?? null

  it('puts the visitor state first', () => {
    expect(labels(preferredOrder({ state: 'MA', from: null, centreOf }))[0]).toBe('Springfield, MA')
  })

  it('then orders by distance from the current ZIP', () => {
    const order = preferredOrder({ state: null, from: { lat: 41.9, lon: -87.6 }, centreOf })
    expect(labels(order)).toEqual(['Springfield, IL', 'Springfield, MO', 'Springfield, MA', 'Springfield, OR'])
  })

  it('keeps the visitor state ahead of nearer places', () => {
    const order = preferredOrder({ state: 'OR', from: { lat: 41.9, lon: -87.6 }, centreOf })
    expect(labels(order).slice(0, 2)).toEqual(['Springfield, OR', 'Springfield, IL'])
  })

  it('falls back to size and then name with nothing known', () => {
    expect(labels(preferredOrder({ state: null, from: null, centreOf }))).toEqual(['Springfield, OR', 'Springfield, MO', 'Springfield, IL', 'Springfield, MA'])
  })
})

describe('picking a ZIP for a place', () => {
  const points = [
    { zip: '1', lat: 40, lon: -100 },
    { zip: '2', lat: 40.1, lon: -100.1 },
    { zip: '3', lat: 40.9, lon: -100.9 },
    { zip: '4', lat: 40.2, lon: -100.2 },
  ]

  it('finds the nearest point', () => {
    expect(nearestPoint(points, { lat: 40.85, lon: -100.8 })?.zip).toBe('3')
    expect(nearestPoint([], { lat: 0, lon: 0 })).toBeNull()
  })

  it('finds the ZIP nearest the middle of the group', () => {
    expect(centreMostPoint(points)?.zip).toBe('4')
  })
})

describe('resolving typed work locations against the shipped data', () => {
  const DATA_DIR = join(process.cwd(), 'public', 'data')
  const geocode = vi.fn()

  beforeEach(() => {
    housingStore.reset()
    geocode.mockReset()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.startsWith('/api/geocode')) return geocode(input)
        return new Response(readFileSync(join(DATA_DIR, input.replace(/^\/data\//, ''))), { status: 200 })
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('resolves a ZIP without any request to the geocoder', async () => {
    const result = await resolveWorkInput('80202')
    expect(result).toMatchObject({ status: 'resolved', location: { zip: '80202', state: 'CO' } })
    expect(geocode).not.toHaveBeenCalled()
  })

  it('rejects a ZIP that is not in the data', async () => {
    expect(await resolveWorkInput('00001')).toMatchObject({ status: 'error' })
  })

  it('resolves a city locally to a ZIP in that city', async () => {
    const result = await resolveWorkInput('Bethesda, MD')
    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') expect(result.location.name).toBe('Bethesda, MD')
    expect(geocode).not.toHaveBeenCalled()
  })

  it('asks the visitor to choose when a name is shared by several states', async () => {
    const result = await resolveWorkInput('Springfield')
    expect(result.status).toBe('choose')
    if (result.status !== 'choose') return
    expect(result.options.map((option) => option.label)).toEqual(expect.arrayContaining(['Springfield, MA', 'Springfield, OH']))
    const picked = await resolvePlaceOption(result.options.find((option) => option.label === 'Springfield, MA')!)
    expect(picked).toMatchObject({ status: 'resolved', location: { state: 'MA' } })
  })

  it('suggests another form when a city is unknown', async () => {
    const result = await resolveWorkInput('Zzyzx Qwerty')
    expect(result).toMatchObject({ status: 'error' })
  })

  it('uses the ZIP the geocoder returns when we have it', async () => {
    geocode.mockResolvedValue(new Response(JSON.stringify({ lat: 39.74, lon: -104.99, zip: '80202', matchedAddress: '1 MAIN ST, DENVER, CO, 80202' })))
    const result = await resolveWorkInput('1 Main St, Denver')
    expect(result).toMatchObject({ status: 'resolved', location: { zip: '80202' }, matchedAddress: '1 MAIN ST, DENVER, CO, 80202' })
  })

  it('falls back to the nearest ZIP centre when the address ZIP is not in the data', async () => {
    geocode.mockResolvedValue(new Response(JSON.stringify({ lat: 39.7392, lon: -104.9903, zip: '00001', matchedAddress: 'X' })))
    const result = await resolveWorkInput('1 Main St, Denver')
    expect(result).toMatchObject({ status: 'resolved', location: { state: 'CO' } })
  })

  it.each([
    [404, /could not find that address/],
    [400, /does not look like a street address/],
    [502, /not available right now/],
  ])('explains a %i from the geocoder and points to city or ZIP', async (status, message) => {
    geocode.mockResolvedValue(new Response('{}', { status }))
    const result = await resolveWorkInput('1 Main St')
    expect(result.status).toBe('error')
    if (result.status === 'error') {
      expect(result.message).toMatch(message)
      expect(result.message).toMatch(/city or the ZIP/)
    }
  })

  it('uses the ZIP at the end of an address the geocoder does not know', async () => {
    geocode.mockResolvedValue(new Response('{}', { status: 404 }))
    const result = await resolveWorkInput('9000 Rockville Pike, Bethesda, MD 20814')
    expect(result).toMatchObject({ status: 'resolved', location: { zip: '20814' } })
    if (result.status === 'resolved') expect(result.notice).toBe('Street not found, so this uses the ZIP code in the address.')
  })

  it('uses the city and state of an address the geocoder does not know', async () => {
    geocode.mockResolvedValue(new Response('{}', { status: 404 }))
    const result = await resolveWorkInput('9000 Rockville Pike, Bethesda, MD')
    expect(result).toMatchObject({ status: 'resolved', location: { name: 'Bethesda, MD' } })
    if (result.status === 'resolved') expect(result.notice).toBe('Street not found, so this uses the city.')
  })

  it('falls back to the city when the address service is down', async () => {
    geocode.mockResolvedValue(new Response('{}', { status: 502 }))
    const result = await resolveWorkInput('1 Main St, Denver, CO')
    expect(result).toMatchObject({ status: 'resolved', location: { state: 'CO' } })
    if (result.status === 'resolved') expect(result.notice).toBe('Address lookup is unavailable, so this uses the city.')
  })

  it('treats a dropped connection as being offline, not the service being down', async () => {
    geocode.mockRejectedValue(new TypeError('network'))
    expect(await resolveWorkInput('1 Main St')).toMatchObject({ status: 'error', message: expect.stringContaining('offline') })
  })

  it('finds Fort Washington as a town, not as Fort in Washington state', async () => {
    const result = await resolveWorkInput('Fort Washington')
    expect(result.status).toBe('choose')
    if (result.status === 'choose') expect(result.options.every((option) => option.label.startsWith('Fort Washington,'))).toBe(true)
  })

  it('skips the street lookup for a PO box and uses the ZIP after it', async () => {
    const result = await resolveWorkInput('PO Box 123, Bethesda, MD 20814')
    expect(geocode).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'resolved', location: { zip: '20814' }, notice: 'A PO box is not a street address, so this uses the ZIP code in the address.' })
  })

  it('uses the city of a PO box with no ZIP, and never reads the box number as a ZIP', async () => {
    const result = await resolveWorkInput('PO Box 12345, Bethesda, MD')
    expect(geocode).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'resolved', location: { name: 'Bethesda, MD' }, notice: 'A PO box is not a street address, so this uses the city.' })
  })

  it('asks for a ZIP or city when a PO box has neither', async () => {
    expect(await resolveWorkInput('PO Box 123')).toMatchObject({ status: 'error', message: expect.stringContaining('not a street address') })
    expect(geocode).not.toHaveBeenCalled()
  })

  it('says plainly when the matched ZIP has no housing data and the nearest one is used', async () => {
    geocode.mockResolvedValue(new Response(JSON.stringify({ lat: 38.8977, lon: -77.0365, zip: '20500', matchedAddress: '1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500' })))
    const result = await resolveWorkInput('1600 Pennsylvania Ave NW, Washington DC')
    expect(result.status).toBe('resolved')
    if (result.status !== 'resolved') return
    expect(result.notice).toBe(`20500 has no housing data, so this uses the nearest ZIP, ${result.location.zip}.`)
    expect(result.location.zip).not.toBe('20500')
  })

  it('has no notice when the address ZIP is in the data', async () => {
    geocode.mockResolvedValue(new Response(JSON.stringify({ lat: 39.74, lon: -104.99, zip: '80202', matchedAddress: 'X' })))
    expect(await resolveWorkInput('1 Main St, Denver')).toMatchObject({ status: 'resolved', notice: undefined })
  })

  describe('when the connection is lost', () => {
    const blockTexasFiles = () => {
      const online = vi.mocked(fetch)
      const real = online.getMockImplementation()!
      online.mockImplementation(async (input, init) => (String(input).includes('/TX.') ? Promise.reject(new TypeError('Failed to fetch')) : real(input, init)))
      return () => online.mockImplementation(real)
    }

    it('says offline for a city whose data cannot load, not that it could not be placed', async () => {
      await resolveWorkInput('Denver, CO')
      blockTexasFiles()
      vi.stubGlobal('navigator', { onLine: false })
      const result = await resolveWorkInput('Austin, TX')
      expect(result).toMatchObject({ status: 'error', message: expect.stringContaining('offline') })
      expect(result).not.toMatchObject({ message: expect.stringContaining('could not place') })
    })

    it('retries the failed files on the next try, so a restored connection works', async () => {
      await resolveWorkInput('Denver, CO')
      const restore = blockTexasFiles()
      expect(await resolveWorkInput('Austin, TX')).toMatchObject({ status: 'error' })
      restore()
      expect(await resolveWorkInput('Austin, TX')).toMatchObject({ status: 'resolved', location: { state: 'TX' } })
    })

    it('still says a genuinely missing ZIP is not in the data when nothing failed', async () => {
      expect(await resolveWorkInput('00001')).toMatchObject({ message: expect.stringContaining('not in our data') })
    })
  })
})
