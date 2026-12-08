import { test, expect } from './fixtures'
import { mapOf, wakeMap } from './helpers'

const TILE_HOST = 'https://tiles.openfreemap.org/**'
const SHARE = '/#inc=95000&fst=TX&view=state&state=TX'

test.describe('Map does not depend on the basemap host', () => {
  test('a blocked tile host still shows the choropleth, with a notice', async ({ page }) => {
    await page.route(TILE_HOST, (route) => route.abort('connectionrefused'))
    await page.goto(SHARE)
    await wakeMap(page)
    await expect(page.getByTestId('static-map')).toHaveCount(0, { timeout: 20000 })
    await expect(mapOf(page)).toHaveAttribute('data-basemap', 'failed', { timeout: 20000 })
    await expect(mapOf(page)).toHaveAttribute('data-view', 'zip-polygons')
    await expect(page.getByTestId('basemap-notice')).toContainText('Base map unavailable')
  })

  test('a slow style host does not hold back the choropleth', async ({ page }) => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    await page.route(TILE_HOST, async (route) => {
      await gate
      await route.fallback()
    })
    await page.goto(SHARE)
    await wakeMap(page)
    await expect(page.getByTestId('static-map')).toHaveCount(0, { timeout: 20000 })
    await expect(mapOf(page)).toHaveAttribute('data-basemap', 'pending')
    await expect(mapOf(page)).toHaveAttribute('data-polygon-count', /^[1-9]\d*$/)
    release()
    await expect(mapOf(page)).toHaveAttribute('data-basemap', /on|failed/, { timeout: 20000 })
  })
})
