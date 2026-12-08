import { test, expect } from './fixtures'
import { wakeMap } from './helpers'

const MAP_CHUNK = /\/_astro\/MapCanvas[^/]*\.js/

test.describe('Map chunk fails to load', () => {
  test('the panels keep working and Retry brings the map back', async ({ page }) => {
    await page.route(MAP_CHUNK, (route) => route.abort('internetdisconnected'))
    await page.goto('/?inc=150000&view=state&state=CO')
    await wakeMap(page)

    const notice = page.getByTestId('map-load-error')
    await expect(notice).toContainText('The map could not load. Check your connection.')
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible()

    await page.unroute(MAP_CHUNK)
    await notice.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByTestId('map').locator('canvas').first()).toBeVisible({ timeout: 30000 })
    await expect(notice).toHaveCount(0)
  })

  test('the map retries on its own when the connection returns', async ({ page }) => {
    await page.route(MAP_CHUNK, (route) => route.abort('internetdisconnected'))
    await page.goto('/?inc=150000&view=state&state=CO')
    await wakeMap(page)
    await expect(page.getByTestId('map-load-error')).toBeVisible()

    await page.unroute(MAP_CHUNK)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.getByTestId('map').locator('canvas').first()).toBeVisible({ timeout: 30000 })
    await expect(page.getByTestId('map-load-error')).toHaveCount(0)
  })
})
