import type { Bracket, PerFilingGroup, StateCode, StateTaxRule } from './types'

type BracketRow = readonly [from: number, ratePct: number]

const rows = (...entries: BracketRow[]): readonly Bracket[] =>
  entries.map(([from, ratePct]) => ({ from, ratePct }))

const both = <T>(value: T): PerFilingGroup<T> => ({ single: value, married: value })
const pair = <T>(single: T, married: T): PerFilingGroup<T> => ({ single, married })

const NO_BRACKETS = both(rows())
const NO_AMOUNT = both(0)

const noIncomeTax = (name: string, source: string): StateTaxRule => ({
  name,
  taxYear: 2026,
  source,
  brackets: NO_BRACKETS,
  standardDeduction: NO_AMOUNT,
  personalExemption: NO_AMOUNT,
})

/**
 * Brackets, standard deductions and personal exemptions for a single taxpayer or a joint couple
 * with no dependents. Head of household uses the single column unless the rule says otherwise.
 * Amounts are cross-checked against the Tax Foundation 2026 table,
 * https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/
 * and each entry links the state revenue agency as its source.
 */
export const STATE_TAX_RULES: Record<StateCode, StateTaxRule> = {
  AL: {
    name: 'Alabama',
    taxYear: 2026,
    source: 'https://www.revenue.alabama.gov/',
    brackets: pair(rows([0, 2], [500, 4], [3000, 5]), rows([0, 2], [1000, 4], [6000, 5])),
    standardDeduction: pair(3000, 8500),
    personalExemption: pair(1500, 3000),
  },
  AK: noIncomeTax('Alaska', 'https://tax.alaska.gov/'),
  AZ: {
    name: 'Arizona',
    taxYear: 2026,
    source: 'https://azdor.gov/',
    brackets: both(rows([0, 2.5])),
    standardDeduction: pair(8350, 16700),
    personalExemption: NO_AMOUNT,
  },
  AR: {
    name: 'Arkansas',
    taxYear: 2026,
    source: 'https://www.dfa.arkansas.gov/income-tax/',
    brackets: both(rows([0, 2], [4600, 3.9])),
    standardDeduction: pair(2470, 4940),
    personalExemption: NO_AMOUNT,
  },
  CA: {
    name: 'California',
    taxYear: 2025,
    source: 'https://www.ftb.ca.gov/forms/2025/2025-540-tax-rate-schedules.pdf',
    brackets: pair(
      rows(
        [0, 1],
        [11079, 2],
        [26264, 4],
        [41452, 6],
        [57542, 8],
        [72724, 9.3],
        [371479, 10.3],
        [445771, 11.3],
        [742953, 12.3],
        [1000000, 13.3]
      ),
      rows(
        [0, 1],
        [22158, 2],
        [52528, 4],
        [82904, 6],
        [115084, 8],
        [145448, 9.3],
        [742958, 10.3],
        [891542, 11.3],
        [1000000, 12.3],
        [1485906, 13.3]
      )
    ),
    standardDeduction: pair(5706, 11412),
    personalExemption: NO_AMOUNT,
  },
  CO: {
    name: 'Colorado',
    taxYear: 2026,
    source: 'https://tax.colorado.gov/individual-income-tax',
    brackets: both(rows([0, 4.4])),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  CT: {
    name: 'Connecticut',
    taxYear: 2026,
    source: 'https://portal.ct.gov/drs',
    brackets: pair(
      rows([0, 2], [10000, 4.5], [50000, 5.5], [100000, 6], [200000, 6.5], [250000, 6.9], [500000, 6.99]),
      rows([0, 2], [20000, 4.5], [100000, 5.5], [200000, 6], [400000, 6.5], [500000, 6.9], [1000000, 6.99])
    ),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(15000, 24000),
    exemptionPhaseOut: { kind: 'linear', start: pair(30000, 48000), rate: 1 },
  },
  DE: {
    name: 'Delaware',
    taxYear: 2026,
    source: 'https://revenue.delaware.gov/',
    brackets: both(
      rows([0, 0], [2000, 2.2], [5000, 3.9], [10000, 4.8], [20000, 5.2], [25000, 5.55], [60000, 6.6])
    ),
    standardDeduction: pair(3250, 6500),
    personalExemption: NO_AMOUNT,
  },
  DC: {
    name: 'District of Columbia',
    taxYear: 2026,
    source: 'https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes',
    brackets: both(
      rows([0, 4], [10000, 6], [40000, 6.5], [60000, 8.5], [250000, 9.25], [500000, 9.75], [1000000, 10.75])
    ),
    // DC sets its own deduction for 2026 through 2029 instead of following the federal amount
    standardDeduction: pair(15000, 30000),
    headOfHouseholdDeduction: 22500,
    personalExemption: NO_AMOUNT,
  },
  FL: noIncomeTax('Florida', 'https://floridarevenue.com/'),
  GA: {
    name: 'Georgia',
    taxYear: 2026,
    source: 'https://dor.georgia.gov/',
    brackets: both(rows([0, 5.19])),
    standardDeduction: pair(12000, 24000),
    personalExemption: NO_AMOUNT,
  },
  HI: {
    name: 'Hawaii',
    taxYear: 2026,
    source: 'https://tax.hawaii.gov/',
    brackets: pair(
      rows(
        [0, 1.4],
        [9600, 3.2],
        [14400, 5.5],
        [19200, 6.4],
        [24000, 6.8],
        [36000, 7.2],
        [48000, 7.6],
        [125000, 7.9],
        [175000, 8.25],
        [225000, 9],
        [275000, 10],
        [325000, 11]
      ),
      rows(
        [0, 1.4],
        [19200, 3.2],
        [28800, 5.5],
        [38400, 6.4],
        [48000, 6.8],
        [72000, 7.2],
        [96000, 7.6],
        [250000, 7.9],
        [350000, 8.25],
        [450000, 9],
        [550000, 10],
        [650000, 11]
      )
    ),
    standardDeduction: pair(4400, 8800),
    personalExemption: pair(1144, 2288),
  },
  ID: {
    name: 'Idaho',
    taxYear: 2026,
    source: 'https://tax.idaho.gov/',
    brackets: pair(rows([0, 0], [4811, 5.3]), rows([0, 0], [9622, 5.3])),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  IL: {
    name: 'Illinois',
    taxYear: 2026,
    source: 'https://tax.illinois.gov/',
    brackets: both(rows([0, 4.95])),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(2925, 5850),
  },
  IN: {
    name: 'Indiana',
    taxYear: 2026,
    source: 'https://www.in.gov/dor/',
    brackets: both(rows([0, 2.95])),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(1000, 2000),
  },
  IA: {
    name: 'Iowa',
    taxYear: 2026,
    source: 'https://revenue.iowa.gov/',
    brackets: both(rows([0, 3.8])),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  KS: {
    name: 'Kansas',
    taxYear: 2026,
    source: 'https://www.ksrevenue.gov/',
    brackets: pair(rows([0, 5.2], [23000, 5.58]), rows([0, 5.2], [46000, 5.58])),
    standardDeduction: pair(3605, 8240),
    personalExemption: pair(9160, 18320),
  },
  KY: {
    name: 'Kentucky',
    taxYear: 2026,
    source: 'https://revenue.ky.gov/',
    brackets: both(rows([0, 3.5])),
    standardDeduction: both(3360),
    personalExemption: NO_AMOUNT,
  },
  LA: {
    name: 'Louisiana',
    taxYear: 2026,
    source: 'https://revenue.louisiana.gov/',
    brackets: both(rows([0, 3])),
    standardDeduction: pair(12875, 25750),
    personalExemption: NO_AMOUNT,
  },
  ME: {
    name: 'Maine',
    taxYear: 2026,
    source: 'https://www.maine.gov/revenue/',
    brackets: pair(rows([0, 5.8], [27399, 6.75], [64849, 7.15]), rows([0, 5.8], [54849, 6.75], [129749, 7.15])),
    standardDeduction: pair(8350, 16700),
    personalExemption: pair(5300, 10600),
  },
  MD: {
    name: 'Maryland',
    taxYear: 2026,
    source: 'https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/forms/worksheets/2025-PV-Worksheet.pdf',
    brackets: pair(
      rows([0, 2], [1000, 3], [2000, 4], [3000, 4.75], [100000, 5], [125000, 5.25], [150000, 5.5], [250000, 5.75], [500000, 6.25], [1000000, 6.5]),
      rows([0, 2], [1000, 3], [2000, 4], [3000, 4.75], [150000, 5], [175000, 5.25], [225000, 5.5], [300000, 5.75], [600000, 6.25], [1200000, 6.5])
    ),
    standardDeduction: pair(3350, 6700),
    headOfHouseholdDeduction: 6700,
    headOfHouseholdUsesJointSchedule: true,
    personalExemption: pair(3200, 6400),
    exemptionPhaseOut: {
      kind: 'steps',
      tiers: pair(
        [{ upTo: 100000, share: 1 }, { upTo: 125000, share: 0.5 }, { upTo: 150000, share: 0.25 }],
        [{ upTo: 150000, share: 1 }, { upTo: 175000, share: 0.5 }, { upTo: 200000, share: 0.25 }]
      ),
    },
  },
  MA: {
    name: 'Massachusetts',
    taxYear: 2025,
    source: 'https://www.mass.gov/orgs/massachusetts-department-of-revenue',
    brackets: both(rows([0, 5], [1083150, 9])),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(4400, 8800),
  },
  MI: {
    name: 'Michigan',
    taxYear: 2026,
    source: 'https://www.michigan.gov/taxes',
    brackets: both(rows([0, 4.25])),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(5900, 11800),
  },
  MN: {
    name: 'Minnesota',
    taxYear: 2026,
    source: 'https://www.revenue.state.mn.us/',
    brackets: pair(
      rows([0, 5.35], [33310, 6.8], [109430, 7.85], [203150, 9.85]),
      rows([0, 5.35], [48700, 6.8], [193480, 7.85], [337930, 9.85])
    ),
    standardDeduction: pair(15300, 30600),
    personalExemption: NO_AMOUNT,
  },
  MS: {
    name: 'Mississippi',
    taxYear: 2026,
    source: 'https://www.dor.ms.gov/',
    brackets: both(rows([0, 0], [10000, 4])),
    standardDeduction: pair(2300, 4600),
    personalExemption: pair(6000, 12000),
  },
  MO: {
    name: 'Missouri',
    taxYear: 2026,
    source: 'https://dor.mo.gov/',
    brackets: both(
      rows([0, 0], [1348, 2], [2696, 2.5], [4044, 3], [5392, 3.5], [6740, 4], [8088, 4.5], [9436, 4.7])
    ),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  MT: {
    name: 'Montana',
    taxYear: 2026,
    source: 'https://mtrevenue.gov/',
    brackets: pair(rows([0, 4.7], [47500, 5.65]), rows([0, 4.7], [95000, 5.65])),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  NE: {
    name: 'Nebraska',
    taxYear: 2026,
    source: 'https://revenue.nebraska.gov/',
    brackets: pair(rows([0, 2.46], [4130, 3.51], [24760, 4.55]), rows([0, 2.46], [8250, 3.51], [49530, 4.55])),
    standardDeduction: pair(8850, 17700),
    personalExemption: NO_AMOUNT,
  },
  NV: noIncomeTax('Nevada', 'https://tax.nv.gov/'),
  NH: noIncomeTax('New Hampshire', 'https://www.revenue.nh.gov/'),
  NJ: {
    name: 'New Jersey',
    taxYear: 2026,
    source: 'https://www.nj.gov/treasury/taxation/',
    brackets: pair(
      rows([0, 1.4], [20000, 1.75], [35000, 3.5], [40000, 5.53], [75000, 6.37], [500000, 8.97], [1000000, 10.75]),
      rows([0, 1.4], [20000, 1.75], [50000, 2.45], [70000, 3.5], [80000, 5.53], [150000, 6.37], [500000, 8.97], [1000000, 10.75])
    ),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(1000, 2000),
  },
  NM: {
    name: 'New Mexico',
    taxYear: 2026,
    source: 'https://www.tax.newmexico.gov/',
    brackets: pair(
      rows([0, 1.5], [5500, 3.2], [16500, 4.3], [33500, 4.7], [66500, 4.9], [210000, 5.9]),
      rows([0, 1.5], [8000, 3.2], [25000, 4.3], [50000, 4.7], [100000, 4.9], [315000, 5.9])
    ),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  NY: {
    name: 'New York',
    taxYear: 2026,
    source: 'https://www.tax.ny.gov/',
    brackets: pair(
      rows([0, 3.9], [8500, 4.4], [11700, 5.15], [13900, 5.4], [80650, 5.9], [215400, 6.85], [1077550, 9.65], [5000000, 10.3], [25000000, 10.9]),
      rows([0, 3.9], [17150, 4.4], [23600, 5.15], [27900, 5.4], [161550, 5.9], [323200, 6.85], [2155350, 9.65], [5000000, 10.3], [25000000, 10.9])
    ),
    standardDeduction: pair(8000, 16050),
    personalExemption: NO_AMOUNT,
  },
  NC: {
    name: 'North Carolina',
    taxYear: 2026,
    source: 'https://www.ncdor.gov/',
    brackets: both(rows([0, 3.99])),
    standardDeduction: pair(12750, 25500),
    personalExemption: NO_AMOUNT,
  },
  ND: {
    name: 'North Dakota',
    taxYear: 2026,
    source: 'https://www.tax.nd.gov/',
    brackets: pair(rows([0, 0], [48475, 1.95], [244825, 2.5]), rows([0, 0], [80975, 1.95], [298075, 2.5])),
    standardDeduction: pair(16100, 32200),
    personalExemption: NO_AMOUNT,
  },
  OH: {
    name: 'Ohio',
    taxYear: 2026,
    source: 'https://tax.ohio.gov/',
    brackets: both(rows([0, 0], [26050, 2.75])),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(2400, 4800),
  },
  OK: {
    name: 'Oklahoma',
    taxYear: 2026,
    source: 'https://oklahoma.gov/tax.html',
    brackets: pair(
      rows([0, 0], [3750, 2.5], [4900, 3.5], [7200, 4.5]),
      rows([0, 0], [7500, 2.5], [9800, 3.5], [14400, 4.5])
    ),
    standardDeduction: pair(6350, 12700),
    personalExemption: pair(1000, 2000),
  },
  OR: {
    name: 'Oregon',
    taxYear: 2026,
    source: 'https://www.oregon.gov/dor/',
    brackets: pair(rows([0, 4.75], [4550, 6.75], [11400, 8.75], [125000, 9.9]), rows([0, 4.75], [9100, 6.75], [22800, 8.75], [250000, 9.9])),
    standardDeduction: pair(2910, 5820),
    personalExemption: NO_AMOUNT,
  },
  PA: {
    name: 'Pennsylvania',
    taxYear: 2026,
    source: 'https://www.pa.gov/agencies/revenue',
    brackets: both(rows([0, 3.07])),
    standardDeduction: NO_AMOUNT,
    personalExemption: NO_AMOUNT,
  },
  RI: {
    name: 'Rhode Island',
    taxYear: 2026,
    source: 'https://tax.ri.gov/',
    brackets: both(rows([0, 3.75], [82050, 4.75], [186450, 5.99])),
    standardDeduction: pair(11200, 22400),
    personalExemption: pair(5250, 10500),
  },
  SC: {
    name: 'South Carolina',
    taxYear: 2026,
    source: 'https://dor.sc.gov/',
    brackets: both(rows([0, 0], [3640, 3], [18230, 6])),
    standardDeduction: pair(8350, 16700),
    personalExemption: NO_AMOUNT,
  },
  SD: noIncomeTax('South Dakota', 'https://dor.sd.gov/'),
  TN: noIncomeTax('Tennessee', 'https://www.tn.gov/revenue.html'),
  TX: noIncomeTax('Texas', 'https://comptroller.texas.gov/'),
  UT: {
    name: 'Utah',
    taxYear: 2026,
    source: 'https://tax.utah.gov/',
    brackets: both(rows([0, 4.5])),
    standardDeduction: NO_AMOUNT,
    personalExemption: NO_AMOUNT,
  },
  VT: {
    name: 'Vermont',
    taxYear: 2026,
    source: 'https://tax.vermont.gov/',
    brackets: pair(
      rows([0, 3.35], [49400, 6.6], [119700, 7.6], [249700, 8.75]),
      rows([0, 3.35], [82500, 6.6], [199450, 7.6], [304000, 8.75])
    ),
    standardDeduction: pair(7650, 15300),
    personalExemption: pair(5300, 10600),
  },
  VA: {
    name: 'Virginia',
    taxYear: 2026,
    source: 'https://www.tax.virginia.gov/',
    brackets: both(rows([0, 2], [3000, 3], [5000, 5], [17000, 5.75])),
    standardDeduction: pair(8750, 17500),
    personalExemption: pair(930, 1860),
  },
  WA: noIncomeTax('Washington', 'https://dor.wa.gov/'),
  WV: {
    name: 'West Virginia',
    taxYear: 2026,
    source: 'https://tax.wv.gov/',
    brackets: both(rows([0, 2.22], [10000, 2.96], [25000, 3.33], [40000, 4.44], [60000, 4.82])),
    standardDeduction: NO_AMOUNT,
    personalExemption: pair(2000, 4000),
  },
  WI: {
    name: 'Wisconsin',
    taxYear: 2026,
    source: 'https://www.revenue.wi.gov/',
    brackets: pair(rows([0, 3.5], [15110, 4.4], [51950, 5.3], [332720, 7.65]), rows([0, 3.5], [20150, 4.4], [69260, 5.3], [443630, 7.65])),
    standardDeduction: pair(13960, 25840),
    personalExemption: pair(700, 1400),
  },
  WY: noIncomeTax('Wyoming', 'https://revenue.wyo.gov/'),
}
