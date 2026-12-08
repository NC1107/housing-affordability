import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, mapOf, wakeMap } from './helpers'

const boxesOverlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox()
  expect(box, selector).not.toBeNull()
  return box!
}

test.describe('Phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, onboardingSeen: false })

  test('Enter your income after Skip opens the sheet without scrolling the page', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Skip' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('html')).toHaveAttribute('data-tool-lock', '')
    await page.locator('[data-sheet-handle]').click()
    await expect(page.getByRole('region', { name: 'Results panel' })).not.toHaveAttribute('data-snap', 'peek')
    await expect(page.getByLabel(INCOME_LABEL)).toBeFocused()
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    const sheet = await boxOf(page, '[aria-label="Results panel"]')
    expect(sheet.y).toBeGreaterThanOrEqual(0)
  })

  test('Share is in the header, not behind Options', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
    await page.goto('/')
    const share = page.getByRole('banner').getByRole('button', { name: 'Share' })
    await expect(share).toBeVisible()
    const box = (await share.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(43)
    expect(box.height).toBeGreaterThanOrEqual(43)
  })

  test('the guide opens from Options, scrolls, and Back to map returns to the locked tool', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
    await page.goto('/')
    await page.locator('[data-sheet-handle]').click()
    await page.getByRole('tab', { name: 'Options' }).click()
    await page.getByRole('navigation', { name: 'About' }).getByRole('link', { name: 'Guide', exact: true }).click()
    await expect(page.locator('html')).not.toHaveAttribute('data-tool-lock', '')
    await expect(page.getByTestId('home-guide')).toBeInViewport()
    await page.getByRole('link', { name: 'Back to map' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-tool-lock', '')
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  })

  test('the sheet handle names what activating it does', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
    await page.goto('/?inc=95000')
    const handle = page.locator('[data-sheet-handle]')
    await expect(handle).toHaveAccessibleName(/Show results panel/)
    await handle.click()
    await expect(handle).toHaveAccessibleName(/Hide results panel/)
  })

  test('onboarding step 4 shows several list rows at 360x740 with one footer button', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto('/')
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(INCOME_LABEL).fill('95000')
    await dialog.getByLabel('State', { exact: true }).selectOption('TX')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Skip, show everywhere' }).click()
    await expect(dialog.getByRole('button', { name: 'See the map' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Back' })).toBeVisible()
    const footerButtons = await dialog.locator('footer button').count()
    expect(footerButtons).toBe(1)
    const footer = await dialog.locator('footer').boundingBox()
    expect(footer!.height).toBeLessThan(90)
  })
})

test.describe('Content pages on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('metro page controls are 44px tall', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const selectors = ['nav[aria-label="Breadcrumb"] a', 'a:has-text("See these ZIPs on the map")', 'button[aria-label="Dark theme"]', 'nav[aria-label="Primary"] a']
    for (const selector of selectors) {
      for (const handle of await page.locator(selector).all()) {
        if (!(await handle.isVisible())) continue
        const box = (await handle.boundingBox())!
        expect(box.height, selector).toBeGreaterThanOrEqual(43.5)
      }
    }
  })

  test('the header matches the app: icon theme toggle, Glossary and Methodology on wider screens', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 })
    await page.goto('/metro')
    const nav = page.getByRole('navigation', { name: 'Primary' })
    await expect(nav.getByRole('link', { name: 'Glossary' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Methodology' })).toBeVisible()
    await expect(nav.getByRole('button', { name: 'Dark theme' })).toBeVisible()
  })
})

test.describe('Tablet', () => {
  test.use({ viewport: { width: 820, height: 1100 } })

  test('below 960px the results live in a bottom sheet over the full-width map', async ({ page }) => {
    await page.goto('/?inc=95000')
    await expect(page.getByRole('region', { name: 'Results panel' })).toBeVisible()
    await expect(page.locator('#area-drawer')).toHaveCount(0)
    await page.mouse.move(40, 40)
    await page.mouse.move(60, 60)
    const map = await boxOf(page, '[data-testid="map"]')
    expect(map.width).toBeGreaterThan(700)
  })
})

test.describe('Medium desktop', () => {
  test.use({ viewport: { width: 1024, height: 768 } })

  test('the Results pill and legend never cover the map credit', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await wakeMap(page)
    await expect(mapOf(page)).toHaveAttribute('data-basemap', 'on', { timeout: 30000 })
    await page.locator('#area-drawer').getByRole('button', { name: 'Close' }).click()
    const credit = await boxOf(page, '.maplibregl-ctrl-attrib')
    const pill = await boxOf(page, 'button[aria-controls="area-drawer"]')
    const legend = await boxOf(page, '[aria-label="Map legend"]')
    expect(boxesOverlap(credit, pill)).toBe(false)
    expect(boxesOverlap(credit, legend)).toBe(false)
  })

  test('the top bar names Glossary and Share in words', async ({ page }) => {
    await page.goto('/?inc=150000')
    const bar = page.getByRole('banner')
    await expect(bar.getByRole('link', { name: /Glossary/ })).toContainText('Glossary')
    await expect(bar.getByRole('button', { name: 'Share' })).toContainText('Share')
  })
})

test.describe('Desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the stepper reflects and drives the area panel', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    const area = page.getByRole('button', { name: /^2\s*Area$|Area$/ }).first()
    const results = page.getByRole('button', { name: /Results$/ }).first()
    await expect(area).toHaveAttribute('aria-current', 'step', { timeout: 20000 })
    await results.click()
    await expect(page.getByRole('tab', { name: 'ZIPs' })).toHaveAttribute('aria-selected', 'true')
    await expect(results).toHaveAttribute('aria-current', 'step')
    await expect(area).not.toHaveAttribute('aria-current', 'step')
    await area.click()
    await expect(page.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    await expect(area).toHaveAttribute('aria-current', 'step')
  })

  test('the ZIP card keeps its back control in view while the body scrolls', async ({ page }) => {
    await page.goto('/?inc=150000&rent=1800&view=zip&state=CO&zip=80202')
    const detail = page.getByTestId('zip-detail')
    await expect(detail).toBeVisible({ timeout: 20000 })
    await page.locator('section[aria-label="Area"] > div').evaluate((el) => { el.scrollTop = el.scrollHeight })
    const back = detail.getByRole('button', { name: /Back to/ })
    const column = await boxOf(page, 'section[aria-label="Area"]')
    const box = (await back.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(column.y - 1)
    expect(box.y + box.height).toBeLessThanOrEqual(column.y + column.height)
  })

  test('Compare is a table that measures ZIPs against the current one', async ({ page }) => {
    await page.goto('/?inc=150000&rent=1800&view=zip&state=CO&zip=80202')
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: 'Add to compare' }).click()
    await page.getByRole('button', { name: /Back to/ }).click()
    await page.getByRole('tab', { name: 'Compare' }).click()
    await expect(page.getByRole('button', { name: 'Add your current ZIP' })).toBeVisible()
    const table = page.getByRole('table')
    await expect(table.getByRole('columnheader', { name: /80202/ })).toBeVisible()
    await expect(table.getByRole('rowheader', { name: 'Monthly to buy' })).toBeVisible()
    await page.getByRole('button', { name: 'Clear compared ZIPs' }).click()
    await expect(page.getByRole('table')).toHaveCount(0)
  })

  test('the advanced form labels stay on one line', async ({ page }) => {
    await page.goto('/?inc=150000')
    await page.getByRole('button', { name: /Advanced Settings/ }).click()
    for (const name of ['Housing limit', 'Total debt limit']) {
      const label = page.getByText(name, { exact: true })
      const box = (await label.boundingBox())!
      expect(box.height, name).toBeLessThan(20)
    }
    await expect(page.getByRole('button', { name: 'Conservative' })).toBeVisible()
  })

  test('a skip link leads past the header to the main content', async ({ page }) => {
    await page.goto('/?inc=150000')
    await expect(page.getByLabel(INCOME_LABEL)).toBeVisible()
    await page.keyboard.press('Tab')
    const link = page.getByRole('link', { name: 'Skip to main content' })
    await expect(link).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main')).toBeFocused()
  })

  test('the place search announces how many results match', async ({ page }) => {
    await page.goto('/?inc=150000')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('8020')
    await expect(page.getByRole('status').filter({ hasText: /matching ZIPs?/ })).toBeVisible()
  })

  test('missing figures read No data in the ZIP card', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 20000 })
    await expect(page.getByText('N/A')).toHaveCount(0)
  })
})

test.describe('Tiny landscape', () => {
  test.use({ viewport: { width: 320, height: 256 }, hasTouch: true, isMobile: true })

  test('the sheet tab list stays inside the sheet', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
    await page.goto('/')
    await page.locator('[data-sheet-handle]').click()
    const tabs = page.getByRole('tablist', { name: 'Panel sections' })
    const sheet = await boxOf(page, '[aria-label="Results panel"]')
    const list = (await tabs.boundingBox())!
    expect(list.x + list.width).toBeLessThanOrEqual(sheet.x + sheet.width + 1)
  })
})
