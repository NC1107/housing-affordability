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
    note: 'Save Our Homes caps a homestead assessment increase at 3% or CPI, and the assessment resets to just (market) value after a sale. The statewide 2024 average of school and non-school levies is about 16.4 mills, and the homestead exemption removes up to $50,000 (the second $25,000 does not apply to school taxes, so this slightly understates the tax).',
    source: 'Florida Department of Revenue, Statewide Property Tax Overview (2024) (https://floridarevenue.com/property/Documents/2024_County_Profiles.pdf)',
  },
  DC: {
    mills: 8.5,
    exemption: 95_100,
    note: 'Residential property is taxed at $0.85 per $100 of assessed value (Class 1A). A buyer who files for the homestead deduction, which is $95,100 for tax year 2027, pays that rate on the value above it, about 0.73% of a $698,000 home. The survey rate is lower because long-time owners are taxed on capped assessments below market value.',
    source: 'DC Office of Tax and Revenue, Real Property Tax Rates (https://otr.cfo.dc.gov/page/real-property-tax-rates) and Notice of Oct. 1, 2026 Tax Changes (https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes)',
  },
  MI: {
    mills: 35.18,
    assessmentRatio: 0.5,
    note: 'Proposal A caps taxable value growth at 5% or CPI, and taxable value uncaps to state equalized value (about 50% of market value) after a transfer of ownership. The statewide average homestead rate for 2024 is 35.18 mills, which is about 1.76% of market value.',
    source: 'Michigan Department of Treasury, 2024 Ad Valorem Property Tax Levy Report, statewide average homestead rate (https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Tax-Levy-Reports/2024-Ad-Valorem-Tax-Levy-Report.pdf)',
  },
}

const MARYLAND_STATE_RATE_PER_100 = 0.112
const MARYLAND_SOURCE = 'Maryland Department of Legislative Services, Local Real Property Tax Rates in Maryland, fiscal 2026 (https://dls.maryland.gov/pubs/prod/NoPblTabPDF/2026CountyLocalTaxRates.pdf), plus the fiscal 2026 State rate of $0.112 per $100 set by the Board of Public Works (https://bpw.maryland.gov/Documents/2025/2026%20State%20Tax%20Rate.pdf)'

/** County total real property rate (county plus county special rate) in dollars per $100 of assessed value, fiscal 2026. */
const MARYLAND_COUNTY_RATES: Readonly<Record<string, number>> = {
  '24001': 0.975, '24003': 0.977, '24005': 1.1, '24009': 0.967, '24011': 0.98, '24013': 1.018,
  '24015': 0.9824, '24017': 1.205, '24019': 1.03, '24021': 1.11, '24023': 1.02, '24025': 0.9779,
  '24027': 1.25, '24029': 1.022, '24031': 1.0392, '24033': 1.374, '24035': 0.83, '24037': 0.8478,
  '24039': 1.0, '24041': 0.8032, '24043': 0.928, '24045': 0.8099, '24047': 0.815, '24510': 2.248,
}

const MARYLAND_NOTE = 'Maryland assesses at full cash value, phases increases in over three years and caps the owner-occupant\'s taxable assessment growth with the Homestead Tax Credit, which ends at a sale. A new buyer pays the county rate plus the State rate of $0.112 per $100 on market value; municipal rates are extra and not included.'

/** Counties whose total millage is published and clearly above what the survey shows a new buyer pays. */
export const NEW_BUYER_COUNTY_RULES: Readonly<Record<string, NewBuyerRule>> = {
  '12086': {
    mills: 19.28,
    exemption: 50_000,
    note: 'Miami-Dade total millage for 2024 runs from 16.95 mills in unincorporated areas to 20.03 mills in the City of Miami, with a median of 19.28 mills across the 38 millage codes in the chart.',
    source: 'Miami-Dade County Property Appraiser, 2024 adopted millage rates (https://miamidadepa.gov/resources-pa/library/reports/millage/2024-adopted-millage-chart.pdf)',
  },
  ...Object.fromEntries(
    ['48201', '48157', '48339', '48113', '48439', '48085', '48121', '48453', '48491', '48029'].map((fips) => [fips, {
      floorPct: 1.8,
      note: 'Texas caps a homestead appraisal increase at 10% a year and appraises at market value after a sale. Combined city, county, school and district rates in the large metro counties run about 2.0% to 2.5% before the school homestead exemption ($140,000 since 2025), which puts a new buyer near 1.8% of price in the suburbs and about 1.5% to 1.8% inside the core cities, so core-city figures run up to 0.3 points high.',
      source: 'Texas Comptroller of Public Accounts, property tax exemptions (https://comptroller.texas.gov/taxes/property-tax/exemptions/); Texas Property Tax Code Section 23.23',
    } satisfies NewBuyerRule]),
  ),
  ...Object.fromEntries(
    Object.entries(MARYLAND_COUNTY_RATES).map(([fips, county]) => [fips, {
      floorPct: Math.round((county + MARYLAND_STATE_RATE_PER_100) * 1000) / 1000,
      note: MARYLAND_NOTE,
      source: MARYLAND_SOURCE,
    } satisfies NewBuyerRule]),
  ),
}

const MICHIGAN_CITY_SOURCE = 'Michigan Department of Treasury, 2024 Total Property Tax Rates in Michigan, principal residence column (https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/4029/Total-Rates-Reports/2024-Total-Rates.pdf)'

function michiganCity(mills: number, city: string, county: string): NewBuyerRule & { county: string } {
  return {
    county,
    mills,
    assessmentRatio: 0.5,
    note: `${city} levies its own city, school and debt millage on top of the county's, which makes the homestead rate ${mills} mills in 2024, about ${(mills / 20).toFixed(1)}% of market value after taxable value uncaps at a sale.`,
    source: MICHIGAN_CITY_SOURCE,
  }
}

/** Census place GEOIDs where the city is its own taxing unit and its millage is far above the county's. */
export const NEW_BUYER_PLACE_RULES: Readonly<Record<string, NewBuyerRule & { place: string; county: string }>> = {
  '2622000': { place: 'Detroit, MI', ...michiganCity(67.2737, 'Detroit', '26163') },
  '2629000': { place: 'Flint, MI', ...michiganCity(52.7865, 'Flint', '26049') },
  '2638180': { place: 'Highland Park, MI', ...michiganCity(67.966, 'Highland Park', '26163') },
  '2624740': { place: 'Ecorse, MI', ...michiganCity(74.6563, 'Ecorse', '26163') },
  '2668760': { place: 'River Rouge, MI', ...michiganCity(74.0418, 'River Rouge', '26163') },
  '2636700': { place: 'Harper Woods, MI', ...michiganCity(72.0802, 'Harper Woods', '26163') },
  '1245000': {
    place: 'Miami, FL',
    county: '12086',
    mills: 20.0332,
    exemption: 50_000,
    note: 'The City of Miami levies 20.03 mills in 2024, the highest total among the larger Miami-Dade cities.',
    source: 'Miami-Dade County Property Appraiser, 2024 adopted millage rates (https://miamidadepa.gov/resources-pa/library/reports/millage/2024-adopted-millage-chart.pdf)',
  },
}

/** States whose caps do not reset on sale, or whose reassessment gap was left unadjusted, for the methodology page. */
export const NEW_BUYER_NO_ADJUSTMENT: ReadonlyArray<{ state: string; reason: string }> = [
  { state: 'AZ', reason: 'The limited property value grows at most 5% a year and stays with the property when it sells, so a new buyer pays what the previous owner did.' },
  { state: 'OR', reason: 'Measure 50 maximum assessed value grows 3% a year and does not reset on a sale.' },
  { state: 'NY', reason: 'Outside New York City and Nassau County assessments follow market value. New York City class 1 caps continue after a sale, and Nassau County taxes its class 1 homes at a rate the State publishes only as an all-class average, so Nassau keeps the survey floor.' },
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
 * Estimates for counties whose median tax is top-coded. They replace the survey's floor when they are
 * higher, and the ZIP then reads "about X%" rather than "at least X%".
 */
export interface TopCodedEstimate {
  /** Effective rate in percent, as published for `year`. */
  ratePct?: number
  /** Year the rate was published for; the rate is brought forward to the present with RateTrend. */
  year?: number
  /** Average residential tax bill in dollars; the rate is the bill over the county's median home value. */
  averageBill?: number
  source: string
}

/** What it takes to bring an old rate forward: levies grow at most at the tax cap while values grow with the market. */
export interface RateTrend {
  latestYear: number
  /** Growth of the county's home values from the given year to latestYear, or undefined when the index is missing. */
  valueGrowthSince: (year: number) => number | undefined
}

/** New York caps annual levy growth at 2% (or inflation if lower); 2% is the upper bound, which keeps the estimate on the high side. */
export const NY_LEVY_GROWTH_PER_YEAR = 0.02

const NJ_SOURCE = 'New Jersey Division of Taxation, MOD IV Average Residential Tax Report, tax year 2024, county averages (https://www.nj.gov/treasury/taxation/pdf/lpt/AvgResTax/AvgTax2024.pdf)'
const NY_SOURCE = 'New York State Department of Taxation and Finance, overall full-value tax rates by county (all taxing purposes), 2021, the latest published (https://www.tax.ny.gov/research/property/reports/fvtaxrates/overall_county_13.htm), brought to the present with the 2% levy cap (https://www.osc.ny.gov/local-government/property-tax-cap) and the FHFA county price index'

export const TOP_CODED_TAX_ESTIMATES: Readonly<Record<string, TopCodedEstimate>> = {
  '34003': { averageBill: 13_600, source: NJ_SOURCE },
  '34013': { averageBill: 13_615, source: NJ_SOURCE },
  '34019': { averageBill: 11_198, source: NJ_SOURCE },
  '34025': { averageBill: 10_930, source: NJ_SOURCE },
  '34027': { averageBill: 11_757, source: NJ_SOURCE },
  '34031': { averageBill: 11_212, source: NJ_SOURCE },
  '34035': { averageBill: 11_355, source: NJ_SOURCE },
  '34039': { averageBill: 12_047, source: NJ_SOURCE },
  '36119': { ratePct: 2.72, year: 2021, source: NY_SOURCE },
  '36103': { ratePct: 1.89, year: 2021, source: NY_SOURCE },
  '36087': { ratePct: 3.06, year: 2021, source: NY_SOURCE },
  '36079': { ratePct: 3.03, year: 2021, source: NY_SOURCE },
}

export function topCodedEstimate(fips: string, countyMedianValue: number | null | undefined, trend?: RateTrend): number | undefined {
  const estimate = TOP_CODED_TAX_ESTIMATES[fips]
  if (!estimate) return undefined
  if (estimate.ratePct !== undefined) {
    if (estimate.year === undefined) return estimate.ratePct
    const growth = trend?.valueGrowthSince(estimate.year)
    if (!trend || !growth) return undefined
    const levy = (1 + NY_LEVY_GROWTH_PER_YEAR) ** (trend.latestYear - estimate.year)
    return roundRate(estimate.ratePct * levy / growth)
  }
  if (!estimate.averageBill || !countyMedianValue) return undefined
  return roundRate((estimate.averageBill / countyMedianValue) * 100)
}
