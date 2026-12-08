import { test, expect } from './fixtures'
import { shareParams } from './helpers'

const STATIC_PAGES = ['/guide', '/methodology', '/sources', '/glossary', '/about', '/privacy', '/terms']
const DISCLAIMER = 'Estimates only, not financial, lending or legal advice.'

test.describe('Static pages and head', () => {
  for (const path of ['/', ...STATIC_PAGES]) {
    test(`${path} has canonical, social tags and footer links`, async ({ page }) => {
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('lang', 'en')
      const canonical = path === '/' ? 'https://affordzip.com/' : `https://affordzip.com${path}`
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical)
      await expect(page.locator('meta[property="og:title"]')).toHaveCount(1)
      await expect(page.locator('meta[name="twitter:card"]')).toHaveCount(1)
      await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1)
      await expect(page.locator('link[rel="icon"]')).toHaveCount(1)

      const footer = page.locator('footer')
      await expect(footer).toContainText(DISCLAIMER)
      for (const href of STATIC_PAGES) {
        await expect(footer.locator(`a[href="${href}"]`)).toBeVisible()
      }
    })
  }

  test('sources page shows a last updated value from the data meta', async ({ page }) => {
    await page.goto('/sources')
    await expect(page.getByTestId('data-last-updated')).not.toHaveText('not available in this build')
    await expect(page.getByRole('link', { name: /Open Database License/ }).first()).toBeVisible()
  })

  test('the guide page is server-rendered with one h1 and is in the sitemap', async ({ page, request }) => {
    await page.goto('/guide')
    await expect(page).toHaveTitle(/How AffordZip finds the ZIP codes you can afford \| AffordZip/)
    await expect(page.locator('h1')).toHaveCount(1)
    expect(await (await request.get('/sitemap-0.xml')).text()).toContain('https://affordzip.com/guide')
    const guide = page.getByTestId('home-guide')
    await expect(guide).toContainText('How the budget is set')
    await expect(guide).toContainText('lender maximum')
  })

  test('analytics script is absent when not configured', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('script[data-domain]')).toHaveCount(0)
  })

  test('robots.txt and sitemap are served', async ({ request }) => {
    const robots = await request.get('/robots.txt')
    expect(await robots.text()).toContain('Sitemap: https://affordzip.com/sitemap-index.xml')
    const sitemap = await request.get('/sitemap-0.xml')
    expect(await sitemap.text()).toContain('https://affordzip.com/methodology')
  })
})

test.describe('Shareable URL state', () => {
  test('restores income, loan settings and view from the URL', async ({ page }) => {
    await page.goto('/?inc=120000&dp=10&rate=5.75&term=15&debt=450&view=state&state=NC')
    await expect(page.getByLabel('Annual Income')).toHaveValue('120,000')
    await expect(page.getByRole('heading', { name: 'North Carolina', level: 2 })).toBeVisible({ timeout: 20000 })
  })

  test('restores a selected ZIP', async ({ page }) => {
    await page.goto('/?inc=90000&view=zip&state=NC&zip=27601')
    await expect(page.getByTestId('zip-detail')).toContainText('27601', { timeout: 20000 })
    await expect(page.getByText('Raleigh, NC').first()).toBeVisible()
    await page.getByTestId('zip-detail').getByRole('button', { name: 'About these tiers' }).click()
    await expect(page.getByText('Based on $90,000 annual income')).toBeVisible()
  })

  test('copy link produces a URL with rounded values only', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')
    const income = page.getByLabel('Annual Income')
    await income.fill('83210')
    await income.blur()
    await page.getByRole('button', { name: 'Share' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible()

    const copied = await page.evaluate(() => navigator.clipboard.readText())
    const params = shareParams(copied)
    expect(new URL(copied).search).toBe('')
    expect(params.get('inc')).toBe('83000')
    expect(copied).not.toContain('83210')
    expect(params.get('debt')).toBe('0')
  })
})
