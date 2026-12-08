import { test, expect } from './fixtures'

test.describe('Correctness regressions', () => {
  test('a typed cash amount stays exactly as typed and is not rewritten after later edits', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Annual income').fill('78000')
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
    await page.getByRole('button', { name: 'Copy link' }).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(new URL(copied).searchParams.get('cash')).toBe('25000')
    await page.goto(copied)
    await expect(page.getByLabel('Cash for down payment and closing costs')).toHaveValue('25,000')
  })

  test('the commute inputs are hidden when the commute data is not deployed', async ({ page }) => {
    await page.route('**/data/commute/meta.json', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }))
    await page.goto('/')
    await expect(page.getByLabel('Annual income')).toBeVisible()
    await expect(page.getByLabel(/Work ZIP code/)).toHaveCount(0)
    await expect(page.getByLabel(/Estimated drive time to work/)).toHaveCount(0)
  })
})
