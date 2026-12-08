import { test, expect } from './fixtures'

test.describe('Metro pages', () => {
  test('index lists the 50 metros and links to a page', async ({ page }) => {
    await page.goto('/metro')
    await expect(page.getByTestId('metro-list').locator('li')).toHaveCount(50)
    await expect(page.locator('footer a[href="/metro"]')).toBeVisible()
    await page.getByRole('link', { name: /Denver metro/ }).click()
    await expect(page).toHaveURL(/\/metro\/denver-co$/)
  })

  test('a metro page renders computed numbers, structured data and a working CTA', async ({ page }) => {
    await page.goto('/metro/denver-co')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where can you afford to live in the Denver metro?')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://affordzip.com/metro/denver-co')
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(2)
    // The only inline scripts allowed in the page body are Astro's hashed island bootstrap, never page code.
    const inline = await page.locator('main script:not([type="application/ld+json"])').evaluateAll((els) => els.map((el) => el.textContent ?? ''))
    for (const code of inline) expect(code).toContain('self.Astro')

    const rows = page.getByTestId('metro-table').locator('tbody tr')
    await expect(rows).toHaveCount(4)
    await expect(rows.first()).toContainText('$50,000')
    await expect(page.getByTestId('cheapest-table').locator('tbody tr')).toHaveCount(5)
    await expect(page.locator('main')).toContainText(/\$[\d,]{7}/)

    const cta = page.getByTestId('metro-cta')
    const href = await cta.getAttribute('href')
    const params = new URLSearchParams(new URL(href!, 'http://localhost').hash.slice(1))
    expect(params.get('state')).toBe('CO')
    expect(params.get('fst')).toBe('CO')
    expect(Number(params.get('inc'))).toBeGreaterThanOrEqual(50000)

    await cta.click()
    await expect(page.getByLabel('Annual Income')).toHaveValue(/\d/, { timeout: 20000 })
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
  })

  test('a Single / Married switch shows one filing table at a time and the married numbers differ', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const single = page.getByTestId('metro-table')
    const married = page.getByTestId('metro-table-married')
    const switcher = page.getByRole('group', { name: 'Filing status' })
    await expect(switcher).toBeVisible()
    await expect(single).toBeVisible()
    await expect(married).toBeHidden()
    const singleRow = await single.locator('tbody tr').nth(1).innerText()

    await switcher.getByRole('button', { name: 'Married' }).click()
    await expect(married).toBeVisible()
    await expect(single).toBeHidden()
    await expect(switcher.getByRole('button', { name: 'Married' })).toHaveAttribute('aria-pressed', 'true')
    await expect(married.locator('tbody tr')).toHaveCount(4)
    const marriedRow = await married.locator('tbody tr').nth(1).innerText()
    expect(marriedRow).not.toBe(singleRow)
    const budget = (row: string) => Number(row.match(/\$([\d,]+)\/mo/)![1].replace(/,/g, ''))
    expect(budget(marriedRow)).toBeGreaterThan(budget(singleRow))

    await switcher.getByRole('button', { name: 'Single' }).click()
    await expect(single).toBeVisible()
    await expect(married).toBeHidden()
  })

  test('both filing tables are plain HTML when scripts are off', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto('/metro/denver-co')
    await expect(page.getByTestId('metro-table')).toBeVisible()
    await expect(page.getByTestId('metro-table-married')).toBeVisible()
    await expect(page.getByRole('group', { name: 'Filing status' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Married filing jointly', level: 3 })).toBeVisible()
    await context.close()
  })

  test('the filing switch fits a 390px phone without page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/metro/denver-co')
    await page.getByRole('group', { name: 'Filing status' }).getByRole('button', { name: 'Married' }).click()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('metro pages are in the sitemap', async ({ request }) => {
    const sitemap = await request.get('/sitemap-0.xml')
    const xml = await sitemap.text()
    expect(xml).toContain('https://affordzip.com/metro/denver-co')
    expect(xml).toContain('https://affordzip.com/metro/buffalo-ny')
    expect(xml).toContain('https://affordzip.com/glossary')
    expect(xml.match(/\/metro\/[a-z-]+<\/loc>/g)).toHaveLength(50)
  })

  test('a metro page has computed local sections and a right rail on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/metro/buffalo-ny')
    await expect(page.getByTestId('spread-table').locator('tbody tr')).toHaveCount(6)
    await expect(page.getByTestId('ownership-table')).toBeVisible()
    await expect(page.getByRole('heading', { name: /Tax and insurance assumptions/ })).toBeVisible()
    await expect(page.getByText('Notable finding')).toHaveCount(0)
    const main = await page.locator('article').boundingBox()
    const rail = await page.locator('aside[aria-label="Search homes"]').boundingBox()
    expect(rail!.x).toBeGreaterThan(main!.x + main!.width)
  })
  test('place names keep City and the page explains its denominators', async ({ page }) => {
    await page.goto('/metro/kansas-city-mo')
    await expect(page.locator('main')).toContainText('Kansas City, MO')
    await expect(page.locator('main')).not.toContainText(/Kansas, MO \d/)
    await expect(page.getByText(/ZIPs have housing data: \d+ with a home value and \d+ with a rent|All \d+ ZIPs have both/)).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Prices run from')
    await expect(page.locator('main')).not.toContainText(/at at least/)
  })

  test('map links stay free of inputs on the page and keep them when followed', async ({ page }) => {
    await page.goto('/?inc=78000&fst=OH&cash=25000&debt=350&rent=1400&work=43215&mins=30')
    await expect(page.getByLabel(/^Work location/)).toHaveValue('43215')
    await page.goto('/metro/denver-co')
    for (const link of await page.locator('a[data-tool-link]').all()) {
      const params = new URLSearchParams(new URL((await link.getAttribute('href'))!, 'http://localhost').hash.slice(1))
      for (const key of ['cash', 'debt', 'rent', 'work']) expect(params.has(key), `${key} written into an href`).toBe(false)
      expect(params.get('state')).toBe('CO')
    }
    await page.locator('a[data-tool-link]').first().click()
    await expect(page.getByLabel(/^Work location/)).toHaveValue('43215', { timeout: 20000 })
    await expect(page.getByLabel('Cash for down payment and closing costs')).toHaveValue('25,000')
  })
})
