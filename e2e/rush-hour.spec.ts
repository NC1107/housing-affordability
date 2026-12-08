import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, setWorkZip, shareParams } from './helpers'

// The Los Angeles fixture has 90210 at 41 minutes, which the 1.64 index turns into 48, and 90265 at 55, which becomes 64.
const LA_WORK = '90012'

const countOf = async (page: Page) => {
  const text = (await page.getByTestId('commute-count').textContent()) ?? ''
  const match = text.match(/([\d,]+) ZIPs? with data/)
  if (!match) throw new Error(`No count in "${text}"`)
  return Number(match[1].replace(/,/g, ''))
}

const rushToggle = (page: Page) => page.getByTestId('rush-hour-toggle')

async function setLosAngelesWork(page: Page) {
  await page.goto('/')
  await setWorkZip(page, LA_WORK)
  await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
}

test.describe('Rush hour estimate', () => {
  test('is off by default and sits with the drive-time slider', async ({ page }) => {
    await setLosAngelesWork(page)
    await expect(rushToggle(page)).not.toBeChecked()
    await expect(page.getByLabel(/^Estimated drive time to work/)).toBeVisible()
    await expect(page.getByTestId('commute-count')).not.toContainText('rush hour')
  })

  test('turning it on narrows the commute filter and relabels the drive time', async ({ page }) => {
    await setLosAngelesWork(page)
    const slider = page.locator('#commute-minutes')
    await slider.fill('45')
    const before = await countOf(page)

    await rushToggle(page).check()
    await expect(page.getByTestId('rush-hour-area')).toHaveText('Area index 1.64')
    await expect(page.getByTestId('commute-count')).toContainText('45 minute rush hour drive')
    await expect(page.locator('label[for=commute-minutes]')).toContainText('Rush hour drive to work')
    expect(await countOf(page)).toBe(before - 1)

    await rushToggle(page).uncheck()
    expect(await countOf(page)).toBe(before)
  })

  test('keeps the slider maximum working: 55 minutes becomes 64 and falls out of a 60 minute filter', async ({ page }) => {
    await setLosAngelesWork(page)
    await page.locator('#commute-minutes').fill('60')
    const before = await countOf(page)
    await rushToggle(page).check()
    await expect(page.getByTestId('rush-hour-area')).toBeVisible()
    expect(await countOf(page)).toBeLessThan(before)
    await expect(page.locator('label[for=commute-minutes]')).toContainText('Rush hour drive to work: 60 min')
  })

  test('the ZIP card shows both times', async ({ page }) => {
    await page.goto(`/#inc=120000&view=zip&state=CA&zip=90210&work=${LA_WORK}&mins=60&rush=1`)
    const row = page.getByTestId('zip-detail').getByText('Drive to work').locator('..').locator('..')
    await expect(row).toContainText('41 min, about 48 at rush hour', { timeout: 30000 })
  })

  test('the ZIP card shows only the plain time while it is off', async ({ page }) => {
    await page.goto(`/#inc=120000&view=zip&state=CA&zip=90210&work=${LA_WORK}&mins=60`)
    const row = page.getByTestId('zip-detail').getByText('Drive to work').locator('..').locator('..')
    await expect(row).toContainText('41 min', { timeout: 30000 })
    await expect(row).not.toContainText('at rush hour')
  })

  test('says the times match where the area index is below our built-in slowness', async ({ page }) => {
    await page.goto('/#inc=120000&view=zip&state=CO&zip=80203&work=80202&mins=60&rush=1')
    const row = page.getByTestId('zip-detail').getByText('Drive to work').locator('..').locator('..')
    await expect(row).toContainText('about the same at rush hour', { timeout: 30000 })
  })

  test('a share link carries the switch and a visitor opening it gets it on', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await setLosAngelesWork(page)
    await rushToggle(page).check()
    await page.getByRole('button', { name: 'Share' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    const params = shareParams(copied)
    expect([params.get('work'), params.get('rush')]).toEqual([LA_WORK, '1'])

    const opened = await context.newPage()
    await opened.goto(copied)
    await expect(opened.getByTestId('rush-hour-toggle')).toBeChecked({ timeout: 30000 })
    await expect(opened.getByTestId('commute-count')).toContainText('rush hour drive', { timeout: 30000 })
  })

  test('a share link made with it off has no rush parameter', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await setLosAngelesWork(page)
    await page.getByRole('button', { name: 'Share' }).click()
    const params = shareParams(await page.evaluate(() => navigator.clipboard.readText()))
    expect(params.has('rush')).toBe(false)
  })

  test('falls back to the plain times with a note when the index file is not available', async ({ page }) => {
    await page.route('**/data/rush-hour.*.json', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }))
    await setLosAngelesWork(page)
    const before = await countOf(page)
    await rushToggle(page).check()
    await expect(page.getByTestId('rush-hour-message')).toBeVisible({ timeout: 20000 })
    expect(await countOf(page)).toBe(before)
  })

  test('is offered in guided setup next to the longest drive and carried to the map', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.removeItem('affordzip:onboarding-done'))
    await page.goto('/')
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(INCOME_LABEL).fill('120000')
    await dialog.getByLabel(INCOME_LABEL).blur()
    await dialog.getByLabel('State').selectOption('CA')
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where do you work?' })).toBeVisible()
    await expect(dialog.getByTestId('onboarding-rush-hour')).toBeDisabled()
    await dialog.getByLabel(/^Work location/).fill(LA_WORK)
    await dialog.getByRole('button', { name: 'Set', exact: true }).click()
    await dialog.getByTestId('onboarding-rush-hour').check()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where you stand' })).toBeVisible()
    await expect(dialog.getByRole('heading', { name: /at rush hour/ })).toBeVisible({ timeout: 30000 })
    await dialog.getByRole('button', { name: 'See the map' }).click()
    await expect(rushToggle(page)).toBeChecked()
  })
})
