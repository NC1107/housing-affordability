import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, setWorkZip, shareParams } from './helpers'

const DENVER_ADDRESS = '1437 Bannock St, Denver, CO'
// With no city or ZIP after the street there is nothing to fall back to, so a failed lookup has to show its error.
const STREET_ONLY = '1437 Bannock St'

const dialogOf = (page: Page) => page.getByRole('dialog')
const field = (scope: Page | ReturnType<Page['getByRole']>) => scope.getByLabel(/^Work location/)

/** Astro preview serves no functions, so the lookup is answered here with the shape the real one returns. */
async function mockGeocode(page: Page, respond: { status: number; body: unknown }, seen: string[] = []) {
  await page.route('**/api/geocode**', (route) => {
    seen.push(new URL(route.request().url()).searchParams.get('address') ?? '')
    return route.fulfill({ status: respond.status, contentType: 'application/json', body: JSON.stringify(respond.body) })
  })
  return seen
}

const DENVER_MATCH = { lat: 39.7392, lon: -104.9903, zip: '80202', matchedAddress: '1437 BANNOCK ST, DENVER, CO, 80202' }

async function reachWorkStep(page: Page) {
  await page.goto('/')
  const dialog = dialogOf(page)
  await dialog.getByLabel(INCOME_LABEL).fill('120000')
  await dialog.getByLabel(INCOME_LABEL).blur()
  await dialog.getByLabel('State').selectOption('CO')
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await expect(dialog.getByRole('heading', { name: 'Where do you work?' })).toBeVisible()
  return dialog
}

test.describe('Work location in the panel', () => {
  test('a ZIP resolves with no request to the address service', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 200, body: DENVER_MATCH })
    await page.goto('/')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('work-location-using')).toContainText('Using 80202 - Denver, CO')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    expect(seen).toEqual([])
  })

  test('a city resolves from the shipped data without any request to the address service', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 200, body: DENVER_MATCH })
    await page.goto('/')
    await setWorkZip(page, 'Denver, CO')
    await expect(page.getByTestId('work-location-using')).toContainText(/Using 802\d\d - Denver, CO/)
    expect(seen).toEqual([])
  })

  test('an address the Census file does not know falls back to the ZIP typed after it', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 404, body: { error: 'no-match' } })
    await page.goto('/')
    await setWorkZip(page, '1 Unlisted Way, Denver, CO 80202')
    await expect(page.getByTestId('work-location-using')).toContainText('Using 80202 - Denver, CO')
    await expect(page.getByTestId('work-location-notice')).toHaveText('Street not found, so this uses the ZIP code in the address.')
    await expect(page.getByTestId('work-location-error')).toHaveCount(0)
    expect(seen).toEqual(['1 Unlisted Way, Denver, CO 80202'])
  })

  test('an ambiguous city asks which one, then uses the choice', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, 'Springfield')
    const choices = page.getByTestId('work-location-choices')
    await expect(choices).toBeVisible()
    await expect(choices.getByRole('button', { name: 'Springfield, MA' })).toBeFocused()
    await choices.getByRole('button', { name: 'Springfield, OH' }).click()
    await expect(page.getByTestId('work-location-using')).toContainText(/Using \d{5} - Springfield, OH/)
    await expect(choices).toHaveCount(0)
  })

  test('a street address is looked up through the same-origin endpoint and shows what it matched', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 200, body: DENVER_MATCH })
    await page.goto('/')
    await setWorkZip(page, DENVER_ADDRESS)
    await expect(page.getByTestId('work-location-using')).toContainText('Using 80202 - Denver, CO')
    await expect(page.getByTestId('work-location-using')).toContainText('Matched 1437 BANNOCK ST, DENVER, CO, 80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    expect(seen).toEqual([DENVER_ADDRESS])
  })

  test('the typed address never reaches the address bar, storage or a share link', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await mockGeocode(page, { status: 200, body: DENVER_MATCH })
    await page.goto('/')
    await setWorkZip(page, DENVER_ADDRESS)
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: 'Share' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(shareParams(copied).get('work')).toBe('80202')
    const everywhere = [copied, page.url(), await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))].join('\n')
    expect(everywhere).not.toMatch(/bannock/i)
  })

  test('an address with no match says so and suggests a city or ZIP', async ({ page }) => {
    await mockGeocode(page, { status: 404, body: { error: 'no-match' } })
    await page.goto('/')
    await setWorkZip(page, '99999 Nowhere Ln')
    const alert = page.getByTestId('work-location-error')
    await expect(alert).toContainText('could not find that address')
    await expect(alert).toContainText('city or the ZIP')
    await expect(field(page)).toHaveAttribute('aria-invalid', 'true')
  })

  test('a failed lookup says the earlier location is still in use and drops the old matched address', async ({ page }) => {
    await page.route('**/api/geocode**', (route) =>
      route.request().url().includes('Nowhere')
        ? route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
        : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DENVER_MATCH) }),
    )
    await page.goto('/')
    await setWorkZip(page, DENVER_ADDRESS)
    await expect(page.getByTestId('work-location-using')).toContainText('Matched 1437 BANNOCK')
    await setWorkZip(page, '99999 Nowhere Ln')
    await expect(page.getByTestId('work-location-error')).toBeVisible()
    await expect(page.getByTestId('work-location-using')).toHaveText('Still using 80202 - Denver, CO')
  })

  test('a Census outage says the lookup is unavailable and suggests a city or ZIP, and the field still works', async ({ page }) => {
    await mockGeocode(page, { status: 502, body: { error: 'unavailable' } })
    await page.goto('/')
    await setWorkZip(page, STREET_ONLY)
    await expect(page.getByTestId('work-location-error')).toContainText('not available right now')
    await expect(page.getByTestId('work-location-error')).toContainText('city or the ZIP')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('work-location-using')).toContainText('Using 80202')
    await expect(page.getByTestId('work-location-error')).toHaveCount(0)
  })

  test('a place that does not exist and a ZIP that is not in the data both explain themselves', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, 'Zzyzx Qwerty')
    await expect(page.getByTestId('work-location-error')).toContainText('could not find "Zzyzx Qwerty"')
    await setWorkZip(page, '00000')
    await expect(page.getByTestId('work-location-error')).toContainText('ZIP 00000 is not in our data')
  })

  test('clearing the field removes the work location', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: 'Clear work location' }).click()
    await expect(field(page)).toHaveValue('')
    await expect(page.getByTestId('commute-count')).toHaveCount(0)
    await expect(field(page)).toBeFocused()
  })
})

test.describe('Work location on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })

  test('the field and its Set button are at least 44px tall and resolve a city', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/?inc=100000')
    await page.getByRole('region', { name: 'Results panel' }).getByRole('button', { name: /results panel|income field/i }).click()
    const input = field(page)
    await input.scrollIntoViewIfNeeded()
    expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect((await page.getByRole('button', { name: 'Set', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await input.fill('Denver, CO')
    await input.press('Enter')
    await expect(page.getByTestId('work-location-using')).toContainText(/Using 802\d\d - Denver, CO/)
  })
})

test.describe('Work location in onboarding', () => {
  test.use({ onboardingSeen: false })

  test('is labelled, accepts a ZIP, and shows what it is using', async ({ page }) => {
    const dialog = await reachWorkStep(page)
    await expect(field(dialog)).toHaveAttribute('placeholder', 'Address, city or ZIP')
    await field(dialog).fill('80202')
    await field(dialog).press('Enter')
    await expect(dialog.getByTestId('work-location-using')).toContainText('Using 80202 - Denver, CO')
    await expect(dialog.getByLabel('Longest drive')).toBeEnabled()
  })

  test('accepts a city', async ({ page }) => {
    const dialog = await reachWorkStep(page)
    await field(dialog).fill('Denver CO')
    await dialog.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(dialog.getByTestId('work-location-using')).toContainText(/Using 802\d\d - Denver, CO/)
    await expect(dialog.getByLabel('Longest drive')).toBeEnabled()
  })

  test('asks which place when a city name is ambiguous', async ({ page }) => {
    const dialog = await reachWorkStep(page)
    await field(dialog).fill('Springfield')
    await field(dialog).press('Enter')
    await expect(dialog.getByTestId('work-location-choices')).toBeVisible()
    await dialog.getByRole('button', { name: 'Springfield, MA' }).click()
    await expect(dialog.getByTestId('work-location-using')).toContainText('Springfield, MA')
    await expect(dialog.getByLabel('Longest drive')).toBeEnabled()
  })

  test('accepts a street address and carries only the ZIP to the map', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 200, body: DENVER_MATCH })
    const dialog = await reachWorkStep(page)
    await field(dialog).fill(DENVER_ADDRESS)
    await field(dialog).press('Enter')
    await expect(dialog.getByTestId('work-location-using')).toContainText('Using 80202 - Denver, CO')
    expect(seen).toEqual([DENVER_ADDRESS])
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: /within 45 minutes of 80202/ })).toBeVisible({ timeout: 20000 })
    await dialog.getByRole('button', { name: 'See the map' }).click()
    await expect(field(page)).toHaveValue('80202')
  })

  test('shows the lookup failure inside the dialog and stays usable', async ({ page }) => {
    await mockGeocode(page, { status: 504, body: { error: 'unavailable' } })
    const dialog = await reachWorkStep(page)
    await field(dialog).fill(STREET_ONLY)
    await field(dialog).press('Enter')
    await expect(dialog.getByTestId('work-location-error')).toContainText('city or the ZIP')
    await expect(dialog.getByLabel('Longest drive')).toBeDisabled()
    await field(dialog).fill('80202')
    await field(dialog).press('Enter')
    await expect(dialog.getByLabel('Longest drive')).toBeEnabled()
  })
})
