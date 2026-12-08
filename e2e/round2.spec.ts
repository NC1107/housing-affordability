import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, setWorkZip, wakeMap } from './helpers'

const map = (page: Page) => page.getByTestId('map')
const sheet = (page: Page) => page.getByRole('region', { name: 'Results panel' })
const handle = (page: Page) => sheet(page).getByRole('button', { name: /results panel|income field/i })

test.describe('Phone sheet behaviour', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  test('the legend card opens inside the viewport', async ({ page }) => {
    await page.goto('/?inc=85000')
    const legend = page.getByRole('region', { name: 'Map legend' })
    await expect(legend.getByRole('button', { name: /Legend/ })).toBeVisible({ timeout: 20000 })
    await legend.getByRole('button', { name: /Legend/ }).click()
    const card = legend.locator('div[hidden], div:not([hidden])').filter({ hasText: 'Share of ZIPs affordable or stretch' }).first()
    const box = (await card.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    expect(box.y + box.height).toBeLessThanOrEqual(800)
  })

  test('the camera is padded for the sheet at peek and half', async ({ page }) => {
    await page.goto('/?inc=85000&view=state&state=CO')
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await expect(map(page)).toHaveAttribute('data-inset-bottom', '80')
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(map(page)).toHaveAttribute('data-inset-bottom', /^[1-9]\d{2}$/)
  })

  test('the tab bar stays in view while the content scrolls, and a ZIP opens at its top', async ({ page }) => {
    await page.goto('/?inc=85000&view=state&state=CO')
    await handle(page).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByLabel('Sort by').selectOption({ label: 'ZIP code' })
    const scroller = page.getByTestId('sheet-scroll')
    await scroller.evaluate((el) => { el.scrollTop = 400 })
    const tabs = page.getByRole('tablist', { name: 'Panel sections' })
    const sheetBox = (await sheet(page).boundingBox())!
    const tabsBox = (await tabs.boundingBox())!
    expect(tabsBox.y).toBeLessThan(sheetBox.y + 90)
    await page.locator('[data-zip-row]').first().click()
    await expect(page.getByTestId('zip-detail')).toBeVisible()
    expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0)
  })

  test('setting a work ZIP drops the sheet to peek', async ({ page }) => {
    await page.goto('/?inc=100000')
    await handle(page).click()
    await page.getByLabel(/^Work location/).fill('80202')
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek', { timeout: 20000 })
    await expect(page.getByTestId('sheet-peek')).toContainText('80202', { timeout: 20000 })
  })

  test('without an income the peek bar is a control that opens the income field', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('sheet-peek')).toContainText('Enter your income')
    await expect(handle(page)).toHaveAccessibleName(/Enter your income/)
    await handle(page).click()
    // Focusing a text field on a touch screen lifts the sheet to full so the keyboard leaves room.
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')
    await expect(page.getByLabel(INCOME_LABEL)).toBeFocused()
    await expect(page.getByTestId('map-empty-state')).toHaveCount(0)
  })

  test('the full table leads with price and tier and hints that it scrolls', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
    await handle(page).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByRole('button', { name: 'Expand view' }).click({ timeout: 30000 })
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')
    const table = sheet(page).getByRole('table', { name: /full view/ })
    await expect(table.locator('tbody tr').first()).toBeVisible()
    await expect
      .poll(async () => (await table.locator('thead th').allInnerTexts()).map((h) => h.replace(/[↑↓]/g, '').trim()).slice(0, 3))
      .toEqual(['ZIP', 'Home value', 'Tier'])
    await expect(sheet(page).getByTestId('table-scroll-cue')).toBeVisible()
    const header = table.locator('thead th').nth(2).getByRole('button')
    expect((await header.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const row = table.locator('tbody tr').first().locator('td').first()
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  })
})

test.describe('Landscape phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })

  test('gets the sheet, docked to the right, instead of the desktop columns', async ({ page }) => {
    await page.goto('/?inc=85000')
    await expect(sheet(page)).toBeVisible()
    await expect(sheet(page)).toHaveAttribute('data-docked', 'true')
    await expect(page.getByRole('region', { name: 'Area', exact: true })).toHaveCount(0)
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    // The sheet animates to its snap height, so measure once it has settled.
    await expect.poll(async () => (await sheet(page).boundingBox())!.height).toBeGreaterThan(240)
    const box = (await sheet(page).boundingBox())!
    expect(box.x + box.width).toBeCloseTo(844, 0)
    expect(box.width).toBeLessThan(420)
  })
})

test.describe('Place search', () => {
  test('ranks the exact place first, accepts a state, and keeps the list inside the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/?inc=85000')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('Columbus OH')
    const options = page.getByRole('listbox', { name: 'Matching ZIPs' }).getByRole('option')
    await expect(options.first()).toBeVisible({ timeout: 30000 })
    for (const text of await options.allInnerTexts()) expect(text).toContain(', OH')
    await search.fill('Columbus, OH')
    await expect(options.first()).toContainText(', OH')
    await search.fill('Columbus')
    await expect(options.first()).toContainText(', OH')
    const box = (await page.getByRole('listbox').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
  })

  test('picking a place in another state keeps the tax state the visitor was using', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/?inc=85000&view=state&state=CO')
    await expect(page.getByLabel('State of residence')).toContainText(/Auto \(CO/)
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('Columbus OH')
    await page.getByRole('listbox', { name: 'Matching ZIPs' }).getByRole('option').first().click({ timeout: 30000 })
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 30000 })
    await expect(page.getByLabel('State of residence')).toHaveValue('CO')
  })
})

test.describe('ZIP list ranking', () => {
  test('lowest home value never leads with a low-confidence ZIP', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/?inc=60000&view=state&state=NY')
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const rows = page.getByRole('list', { name: 'ZIP codes' }).getByRole('listitem')
    await expect(rows.first()).toBeVisible({ timeout: 30000 })
    const firstTwenty = await rows.evaluateAll((items) => items.slice(0, 20).map((el) => el.textContent ?? ''))
    const firstFlagged = firstTwenty.findIndex((text) => text.includes('Low confidence'))
    const lastClear = firstTwenty.map((text) => !text.includes('Low confidence')).lastIndexOf(true)
    if (firstFlagged !== -1) expect(firstFlagged).toBeGreaterThan(lastClear)
  })

  test('the drive-time count, the verdict and the list agree', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/?inc=100000')
    await setWorkZip(page, '80202')
    const count = page.getByTestId('commute-count')
    await expect(count).toContainText('with data within a 45 minute rush hour drive', { timeout: 30000 })
    const slider = Number((await count.innerText()).match(/^([\d,]+) ZIP/)![1].replace(/,/g, ''))
    await expect(page.getByTestId('verdict')).toContainText(`of ${slider.toLocaleString('en-US')} ZIPs`)
  })
})

test.describe('Keyboard and focus', () => {
  test.use({ onboardingSeen: false })

  test('Enter in the onboarding income field commits without losing focus', async ({ page }) => {
    await page.goto('/')
    const income = page.getByRole('dialog').getByLabel('Annual income (before tax)')
    await expect(income).toBeFocused()
    await income.fill('85000')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('take-home-live')).toContainText('/ month')
    await expect(income).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('closing the onboarding on the first visit puts focus on the page, not the body', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('#you-title')).toBeFocused()
  })

  test('the dialog keeps one height from step to step', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    const dialog = page.getByRole('dialog')
    const first = (await dialog.boundingBox())!.height
    await dialog.getByLabel('Annual income (before tax)').fill('90000')
    await dialog.getByRole('button', { name: 'Continue' }).click({ force: true })
    expect((await dialog.boundingBox())!.height).toBe(first)
    await dialog.getByLabel('State').selectOption('CO')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    expect((await dialog.boundingBox())!.height).toBe(first)
  })
})

test.describe('Share toast', () => {
  test('says "Link copied." once and stays clear of the panel heading', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/?inc=85000')
    await page.getByRole('button', { name: /Share/ }).click()
    const toast = page.getByRole('status').filter({ hasText: 'Link copied.' })
    await expect(toast).toBeVisible()
    expect(((await toast.innerText()).match(/Link copied\./g) ?? []).length).toBe(1)
    const heading = (await page.getByRole('heading', { name: 'United States', level: 2 }).boundingBox())!
    const box = (await toast.boundingBox())!
    expect(box.y).toBeGreaterThan(heading.y + heading.height)
  })
})

test.describe('Map palette and legend', () => {
  test('the national legend has the same colors in light and dark', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const swatches = async () => {
      const legend = page.getByRole('region', { name: 'Map legend' })
      await legend.getByRole('button', { name: /Legend/ }).click()
      const colors = await legend.locator('span.block.rounded-sm').evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))
      await legend.getByRole('button', { name: /Legend/ }).click()
      return colors
    }
    await page.goto('/?inc=85000')
    await wakeMap(page)
    await expect(page.getByRole('region', { name: 'Map legend' })).toBeVisible({ timeout: 20000 })
    const light = await swatches()
    await page.getByRole('button', { name: /dark/i }).first().click()
    await expect(page.locator('html')).toHaveClass(/dark/)
    const dark = await swatches()
    expect(dark.slice(0, 6)).toEqual(light.slice(0, 6))
  })
})
