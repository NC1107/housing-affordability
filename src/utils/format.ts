const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const numberFormatter = new Intl.NumberFormat('en-US')

export function formatCurrency(value: number | null, nullDisplay = 'No data'): string {
  if (value === null) return nullDisplay
  return currencyFormatter.format(value)
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

/** A figure the survey only bounds from below, such as a rent of "$3,500+". */
export function formatBounded(value: number | null, topCoded: boolean, nullDisplay = 'No data'): string {
  const text = formatCurrency(value, nullDisplay)
  return value !== null && topCoded ? `${text}+` : text
}

/** A property tax rate in percent; a top-coded county's rate is only a floor, so it reads "at least". */
export function formatTaxRate(rate: number, lowerBound: boolean): string {
  return `${lowerBound ? 'at least ' : ''}${rate.toFixed(2)}%`
}
