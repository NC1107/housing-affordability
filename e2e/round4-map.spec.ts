import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

/** Counts clearly coloured pixels (not the grey basemap or white) in a screenshot of the map, decoded in a scratch page. */
async function colouredPixels(page: Page): Promise<number> {
  const shot = await page.getByTestId('map').screenshot()
  const scratch = await page.context().newPage()
  try {
    return await scratch.evaluate(async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let count = 0
      for (let i = 0; i < data.length; i += 4) {
        if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 45) count++
      }
      return count
    }, shot.toString('base64'))
  } finally {
    await scratch.close()
  }
}

test.describe('Theme change without a basemap keeps the choropleth', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  for (const mode of ['blocked', 'hung'] as const) {
    test(`tiles ${mode}`, async ({ page }) => {
      await page.route('https://tiles.openfreemap.org/**', (route) => (mode === 'blocked' ? route.abort('failed') : new Promise(() => undefined)))
      await page.goto('/?inc=95000&view=state&state=MD')
      const map = page.getByTestId('map')
      await expect(map).toHaveAttribute('data-view', 'zip-polygons', { timeout: 30000 })
      await expect(map).toHaveAttribute('data-map-ready', 'true')
      if (mode === 'blocked') await expect(map).toHaveAttribute('data-basemap', 'failed', { timeout: 15000 })
      else await expect(map).toHaveAttribute('data-basemap', 'pending')
      await page.waitForTimeout(800)
      const before = await colouredPixels(page)
      expect(before).toBeGreaterThan(2000)

      await page.getByRole('button', { name: 'Dark theme' }).click()
      await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true')
      await page.waitForTimeout(800)
      expect(await colouredPixels(page)).toBeGreaterThan(2000)

      await page.getByRole('button', { name: 'Dark theme' }).click()
      await page.waitForTimeout(800)
      expect(await colouredPixels(page)).toBeGreaterThan(2000)
    })
  }

  test('an operating system theme change recolours in place too', async ({ page }) => {
    await page.route('https://tiles.openfreemap.org/**', (route) => route.abort('failed'))
    await page.goto('/?inc=95000&view=state&state=MD')
    const map = page.getByTestId('map')
    await expect(map).toHaveAttribute('data-basemap', 'failed', { timeout: 30000 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForTimeout(800)
    expect(await colouredPixels(page)).toBeGreaterThan(2000)
  })
})

test.describe('A basemap that failed to load comes back later', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('coming back online retries the style', async ({ page }) => {
    await page.route('https://tiles.openfreemap.org/**', (route) => route.abort('failed'))
    await page.goto('/?inc=95000&view=state&state=MD')
    const map = page.getByTestId('map')
    await expect(map).toHaveAttribute('data-basemap', 'failed', { timeout: 30000 })
    await page.unroute('https://tiles.openfreemap.org/**')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(map).toHaveAttribute('data-basemap', 'on', { timeout: 15000 })
    await expect(page.getByTestId('basemap-notice')).toHaveCount(0)
  })
})
