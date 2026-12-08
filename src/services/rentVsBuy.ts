import type { AffordabilityInputs } from '../types'
import type { LocalCosts } from './localCosts'
import { isTopCoded } from '../shared/dataContract'
import { calculateFullMonthlyPayment, type PaymentBreakdown } from './mortgage'

export interface RentComparison {
  rent: number
  /** Monthly cost to buy minus the rent; positive means buying costs more each month. */
  difference: number
  /** Monthly cost to buy divided by the rent. */
  ratio: number
}

export interface RentVsBuy {
  price: number
  /** True when the price is a top-coded floor, so the monthly cost is a minimum. */
  priceIsLowerBound: boolean
  buy: PaymentBreakdown
  /** False when the cash entered cannot cover closing costs and the smallest down payment. */
  withinCash: boolean
  vsCurrentRent: RentComparison | null
  vsZipRent: RentComparison | null
}

function compare(monthlyToBuy: number, rent: number | null | undefined): RentComparison | null {
  if (rent === null || rent === undefined || !(rent > 0)) return null
  return { rent, difference: monthlyToBuy - rent, ratio: monthlyToBuy / rent }
}

/**
 * Monthly cost to buy at a price with the visitor's loan settings and the place's tax and insurance,
 * set against the rent they pay now and the ZIP's median rent. Equity and appreciation are left out.
 */
export function compareRentVsBuy(
  price: number,
  inputs: AffordabilityInputs,
  local: (Partial<LocalCosts> & { quality?: number }) | undefined,
  zipRent: number | null,
): RentVsBuy {
  const buy = calculateFullMonthlyPayment(price, inputs, local)
  return {
    price,
    priceIsLowerBound: isTopCoded(local?.quality, 'value'),
    buy,
    withinCash: buy.shortfall === 0,
    vsCurrentRent: compare(buy.total, inputs.currentRent),
    vsZipRent: compare(buy.total, zipRent),
  }
}
