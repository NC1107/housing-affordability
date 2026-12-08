import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

const COMMUTE_NOTE = "Estimated from OpenStreetMap routing without traffic. Times run longer than mapping apps' no-traffic estimates and shorter than rush hour."

async function runIncomeSearch(page: Page) {
  await page.getByRole('button', { name: /search by income/i }).click()
  await expect(page.getByText('National Housing Data')).toBeVisible({ timeout: 20000 })
  await expect(page.getByText('Data Coverage')).toBeVisible({ timeout: 20000 })
}

async function setWorkZip(page: Page, zip: string) {
  await page.getByLabel(/Work ZIP code/).fill(zip)
  await page.getByRole('button', { name: 'Set', exact: true }).click()
}

const map = (page: Page) => page.getByTestId('map')

test.describe('App loads and renders', () => {
  test('shows header and search controls', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('h1')).toHaveText('AffordZip')
    await expect(page.getByText('Enter your income to see which ZIPs fit your budget.')).toBeVisible()
    await expect(page.getByLabel(/Work ZIP code/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Search by Income' })).toBeVisible()
  })

  test('renders a MapLibre map with OpenFreeMap attribution', async ({ page }) => {
    await page.goto('/')
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible()
    const attribution = page.locator('.maplibregl-ctrl-attrib')
    await expect(attribution).toContainText('OpenFreeMap')
    await expect(attribution).toContainText('OpenMapTiles')
    await expect(attribution).toContainText('OpenStreetMap')
    await expect(attribution.getByText('contributors')).toHaveCount(0)
  })

  test('has no Geoapify traces, API key prompt or Leaflet', async ({ page }) => {
    const requests: string[] = []
    page.on('request', (req) => requests.push(req.url()))
    await page.goto('/')
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    expect(requests.filter((url) => /geoapify/i.test(url))).toHaveLength(0)
    await expect(page.getByText(/API key/i)).toHaveCount(0)
    await expect(page.locator('.leaflet-container')).toHaveCount(0)
    const html = await page.content()
    expect(html).not.toMatch(/geoapify/i)
  })

  test('page loads without console errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
    await page.goto('/')
    await expect(map(page)).toHaveAttribute('data-map-ready', 'true', { timeout: 20000 })
    expect(errors).toEqual([])
  })
})

test.describe('Income search flow', () => {
  test('income search shows the state choropleth and national data', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth')
    await expect(page.getByRole('region', { name: 'Map legend' })).toContainText('Share of ZIPs affordable or stretch')
    await expect(page.getByText('ZIP Codes', { exact: true })).toBeVisible()
    await expect(page.getByText('Median Home Value', { exact: true })).toBeVisible()
    await expect(page.getByText('Median Rent', { exact: true })).toBeVisible()
  })

  test('shows all summary cards including both budgets', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await expect(page.getByText('Data Coverage')).toBeVisible()
    await expect(page.getByText('Affordable ZIPs')).toBeVisible()
    await expect(page.getByText('Lender max (43% DTI)', { exact: true })).toBeVisible()
    await expect(page.getByText('Comfortable Price', { exact: true })).toBeVisible()
  })

  test('drilling into a state shows ZIP polygons, the legend and a ZIP info box', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    await expect(page.getByText('Colorado Housing Data')).toBeVisible({ timeout: 20000 })
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    expect(Number(await map(page).getAttribute('data-polygon-count'))).toBeGreaterThan(300)
    const legend = page.getByRole('region', { name: 'Map legend' })
    await expect(legend).toContainText('Affordable')
    await expect(legend).toContainText('within 30% of take-home')
    await expect(legend).toContainText('lender max')
    await expect(page.getByRole('dialog')).toContainText('80202')
    await page.getByRole('button', { name: 'Close ZIP info' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('back to all states returns to the choropleth', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByText('Colorado Housing Data')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: /All states/ }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth')
  })
})

test.describe('Affordability form and take-home pay', () => {
  test('can change annual income', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel('Annual Income')
    await income.fill('75000')
    await income.blur()
    await expect(income).toHaveValue('75,000')
    await expect(page.getByText('Monthly gross:')).toBeVisible()
  })

  test('shows estimated take-home with state tax not included until a state is known', async ({ page }) => {
    await page.goto('/')
    const takeHome = page.getByTestId('take-home')
    await expect(takeHome).toContainText('Estimated take-home')
    await expect(takeHome).toContainText('State income tax')
    await expect(takeHome).toContainText('not included')
  })

  test('picking a state of residence adds state income tax and lowers take-home', async ({ page }) => {
    await page.goto('/')
    const monthly = async () =>
      Number(((await page.getByTestId('take-home').locator('.font-semibold').first().textContent()) ?? '').replace(/[^0-9]/g, ''))
    const before = await monthly()
    await page.getByLabel('State of residence').selectOption('CA')
    await expect(page.getByTestId('take-home')).not.toContainText('not included')
    expect(await monthly()).toBeLessThan(before)
  })

  test('filing status changes take-home pay', async ({ page }) => {
    await page.goto('/')
    const monthly = async () =>
      Number(((await page.getByTestId('take-home').locator('.font-semibold').first().textContent()) ?? '').replace(/[^0-9]/g, ''))
    await page.getByLabel('Annual Income').fill('150000')
    await page.getByLabel('Annual Income').blur()
    const single = await monthly()
    await page.getByLabel('Filing status').selectOption('married_joint')
    expect(await monthly()).toBeGreaterThan(single)
  })

  test('advanced settings expose the comfortable budget percentage', async ({ page }) => {
    await page.goto('/')
    const advancedButton = page.getByRole('button', { name: /Advanced Settings/i })
    await advancedButton.click()
    await expect(page.getByText('Property Tax Rate')).toBeVisible()
    await expect(page.getByLabel('Comfortable housing budget')).toHaveValue('30')
    await advancedButton.click()
    await expect(page.getByText('Property Tax Rate')).not.toBeVisible()
  })

  test('renting switches the results and the legend to rent', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Rent', exact: true }).click()
    await expect(page.getByTestId('rent-results')).toContainText('Comfortable rent')
    await runIncomeSearch(page)
    await expect(page.getByText('Comfortable Rent', { exact: true })).toBeVisible()
    await expect(page.getByText('Lender max (43% DTI)', { exact: true })).toBeVisible()
  })

  test('a lower comfort percentage cannot raise the affordable count', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    const card = page.getByText('Affordable ZIPs', { exact: true }).locator('..')
    await expect(card).toBeVisible({ timeout: 20000 })
    const count = async () => Number(((await card.locator('.text-lg').textContent()) ?? '').split('/')[0])
    const before = await count()
    await page.getByRole('button', { name: /Advanced Settings/i }).click()
    await page.getByLabel('Comfortable housing budget').fill('15')
    await expect.poll(count).toBeLessThan(before)
  })
})

test.describe('Housing data table', () => {
  test('table and expand button appear after income search', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await expect(page.getByText('Expand View')).toBeVisible()
  })

  test('table modal opens on expand click', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await page.getByText('Expand View').click()
    await expect(page.getByRole('heading', { name: /Full View/ })).toBeVisible()
  })
})

test.describe('Mobile filters sheet', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 667 })
  })

  const sheet = (page: Page) => page.getByRole('complementary', { name: 'Search and filters' })

  test('shows a title bar and opens and closes the bottom sheet', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('AffordZip', { exact: true }).first()).toBeVisible()
    await expect(sheet(page)).not.toBeInViewport()
    await page.getByRole('button', { name: 'Open filters' }).click()
    await expect(sheet(page)).toBeInViewport()
    await expect(page.getByLabel('Annual Income')).toBeVisible()
    await page.mouse.click(187, 40)
    await expect(sheet(page)).not.toBeInViewport()
  })

  test('the sheet closes after an income search and the map shows the states', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Open filters' }).click()
    await page.getByRole('button', { name: 'Search by Income' }).click()
    await expect(sheet(page)).not.toBeInViewport()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth', { timeout: 20000 })
  })
})

test.describe('Work ZIP and commute filter', () => {
  test('there is no transit mode', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByRole('button', { name: /transit/i })).toHaveCount(0)
  })

  test('rejects a ZIP that is malformed or not in the data', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel(/Work ZIP code/).fill('123')
    await expect(page.getByRole('button', { name: 'Set', exact: true })).toBeDisabled()
    await setWorkZip(page, '00000')
    await expect(page.getByRole('alert').filter({ hasText: 'not in our data' })).toBeVisible()
  })

  test('filters to ZIPs within the default 45 minute off-peak drive', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toContainText('with data within a 45 minute drive', { timeout: 20000 })
    await expect(page.getByText(COMMUTE_NOTE)).toBeVisible()
    await expect(page.getByText('Commute Zone Housing Data')).toBeVisible()
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    expect(Number(await map(page).getAttribute('data-reach-count'))).toBeGreaterThan(10)
    await expect(page.getByRole('columnheader', { name: /Drive/ })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Map legend' })).toContainText('Within drive time')
  })

  test('the slider narrows and widens the reachable set', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    const count = async () => Number(((await page.getByTestId('commute-count').textContent()) ?? '').match(/[\d,]+/)?.[0].replace(',', ''))
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    const atDefault = await count()
    const slider = page.getByLabel(/Estimated drive time to work/)
    await slider.fill('15')
    await expect(page.getByTestId('commute-count')).toContainText('15 minute drive')
    const at15 = await count()
    await slider.fill('60')
    await expect(page.getByTestId('commute-count')).toContainText('60 minute drive')
    const at60 = await count()
    expect(at15).toBeLessThan(atDefault)
    expect(atDefault).toBeLessThan(at60)
  })

  test('shows a friendly message when the shard is missing', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '10001')
    await expect(page.getByTestId('commute-message')).toContainText('Commute times are not available for work ZIP 10001 yet', { timeout: 20000 })
    await expect(page.getByTestId('commute-count')).toHaveCount(0)
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    await expect(page.getByText('New York Housing Data')).toBeVisible()
  })

  test('an open state, not the work ZIP, defaults the state of residence', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByLabel('State of residence')).toContainText('Auto (CO)')
    await expect(page.getByTestId('take-home')).not.toContainText('not included')
  })

  test('clearing the work ZIP restores the nationwide view', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: 'Clear work ZIP' }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth')
    await expect(page.getByTestId('commute-count')).toHaveCount(0)
  })

  test('sets the work ZIP from the ZIP info box', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80203')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('80203', { timeout: 20000 })
    await dialog.getByRole('button', { name: 'Use as my work location' }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByLabel(/Work ZIP code/)).toHaveValue('80203')
  })

  test('share links carry the work ZIP and minutes but no income or address', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    await page.getByLabel('Annual Income').fill('83210')
    await page.getByLabel('Annual Income').blur()
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await page.getByLabel(/Estimated drive time to work/).fill('35')
    await page.getByRole('button', { name: 'Copy link' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    const url = new URL(copied)
    expect(url.searchParams.get('work')).toBe('80202')
    expect(url.searchParams.get('mins')).toBe('35')
    expect(url.searchParams.get('inc')).toBe('83000')
    expect(copied).not.toContain('83210')
  })

  test('restores the work ZIP and minutes from a link', async ({ page }) => {
    await page.goto('/?inc=150000&work=80202&mins=20')
    await expect(page.getByTestId('commute-count')).toContainText('20 minute drive', { timeout: 20000 })
    await expect(page.getByLabel(/Work ZIP code/)).toHaveValue('80202')
  })
})

test.describe('Home value estimate notes', () => {
  const infoBox = (page: Page) => page.getByRole('dialog')

  test('a metro-wide estimate is labelled and hides the 5-year change', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=NY&zip=10001')
    await expect(infoBox(page)).toContainText('10001', { timeout: 20000 })
    await expect(page.getByTestId('hpi-note')).toContainText('metro-wide price trend')
    await expect(infoBox(page)).not.toContainText('5-year change')
  })

  test('a statewide estimate is labelled and hides the 5-year change', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=WV&zip=24801')
    await expect(infoBox(page)).toContainText('24801', { timeout: 20000 })
    await expect(page.getByTestId('hpi-note')).toContainText('statewide price trend')
    await expect(infoBox(page)).not.toContainText('5-year change')
  })

  test('a county trend is shown with its label', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=KY&zip=40813')
    await expect(infoBox(page)).toContainText('40813', { timeout: 20000 })
    await expect(infoBox(page)).toContainText('5-year change (county trend)')
    await expect(page.getByTestId('hpi-note')).toHaveCount(0)
  })

  test('a ZIP-level estimate shows the 5-year change without a note', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80002')
    await expect(infoBox(page)).toContainText('80002', { timeout: 20000 })
    await expect(infoBox(page)).toContainText('5-year change')
    await expect(page.getByTestId('hpi-note')).toHaveCount(0)
  })
})

test.describe('Show/hide unaffordable toggle', () => {
  test('unaffordable toggle not visible before search', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('Show unaffordable ZIPs')).not.toBeVisible()
  })

  test('hiding unaffordable ZIPs shrinks the table', async ({ page }) => {
    await page.goto('/?inc=60000&view=state&state=CO')
    await expect(page.getByText('Show unaffordable ZIPs')).toBeVisible({ timeout: 20000 })
    await page.getByLabel('Show unaffordable ZIPs').uncheck()
    await expect(page.getByText(/shown, \d+ hidden/)).toBeVisible()
  })
})
