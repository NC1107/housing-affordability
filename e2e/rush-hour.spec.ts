import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, setWorkZip, shareParams } from './helpers'

// The Los Angeles fixture has route times of 41 minutes to 90210 and 55 to 90265.
// At index 1.64 and a bias of 1.4 those are 29 off-peak and 48 at rush hour, and 39 and 64.
const LA_WORK = '90012'

const countOf = async (page: Page) => {
  const text = (await page.getByTestId('commute-count').textContent()) ?? ''
  const match = text.match(/([\d,]+) ZIPs? with data/)
  if (!match) throw new Error(`No count in "${text}"`)
  return Number(match[1].replace(/,/g, ''))
}

const offPeak = (page: Page) => page.getByTestId('drive-time-choice-off-peak')
const rush = (page: Page) => page.getByTestId('drive-time-choice-rush-hour')
const driveRow = (page: Page) => page.getByTestId('zip-detail').getByText('Drive to work').locator('..').locator('..')

async function setLosAngelesWork(page: Page) {
  await page.goto('/')
  await setWorkZip(page, LA_WORK)
  await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
}

test.describe('Off-peak and rush hour drive times', () => {
  test('rush hour is the default and the choice sits with the drive-time slider', async ({ page }) => {
    await setLosAngelesWork(page)
    await expect(rush(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(offPeak(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByLabel(/^Estimated drive time to work/)).toBeVisible()
    await expect(page.getByTestId('commute-count')).toContainText('rush hour drive')
    await expect(page.getByTestId('rush-hour-area')).toHaveText('Area index 1.64')
  })

  test('choosing off-peak widens the commute filter: 41 route minutes is 48 at rush hour and 29 off-peak, and 55 is 64 and 39', async ({ page }) => {
    await setLosAngelesWork(page)
    await page.locator('#commute-minutes').fill('40')
    const atRush = await countOf(page)

    await offPeak(page).click()
    await expect(page.getByTestId('commute-count')).toContainText('40 minute off-peak drive')
    expect(await countOf(page)).toBe(atRush + 2)

    await rush(page).click()
    await expect(page.getByTestId('commute-count')).toContainText('40 minute rush hour drive')
    expect(await countOf(page)).toBe(atRush)
  })

  test('the slider stops at 40 minutes off-peak with a short reason, and at 60 at rush hour where the index is 1.64', async ({ page }) => {
    await setLosAngelesWork(page)
    const slider = page.locator('#commute-minutes')
    await expect(slider).toHaveAttribute('max', '60')
    await expect(page.getByTestId('drive-cap-note')).toHaveCount(0)
    await offPeak(page).click()
    await expect(slider).toHaveAttribute('max', '40')
    await expect(page.getByTestId('drive-cap-note')).toContainText('Tops out at 40 min')
    await expect(page.getByTestId('commute-count')).toContainText('40 minute off-peak drive')
    await rush(page).click()
    await expect(slider).toHaveAttribute('max', '60')
  })

  test('rush hour stops at 55 in Washington where the index is 1.31', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '20001')
    await expect(page.getByTestId('rush-hour-area')).toHaveText('Area index 1.31', { timeout: 20000 })
    await expect(page.locator('#commute-minutes')).toHaveAttribute('max', '55')
    await expect(page.getByTestId('drive-cap-note')).toContainText('Tops out at 55 min')
  })

  test('the ZIP card shows both times at rush hour', async ({ page }) => {
    await page.goto(`/#inc=120000&view=zip&state=CA&zip=90210&work=${LA_WORK}&mins=60`)
    await expect(driveRow(page)).toContainText('about 29 min off-peak, 48 at rush hour', { timeout: 30000 })
  })

  test('the ZIP card shows the same two times with off-peak chosen', async ({ page }) => {
    await page.goto(`/#inc=120000&view=zip&state=CA&zip=90210&work=${LA_WORK}&mins=60&rush=0`)
    await expect(driveRow(page)).toContainText('about 29 min off-peak, 48 at rush hour', { timeout: 30000 })
  })

  test('says the times match where no index applies', async ({ page }) => {
    await page.route('**/data/rush-hour.*.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ edition: 'test', year: 2024, nationalTti: 1.26, remainingTti: 1.12, areas: [['Other', 1.12]], runs: [] }) }),
    )
    await page.goto(`/#inc=120000&view=zip&state=CA&zip=90210&work=${LA_WORK}&mins=60`)
    await expect(driveRow(page)).toContainText('about 29 min off-peak, same at rush hour', { timeout: 30000 })
    await expect(page.getByTestId('rush-hour-area')).toHaveText('No rush hour data here')
  })

  test('a share link carries only an off-peak choice', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await setLosAngelesWork(page)
    await page.getByRole('button', { name: 'Share' }).click()
    const atRush = shareParams(await page.evaluate(() => navigator.clipboard.readText()))
    expect(atRush.get('work')).toBe(LA_WORK)
    expect(atRush.has('rush')).toBe(false)

    await offPeak(page).click()
    await page.getByRole('button', { name: 'Share' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(shareParams(copied).get('rush')).toBe('0')

    await page.goto('about:blank')
    await page.goto(copied)
    await expect(offPeak(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 })
    await expect(page.getByTestId('commute-count')).toContainText('off-peak drive', { timeout: 30000 })
  })

  test('a link made before the choice existed opens on rush hour', async ({ page }) => {
    await page.goto(`/#inc=120000&work=${LA_WORK}&mins=45`)
    await expect(rush(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 })
    await expect(page.getByTestId('commute-count')).toContainText('rush hour drive', { timeout: 30000 })
    await page.goto(`/#inc=120000&work=${LA_WORK}&mins=45&rush=1`)
    await expect(rush(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 })
  })

  test('falls back to off-peak times with a note when the index file is not available', async ({ page }) => {
    await page.route('**/data/rush-hour.*.json', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }))
    await page.goto('/')
    await setWorkZip(page, LA_WORK)
    await expect(page.getByTestId('rush-hour-message')).toBeVisible({ timeout: 20000 })
    await expect(page.getByTestId('commute-count')).toContainText('off-peak drive')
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
    await expect(dialog.getByTestId('onboarding-drive-time-choice-rush-hour')).toBeDisabled()
    await dialog.getByLabel(/^Work location/).fill(LA_WORK)
    await dialog.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(dialog.getByTestId('onboarding-drive-time-choice-rush-hour')).toHaveAttribute('aria-pressed', 'true')
    await dialog.getByTestId('onboarding-drive-time-choice-off-peak').click()
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where you stand' })).toBeVisible()
    await expect(dialog.getByRole('heading', { name: /off-peak/ })).toBeVisible({ timeout: 30000 })
    await dialog.getByRole('button', { name: 'See the map' }).click()
    await expect(offPeak(page)).toHaveAttribute('aria-pressed', 'true')
  })
})
