import { test, expect } from './fixtures'

test.describe('Share links with partial or unknown data', () => {
  test('one failed neighbour state is named and the other counts stay', async ({ page }) => {
    await page.route('**/data/housing/VA.*', (route) => route.abort('connectionreset'))
    await page.goto('/#inc=95000&fst=MD&work=20024&mins=60')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 40000 })
    await expect(page.getByTestId('map-empty-state')).toContainText('Virginia could not be loaded', { timeout: 40000 })
    await expect(page.getByTestId('verdict')).not.toContainText('could not be loaded')
  })

  test('a compared ZIP in a state that is not open loads that state', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO&cmp=80202,21201')
    await page.getByRole('tab', { name: 'Compare' }).click()
    const table = page.getByRole('table', { name: /Compared ZIPs/ })
    await expect(table).toContainText('80202')
    await expect(table).toContainText('21201', { timeout: 20000 })
  })

  test('a ZIP that no data lists does not open the state its digits point at', async ({ page }) => {
    await page.goto('/?inc=95000&view=zip&zip=99999')
    await expect(page.getByLabel('Annual Income')).toHaveValue('95,000')
    await page.waitForTimeout(3000)
    await expect(page.getByRole('heading', { name: 'Alaska', level: 2 })).toHaveCount(0)
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    await expect(page.getByTestId('map')).toHaveAttribute('data-view', 'choropleth')
  })
})
