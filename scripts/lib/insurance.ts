/**
 * Average annual homeowners premium by state: the HO-3 "Total" average in Table 4 of the NAIC report
 * "Dwelling Fire, Homeowners Owner-Occupied, and Homeowners Tenant and Condominium/Cooperative Unit
 * Owners Insurance Report: Data for 2023" (published July 2026). The average covers all dwelling
 * amounts and excludes flood, and it is a state mean, so Florida, Louisiana, Texas and California
 * premiums vary far more from home to home than elsewhere.
 */
export const INSURANCE_SOURCE = {
  name: 'NAIC, Homeowners Insurance Report: Data for 2023, Table 4, HO-3 average premium by state',
  url: 'https://content.naic.org/sites/default/files/publication-hmr-zu-homeowners-report.pdf',
  license: 'Published by the National Association of Insurance Commissioners; state averages cited as facts',
  year: 2023,
} as const

export const NATIONAL_AVERAGE_INSURANCE = 1737

export const STATE_INSURANCE: Readonly<Record<string, number>> = {
  AK: 1216, AL: 1906, AR: 1870, AZ: 1194, CA: 1655, CO: 2492, CT: 2036, DC: 1545, DE: 1196, FL: 2779,
  GA: 1828, HI: 1549, IA: 1342, ID: 1135, IL: 1480, IN: 1259, KS: 1733, KY: 1525, LA: 3027, MA: 2134,
  MD: 1578, ME: 1150, MI: 1110, MN: 1988, MO: 1589, MS: 2029, MT: 1768, NC: 1852, ND: 1414, NE: 2142,
  NH: 1300, NJ: 1551, NM: 1490, NV: 1013, NY: 1801, OH: 1116, OK: 2486, OR: 1003, PA: 1217, RI: 2396,
  SC: 1753, SD: 1614, TN: 1649, TX: 2864, UT: 1107, VA: 1537, VT: 1215, WA: 1232, WI: 923, WV: 1179,
  WY: 1853,
}
