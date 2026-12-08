import { expect } from './fixtures'
import type { Page } from 'playwright/test'

export const INCOME_LABEL = 'Annual income (before tax)'

/** Share links keep their settings in the fragment, which never reaches a server. */
export const shareParams = (link: string) => new URLSearchParams(new URL(link).hash.slice(1))

export const mapOf = (page: Page) => page.getByTestId('map')

/** The map library loads on the first sign of a visitor, so a bare page load keeps the static map; this is that sign. */
export async function wakeMap(page: Page) {
  // The page ignores gestures until the tool has mounted, so wait for it first.
  await expect(page.getByLabel(INCOME_LABEL)).toBeVisible()
  await page.mouse.move(40, 40)
  await page.mouse.move(60, 60)
}

export async function typeIncome(page: Page, amount: string) {
  const income = page.getByLabel(INCOME_LABEL)
  await income.fill(amount)
  await income.blur()
  return income
}

export async function setWorkZip(page: Page, zip: string) {
  await page.getByLabel(/^Work location/).fill(zip)
  await page.getByRole('button', { name: 'Set', exact: true }).click()
}

/** The monthly take-home figure on the card pinned under the You column. */
export async function takeHomeMonthly(page: Page): Promise<number> {
  const text = (await page.getByTestId('take-home').textContent()) ?? ''
  const match = text.match(/\$([\d,]+)\/mo/)
  if (!match) throw new Error(`No monthly take-home in "${text}"`)
  return Number(match[1].replace(/,/g, ''))
}

export async function openTakeHomeBreakdown(page: Page) {
  const toggle = page.getByTestId('take-home').getByRole('button', { name: /tax breakdown/ })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
}

/** Reads "435 of 471 ZIPs" style counts from the verdict sentence in the Summary tab. */
export async function verdictCounts(page: Page): Promise<{ fit: number; total: number }> {
  const text = (await page.getByTestId('verdict').textContent()) ?? ''
  const match = text.match(/([\d,]+) of ([\d,]+) ZIPs/)
  if (!match) throw new Error(`No counts in verdict "${text}"`)
  return { fit: Number(match[1].replace(/,/g, '')), total: Number(match[2].replace(/,/g, '')) }
}

/**
 * Opens the full table: a modal dialog on larger screens, the sheet at its full snap on a phone.
 * Returns the container that holds the table.
 */
export async function openFullTable(page: Page) {
  if (page.viewportSize()!.width < 960) {
    const sheet = page.getByRole('region', { name: 'Results panel' })
    // A shared view is restored once the data loads, and that drops the sheet back to peek.
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
    await sheet.getByRole('button', { name: /results panel|income field/i }).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByRole('button', { name: 'Expand view' }).click({ timeout: 30000 })
    await expect(sheet).toHaveAttribute('data-snap', 'full')
    return sheet
  }
  await page.getByRole('tab', { name: 'ZIPs' }).click()
  await page.getByRole('button', { name: 'Expand view' }).click({ timeout: 30000 })
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  return dialog
}
