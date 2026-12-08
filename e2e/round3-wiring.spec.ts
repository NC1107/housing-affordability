import { test, expect } from './fixtures'

const dialogOf = (page: import('playwright/test').Page) => page.getByRole('dialog')
const PRICE = /Comfortable price[\s\S]*?(\$[\d,]+)/

test.describe('Onboarding and the map agree on tax state', () => {
  test.use({ onboardingSeen: false })

  test('with no state chosen, the work ZIP sets the state tax in both places', async ({ page }) => {
    await page.goto('/')
    const dialog = dialogOf(page)
    await dialog.getByLabel('Annual income (before tax)').fill('140000')
    await dialog.getByLabel('Annual income (before tax)').blur()
    await dialog.getByLabel('State', { exact: true }).selectOption('skip')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Rent or buy' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where do you work?' })).toBeVisible()
    const work = dialog.getByLabel(/Work ZIP/)
    await work.fill('20024')
    await work.blur()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where you stand' })).toBeVisible()
    await expect(dialog.getByRole('img', { name: /Share of ZIPs/ })).toBeVisible({ timeout: 20000 })
    const inDialog = (await dialog.innerText()).match(PRICE)?.[1]
    expect(inDialog).toBeTruthy()

    await dialog.getByRole('button', { name: 'See the map' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('main')).toContainText(inDialog!, { timeout: 20000 })
  })
})

test.describe('Share links and guide links', () => {
  test('compared ZIPs ride along in a share link and come back on load', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO&cmp=80202,80301')
    await page.getByRole('tab', { name: 'Compare' }).click()
    const table = page.getByRole('table', { name: /Compared ZIPs/ })
    await expect(table).toContainText('80202')
    await expect(table).toContainText('80301')
  })

  test('a flagged home ZIP adds the local income tax note to the take-home breakdown', async ({ page }) => {
    await page.goto('/?inc=150000&fst=MD&cur=20601')
    await page.getByRole('button', { name: /Show tax breakdown/ }).click()
    await expect(page.getByTestId('local-income-tax-note')).toContainText('Maryland counties')
  })

  test('a ZIP with an older population says so without claiming an age restriction', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=AZ&zip=85118')
    await expect(page.getByTestId('age-restricted-note')).toContainText('Median resident age 65 or older')
    await expect(page.getByTestId('age-restricted-note')).not.toContainText('Age-restricted')
  })
})
