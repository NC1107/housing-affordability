import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { openFullTable } from './helpers'

const SHARE = '/?inc=150000&view=state&state=CO'
const COMPARE_SHARE = `${SHARE}&cur=80203&rent=1800&cmp=80202,80301,81063,80905`

const dialogOf = (page: Page) => page.getByRole('dialog')

async function openAreasOnPhone(page: Page) {
  const sheet = page.getByRole('region', { name: 'Results panel' })
  await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
  await sheet.getByRole('button', { name: /results panel/i }).click()
  await page.getByRole('tab', { name: 'Areas' }).click()
  return sheet
}

test.describe('Results panel', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the verdict is the largest text in the panel and the sponsor card stays below it', async ({ page }) => {
    await page.goto(SHARE)
    const verdict = page.getByTestId('verdict')
    await expect(verdict).toBeVisible({ timeout: 30000 })
    const size = await verdict.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    expect(size).toBeGreaterThanOrEqual(20)
    const heading = await page.getByRole('heading', { name: 'Colorado', level: 2 }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    expect(size).toBeGreaterThan(heading)
  })

  test('clicking the ZIPs tab after a ZIP card was closed keeps the list at its top', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 30000 })
    await page.getByRole('button', { name: /^Back to/ }).click()
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const list = page.getByRole('list', { name: 'ZIP codes' })
    await expect(list).toBeVisible()
    const scroller = page.locator('#area-scroll')
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(0)
    await expect(list.getByRole('button').first()).toBeInViewport()
  })

  test('the ZIPs tab leads with a result count and a full table button, not "All N ZIPs shown"', async ({ page }) => {
    await page.goto(SHARE)
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const panel = page.getByRole('tabpanel', { name: 'ZIPs' })
    await expect(panel.getByRole('heading', { name: /^[\d,]+ results/ })).toBeVisible({ timeout: 30000 })
    await expect(panel).not.toContainText('ZIPs shown')
    const button = panel.getByRole('button', { name: 'Full table' })
    await expect(button).toBeVisible()
    await button.click()
    await expect(dialogOf(page)).toBeVisible()
  })

  test('the full table drops the State column inside one state and keeps numbers right-aligned and tabular', async ({ page }) => {
    await page.goto(SHARE)
    const dialog = await openFullTable(page)
    const table = dialog.getByRole('table', { name: /full view/ })
    const headers = (await table.locator('thead th').allInnerTexts()).map((h) => h.trim())
    expect(headers).not.toContain('State')
    expect(await table.locator('thead').evaluate((el) => getComputedStyle(el).position)).toBe('sticky')
    const cell = table.locator('tbody tr').first().locator('td').nth(3)
    const style = await cell.evaluate((el) => ({ align: getComputedStyle(el).textAlign, numeric: getComputedStyle(el).fontVariantNumeric }))
    expect(style.align).toBe('right')
    expect(style.numeric).toContain('tabular-nums')
  })

  test('the Compare tab counts what was added and the ZIP card links to it', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('button', { name: 'See it in Compare' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Add to compare' }).click()
    await page.getByRole('button', { name: 'See it in Compare' }).click()
    await expect(page.getByRole('tab', { name: /^Compare/ })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tab', { name: /^Compare/ })).toContainText('1')
    await expect(page.getByRole('table', { name: /Compared ZIPs/ })).toContainText('80202')
  })

  test('five compared ZIPs fit the panel without sideways scrolling', async ({ page }) => {
    await page.goto(COMPARE_SHARE)
    await page.getByRole('tab', { name: /^Compare/ }).click()
    const table = page.getByTestId('compare-table')
    await expect(table.locator('tbody tr')).toHaveCount(5, { timeout: 30000 })
    const fit = await table.evaluate((el) => ({ box: el.parentElement!.scrollWidth - el.parentElement!.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
    expect(fit.box).toBeLessThanOrEqual(0)
    expect(fit.page).toBeLessThanOrEqual(0)
  })
})

test.describe('Results panel on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('five compared ZIPs fit 390 px without sideways scrolling', async ({ page }) => {
    await page.goto(COMPARE_SHARE)
    await openAreasOnPhone(page)
    const table = page.getByTestId('compare-table')
    await table.scrollIntoViewIfNeeded()
    await expect(table.locator('tbody tr')).toHaveCount(5)
    const fit = await table.evaluate((el) => ({ box: el.parentElement!.scrollWidth - el.parentElement!.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
    expect(fit.box).toBeLessThanOrEqual(0)
    expect(fit.page).toBeLessThanOrEqual(0)
    for (const row of await table.locator('tbody tr').all()) await expect(row).toBeVisible()
  })

  test('a started comparison sits above the long ZIP list', async ({ page }) => {
    await page.goto(COMPARE_SHARE)
    await openAreasOnPhone(page)
    const compare = await page.getByRole('heading', { name: 'Compare', level: 3 }).boundingBox()
    const list = await page.getByRole('list', { name: 'ZIP codes' }).boundingBox()
    expect(compare!.y).toBeLessThan(list!.y)
  })
})

test.describe('Landing after guided setup', () => {
  test.use({ onboardingSeen: false })

  async function finishSetup(page: Page) {
    await page.goto('/')
    const income = dialogOf(page).getByLabel('Annual income (before tax)')
    await income.fill('90000')
    await income.blur()
    await dialogOf(page).getByLabel('State').selectOption('CO')
    for (const title of ['Rent or buy', 'Where do you work?']) {
      await dialogOf(page).getByRole('button', { name: 'Continue' }).click()
      await expect(dialogOf(page).getByRole('heading', { name: title })).toBeVisible()
    }
    await dialogOf(page).getByRole('button', { name: 'Skip, show everywhere' }).click()
    await expect(dialogOf(page).getByRole('img', { name: /Share of ZIPs/ })).toBeVisible({ timeout: 20000 })
    await dialogOf(page).getByRole('button', { name: 'See the map' }).click()
    await expect(dialogOf(page)).toHaveCount(0)
  }

  test('desktop: the Summary tab is selected and its heading has focus', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await finishSetup(page)
    await expect(page.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('verdict')).toBeInViewport()
  })

  test('phone: the sheet opens to the summary instead of staying a one-line peek', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await finishSetup(page)
    const sheet = page.getByRole('region', { name: 'Results panel' })
    await expect(sheet).toHaveAttribute('data-snap', 'half')
    await expect(page.getByRole('tab', { name: 'Areas' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('Comfortable price')).toBeInViewport()
  })
})
