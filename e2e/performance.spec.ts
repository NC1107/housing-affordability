import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, typeIncome, wakeMap } from './helpers'

function trackRequests(page: Page): string[] {
  const urls: string[] = []
  page.on('request', (request) => urls.push(new URL(request.url()).pathname))
  return urls
}

const housingFiles = (urls: string[]) => urls.filter((url) => url.includes('/data/housing/')).map((url) => url.split('/').pop()!.split('.')[0])

test.describe('First view', () => {
  test('renders the shell, inputs, verdict and a static map before the map library loads', async ({ page }) => {
    const urls = trackRequests(page)
    await page.goto('/')

    await expect(page.getByLabel(INCOME_LABEL)).toBeVisible()
    await expect(page.getByText('Enter your income to see where you can afford').first()).toBeVisible()
    await expect(page.getByTestId('static-map')).toBeVisible()
    await expect(page.getByTestId('static-map').locator('path').first()).toBeVisible()
    await page.waitForLoadState('networkidle')

    expect(urls.filter((url) => /maplibre/.test(url)), 'map library or worker requested before any interaction').toEqual([])
    expect(urls.some((url) => url.includes('/data/us-states')), 'state outlines requested before the map was wanted').toBe(false)
    expect(housingFiles(urls), 'only the small national file is needed for the first view').toEqual(['national'])
    await expect(page.getByTestId('map')).toHaveCount(0)
  })

  test('the national file is small enough to leave the first view well under the transfer budget', async ({ page }) => {
    let size = 0
    page.on('response', async (response) => {
      if (response.url().includes('/data/housing/national')) size = (await response.body()).length
    })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    expect(size).toBeGreaterThan(0)
    expect(size).toBeLessThan(16 * 1024)
  })

  test('the first sign of a visitor loads the real map, which replaces the static one', async ({ page }) => {
    const urls = trackRequests(page)
    await page.goto('/')
    await expect(page.getByTestId('static-map')).toBeVisible()
    await wakeMap(page)
    await expect(page.getByTestId('map')).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await expect(page.getByTestId('static-map')).toHaveCount(0)
    expect(urls.some((url) => /maplibre/.test(url))).toBe(true)
    expect(urls.some((url) => url.includes('/data/us-states'))).toBe(true)
  })

  test('a share link with a view loads the map without any interaction', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('map')).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
  })
})

test.describe('Per-state data', () => {
  test('opening a state loads that state and its neighbors, not the whole country', async ({ page }) => {
    const urls = trackRequests(page)
    await page.goto('/?inc=90000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    await expect(page.getByTestId('map')).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    await page.waitForLoadState('networkidle')

    const loaded = housingFiles(urls)
    expect(loaded).toContain('CO')
    expect(loaded).toContain('national')
    for (const far of ['CA', 'NY', 'FL', 'TX', 'search']) expect(loaded, `${far} is nowhere near Colorado`).not.toContain(far)
  })

  test('the ZIP search index loads only once the search box is used', async ({ page }) => {
    const urls = trackRequests(page)
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    expect(housingFiles(urls)).not.toContain('search')

    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('Denver')
    await expect(page.getByRole('listbox', { name: 'Matching ZIPs' }).getByRole('option').first()).toContainText('Denver', { timeout: 20000 })
    expect(housingFiles(urls)).toContain('search')
  })

  test('picking a searched ZIP opens its state and then the ZIP', async ({ page }) => {
    await page.goto('/?inc=120000')
    const search = page.getByRole('combobox', { name: 'Jump to a ZIP' })
    await search.fill('80202')
    await page.getByRole('listbox', { name: 'Matching ZIPs' }).getByRole('option').first().click()
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 }).or(page.getByRole('heading', { name: /80202/ })).first()).toBeVisible({ timeout: 20000 })
    await expect(page.getByTestId('map')).toHaveAttribute('data-view', /zip-/, { timeout: 20000 })
  })

  test('national counts show a loading state until the tier inputs arrive and never a partial number', async ({ page }) => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/data/housing/tiers.*', async (route) => {
      await gate
      await route.continue()
    })

    await page.goto('/')
    await typeIncome(page, '100000')
    await expect(page.getByTestId('verdict')).toContainText('Loading housing data', { timeout: 20000 })
    await expect(page.getByTestId('verdict')).not.toContainText(/\d ZIPs/)

    release()
    await expect(page.getByTestId('verdict')).toContainText(/of [\d,]+ ZIPs with home value data nationwide/, { timeout: 20000 })
  })

  test('a share link restores a ZIP from its own state file', async ({ page }) => {
    await page.goto('/?inc=120000&view=zip&state=CO&zip=80202')
    await expect(page.getByRole('heading', { name: /80202/ }).first()).toBeVisible({ timeout: 20000 })
  })
})
