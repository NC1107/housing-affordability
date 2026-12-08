import { test, expect } from './fixtures'
import { takeHomeMonthly } from './helpers'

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
    const work = dialog.getByLabel(/^Work location/)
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

  test('a home ZIP with a local income tax adds a line to the take-home breakdown and lowers take-home', async ({ page }) => {
    await page.goto('/?inc=150000&fst=MD')
    const without = await takeHomeMonthly(page)
    await expect(page.getByTestId('local-income-tax-note')).toContainText('Not included: Maryland county tax')
    await page.goto('/?inc=150000&fst=MD&cur=21201')
    await expect(page.getByTestId('take-home')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: /Show tax breakdown/ }).click()
    await expect(page.getByTestId('take-home')).toContainText('Local income tax (Baltimore City', { timeout: 20000 })
    expect(await takeHomeMonthly(page)).toBeLessThan(without)
  })

  test('a curated age-restricted ZIP says so on its detail card', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=AZ&zip=85373')
    await expect(page.getByTestId('age-restricted-note')).toContainText('55+')
  })

  test('an older-population ZIP says so without claiming an age restriction', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=AZ&zip=85118')
    await expect(page.getByTestId('older-population-note')).toContainText('Older population: median age 65 or more')
    await expect(page.getByTestId('age-restricted-note')).toHaveCount(0)
  })
})
