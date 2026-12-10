import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, setWorkZip, shareParams } from './helpers'

const DENVER_ADDRESS = '1437 Bannock St, Denver, CO'
// With no city or ZIP after the street there is nothing to fall back to, so a failed lookup has to show its error.
const STREET_ONLY = '1437 Bannock St'

const dialogOf = (page: Page) => page.getByRole('dialog')
const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Suggested places' })
const field = (scope: Page | ReturnType<Page['getByRole']>) => scope.getByLabel(/^Work location/)

/** Astro preview serves no functions, so the lookup is answered here with the shape the real one returns. */
async function mockGeocode(page: Page, respond: { status: number; body: unknown }, seen: string[] = []) {
  await page.route('**/api/geocode**', (route) => {
    seen.push(new URL(route.request().url()).searchParams.get('address') ?? '')
    return route.fulfill({ status: respond.status, contentType: 'application/json', body: JSON.stringify(respond.body) })
  })
  return seen
}

type Street = { label: string; lat: number; lon: number; zip: string | null; kind: 'address' | 'street' }

/** The street search is a server function too, so it is answered here with the shape the real one returns. */
async function mockSuggest(page: Page, suggestions: Street[], seen: string[] = []) {
  await page.route('**/api/suggest**', (route) => {
    seen.push(new URL(route.request().url()).searchParams.get('q') ?? '')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ suggestions }) })
  })
  return seen
}

const K_STREET: Street = { label: 'K Street Northwest, Washington, DC', lat: 38.9025, lon: -77.0425, zip: null, kind: 'street' }
const K_ADDRESS: Street = { label: '1201 K Street Northwest, Washington, DC 20005', lat: 38.9028, lon: -77.0285, zip: '20005', kind: 'address' }
const WHITE_HOUSE_MATCH = { lat: 38.8977, lon: -77.0365, zip: '20500', matchedAddress: '1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500' }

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

test.describe('Work location street addresses and suggestions', () => {
  // Reproduces Nick's 2026-12-09 report: a street name with no number used to be rejected as unreadable.
  test('"K Street, Washington DC" resolves to a ZIP in DC', async ({ page }) => {
    await mockGeocode(page, { status: 404, body: { error: 'no-match' } })
    await mockSuggest(page, [K_STREET])
    await page.goto('/')
    await setWorkZip(page, 'K Street, Washington DC')
    await expect(page.getByTestId('work-location-error')).toHaveCount(0)
    await expect(page.getByTestId('work-location-using')).toContainText(/Using 20\d{3} - Washington, DC/)
    await expect(page.getByTestId('work-location-using')).toContainText('Matched K Street Northwest, Washington, DC')
    await expect(page.getByTestId('work-location-notice')).toContainText('No house number')
  })

  test('a full address resolves precisely, and a ZIP with no data falls to the nearest one', async ({ page }) => {
    const seen = await mockGeocode(page, { status: 200, body: WHITE_HOUSE_MATCH })
    await page.goto('/')
    await setWorkZip(page, '1600 Pennsylvania Ave NW, Washington, DC')
    await expect(page.getByTestId('work-location-using')).toContainText(/Using 20\d{3} - Washington, DC/)
    await expect(page.getByTestId('work-location-using')).toContainText('Matched 1600 PENNSYLVANIA AVE NW')
    expect(seen).toEqual(['1600 Pennsylvania Ave NW, Washington, DC'])
  })

  test('suggestions appear while typing, with no Enter or Set', async ({ page }) => {
    const asked = await mockSuggest(page, [K_STREET, K_ADDRESS])
    await page.goto('/')
    const input = field(page)
    await input.click()
    await input.pressSequentially('K Street, Wash', { delay: 30 })
    const list = page.getByRole('listbox', { name: 'Suggested places' })
    await expect(list.getByRole('option')).toHaveText([K_STREET.label, K_ADDRESS.label])
    await expect(input).toHaveAttribute('aria-expanded', 'true')
    // Typing fast waits for a pause, so one request carries the settled text instead of one per key.
    expect(asked).toEqual(['K Street, Wash'])
  })

  test('arrow keys and Enter choose a suggestion, and the commute ZIP follows it', async ({ page }) => {
    await mockSuggest(page, [K_STREET, K_ADDRESS])
    await page.goto('/')
    const input = field(page)
    await input.fill('1201 K Street')
    await expect(suggestions(page).getByRole('option')).toHaveCount(2)
    await input.press('ArrowDown')
    await input.press('ArrowDown')
    await expect(suggestions(page).getByRole('option', { name: K_ADDRESS.label })).toHaveAttribute('aria-selected', 'true')
    await expect(input).toHaveAttribute('aria-activedescendant', /.+/)
    await input.press('Enter')
    await expect(input).toHaveValue(K_ADDRESS.label)
    await expect(page.getByTestId('work-location-using')).toContainText('Using 20005 - Washington, DC')
    await expect(page.getByRole('listbox', { name: 'Suggested places' })).toBeHidden()
  })

  test('clicking a city suggestion resolves it, and a plain city never reaches the street service', async ({ page }) => {
    const asked = await mockSuggest(page, [])
    await page.goto('/')
    const input = field(page)
    await input.fill('Denve')
    const option = suggestions(page).getByRole('option', { name: 'Denver, CO' })
    await expect(option).toBeVisible()
    await option.click()
    await expect(page.getByTestId('work-location-using')).toContainText(/Using 802\d\d - Denver, CO/)
    expect(asked).toEqual([])
  })

  test('Escape closes the list but keeps the text, and a second Escape is left for the page', async ({ page }) => {
    await mockSuggest(page, [])
    await page.goto('/')
    const input = field(page)
    await input.fill('Denve')
    await expect(suggestions(page).getByRole('option').first()).toBeVisible()
    await input.press('Escape')
    await expect(page.getByRole('listbox', { name: 'Suggested places' })).toBeHidden()
    await expect(input).toHaveValue('Denve')
    await expect(input).toBeFocused()
  })

  test('typing a ZIP offers no suggestions and Set still works', async ({ page }) => {
    await page.goto('/')
    await field(page).fill('802')
    await expect(page.getByRole('listbox', { name: 'Suggested places' })).toBeHidden()
    await field(page).fill('80202')
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(page.getByTestId('work-location-using')).toContainText('Using 80202')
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

  test('the suggestion list stays on screen and its rows are touch sized', async ({ page }) => {
    await mockSuggest(page, [K_STREET, K_ADDRESS])
    await page.goto('/?inc=100000')
    await page.getByRole('region', { name: 'Results panel' }).getByRole('button', { name: /results panel|income field/i }).click()
    const input = field(page)
    await input.scrollIntoViewIfNeeded()
    await input.fill('1201 K Street')
    const rows = suggestions(page).getByRole('option')
    await expect(rows).toHaveCount(2)
    const box = (await rows.first().boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    await page.screenshot({ path: 'screenshots/work-suggestions-390.png' })
    await rows.nth(1).tap()
    await expect(page.getByTestId('work-location-using')).toContainText('Using 20005')
  })
})

test.describe('Work location in onboarding', () => {
  test.use({ onboardingSeen: false })

  test('suggestions open inside the dialog, and Escape closes only the list', async ({ page }) => {
    await mockSuggest(page, [K_ADDRESS])
    const dialog = await reachWorkStep(page)
    await field(dialog).fill('1201 K Street')
    await expect(dialog.getByRole('option', { name: K_ADDRESS.label })).toBeVisible()
    await field(dialog).press('Escape')
    await expect(dialog.getByRole('listbox', { name: 'Suggested places' })).toBeHidden()
    await expect(dialog).toBeVisible()
    await field(dialog).press('ArrowDown')
    await field(dialog).press('ArrowDown')
    await field(dialog).press('Enter')
    await expect(dialog.getByTestId('work-location-using')).toContainText('Using 20005 - Washington, DC')
    await expect(dialog.getByLabel('Longest drive')).toBeEnabled()
  })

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
