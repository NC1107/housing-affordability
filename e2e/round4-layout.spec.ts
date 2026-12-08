import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

const SHEET_VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
]

const sheet = (page: Page) => page.getByRole('region', { name: 'Results panel' })
const handle = (page: Page) => sheet(page).getByRole('button', { name: /results panel|income field/i })

async function canvasGap(page: Page) {
  return page.evaluate(() => {
    const container = document.querySelector('[data-testid="map"]')!.getBoundingClientRect()
    const canvas = document.querySelector('[data-testid="map"] canvas')!.getBoundingClientRect()
    return { width: Math.abs(container.width - canvas.width), height: Math.abs(container.height - canvas.height), top: Math.abs(container.top - canvas.top) }
  })
}

for (const viewport of SHEET_VIEWPORTS) {
  test.describe(`Map and sheet at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: true })

    test('the canvas fills its container after every snap and no sticky layer sits in the sheet', async ({ page }) => {
      await page.goto('/?inc=85000')
      await expect(page.getByTestId('map')).toHaveAttribute('data-map-ready', 'true', { timeout: 30000 })
      await page.mouse.move(20, 300)
      await page.mouse.move(40, 320)
      await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 20000 })
      for (const snap of ['half', 'full', 'half', 'peek'] as const) {
        const current = await sheet(page).getAttribute('data-snap')
        if (current !== snap) {
          if (snap === 'peek') await page.keyboard.press('Escape')
          else await handle(page).click()
        }
        await expect(sheet(page)).toHaveAttribute('data-snap', snap)
        await page.waitForTimeout(450)
        expect(await canvasGap(page), `canvas vs container at ${snap}`).toEqual({ width: 0, height: 0, top: 0 })
      }
      // A position:sticky layer inside the moving sheet left a stale white strip over the map in Chromium.
      await handle(page).click()
      const sticky = await sheet(page).evaluate((el) => [...el.querySelectorAll('*')].filter((e) => getComputedStyle(e).position === 'sticky').length)
      expect(sticky).toBe(0)
    })
  })
}

test.describe('Keyboard focus stays in view on a phone and a tablet', () => {
  for (const viewport of SHEET_VIEWPORTS) {
    test(`a full Tab sweep at ${viewport.width} only lands on visible controls`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.goto('/?inc=85000')
      await expect(page.getByTestId('sheet-peek')).toContainText('ZIPs', { timeout: 20000 })
      const offscreen: string[] = []
      const seen = new Set<string>()
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab')
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null
          if (!el || el === document.body) return null
          const r = el.getBoundingClientRect()
          const label = `${el.tagName.toLowerCase()}[${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24) ?? ''}]`
          const inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
          return { label, inView, rect: `${Math.round(r.left)},${Math.round(r.top)}` }
        })
        if (!info) continue
        seen.add(info.label)
        if (!info.inView) offscreen.push(`${info.label} at ${info.rect}`)
      }
      expect(offscreen).toEqual([])
      expect(seen.size).toBeGreaterThan(3)
    })
  }
})

test.describe('Content pages never scroll sideways at 360', () => {
  test.use({ viewport: { width: 360, height: 740 } })
  const PATHS = ['/methodology', '/sources', '/about', '/privacy', '/terms', '/glossary', '/metro', '/metro/baltimore-md', '/guide']
  for (const path of PATHS) {
    test(path, async ({ page }) => {
      await page.goto(path)
      const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
      expect(overflow.scroll).toBeLessThanOrEqual(overflow.client)
    })
  }
})

test.describe('The home page is exactly one screen', () => {
  const VIEWPORTS = [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]
  for (const viewport of VIEWPORTS) {
    test(`has no page scroll at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
      await page.goto('/?inc=85000')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const extent = await page.evaluate(() => ({ scroll: document.documentElement.scrollHeight, client: document.documentElement.clientHeight }))
      expect(extent.scroll).toBeLessThanOrEqual(extent.client)
      await page.mouse.wheel(0, 800)
      expect(await page.evaluate(() => window.scrollY)).toBe(0)
    })
  }

  test('the guide lives at /guide and the old /#guide link lands there', async ({ page }) => {
    await page.goto('/#guide')
    await expect(page).toHaveURL(/\/guide$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How AffordZip finds the ZIP codes you can afford')
    await expect(page.getByTestId('home-guide')).toContainText('lender maximum')
  })
})
