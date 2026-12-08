/**
 * ACS B25103 / B25077 describes what every current owner pays. Where assessments are capped
 * below market value for long-time owners and reset when a home sells, a new buyer pays more.
 * Each rule below states the cited mechanism; the methodology page lists them for readers.
 */

export interface NewBuyerRule {
  /** Rate a new buyer pays as a percent of the purchase price; applied as a floor under the ACS rate. */
  floorPct?: number
  /** Total millage and homestead exemption in dollars; the rate is mills x (value - exemption) / value. */
  mills?: number
  exemption?: number
  /** Taxable value as a share of market value, for states that assess at a fraction. */
  assessmentRatio?: number
  note: string
  source: string
}

export const NEW_BUYER_STATE_RULES: Readonly<Record<string, NewBuyerRule>> = {
  CA: {
    floorPct: 1.1,
    note: 'Proposition 13 limits assessed value growth to 2% a year and reassesses to the purchase price on a sale; the 1% base rate plus local voter-approved bonds and assessments is about 1.1%.',
    source: 'California Constitution Article XIII A; California State Board of Equalization, Property Tax Rules',
  },
  FL: {
    mills: 16.4,
    exemption: 50_000,
    note: 'Save Our Homes caps a homestead assessment increase at 3% or CPI, and the assessment resets to just (market) value after a sale. Statewide 2024 ad valorem taxes of $55.2 billion are about 16.4 mills on taxable value, and the homestead exemption removes up to $50,000.',
    source: 'Florida Department of Revenue, Statewide Property Tax Overview (2024)',
  },
  MI: {
    mills: 32,
    assessmentRatio: 0.5,
    note: 'Proposal A caps taxable value growth at 5% or CPI, and taxable value uncaps to state equalized value (about 50% of market value) after a transfer of ownership. A principal residence pays about 32 mills on average, which is about 1.6% of market value.',
    source: 'Michigan Department of Treasury, Transfer of Ownership Guidelines and Millage Rates reports',
  },
}

/** Counties whose total millage is published and clearly above the state default. */
export const NEW_BUYER_COUNTY_RULES: Readonly<Record<string, NewBuyerRule>> = {
  '12086': {
    mills: 18.5,
    exemption: 50_000,
    note: 'Miami-Dade total millage runs from 17.05 mills in unincorporated areas to 20.03 mills in the City of Miami in 2024; 18.5 is a typical figure.',
    source: 'Miami-Dade County Property Appraiser, 2024 adopted millage chart; Miami-Dade FY 2024-25 budget',
  },
  ...Object.fromEntries(
    ['48201', '48157', '48339', '48113', '48439', '48085', '48121', '48453', '48491', '48029'].map((fips) => [fips, {
      floorPct: 1.8,
      note: 'Texas caps a homestead appraisal increase at 10% a year and appraises at market value after a sale. Combined city, county, school and district rates in the large metro counties run about 2.0% to 2.5% before the school homestead exemption, which puts a new buyer near 1.8% of price.',
      source: 'Harris Central Appraisal District and Texas Comptroller property tax resources; Texas Property Tax Code Section 23.23',
    } satisfies NewBuyerRule]),
  ),
}

/** States whose caps do not reset on sale, or whose reassessment gap was left unadjusted, for the methodology page. */
export const NEW_BUYER_NO_ADJUSTMENT: ReadonlyArray<{ state: string; reason: string }> = [
  { state: 'AZ', reason: 'The limited property value grows at most 5% a year and stays with the property when it sells, so a new buyer pays what the previous owner did.' },
  { state: 'OR', reason: 'Measure 50 maximum assessed value grows 3% a year and does not reset on a sale.' },
  { state: 'NY', reason: 'Outside New York City assessments follow market value, and New York City class 1 caps continue after a sale.' },
  { state: 'IA', reason: 'The residential rollback limits assessed growth for all owners and does not reset on a sale.' },
  { state: 'GA', reason: 'Homestead freezes depend on the county and the owner; the gap for new buyers is not modeled.' },
  { state: 'OK', reason: 'The 3% assessed value cap resets on a sale; rates are low enough that the gap is not modeled.' },
  { state: 'NM', reason: 'The 3% residential cap resets on a sale; the gap is not modeled.' },
  { state: 'SC', reason: 'Owner-occupied homes are reassessed at sale at a 4% ratio and are exempt from school operating taxes; the ACS figure already reflects that ratio.' },
]

export function newBuyerRate(rule: NewBuyerRule, countyMedianValue: number | null | undefined): number | undefined {
  if (rule.floorPct !== undefined) return rule.floorPct
  if (rule.mills === undefined) return undefined
  const ratio = rule.assessmentRatio ?? 1
  if (!rule.exemption) return roundRate(rule.mills / 10 * ratio)
  if (!countyMedianValue || countyMedianValue <= rule.exemption) return undefined
  return roundRate(rule.mills / 10 * ratio * (1 - rule.exemption / countyMedianValue))
}

function roundRate(rate: number): number {
  return Math.round(rate * 100) / 100
}

/**
 * Estimates for counties whose median tax is top-coded, as a floor under the lower-bound rate.
 * The rate stays flagged as a lower bound because these are estimates, not measurements.
 */
export interface TopCodedEstimate {
  /** Effective rate in percent. */
  ratePct?: number
  /** Average residential tax bill in dollars; the rate is the bill over the county's median home value. */
  averageBill?: number
  source: string
}

const NJ_SOURCE = 'New Jersey Division of Taxation, MOD IV Average Residential Tax Report, 2024 county averages'
const NY_SOURCE = 'New York State Department of Taxation and Finance, overall full-value tax rates by county, 2021 (all property classes)'

export const TOP_CODED_TAX_ESTIMATES: Readonly<Record<string, TopCodedEstimate>> = {
  '34003': { averageBill: 13_600, source: NJ_SOURCE },
  '34013': { averageBill: 13_615, source: NJ_SOURCE },
  '34019': { averageBill: 11_198, source: NJ_SOURCE },
  '34025': { averageBill: 10_930, source: NJ_SOURCE },
  '34027': { averageBill: 11_757, source: NJ_SOURCE },
  '34031': { averageBill: 11_212, source: NJ_SOURCE },
  '34035': { averageBill: 11_355, source: NJ_SOURCE },
  '34039': { averageBill: 12_047, source: NJ_SOURCE },
  '36119': { ratePct: 2.72, source: NY_SOURCE },
  '36103': { ratePct: 1.89, source: NY_SOURCE },
  '36087': { ratePct: 3.06, source: NY_SOURCE },
  '36079': { ratePct: 3.03, source: NY_SOURCE },
}

export function topCodedEstimate(fips: string, countyMedianValue: number | null | undefined): number | undefined {
  const estimate = TOP_CODED_TAX_ESTIMATES[fips]
  if (!estimate) return undefined
  if (estimate.ratePct !== undefined) return estimate.ratePct
  if (!estimate.averageBill || !countyMedianValue) return undefined
  return roundRate((estimate.averageBill / countyMedianValue) * 100)
}
