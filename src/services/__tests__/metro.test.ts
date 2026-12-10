import { describe, it, expect } from 'vitest'
import { QUALITY } from '../../shared/dataContract'
import { getHousingBudget } from '../budget'
import { calculateFullMonthlyPayment, getAffordabilityTier } from '../mortgage'
import { incomeNeeded, makeMetroInputs, median, nearestMetros, summarizeMetro, type MetroZip, type TierSide } from '../metro'
import { computeMetroInsights } from '../metroInsights'
import { describeLocalCosts, describeLowest, describeOwnership, describeSpread, describeCoverage, describeMarried, describeTierSide, formatShare, propertyTaxLabel } from '../metroCopy'

const zips: MetroZip[] = [
  { zip: '80001', name: 'Alpha, TX', medianHomeValue: 120_000, medianRent: 900 },
  { zip: '80002', name: 'Beta, TX', medianHomeValue: 260_000, medianRent: 1300 },
  { zip: '80003', name: 'Gamma, TX', medianHomeValue: 420_000, medianRent: 1700 },
  { zip: '80004', name: 'Delta, TX', medianHomeValue: 900_000, medianRent: 2600 },
  { zip: '80005', name: 'Epsilon, TX', medianHomeValue: null, medianRent: 1100 },
  { zip: '80006', name: 'Zeta, TX', medianHomeValue: 300_000, medianRent: null },
]

describe('summarizeMetro', () => {
  const summary = summarizeMetro(zips, 'TX')

  it('counts only ZIPs that have a value for the tenure', () => {
    const at75 = summary.incomes.find((i) => i.income === 75_000)!
    expect(at75.buy.total).toBe(5)
    expect(at75.rent.total).toBe(5)
    expect(at75.buy.affordable + at75.buy.stretch + at75.buy.outOfReach).toBe(5)
  })

  it('agrees with the app tiering for every ZIP', () => {
    for (const row of summary.incomes) {
      const inputs = makeMetroInputs(row.income, 'TX')
      const expected = zips
        .filter((z) => z.medianHomeValue !== null)
        .map((z) => getAffordabilityTier(z.medianHomeValue, inputs))
      expect(row.buy.affordable).toBe(expected.filter((t) => t === 'affordable').length)
      expect(row.buy.stretch).toBe(expected.filter((t) => t === 'stretch').length)
      expect(row.buy.outOfReach).toBe(expected.filter((t) => t === 'unaffordable').length)
    }
  })

  it('prices the same incomes for a married couple filing jointly with the app tax services', () => {
    expect(summary.incomesMarried.map((row) => row.income)).toEqual(summary.incomes.map((row) => row.income))
    for (const row of summary.incomesMarried) {
      const inputs = makeMetroInputs(row.income, 'TX', undefined, 'married_joint')
      expect(row.comfortableMonthly).toBe(getHousingBudget(inputs)!.comfortableMonthly)
      const expected = zips.filter((z) => z.medianHomeValue !== null).map((z) => getAffordabilityTier(z.medianHomeValue, inputs))
      expect(row.buy.affordable).toBe(expected.filter((t) => t === 'affordable').length)
      expect(row.buy.total).toBe(5)
    }
  })

  it('matches a hand-worked Texas take-home for a couple at $100,000 and $150,000', () => {
    // Taxable 100,000 - 32,200 = 67,800: 10% of 24,800 + 12% of 43,000 = 7,640 federal; FICA 7.65% = 7,650; Texas has no income tax.
    const at100 = getHousingBudget(makeMetroInputs(100_000, 'TX', undefined, 'married_joint'))!
    expect(at100.takeHome.takeHomeAnnual).toBe(100_000 - 7_640 - 7_650)
    // Taxable 117,800 gives 15,340 federal (see takeHome tests); FICA 11,475.
    const at150 = getHousingBudget(makeMetroInputs(150_000, 'TX', undefined, 'married_joint'))!
    expect(at150.takeHome.takeHomeAnnual).toBe(150_000 - 15_340 - 11_475)
  })

  it('gives a couple at least the single filer take-home, so no more ZIPs are lost', () => {
    summary.incomes.forEach((single, index) => {
      const married = summary.incomesMarried[index]
      expect(married.comfortableMonthly).toBeGreaterThan(single.comfortableMonthly)
      expect(married.buy.affordable).toBeGreaterThanOrEqual(single.buy.affordable)
      expect(married.rent.affordable).toBeGreaterThanOrEqual(single.rent.affordable)
    })
  })

  it('uses the app budget for the comfortable monthly amount', () => {
    const row = summary.incomes[0]
    expect(row.comfortableMonthly).toBe(getHousingBudget(makeMetroInputs(row.income, 'TX'))!.comfortableMonthly)
  })

  it('never shrinks the affordable count as income rises', () => {
    const counts = summary.incomes.map((i) => i.buy.affordable)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
  })

  it('lists the cheapest affordable and stretch ZIPs in price order', () => {
    const top = summary.incomes[3]
    const prices = top.buy.affordablePicks.map((p) => p.value)
    expect(prices).toEqual([...prices].sort((a, b) => a - b))
    expect(top.buy.cheapest?.zip).toBe('80001')
    const stretchOnly = summary.incomes[1].buy.stretchPicks
    expect(stretchOnly.every((p) => getAffordabilityTier(p.value, makeMetroInputs(75_000, 'TX')) === 'stretch')).toBe(true)
  })

  it('ranks the five cheapest ZIPs with the income that makes each comfortable', () => {
    expect(summary.cheapestZips.map((z) => z.zip)).toEqual(['80001', '80002', '80006', '80003', '80004'])
    const first = summary.cheapestZips[0]
    expect(first.medianRent).toBe(900)
    const needed = first.incomeToBuy!
    expect(getAffordabilityTier(first.value, makeMetroInputs(needed, 'TX'))).toBe('affordable')
    expect(getAffordabilityTier(first.value, makeMetroInputs(needed - 2000, 'TX'))).not.toBe('affordable')
  })

  it('reports medians across ZIPs', () => {
    expect(summary.medianHomeValue).toBe(300_000)
    expect(summary.medianRent).toBe(1300)
    expect(summary.zipCount).toBe(6)
  })

  it('names how many of the ZIPs have a home value and how many have a rent, so every denominator on the page can be explained', () => {
    expect(summary.buyZipCount).toBe(5)
    expect(summary.rentZipCount).toBe(5)
    expect(summary.incomes[0].buy.total).toBe(summary.buyZipCount)
    expect(summary.incomes[0].rent.total).toBe(summary.rentZipCount)
  })
})

describe('finding selection', () => {
  it('picks the income needed when the median home is expensive', () => {
    const rich = summarizeMetro(
      [{ zip: '1', medianHomeValue: 1_500_000, medianRent: 3000 }, { zip: '2', medianHomeValue: 1_700_000, medianRent: 3400 }],
      'CA',
    )
    expect(rich.finding.kind).toBe('income-to-buy')
    expect(rich.finding.incomeToBuyMedian).toBeGreaterThan(150_000)
  })

  it('picks the rent versus buy gap when owning costs much more than renting', () => {
    const gap = summarizeMetro(
      [{ zip: '1', medianHomeValue: 300_000, medianRent: 1000 }, { zip: '2', medianHomeValue: 320_000, medianRent: 1100 }],
      'TX',
    )
    expect(gap.finding.kind).toBe('rent-vs-buy')
    const cost = calculateFullMonthlyPayment(310_000, makeMetroInputs(50_000, 'TX')).total
    expect(gap.finding.monthlyCostOfMedianHome).toBeCloseTo(cost)
  })

  it('picks the cheapest ZIP when it costs under half the median', () => {
    const wide = summarizeMetro(
      [
        { zip: '1', medianHomeValue: 90_000, medianRent: 1500 },
        { zip: '2', medianHomeValue: 280_000, medianRent: 1500 },
        { zip: '3', medianHomeValue: 300_000, medianRent: 1500 },
        { zip: '4', medianHomeValue: 320_000, medianRent: 1500 },
      ],
      'TX',
    )
    expect(wide.finding.kind).toBe('cheapest-zip')
    expect(wide.finding.cheapest?.zip).toBe('1')
  })

  it('handles a metro with no home values', () => {
    const empty = summarizeMetro([{ zip: '1', medianHomeValue: null, medianRent: 1200 }], 'TX')
    expect(empty.medianHomeValue).toBeNull()
    expect(empty.incomes[0].buy.total).toBe(0)
    expect(empty.finding.kind).toBe('income-to-buy')
  })
})

describe('incomeNeeded', () => {
  it('returns null when no searched income qualifies', () => {
    expect(incomeNeeded('TX', () => false)).toBeNull()
  })

  it('finds the threshold to the nearest thousand', () => {
    expect(incomeNeeded('TX', (inputs) => (inputs.annualIncome ?? 0) >= 83_400)).toBe(84_000)
  })
})

describe('median', () => {
  it('averages the middle pair for even counts', () => {
    expect(median([1, 3, 5, 7])).toBe(4)
    expect(median([])).toBeNull()
  })
})

describe('nearestMetros', () => {
  const metros = [
    { slug: 'a', lat: 40, lon: -105 },
    { slug: 'b', lat: 41, lon: -105 },
    { slug: 'c', lat: 33, lon: -112 },
    { slug: 'd', lat: 40, lon: -104 },
  ]

  it('orders other metros by distance and excludes itself', () => {
    expect(nearestMetros(metros, 'a', 2).map((m) => m.slug)).toEqual(['d', 'b'])
    expect(nearestMetros(metros, 'zzz', 2)).toEqual([])
  })
})

describe('copy', () => {
  it('describes the ZIP denominators in one sentence', () => {
    expect(describeCoverage({ zipCount: 87, buyZipCount: 86, rentZipCount: 79 })).toBe('87 ZIPs have housing data: 86 with a home value and 79 with a rent. Buying tables count the 86, renting tables the 79.')
    expect(describeCoverage({ zipCount: 40, buyZipCount: 40, rentZipCount: 40 })).toBe('All 40 ZIPs have both a home value and a rent.')
  })

  const cheapest = { zip: '80001', name: 'Alpha, TX', value: 120_000 }
  const side = (over: Partial<TierSide>): TierSide => ({
    total: 10,
    affordable: 0,
    stretch: 0,
    outOfReach: 10,
    affordablePicks: [],
    stretchPicks: [],
    cheapest,
    ...over,
  })

  it('says plainly when nothing is affordable', () => {
    const text = describeTierSide(side({}), 50_000, 'buy')
    expect(text).toContain('none of the 10 ZIPs')
    expect(text).not.toContain('Alpha')
  })

  it('states the lowest-priced ZIPs once in a dedicated sentence', () => {
    expect(describeLowest(cheapest, { zip: '80009', name: 'Omega, TX', value: 900 })).toBe(
      'The lowest-priced ZIP to buy is Alpha, TX 80001 at $120,000 and the lowest rent is in Omega, TX 80009 at $900 a month.',
    )
    expect(describeLowest(null, null)).toBe('')
  })

  it('says what changed since the previous income instead of repeating the lowest ZIP', () => {
    const lower = side({ affordable: 2, stretch: 1, outOfReach: 7 })
    const higher = side({ affordable: 5, stretch: 2, outOfReach: 3 })
    const text = describeTierSide(higher, 100_000, 'buy', { income: 75_000, side: lower })
    expect(text).toContain('That is 3 ZIPs more affordable than at $75,000.')
    expect(text).not.toContain('lowest')
    expect(describeTierSide(higher, 100_000, 'buy', { income: 75_000, side: higher })).not.toContain('That is')
  })

  it('names the first stretch ZIP when none is comfortable', () => {
    const stretchPick = { zip: '80002', name: 'Beta, TX', value: 260_000 }
    const text = describeTierSide(side({ stretch: 3, outOfReach: 7, stretchPicks: [stretchPick] }), 75_000, 'buy')
    expect(text).toContain('no ZIP is affordable to buy')
    expect(text).toContain('3 of 10 (30%) are a stretch')
    expect(text).toContain('Beta, TX 80002')
  })

  it('varies wording with the data and agrees in number', () => {
    expect(describeTierSide(side({ affordable: 7, stretch: 2, outOfReach: 1 }), 100_000, 'rent')).toContain('broadly affordable')
    expect(describeTierSide(side({ affordable: 1, stretch: 0, outOfReach: 9 }), 100_000, 'buy')).toContain('1 of 10 ZIPs (10%) is affordable')
    expect(describeTierSide(side({ affordable: 10, outOfReach: 0 }), 150_000, 'rent')).toContain('all 10 ZIPs')
  })

  it('formats tiny and near-total shares without rounding to 0 or 100', () => {
    expect(formatShare(1, 400)).toBe('<1%')
    expect(formatShare(399, 400)).toBe('>99%')
    expect(formatShare(0, 400)).toBe('0%')
  })

  it('words the spread, ownership and local cost sections from the insights', () => {
    const insights = computeMetroInsights(zips, 'TX')
    const spread = describeSpread('Test metro', zips.length, insights)
    expect(spread).toContain('times the lower end')
    expect(spread).toContain('Delta, TX 80004 ($900,000)')
    expect(describeOwnership('Test metro', insights, 10)).toMatch(/Owning the median home at 10% down costs about \$[\d,]+ a month/)
    const costs = describeLocalCosts('Test metro', insights, { taxRate: 0.94, insurance: 1737 }, [{ state: 'TX', premium: 4000 }])
    expect(costs).toContain('county effective property tax rate')
    expect(costs).not.toContain('spans')
  })

  it('counts the ZIPs in each value band and where owning beats renting', () => {
    const insights = computeMetroInsights(zips, 'TX')
    expect(insights.bands.reduce((sum, band) => sum + band.count, 0)).toBe(5)
    expect(insights.ownership.zipsWithBoth).toBe(4)
    expect(insights.ownership.zipsWhereOwningCostsNoMore).toBeLessThanOrEqual(insights.ownership.zipsWithBoth)
    expect(insights.values?.p50).toBe(300_000)
  })
})

describe('metro data quality and local costs', () => {
  const quality = { LOW: 1, TINY: 4 }
  const mixed: MetroZip[] = [
    { zip: '1', name: 'Noisy, TX', medianHomeValue: 60_000, medianRent: 400, quality: quality.LOW, propertyTaxRate: 1.5, annualInsurance: 2864 },
    { zip: '2', name: 'Tiny, TX', medianHomeValue: 70_000, medianRent: 450, quality: quality.TINY, propertyTaxRate: 1.5, annualInsurance: 2864 },
    { zip: '3', name: 'Solid, TX', medianHomeValue: 150_000, medianRent: 1000, propertyTaxRate: 1.5, annualInsurance: 2864 },
    { zip: '4', name: 'Dear, TX', medianHomeValue: 500_000, medianRent: 2000, propertyTaxRate: 2.0, annualInsurance: 2864 },
  ]
  const summary = summarizeMetro(mixed, 'TX')

  it('never names a flagged ZIP as cheapest, in the ranking or in any income row', () => {
    expect(summary.cheapestZips.map((z) => z.zip)).toEqual(['3', '4'])
    expect(summary.finding.cheapest?.zip).toBe('3')
    for (const row of summary.incomes) {
      expect(row.buy.cheapest?.zip).toBe('3')
      expect([...row.buy.affordablePicks, ...row.buy.stretchPicks].every((p) => p.zip !== '1' && p.zip !== '2')).toBe(true)
    }
  })

  it('still names an ordinary ZIP with an older population as the cheapest', () => {
    const olderTown: MetroZip[] = [
      { zip: '9', name: 'Quiet Town, TX', medianHomeValue: 90_000, medianRent: 900, quality: QUALITY.OLDER_POPULATION, propertyTaxRate: 1.5, annualInsurance: 2864 },
      ...mixed,
    ]
    expect(summarizeMetro(olderTown, 'TX').finding.cheapest?.zip).toBe('9')
  })

  it('never names an age-restricted community as the cheapest ZIP, as with Crestwood Village in the New York metro', () => {
    const withRetirement: MetroZip[] = [
      { zip: '8', name: 'Crestwood Village, NJ', medianHomeValue: 90_000, medianRent: 900, quality: QUALITY.AGE_RESTRICTED, propertyTaxRate: 1.5, annualInsurance: 2864 },
      ...mixed,
    ]
    const result = summarizeMetro(withRetirement, 'TX')
    expect(result.cheapestZips.map((z) => z.zip)).toEqual(['3', '4'])
    expect(result.finding.cheapest?.zip).toBe('3')
    expect(result.incomes[0].buy.total).toBe(5)
  })

  it('still counts flagged ZIPs in the tier totals', () => {
    expect(summary.incomes[0].buy.total).toBe(4)
  })

  it('tiers each ZIP with its own county rate', () => {
    const inputs = makeMetroInputs(75_000, 'TX')
    const expected = mixed.map((z) => getAffordabilityTier(z.medianHomeValue, inputs, z))
    const row = summary.incomes.find((i) => i.income === 75_000)!
    expect(row.buy.affordable).toBe(expected.filter((t) => t === 'affordable').length)
    expect(row.buy.outOfReach).toBe(expected.filter((t) => t === 'unaffordable').length)
  })

  it('prints the assumptions it used: median county rate, state insurance, down payment and closing costs', () => {
    expect(summary.assumptions).toMatchObject({ propertyTaxRate: 1.5, annualInsurance: 2864, assumedDownPct: 20, closingCostPct: 3, interestRate: 6.5, loanTermYears: 30 })
  })

  it('prices the median home at the metro tax and insurance, not a flat national figure', () => {
    const flat = summarizeMetro(mixed.map(({ propertyTaxRate, annualInsurance, ...rest }) => rest), 'TX')
    expect(summary.finding.monthlyCostOfMedianHome!).toBeGreaterThan(flat.finding.monthlyCostOfMedianHome!)
  })
})

describe('metro copy when only flagged ZIPs are in a tier', () => {
  it('describes the stretch count without naming a ZIP that does not exist', () => {
    const side: TierSide = { total: 3, affordable: 0, stretch: 2, outOfReach: 1, affordablePicks: [], stretchPicks: [], cheapest: { zip: '3', name: 'Solid, TX', value: 1 } }
    expect(describeTierSide(side, 60_000, 'buy')).toContain('2 of 3')
  })
})

describe('metro pages and bounded or implausible figures', () => {
  const TOP = 8
  const set: MetroZip[] = [
    { zip: '1', name: 'Rich, FL', medianHomeValue: 2_000_000, medianRent: 3500, quality: TOP, propertyTaxRate: 1.65, annualInsurance: 2779 },
    { zip: '2', name: 'Plain, FL', medianHomeValue: 300_000, medianRent: 1800, propertyTaxRate: 1.65, annualInsurance: 2779 },
    { zip: '3', name: 'Coop, FL', medianHomeValue: 37_900, medianRent: 1400, quality: 1, propertyTaxRate: 1.65, annualInsurance: 2779 },
    { zip: '4', name: 'Mid, FL', medianHomeValue: 450_000, medianRent: 2200, quality: 32, propertyTaxRate: 2.2, annualInsurance: 2779 },
  ]

  it('never tiers a top-coded ZIP as affordable or stretch, even for a very high income', () => {
    const summary = summarizeMetro(set, 'FL')
    for (const row of summary.incomes) {
      const named = [...row.buy.affordablePicks, ...row.buy.stretchPicks].map((p) => p.zip)
      expect(named).not.toContain('1')
    }
    expect(getAffordabilityTier(2_000_000, makeMetroInputs(2_000_000, 'FL'), { quality: TOP })).toBe('unaffordable')
    expect(getAffordabilityTier(2_000_000, makeMetroInputs(2_000_000, 'FL'), {})).not.toBe('unaffordable')
  })

  it('leaves the implausible $37,900 ZIP out of the cheapest and affordable picks but still counts it', () => {
    const summary = summarizeMetro(set, 'FL')
    expect(summary.cheapestZips.map((z) => z.zip)).not.toContain('3')
    expect(summary.incomes[0].buy.total).toBe(4)
    expect(summary.incomes.flatMap((row) => row.buy.affordablePicks).map((p) => p.zip)).not.toContain('3')
  })

  it('marks a top-coded ZIP with a plus in the priciest list', () => {
    const insights = computeMetroInsights(set, 'FL')
    expect(insights.priciest[0]).toMatchObject({ zip: '1', topCoded: true })
    expect(describeSpread('Test metro', set.length, insights)).toContain('Rich, FL 1 ($2,000,000+)')
  })

  it('says insurance is a dated statewide average and warns where premiums vary widely', () => {
    const insights = computeMetroInsights(set, 'FL')
    const text = describeLocalCosts('Test metro', insights, { taxRate: 0.94, insurance: 1737 }, [], { insuranceYear: 2023, states: ['FL'] })
    expect(text).toContain('2023 NAIC state average')
    expect(text).toContain('FL vary far more from home to home')
    expect(text).toContain('FL reassess a home when it sells')
  })

  it('shows a floor for the tax rate where the county median is top-coded', () => {
    const lower = set.map((z) => ({ ...z, quality: (z.quality ?? 0) | 32 }))
    const insights = computeMetroInsights(lower, 'FL')
    expect(insights.tax.medianIsLowerBound).toBe(true)
    expect(describeLocalCosts('Test metro', insights, null, [])).toContain('at least 1.65%')
  })

  it('says estimated where a published county rate replaced the floor, and never writes "at at least"', () => {
    const estimated = set.map((z) => ({ ...z, quality: (z.quality ?? 0) | 64 }))
    const insights = computeMetroInsights(estimated, 'FL')
    expect(insights.tax.estimatedZips).toBe(set.length)
    expect(insights.tax.medianIsLowerBound).toBe(false)
    const text = describeLocalCosts('Test metro', insights, null, [])
    expect(text).toContain('about 1.65%')
    expect(text).toContain('estimated from published county tax data')
    expect(propertyTaxLabel(1.89, true)).toBe('Property tax, at least 1.89%')
    expect(propertyTaxLabel(1.1, false)).toBe('Property tax at 1.10%')
    expect(propertyTaxLabel(2.23, false, true)).toBe('Property tax at about 2.23%')
    expect(propertyTaxLabel(1.89, true)).not.toContain('at at')
  })

  it('notes that rents include utilities and prices a married couple separately', () => {
    const insights = computeMetroInsights(set, 'FL')
    expect(describeOwnership('Test metro', insights, 20)).toContain('include utilities')
    const finding = summarizeMetro(set, 'FL').finding
    expect(finding.incomeToBuyMedianMarried).not.toBeNull()
    expect(finding.incomeToBuyMedianMarried!).toBeLessThanOrEqual(finding.incomeToBuyMedian!)
  })
})

describe('describeMarried', () => {
  const summary = summarizeMetro(zips, 'TX')

  it('states joint and single counts from the same income row', () => {
    const single = summary.incomes[1]
    const married = summary.incomesMarried[1]
    const text = describeMarried(single, married)
    expect(text).toContain(`${married.buy.affordable} of ${married.buy.total} ZIPs are affordable to buy (${single.buy.affordable} for a single filer)`)
    expect(text).toContain(`${married.rent.affordable} of ${married.rent.total} ZIPs are affordable to rent (${single.rent.affordable} for a single filer)`)
    expect(text).not.toContain('comfortably')
    expect(text).toContain('$75,000 household income')
  })

  it('says nothing for a metro with no data', () => {
    const empty = summarizeMetro([], 'TX')
    expect(describeMarried(empty.incomes[0], empty.incomesMarried[0])).toBe('')
  })
})
