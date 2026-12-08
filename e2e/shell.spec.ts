import { test, expect } from './fixtures'
import { openFullTable, verdictCounts } from './helpers'

const map = (page: import('playwright/test').Page) => page.getByTestId('map')

test.describe('Share-link privacy', () => {
  test('the capture script is the first script in the document head', async ({ request }) => {
    const html = await (await request.get('/')).text()
    const firstScript = html.indexOf('<script')
    const firstScriptBody = html.slice(firstScript, html.indexOf('</script>', firstScript))
    expect(firstScriptBody).toContain('__AFFORDZIP_SEARCH__')
    expect(firstScript).toBeLessThan(html.indexOf('</head>'))
  })

  test('parameters are read once and stripped from the address bar before any other script runs', async ({ page }) => {
    // Stands in for an analytics or ad script placed after the capture script.
    await page.route(/\/\?inc=/, async (route) => {
      const response = await route.fetch()
      const body = (await response.text()).replace(
        '<title>',
        '<script>window.__thirdPartySaw = location.href + "|" + document.referrer</script><title>',
      )
      await route.fulfill({ response, body })
    })
    await page.goto('/?inc=120000&dp=10&view=state&state=NC')
    await expect(page.getByLabel('Annual Income')).toHaveValue('120,000')
    await expect(page.getByRole('heading', { name: 'North Carolina', level: 2 })).toBeVisible({ timeout: 20000 })
    expect(page.url()).not.toContain('?')
    const seen = await page.evaluate(() => (window as unknown as { __thirdPartySaw: string }).__thirdPartySaw)
    expect(seen).toBeTruthy()
    expect(seen).not.toMatch(/inc=|dp=|state=/)
  })

  test('typing income and a work ZIP never puts them in the address bar', async ({ page }) => {
    await page.goto('/')
    await page.getByLabel('Annual Income').fill('83210')
    await page.getByLabel('Annual Income').blur()
    await page.getByLabel(/^Work location/).fill('80202')
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    expect(page.url()).not.toMatch(/\?|83210|80202/)
  })
})

test.describe('Income input', () => {
  test('rejects an income above the cap with an inline error and keeps the last valid income', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel('Annual Income')
    await income.fill('50000')
    await income.blur()
    await income.fill('99999999999')
    await income.blur()
    await expect(page.getByRole('alert').filter({ hasText: '$10,000,000' })).toBeVisible()
    await expect(income).toHaveAttribute('aria-invalid', 'true')
    await income.fill('60000')
    await income.blur()
    await expect(page.getByRole('alert').filter({ hasText: '$10,000,000' })).toHaveCount(0)
    const tip = page.getByRole('button', { name: 'About your monthly gross income' })
    await tip.focus()
    await expect(page.getByRole('tooltip').filter({ hasText: 'Monthly gross' })).toContainText('$5,000')
  })

  test('shows a map message when nothing fits the budget', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel('Annual Income')
    await income.fill('1000')
    await income.blur()
    await expect(page.getByTestId('map-empty-state')).toContainText('No ZIPs fit this budget', { timeout: 20000 })
  })

  test('asks for an income when it is cleared', async ({ page }) => {
    await page.goto('/')
    const income = page.getByLabel('Annual Income')
    await income.fill('')
    await income.blur()
    await expect(page.getByTestId('map-empty-state')).toContainText('Enter your annual income', { timeout: 20000 })
  })
})

test.describe('Renting', () => {
  test('hides the mortgage inputs and shows them again when buying', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByLabel('Mortgage interest rate')).toBeVisible()
    await page.getByRole('button', { name: 'Rent', exact: true }).click()
    await expect(page.getByLabel('Mortgage interest rate')).toHaveCount(0)
    await expect(page.getByText('Down payment', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Loan term')).toHaveCount(0)
    await page.getByRole('button', { name: /Advanced Settings/i }).click()
    await expect(page.getByLabel('Property tax rate')).toHaveCount(0)
    await expect(page.getByLabel('Monthly HOA dues')).toHaveCount(0)
    await expect(page.getByLabel('Monthly debts')).toBeVisible()
    await page.getByRole('button', { name: 'Buy', exact: true }).click()
    await expect(page.getByLabel('Mortgage interest rate')).toBeVisible()
  })
})

test.describe('First load and tables', () => {
  test('shows the state map and a ranking of states without any action', async ({ page }) => {
    await page.goto('/?inc=85000')
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth', { timeout: 20000 })
    await expect(page.getByRole('heading', { name: 'United States', level: 2 })).toBeVisible()
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const rows = page.getByRole('table', { name: /States ranked/ }).locator('tbody tr')
    await expect(rows.first()).toBeVisible()
    expect(await rows.count()).toBeLessThan(60)
  })

  test('a state table shows 100 rows and loads more on request', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=TX')
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const rows = page.getByRole('list', { name: 'ZIP codes' }).getByRole('listitem')
    await expect(rows.first()).toBeVisible({ timeout: 20000 })
    expect(await rows.count()).toBe(100)
    await page.getByRole('button', { name: /Show 100 more/ }).click()
    expect(await rows.count()).toBe(200)
  })

  test('the state card, summary and table agree on the number of ZIPs with data', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByTestId('verdict')).toContainText('ZIPs with home value data in Colorado', { timeout: 20000 })
    const { total } = await verdictCounts(page)
    await page.getByRole('button', { name: /^Area details/ }).click()
    await expect(page.getByText('Data coverage').locator('../..')).toContainText(`${total.toLocaleString('en-US')}/`)
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const dialog = await openFullTable(page)
    await expect(dialog.getByTestId('full-table-count')).toContainText(/ZIPs/)
  })

  test('the breadcrumb chip returns to all states', async ({ page }) => {
    await page.goto('/?inc=150000&view=state&state=CO')
    const crumbs = page.getByRole('navigation', { name: 'Map location' })
    await expect(crumbs).toContainText('Colorado', { timeout: 20000 })
    await crumbs.getByRole('button', { name: 'All states' }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth')
    await expect(crumbs).toHaveCount(0)
  })

  test('the tool footer shows the data vintage', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('data-vintage')).toContainText('Census Bureau ACS')
  })
})

test.describe('Table modal', () => {
  test('is an accessible dialog that returns focus to the opener', async ({ page }) => {
    await page.goto('/?inc=85000')
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    const expand = page.getByRole('button', { name: 'Expand view' })
    await expect(expand).toBeVisible({ timeout: 20000 })
    await expand.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toHaveAttribute('aria-modal', 'true')
    await expect(dialog).toHaveAccessibleName(/full view/i)
    await expect(dialog.getByRole('button', { name: 'Close table view' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.locator(':focus')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(expand).toBeFocused()
  })
})
