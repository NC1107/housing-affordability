import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { INCOME_LABEL, mapOf as map, shareParams, openFullTable, openTakeHomeBreakdown, setWorkZip, takeHomeMonthly, typeIncome, wakeMap } from './helpers'

const COMMUTE_NOTE = "Estimated from OpenStreetMap routing. Off-peak matches a mapping app's no-traffic time; rush hour scales it by the work area's rush-hour index."

async function runIncomeSearch(page: Page, income = '75000') {
  await typeIncome(page, income)
  await expect(page.getByTestId('verdict')).toContainText('ZIPs', { timeout: 20000 })
  await expect(page.getByRole('heading', { name: 'United States', level: 2 })).toBeVisible()
}

test.describe('App loads and renders', () => {
  test('shows header and search controls', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('h1')).toHaveText('AffordZip')
    await expect(page.getByText('Enter your annual income to see which ZIPs fit your budget.')).toBeVisible({ timeout: 20000 })
    await expect(page.getByLabel(/^Work location/)).toBeVisible()
    await expect(page.getByLabel(INCOME_LABEL)).toHaveValue('')
    await expect(page.getByRole('button', { name: 'Redo guided setup' })).toBeVisible()
  })

  test('renders a MapLibre map with OpenFreeMap attribution', async ({ page }) => {
    await page.goto('/')
    await wakeMap(page)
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
    await wakeMap(page)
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
    await wakeMap(page)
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
    await page.getByRole('button', { name: /^Area details/ }).click()
    await expect(page.getByText('ZIP codes', { exact: true })).toBeVisible()
    await expect(page.getByText('Median home value', { exact: true })).toBeVisible()
    await expect(page.getByText('Median rent', { exact: true })).toBeVisible()
  })

  test('shows all summary cards including both budgets', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await expect(page.getByText('Lender max', { exact: true })).toBeVisible()
    await expect(page.getByText('Comfortable price', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /^Area details/ }).click()
    await expect(page.getByText('Data coverage')).toBeVisible()
  })

  test('drilling into a state shows ZIP polygons, the legend and a ZIP info box', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80202')
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    expect(Number(await map(page).getAttribute('data-polygon-count'))).toBeGreaterThan(300)
    const legend = page.getByRole('region', { name: 'Map legend' })
    await legend.getByRole('button').click()
    await expect(legend).toContainText('Affordable')
    await expect(legend).toContainText('within 30% of take-home')
    await expect(legend).toContainText('lender max')
    await expect(page.getByTestId('zip-detail')).toContainText('80202')
    await page.getByRole('button', { name: /^Back to/ }).click()
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
  })

  test('back to all states returns to the choropleth', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: /All states/ }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth')
  })
})

test.describe('Affordability form and take-home pay', () => {
  test('can change annual income', async ({ page }) => {
    await page.goto('/')
    const income = await typeIncome(page, '75000')
    await expect(income).toHaveValue('75,000')
    const tip = page.getByRole('button', { name: 'About your monthly gross income' })
    await tip.focus()
    await expect(page.getByRole('tooltip').filter({ hasText: 'Monthly gross: $6,250' })).toBeVisible()
  })

  test('shows estimated take-home with state tax not included until a state is known', async ({ page }) => {
    await page.goto('/?inc=100000')
    const takeHome = page.getByTestId('take-home')
    await expect(takeHome).toContainText('Est. take-home')
    await openTakeHomeBreakdown(page)
    await expect(takeHome).toContainText('State income tax')
    await expect(takeHome).toContainText('not included')
  })

  test('picking a state of residence adds state income tax and lowers take-home', async ({ page }) => {
    await page.goto('/?inc=100000')
    const before = await takeHomeMonthly(page)
    await page.getByLabel('State of residence').selectOption('CA')
    await openTakeHomeBreakdown(page)
    await expect(page.getByTestId('take-home')).not.toContainText('not included')
    expect(await takeHomeMonthly(page)).toBeLessThan(before)
  })

  test('filing status changes take-home pay', async ({ page }) => {
    await page.goto('/')
    await typeIncome(page, '150000')
    await expect.poll(() => takeHomeMonthly(page)).toBeGreaterThan(0)
    const single = await takeHomeMonthly(page)
    await page.getByLabel('Filing status').selectOption('married_joint')
    await expect.poll(() => takeHomeMonthly(page)).toBeGreaterThan(single)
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
    await runIncomeSearch(page)
    await page.getByRole('button', { name: /^Budget details/ }).click()
    await expect(page.getByTestId('rent-results')).toContainText('Comfortable rent')
    await expect(page.getByText('Comfortable rent', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Lender max', { exact: true })).toBeVisible()
  })

  test('a lower comfort percentage cannot raise the affordable count', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('verdict')).toContainText('ZIPs', { timeout: 20000 })
    const affordable = async () =>
      Number(((await page.getByRole('list', { name: 'ZIPs by tier' }).getByRole('listitem').first().textContent()) ?? '').replace(/\D/g, ''))
    await expect.poll(affordable, { timeout: 20000 }).toBeGreaterThan(0)
    const before = await affordable()
    await page.getByRole('button', { name: /Advanced Settings/i }).click()
    await page.getByLabel('Comfortable housing budget').fill('15')
    await expect.poll(affordable).toBeLessThan(before)
  })
})

test.describe('Housing data table', () => {
  test('table and expand button appear after income search', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await expect(page.getByRole('button', { name: 'Expand view' })).toBeVisible()
    await expect(page.getByRole('table', { name: /States ranked/ })).toBeVisible()
  })

  test('table modal opens on expand click', async ({ page }) => {
    await page.goto('/')
    await runIncomeSearch(page)
    await openFullTable(page)
    await expect(page.getByRole('heading', { name: /full view/i })).toBeVisible()
  })
})

test.describe('Mobile bottom sheet', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 667 })
  })

  const sheet = (page: Page) => page.getByRole('region', { name: 'Results panel' })
  const handle = (page: Page) => sheet(page).getByRole('button', { name: /results panel|income field/i })

  test('shows a title bar and opens and closes the bottom sheet', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('AffordZip', { exact: true }).first()).toBeVisible()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek')
    await expect(page.getByLabel(INCOME_LABEL)).toBeHidden()
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-snap', 'half')
    await expect(page.getByLabel(INCOME_LABEL)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveAttribute('data-snap', 'peek')
  })

  test('typing an income updates the peek line and the map shows the states', async ({ page }) => {
    await page.goto('/')
    await handle(page).click()
    await typeIncome(page, '75000')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('sheet-peek')).toContainText('$75,000', { timeout: 20000 })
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
    await setWorkZip(page, '123')
    await expect(page.getByRole('alert').filter({ hasText: 'A ZIP code has 5 digits.' })).toBeVisible()
    await setWorkZip(page, '00000')
    await expect(page.getByRole('alert').filter({ hasText: 'not in our data' })).toBeVisible()
  })

  test('filters to ZIPs within the default 45 minute rush hour drive', async ({ page }) => {
    await page.goto('/?inc=100000')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toContainText('with data within a 45 minute rush hour drive', { timeout: 20000 })
    await page.getByRole('button', { name: 'About the drive time' }).hover()
    await expect(page.getByRole('tooltip').filter({ hasText: COMMUTE_NOTE })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Commute zone', level: 2 })).toBeVisible()
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    expect(Number(await map(page).getAttribute('data-reach-count'))).toBeGreaterThan(10)
    const legend = page.getByRole('region', { name: 'Map legend' })
    await legend.getByRole('button').click()
    await expect(legend).toContainText('Within drive time')
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await expect(page.getByRole('list', { name: 'ZIP codes' }).getByRole('listitem').first()).toContainText(/\d+ min/)
  })

  test('the slider narrows and widens the reachable set', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    const count = async () => Number(((await page.getByTestId('commute-count').textContent()) ?? '').match(/[\d,]+/)?.[0].replace(',', ''))
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    const atDefault = await count()
    const slider = page.getByLabel(/Estimated drive time to work/)
    await slider.fill('15')
    await expect(page.getByTestId('commute-count')).toContainText('15 minute rush hour drive')
    const at15 = await count()
    await slider.fill('55')
    await expect(page.getByTestId('commute-count')).toContainText('55 minute rush hour drive')
    const atMax = await count()
    expect(at15).toBeLessThan(atDefault)
    expect(atDefault).toBeLessThan(atMax)
  })

  test('shows a friendly message when the shard is missing', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '10001')
    await expect(page.getByTestId('commute-message')).toContainText('Commute times are not available for work ZIP 10001 yet', { timeout: 20000 })
    await expect(page.getByTestId('commute-count')).toHaveCount(0)
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })
    await expect(page.getByRole('heading', { name: 'New York', level: 2 })).toBeVisible()
  })

  test('an open state, not the work ZIP, defaults the state of residence', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByLabel('State of residence')).toContainText('Auto (CO)')
    await expect(page.getByTestId('auto-state-source')).toHaveText('State tax uses CO from the state you are viewing.')
    await expect(page.getByTestId('take-home')).not.toContainText('not included')
  })

  test('clearing the work ZIP restores the nationwide view', async ({ page }) => {
    await page.goto('/')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: 'Clear work location' }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth')
    await expect(page.getByTestId('commute-count')).toHaveCount(0)
  })

  test('sets the work ZIP from the ZIP info box', async ({ page }) => {
    await page.goto('/?inc=150000&view=zip&state=CO&zip=80203')
    const detail = page.getByTestId('zip-detail')
    await expect(detail).toContainText('80203', { timeout: 20000 })
    await detail.getByRole('button', { name: 'Use as my work location' }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(page.getByLabel(/^Work location/)).toHaveValue('80203')
  })

  test('share links carry the work ZIP and minutes but no income or address', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    await typeIncome(page, '83210')
    await setWorkZip(page, '80202')
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await page.getByLabel(/Estimated drive time to work/).fill('35')
    await page.getByRole('button', { name: 'Share' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    const params = shareParams(copied)
    expect(new URL(copied).search).toBe('')
    expect(params.get('work')).toBe('80202')
    expect(params.get('mins')).toBe('35')
    expect(params.get('inc')).toBe('83000')
    expect(copied).not.toContain('83210')
  })

  test('restores the work ZIP and minutes from a link', async ({ page }) => {
    await page.goto('/?inc=150000&work=80202&mins=20')
    await expect(page.getByTestId('commute-count')).toContainText('20 minute rush hour drive', { timeout: 20000 })
    await expect(page.getByLabel(/^Work location/)).toHaveValue('80202')
  })
})

test.describe('Home value estimate notes', () => {
  const infoBox = (page: Page) => page.getByTestId('zip-detail')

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
    await expect(page.getByText('Show over-budget ZIPs')).not.toBeVisible()
  })

  test('hiding unaffordable ZIPs shrinks the table', async ({ page }) => {
    await page.goto('/?inc=60000&view=state&state=CO')
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await expect(page.getByText('Show over-budget ZIPs')).toBeVisible({ timeout: 20000 })
    await page.getByLabel('Show over-budget ZIPs').uncheck()
    await expect(page.getByText(/shown, \d+ hidden/)).toBeVisible()
  })
})
