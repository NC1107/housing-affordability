import { test, expect } from './fixtures'
import { shareParams } from './helpers'

test.describe('Correctness regressions', () => {
  test('a typed cash amount stays exactly as typed and is not rewritten after later edits', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Annual income').fill('78000')
    await page.getByRole('button', { name: 'Cash', exact: true }).click()
    const cash = page.getByLabel('Cash for down payment and closing costs')
    await cash.fill('25000')
    await cash.blur()
    await page.getByRole('button', { name: /Advanced Settings/i }).click()
    await page.getByLabel(/Monthly debts/).fill('350')
    await page.getByLabel(/Monthly debts/).blur()
    await expect(cash).toHaveValue('25,000')
    await expect(page.getByTestId('down-payment-derived')).toContainText('closing costs')
    await page.getByLabel('Annual income').fill('90000')
    await page.getByLabel('Annual income').blur()
    await expect(cash).toHaveValue('25,000')
  })

  test('a Puerto Rico filing state in the link does not crash the page', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/?fst=PR&inc=90000')
    await expect(page.getByLabel('Annual income')).toHaveValue('90,000')
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('cash survives a round trip through the share link', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/?inc=120000&cash=25000')
    await page.getByRole('button', { name: 'Share' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(shareParams(copied).get('cash')).toBe('25000')
    await page.goto(copied)
    await expect(page.getByLabel('Cash for down payment and closing costs')).toHaveValue('25,000')
  })

  test('the commute inputs are hidden when the commute data is not deployed', async ({ page }) => {
    await page.route('**/data/commute/meta.json', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }))
    await page.goto('/')
    await expect(page.getByLabel('Annual income')).toBeVisible()
    await expect(page.getByLabel(/^Work location/)).toHaveCount(0)
    await expect(page.getByLabel(/Estimated drive time to work/)).toHaveCount(0)
  })

  test('a fragment share link restores the inputs, is cleared from the address bar and never reaches the server', async ({ page }) => {
    const requested: string[] = []
    page.on('request', (request) => requested.push(request.url()))
    await page.goto('/#inc=120000&cash=25000&ptr=2.1&ins=4200&hoa=250&fst=OH&view=state&state=OH')
    await expect(page.getByLabel('Annual Income')).toHaveValue('120,000')
    await expect(page.getByLabel('Cash for down payment and closing costs')).toHaveValue('25,000')
    await expect(page.getByRole('heading', { name: 'Ohio', level: 2 })).toBeVisible({ timeout: 20000 })
    expect(page.url()).not.toContain('inc=')
    expect(requested.filter((url) => url.includes('inc=') || url.includes('cash='))).toEqual([])
    await page.getByRole('button', { name: /Advanced Settings/i }).click()
    await expect(page.getByRole('textbox', { name: 'Property tax rate' })).toHaveValue('2.1')
    await expect(page.getByRole('spinbutton', { name: 'Monthly HOA dues' })).toHaveValue('250')
  })

  test('property tax, insurance, HOA and a manual price survive a share link round trip', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/#inc=120000&ptr=2.1&ins=4200&hoa=250&max=400000')
    await expect(page.getByLabel('Annual Income')).toHaveValue('120,000')
    await page.getByRole('button', { name: 'Share' }).click()
    const params = shareParams(await page.evaluate(() => navigator.clipboard.readText()))
    expect([params.get('ptr'), params.get('ins'), params.get('hoa'), params.get('max')]).toEqual(['2.1', '4200', '250', '400000'])
  })

  test('a shared commute filter is dropped, with a note, when drive-time data is not available', async ({ page }) => {
    await page.route('**/data/commute/meta.json', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }))
    await page.goto('/#inc=95000&fst=MD&work=20001&mins=30&view=state&state=MD')
    await expect(page.getByLabel('Annual Income')).toHaveValue('95,000')
    await expect(page.getByTestId('commute-dropped')).toContainText('left off', { timeout: 20000 })
    await expect(page.getByTestId('commute-count')).toHaveCount(0)
    await expect(page.getByText(/within 30 min of 20001/)).toHaveCount(0)
  })

  test('the privacy page describes the fragment, the rounding and both storage keys', async ({ page }) => {
    await page.goto('/privacy')
    const text = await page.locator('main').innerText()
    expect(text).toContain('Browsers never send that part to a server')
    expect(text).toContain('nearest $1,000')
    expect(text).not.toContain('$5,000')
    expect(text).toContain('affordzip-theme')
    expect(text).toContain('affordzip:onboarding-done')
  })
})

test.describe('Reloading the page', () => {
  test('keeps the inputs a share link set, although the link is gone from the address bar', async ({ page }) => {
    await page.goto('/#inc=95000&cash=40000&cur=21201')
    await expect(page.getByLabel('Annual income (before tax)')).toHaveValue('95,000')
    await expect(page).toHaveURL(/\/$/)
    await page.reload()
    await expect(page.getByLabel('Annual income (before tax)')).toHaveValue('95,000')
    await expect(page.getByLabel('State of residence')).toContainText('Auto (MD)')
  })

  test('keeps inputs typed into the form', async ({ page }) => {
    await page.goto('/#inc=60000')
    const income = page.getByLabel('Annual income (before tax)')
    await income.fill('82000')
    await income.blur()
    await expect(income).toHaveValue('82,000')
    await page.reload()
    await expect(page.getByLabel('Annual income (before tax)')).toHaveValue('82,000')
  })

  test('a share link opened later in the tab still wins over the stored inputs', async ({ page }) => {
    await page.goto('/#inc=95000')
    await expect(page.getByLabel('Annual income (before tax)')).toHaveValue('95,000')
    await page.goto('/#inc=140000')
    await expect(page.getByLabel('Annual income (before tax)')).toHaveValue('140,000')
  })
})

test.describe('Take-home tax notes', () => {
  test('a Maryland resident sees short, Maryland-only notes', async ({ page }) => {
    await page.goto('/#inc=200000&fst=MD')
    const card = page.getByTestId('take-home')
    await expect(card.getByTestId('local-income-tax-note')).toHaveText('Not included: Maryland county tax (2.25% to 3.3%). Add My current ZIP to include it.')
    await card.getByRole('button', { name: 'About the take-home estimate' }).click()
    const tip = page.getByRole('tooltip')
    await expect(tip).toContainText('federal tax, Social Security and Medicare, state tax')
    await expect(tip).not.toContainText('California')
  })

  test('a California resident is told SDI is included', async ({ page }) => {
    await page.goto('/#inc=120000&fst=CA')
    await page.getByTestId('take-home').getByRole('button', { name: 'About the take-home estimate' }).click()
    await expect(page.getByRole('tooltip')).toContainText('California SDI')
  })
})
