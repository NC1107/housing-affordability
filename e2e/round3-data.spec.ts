import { test, expect } from './fixtures'
import { INCOME_LABEL } from './helpers'

test.describe('Share links and failed loads', () => {
  test('a share link opened in a tab already on AffordZip is applied', async ({ page }) => {
    await page.goto('/#inc=50000&fst=TX')
    await expect(page.getByLabel(INCOME_LABEL)).toHaveValue('50,000')
    await page.goto('/#inc=200000&fst=CA&view=state&state=CA')
    await expect(page.getByLabel(INCOME_LABEL)).toHaveValue('200,000', { timeout: 20000 })
    await expect(page.getByRole('heading', { name: 'California', level: 2 })).toBeVisible({ timeout: 20000 })
  })

  test('a failed state file is retried and the commute view never contradicts itself meanwhile', async ({ page }) => {
    let failures = 1
    await page.route('**/data/housing/VA.*', (route) => {
      if (failures > 0) {
        failures -= 1
        return route.abort('connectionreset')
      }
      return route.continue()
    })
    await page.goto('/#inc=95000&fst=MD&work=20024&mins=60')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 30000 })
    await expect(page.getByTestId('commute-count')).not.toContainText(/^0 /)
    await expect(page.getByText('Housing data could not be loaded').first()).toBeHidden()
  })

  test('while data is unavailable the view says so instead of showing empty-state counts', async ({ page }) => {
    await page.route('**/data/housing/VA.*', (route) => route.abort('connectionreset'))
    await page.goto('/#inc=95000&fst=VA&view=state&state=VA')
    await expect(page.getByText('Housing data could not be loaded').first()).toBeVisible({ timeout: 30000 })
    await expect(page.getByText(/No ZIPs with home value data/)).toHaveCount(0)
    await page.unroute('**/data/housing/VA.*')
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByTestId('verdict')).toContainText(/of [\d,]+ ZIPs with home value data in Virginia/, { timeout: 30000 })
  })

  test('a link whose drive-time filter is dropped still opens its state', async ({ page }) => {
    await page.route('**/data/commute/meta.json', (route) => route.abort('connectionreset'))
    await page.goto('/#inc=95000&fst=MD&work=20001&mins=30&view=state&state=MD')
    await expect(page.getByRole('heading', { name: 'Maryland', level: 2 })).toBeVisible({ timeout: 30000 })
  })
})
