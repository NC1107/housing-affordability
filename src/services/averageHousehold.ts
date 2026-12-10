import type { AffordabilityInputs } from '../types'

/**
 * The average American household, for visitors who want to see the map before entering their own numbers.
 * The figure is the U.S. Census Bureau American Community Survey 5-year estimate 2020-2024 for the nation,
 * read from the same table-based summary file the housing data comes from (acsdt5y2024-b19013, geography
 * 0100000US): B19013 median household income.
 */
export const AVERAGE_HOUSEHOLD = {
  medianIncome: 80_734,
  acsVintage: 2024,
  sourceLabel: 'U.S. Census Bureau, American Community Survey 2020-2024',
} as const

/** Income only: filing status and state stay for the visitor to choose, and without a state only federal and payroll tax apply. */
export const AVERAGE_HOUSEHOLD_INPUTS: Pick<AffordabilityInputs, 'annualIncome' | 'residenceState'> = {
  annualIncome: AVERAGE_HOUSEHOLD.medianIncome,
  residenceState: null,
}
