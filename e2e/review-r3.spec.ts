import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'
import { mapOf } from './helpers'

const URL_STATE = '/?inc=150000&view=state&state=CO'

async function openFirstZipCard(page: Page) {
  await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
  await page.getByRole('tab', { name: 'ZIPs' }).click()
  await page.getByLabel('Sort by').selectOption({ label: 'ZIP code' })
  const row = page.locator('[data-zip-row]').first()
  const zip = (await row.getAttribute('data-zip-row'))!
  await row.click()
  await expect(page.getByTestId('zip-detail')).toContainText(zip)
  return zip
}

test.describe('Browser history', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Back closes an open ZIP card and Forward reopens it', async ({ page }) => {
    await page.goto(URL_STATE)
    const zip = await openFirstZipCard(page)
    await page.goBack()
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'ZIPs' })).toHaveAttribute('aria-selected', 'true')
    await page.goForward()
    await expect(page.getByTestId('zip-detail')).toContainText(zip)
  })

  test('the card Back button and the browser Back agree, and neither leaves the site', async ({ page }) => {
    await page.goto('about:blank')
    await page.goto(URL_STATE)
    const zip = await openFirstZipCard(page)
    await page.getByRole('button', { name: 'Back to ZIPs' }).click()
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    await expect(page.locator(`[data-zip-row="${zip}"]`)).toBeFocused()
    await page.getByRole('tab', { name: 'Summary' }).click()
    await page.goBack()
    await expect(page.getByRole('tab', { name: 'ZIPs' })).toHaveAttribute('aria-selected', 'true')
    await expect(page).toHaveURL(/localhost/)
  })

  test('Back from an opened state returns to the nationwide view', async ({ page }) => {
    await page.goto('/?inc=150000')
    await expect(mapOf(page)).toHaveAttribute('data-view', 'choropleth', { timeout: 30000 })
    await page.getByPlaceholder('ZIP or place').fill('80202')
    await page.getByLabel('Matching ZIPs').getByRole('option').first().click()
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 20000 })
    await page.goBack()
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
    await page.goBack()
    await expect(page.getByRole('heading', { name: 'United States', level: 2 })).toBeVisible()
    await expect(mapOf(page)).toHaveAttribute('data-view', 'choropleth')
  })

  test('moving the sort or sliders adds no entries', async ({ page }) => {
    await page.goto(URL_STATE)
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    const before = await page.evaluate(() => history.length)
    await page.getByRole('tab', { name: 'ZIPs' }).click()
    await page.getByLabel('Sort by').selectOption({ label: 'ZIP code' })
    await page.getByLabel('Sort by').selectOption({ label: 'Lowest rent' })
    expect(await page.evaluate(() => history.length)).toBe(before + 1)
  })
})

test.describe('Share link with a selected ZIP', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the map frames the selected ZIP outline once the boundaries arrive', async ({ page }) => {
    await page.goto('/?inc=95000&state=CO&view=zip&zip=80209')
    await expect(page.getByTestId('zip-detail')).toBeVisible({ timeout: 30000 })
    const map = mapOf(page)
    await expect(map).toHaveAttribute('data-view', 'zip-polygons', { timeout: 30000 })
    await expect.poll(async () => Number(await map.getAttribute('data-zoom')), { timeout: 15000 }).toBeGreaterThanOrEqual(11.5)
  })
})

test.describe('Guided setup progress', () => {
  test.use({ onboardingSeen: false, viewport: { width: 1440, height: 900 } })

  test('the top progress nav follows the dialog steps', async ({ page }) => {
    await page.goto('/')
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Annual income (before tax)').fill('90000')
    await dialog.getByLabel('Annual income (before tax)').blur()
    await dialog.getByLabel('State').selectOption({ label: 'Not sure: federal and payroll tax only' })
    const current = page.getByRole('navigation', { name: 'Progress' }).locator('[aria-current="step"]')
    await expect(current).toHaveText(/You/)
    for (const title of ['Rent or buy', 'Where do you work?']) {
      await dialog.getByRole('button', { name: 'Continue' }).click()
      await expect(dialog.getByRole('heading', { name: title })).toBeVisible()
      await expect(current).toHaveText(/You/)
    }
    await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByRole('heading', { name: 'Where you stand' })).toBeVisible()
    await expect(current).toHaveText(/Area/)
    await dialog.getByRole('button', { name: 'Back' }).click()
    await expect(current).toHaveText(/You/)
  })

  test('Where you stand warns that Maryland take-home leaves out county tax', async ({ page }) => {
    await page.goto('/')
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Annual income (before tax)').fill('95000')
    await dialog.getByLabel('Annual income (before tax)').blur()
    await dialog.getByLabel('State').selectOption({ label: 'Maryland' })
    for (let i = 0; i < 3; i++) await dialog.getByRole('button', { name: 'Continue' }).click()
    await expect(dialog.getByTestId('local-tax-note')).toContainText('Maryland county tax', { timeout: 20000 })
  })

  test('the take-home tooltip reads as plain sentences', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('affordzip:onboarding-done', '1'))
    await page.goto('/?inc=95000&fst=MD')
    await page.getByRole('button', { name: 'About the take-home estimate' }).hover()
    const tip = page.getByRole('tooltip').filter({ hasText: 'of gross goes to' })
    const text = (await tip.textContent()) ?? ''
    expect(text).toMatch(/\d+% of gross goes to federal tax, Social Security and Medicare, state tax\. Credits/)
  })
})

test.describe('Metro page', () => {
  test('married couples get an equally visible way onto the map and the switch picks the filled one', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const single = page.getByTestId('metro-cta')
    const married = page.getByTestId('metro-cta-married')
    await expect(single).toBeVisible()
    await expect(married).toBeVisible()
    const [a, b] = [(await single.boundingBox())!, (await married.boundingBox())!]
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1)
    expect(new URLSearchParams(new URL((await married.getAttribute('href'))!, 'http://localhost').hash.slice(1)).get('fil')).toBe('married')
    const fill = (link: typeof single) => link.evaluate((el) => getComputedStyle(el).backgroundColor)
    const filledSingle = await fill(single)
    expect(await fill(married)).not.toBe(filledSingle)
    await page.getByRole('group', { name: 'Filing status' }).getByRole('button', { name: 'Married' }).click()
    await expect.poll(() => fill(married)).toBe(filledSingle)
    expect(await fill(single)).not.toBe(filledSingle)
  })

  test('the rail card names the metro, explains its ZIP and keeps the ZIP together', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/metro/denver-co')
    const card = page.locator('section[aria-labelledby="search-homes-heading"]')
    await expect(card.getByRole('heading', { level: 2 })).toHaveText('Search homes in the Denver metro')
    await expect(card).toContainText('lowest-priced reliable ZIP that is affordable at')
    const heading = (await card.getByRole('heading', { level: 2 }).boundingBox())!
    expect(heading.height).toBeLessThan(40)
  })

  test('the page never prints a stale build-time year in the footer', async ({ page }) => {
    await page.goto('/metro/denver-co')
    await expect(page.locator('footer').last()).not.toContainText(/\u00a9 20\d\d/)
  })
})

test.describe('Page head', () => {
  test('uses the standard web app meta tag and not the deprecated Apple one', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('meta[name="mobile-web-app-capable"]')).toHaveCount(1)
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveCount(0)
  })
})

test.describe('Tier names', () => {
  for (const path of ['/guide', '/methodology', '/glossary', '/metro/denver-co']) {
    test(`${path} uses the map's tier names`, async ({ page }) => {
      await page.goto(path)
      const text = (await page.locator('main').innerText()).toLowerCase()
      expect(text).not.toMatch(/unaffordable|out of reach|comfortably afford/)
    })
  }

  test('the methodology page names the three map tiers', async ({ page }) => {
    await page.goto('/methodology')
    const tiers = page.locator('h2:has-text("The three tiers") + ul')
    await expect(tiers).toContainText('Affordable:')
    await expect(tiers).toContainText('Stretch:')
    await expect(tiers).toContainText('Over budget:')
  })
})
