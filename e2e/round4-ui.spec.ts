import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

const dialogOf = (page: Page) => page.getByRole('dialog')

test.describe('Onboarding wording and guards', () => {
  test.use({ onboardingSeen: false })

  test('Continue reads as unavailable until a state or Not sure is chosen', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByLabel('Annual income (before tax)').fill('90000')
    await dialog.getByLabel('Annual income (before tax)').blur()
    const next = dialog.getByRole('button', { name: 'Continue' })
    await expect(next).toHaveAttribute('aria-disabled', 'true')
    // Playwright treats aria-disabled as disabled, but a real visitor can press it and is told what is missing.
    await next.click({ force: true })
    await expect(dialog.getByRole('alert')).toContainText('Not sure')
    await expect(dialog.getByRole('heading', { name: 'Your income' })).toBeVisible()
    await dialog.getByLabel('State').selectOption({ label: 'Not sure: federal and payroll tax only' })
    await expect(next).toHaveAttribute('aria-disabled', 'false')
    await next.click()
    await expect(dialog.getByRole('heading', { name: 'Rent or buy' })).toBeVisible()
  })

  test('the last step compares cash needed with the cash entered and names a state taken from the work ZIP', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByLabel('Annual income (before tax)').fill('90000')
    await dialog.getByLabel('Annual income (before tax)').blur()
    await dialog.getByLabel('State').selectOption({ label: 'Not sure: federal and payroll tax only' })
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Cash', exact: true }).click()
    await dialog.getByLabel(/Cash for down payment/).fill('25000')
    await dialog.getByLabel(/Cash for down payment/).blur()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByLabel(/^Work location/).fill('80202')
    await dialog.getByLabel(/^Work location/).blur()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where you stand' })).toBeVisible()
    await expect(dialog.getByTestId('work-zip-tax-note')).toContainText('Colorado income tax', { timeout: 20000 })
    await expect(dialog.locator('dd', { hasText: /more than your \$25,000|Your \$25,000 covers it/ })).toBeVisible()
  })
})

test.describe('ZIP card', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the back control and title stay at the top of the panel while it scrolls', async ({ page }) => {
    await page.goto('/?inc=150000&rent=1800&view=zip&state=CO&zip=80202')
    const detail = page.getByTestId('zip-detail')
    await expect(detail).toBeVisible({ timeout: 20000 })
    const scroller = page.locator('section[aria-label="Area"] > div')
    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight })
    const top = await scroller.evaluate((el) => el.getBoundingClientRect().top)
    const back = (await detail.getByRole('button', { name: /Back to/ }).boundingBox())!
    expect(Math.abs(back.y - top)).toBeLessThan(24)
  })

  test('a low-confidence ZIP never reads plainly as a tier', async ({ page }) => {
    await page.goto('/?inc=400000&view=zip&state=DC&zip=20006')
    const detail = page.getByTestId('zip-detail')
    await expect(detail).toBeVisible({ timeout: 20000 })
    await expect(detail).toContainText('low confidence')
    await expect(detail.getByText(/(Affordable|Stretch|Over budget), low confidence/).first()).toBeVisible()
  })

  test('the Area details chip counts the same ZIPs as the headline', async ({ page }) => {
    await page.goto('/?inc=85000&fst=AR')
    await expect(page.getByTestId('verdict')).toContainText(/of [\d,]+ ZIPs/, { timeout: 20000 })
    const total = ((await page.getByTestId('verdict').textContent()) ?? '').match(/of ([\d,]+) ZIPs/)![1]
    await expect(page.getByRole('button', { name: /^Area details/ })).toContainText(total)
  })
})

test.describe('Phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('adding and removing a compared ZIP keeps the card buttons where they are', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    const sheet = page.getByRole('region', { name: 'Results panel' })
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 20000 })
    await sheet.getByRole('button', { name: /results panel/i }).click().catch(() => undefined)
    const toggle = page.getByRole('button', { name: /compare$/ })
    const before = (await toggle.boundingBox())!
    await toggle.click()
    await expect(page.getByRole('button', { name: 'Remove from compare' })).toBeVisible()
    const after = (await page.getByRole('button', { name: 'Remove from compare' }).boundingBox())!
    expect(after.x).toBeCloseTo(before.x, 0)
    expect(after.y).toBeCloseTo(before.y, 0)
  })

  test('the search placeholder fits without being cut off', async ({ page }) => {
    await page.goto('/')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await expect(search).toHaveAttribute('placeholder', 'ZIP or place')
    const clipped = await search.evaluate((el) => (el as HTMLInputElement).scrollWidth > (el as HTMLInputElement).clientWidth)
    expect(clipped).toBe(false)
  })

  test('the expanded ZIP table shows the price column without scrolling sideways', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/?inc=85000&view=state&state=CO')
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 20000 })
    await page.getByRole('region', { name: 'Results panel' }).getByRole('button', { name: /results panel/i }).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByRole('button', { name: /Expand view/i }).click()
    const table = page.getByRole('table', { name: /full view/ })
    await expect(table).toBeVisible({ timeout: 20000 })
    const price = table.getByRole('columnheader', { name: /Home value/ })
    const box = (await price.boundingBox())!
    const region = (await page.locator('#sheet-full-table').boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(region.x + region.width + 1)
  })
})

test.describe('Content pages on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true })

  test('the header has a 44px menu, theme toggle and the glossary chips are 44px tall', async ({ page }) => {
    await page.goto('/glossary')
    const menu = page.getByTestId('page-menu').locator('summary')
    expect((await menu.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await menu.click()
    await expect(page.getByTestId('page-menu').getByRole('link', { name: 'Methodology' })).toBeVisible()
    const toggle = page.getByRole('button', { name: 'Dark theme' })
    const box = (await toggle.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    const chip = page.getByRole('navigation', { name: 'Glossary terms' }).getByRole('link').first()
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const header = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
    expect(header).toBe(true)
  })
})

test.describe('Phone held sideways', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true })

  test('the map credit stays collapsed so it cannot run under the legend', async ({ page }) => {
    await page.goto('/?inc=85000')
    const map = page.getByTestId('map')
    await expect(map).toHaveAttribute('data-basemap', 'on', { timeout: 30000 })
    await page.waitForTimeout(1000)
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveAttribute('open', '')
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/maplibregl-compact-show/)
  })
})
