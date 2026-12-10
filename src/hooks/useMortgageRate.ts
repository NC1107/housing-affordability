import { useEffect, useSyncExternalStore } from 'react'
import { BUNDLED_MORTGAGE_RATE, mortgageRateStore } from '../services/mortgageRate'
import type { MortgageRate } from '../shared/mortgageRate'

/** The latest weekly Freddie Mac average: the bundled figure at first, replaced by the live one when it loads. */
export function useMortgageRate(): MortgageRate {
  useEffect(() => mortgageRateStore.request(), [])
  return useSyncExternalStore(mortgageRateStore.subscribe, mortgageRateStore.getSnapshot, () => BUNDLED_MORTGAGE_RATE)
}
