import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { mapOf as map } from './helpers'

const WIDE = { width: 1440, height: 900 }

/** Visible controls smaller than the minimum target, ignoring links that sit inside a sentence. */
async function undersizedTargets(page: Page, minimum: number) {
  return page.evaluate((min) => {
    const selector = 'button, a[href], input:not([type=hidden]), select, textarea, [role=tab], [role=option]'
    const found: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (el.closest('[inert], [hidden], .sr-only, .maplibregl-map, [role=dialog][aria-hidden=true]')) continue
      const style = getComputedStyle(el)
      if (style.visibility === 'hidden' || style.display === 'none') continue
      if (el.matches('input[type=checkbox], input[type=radio], input[type=range]') && el.closest('label')) continue
      if (el.matches('a') && el.closest('p, li > span')) continue
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      // A tip's touch target is its ::after box, so measure that too.
      const after = getComputedStyle(el, '::after')
      const width = Math.max(rect.width, parseFloat(after.width) || 0)
      const height = Math.max(rect.height, parseFloat(after.height) || 0)
      if (width < min - 0.5 || height < min - 0.5) found.push(`${el.tagName.toLowerCase()}[${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24) ?? ''}] ${Math.round(width)}x${Math.round(height)}`)
    }
    return found
  }, minimum)
}

test.describe('Keyboard and structure', () => {
  test.use({ viewport: WIDE })

  test('headings never skip a level and there is one h1 and one main', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 20000 })
    const levels = await page.evaluate(() =>
      [...document.querySelectorAll('h1, h2, h3, h4')].filter((h) => (h as HTMLElement).offsetParent !== null).map((h) => Number(h.tagName[1])),
    )
    expect(levels.filter((l) => l === 1)).toHaveLength(1)
    levels.reduce((previous, level) => {
      expect(level - previous, `heading level ${level} after ${previous}`).toBeLessThanOrEqual(1)
      return level
    }, 0)
    expect(await page.getByRole('main').count()).toBe(1)
  })

  test('the Area tabs swap their panel and arrow keys move between them', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    const tabs = page.getByRole('tablist', { name: 'Area views' })
    const panel = page.getByRole('tabpanel')
    await expect(panel).toHaveCount(1)
    await expect(panel).toContainText('Comfortable Price')
    await tabs.getByRole('tab', { name: 'Summary' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(tabs.getByRole('tab', { name: 'ZIPs' })).toBeFocused()
    await expect(panel).toHaveCount(1)
    await expect(panel.getByRole('list', { name: 'ZIP codes' })).toBeVisible()
    await expect(panel).not.toContainText('Comfortable Price')
    await page.keyboard.press('ArrowRight')
    await expect(tabs.getByRole('tab', { name: 'Compare' })).toHaveAttribute('aria-selected', 'true')
    await expect(panel).toContainText('Add your current ZIP')
    await expect(panel.getByRole('list', { name: 'ZIP codes' })).toHaveCount(0)
    await page.keyboard.press('Home')
    await expect(panel).toContainText('Comfortable Price')
  })

  test('every control is at least 24px, footer links included', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    expect(await undersizedTargets(page, 24)).toEqual([])
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    expect(await undersizedTargets(page, 24)).toEqual([])
  })

  test('a ZIP can be picked, reviewed and left with the keyboard alone', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const row = page.locator('[data-zip-row]').first()
    const zip = (await row.getAttribute('data-zip-row'))!
    await row.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: zip, exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    await expect(page.locator(`[data-zip-row="${zip}"]`)).toBeFocused()
  })

  test('the ZIP search is a combobox that opens a result with Enter', async ({ page }) => {
    await page.goto('/?inc=150000')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('80202')
    await expect(page.getByRole('option', { name: /80202/ })).toBeVisible({ timeout: 20000 })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('zip-detail')).toContainText('80202')
    await expect(map(page)).toBeVisible()
  })
})

test.describe('Top bar', () => {
  for (const width of [768, 900, 1024, 1100, 1280]) {
    test(`at ${width}px nothing overflows, wraps or overlaps`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/?inc=150000&view=state&state=CO')
      await expect(page.getByRole('heading', { name: 'Colorado', level: 2 }).or(page.getByRole('button', { name: /Area/ }).first()).first()).toBeVisible({ timeout: 20000 })
      const header = page.getByRole('banner')
      const metrics = await header.evaluate((el) => {
        const own = el.getBoundingClientRect()
        const boxes = [...el.querySelectorAll<HTMLElement>('h1, nav button, [role=combobox], a[href="/glossary"], button')]
          .filter((n) => n.offsetParent !== null)
          .map((n) => ({ name: (n.getAttribute('aria-label') ?? n.textContent ?? n.tagName).trim().slice(0, 20), ...n.getBoundingClientRect().toJSON() }))
        return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, top: own.top, bottom: own.bottom, boxes }
      })
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth)
      for (const box of metrics.boxes) {
        expect(box.top, box.name).toBeGreaterThanOrEqual(metrics.top - 0.5)
        expect(box.bottom, box.name).toBeLessThanOrEqual(metrics.bottom + 0.5)
        expect(box.right, box.name).toBeLessThanOrEqual(width + 0.5)
      }
      const flat = metrics.boxes.filter((b) => b.name !== '')
      for (let i = 0; i < flat.length; i++) {
        for (let j = i + 1; j < flat.length; j++) {
          const a = flat[i]
          const b = flat[j]
          const overlaps = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
          expect(overlaps, `${a.name} overlaps ${b.name}`).toBe(false)
        }
      }
    })
  }
})

test.describe('Drawer', () => {
  test.use({ viewport: { width: 1024, height: 800 } })

  test('Escape closes it from anywhere, but a tip keeps its own Escape', async ({ page }) => {
    // While the drawer is still sliding in, the tip moves out from under the pointer and closes itself.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/?inc=150000&view=state&state=CO')
    const drawer = page.locator('#area-drawer')
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await page.locator('#step-area').click()
    await expect(drawer).not.toHaveAttribute('inert', '')
    await page.locator('#annual-income').focus()
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveAttribute('inert', '')

    await page.locator('#step-area').click()
    await expect(drawer).not.toHaveAttribute('inert', '')
    const tip = drawer.getByRole('button', { name: 'About Comfortable price' })
    await tip.hover()
    await expect(page.getByRole('tooltip').filter({ visible: true })).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tooltip').filter({ visible: true })).toHaveCount(0)
    await expect(drawer).not.toHaveAttribute('inert', '')
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveAttribute('inert', '')
  })
})

test.describe('Phone', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true })
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
  })

  const sheet = (page: Page) => page.getByRole('region', { name: 'Results panel' })
  const handle = (page: Page) => sheet(page).getByRole('button', { name: /results panel|income field/i })

  test('primary controls are 44px on touch in every sheet tab', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
    await handle(page).click()
    for (const tab of ['You', 'Areas', 'Options']) {
      await page.getByRole('tab', { name: tab }).click()
      expect(await undersizedTargets(page, 44), tab).toEqual([])
    }
  })

  test('a ZIP pick leaves the picked ZIP visible above the half-height sheet', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
    await handle(page).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByLabel('Sort by').selectOption({ label: 'ZIP code' })
    await page.locator('[data-zip-row]').first().click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    const mapBox = (await map(page).boundingBox())!
    const sheetBox = (await sheet(page).boundingBox())!
    const inset = Number(await map(page).getAttribute('data-inset-bottom'))
    expect(Math.abs(inset - (mapBox.y + mapBox.height - sheetBox.y))).toBeLessThanOrEqual(2)
  })

  test('the full table fits the phone and keeps the sheet usable', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 30000 })
    await handle(page).click()
    await page.getByRole('tab', { name: 'Areas' }).click()
    await page.getByRole('button', { name: 'Expand View' }).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'full')
    const table = sheet(page).getByRole('table', { name: /full view/ })
    await expect(table.locator('tbody tr').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const tableBox = (await table.locator('xpath=..').boundingBox())!
    expect(tableBox.x + tableBox.width).toBeLessThanOrEqual(390)
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek')
  })
})
