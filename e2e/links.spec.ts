import { test, expect } from './fixtures'

const ZIP_PAGE = '/?inc=150000&view=zip&state=CO&zip=80202'
const LISTING_HOSTS = ['www.zillow.com', 'www.redfin.com', 'www.realtor.com']

test.describe('Home search link-outs', () => {
  test('builds each site URL from the filters and sends nothing before a click', async ({ page, context }) => {
    const external: string[] = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (LISTING_HOSTS.includes(url.hostname)) external.push(req.url())
    })
    const opened: string[] = []
    await context.route(/zillow\.com|redfin\.com|realtor\.com/, (route) => {
      opened.push(route.request().url())
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' })
    })

    await page.goto('/metro/denver-co')
    const section = page.getByTestId('search-homes')
    await expect(section).toBeVisible()
    const zip = (await section.getByRole('heading').innerText()).replace('Search homes in ', '')

    const redfin = section.locator('a[data-site="redfin"]')
    // Inputs touched before hydration are not picked up by the component, so retry until the link reflects them.
    await expect(async () => {
      await section.getByRole('checkbox', { name: 'House', exact: true }).check()
      await expect(redfin).toHaveAttribute('href', /property-type=house/, { timeout: 500 })
    }).toPass()
    await section.getByLabel('Min beds').selectOption('3')
    await section.getByLabel('Min baths').selectOption('2')
    await section.getByLabel(/^Max price/).fill('500,000')

    const realtor = section.locator('a[data-site="realtor"]')
    const zillow = section.locator('a[data-site="zillow"]')
    await expect(redfin).toHaveAttribute('href', `https://www.redfin.com/zipcode/${zip}/filter/property-type=house,max-price=500k,min-beds=3,min-baths=2`)
    await expect(realtor).toHaveAttribute('href', `https://www.realtor.com/realestateandhomes-search/${zip}/type-single-family-home/beds-3/baths-2/price-na-500000`)
    const zillowHref = (await zillow.getAttribute('href'))!
    expect(zillowHref.startsWith(`https://www.zillow.com/homes/for_sale/${zip}_rb/?searchQueryState=`)).toBe(true)
    expect(JSON.parse(new URL(zillowHref).searchParams.get('searchQueryState')!)).toMatchObject({
      usersSearchTerm: zip,
      filterState: { price: { max: 500000 }, beds: { min: 3 }, baths: { min: 2 }, sf: { value: true }, tow: { value: false } },
    })
    expect(zillowHref).not.toContain('mapBounds')

    for (const link of [zillow, redfin, realtor]) {
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(36)
    }
    await expect(section).toContainText('Not affiliated with Zillow, Redfin or Realtor.com')
    await expect(section.locator('img, svg')).toHaveCount(0)
    await expect(section).not.toContainText('↗')

    expect(external, 'no request to a listing site before a click').toEqual([])
    expect(opened).toEqual([])

    const [popup] = await Promise.all([context.waitForEvent('page'), redfin.click()])
    await popup.waitForLoadState('domcontentloaded')
    expect(opened).toEqual([await redfin.getAttribute('href')])
    await popup.close()
  })

  test('uses the ZIP-only search when no filter is set', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const section = page.getByTestId('search-homes')
    const zip = (await section.getByRole('heading').innerText()).replace('Search homes in ', '')
    await expect(section.getByLabel(/^Max price/)).toHaveValue('')
    await expect(section.locator('a[data-site="redfin"]')).toHaveAttribute('href', `https://www.redfin.com/zipcode/${zip}`)
    await expect(section.locator('a[data-site="realtor"]')).toHaveAttribute('href', `https://www.realtor.com/realestateandhomes-search/${zip}`)
    await expect(section.locator('a[data-site="zillow"]')).toHaveAttribute('href', `https://www.zillow.com/homes/${zip}_rb/`)
  })

  test('multiselect home types, min and max fields, and the More filters feed the links', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const section = page.getByTestId('search-homes')
    const zip = (await section.getByRole('heading').innerText()).replace('Search homes in ', '')
    const redfin = section.locator('a[data-site="redfin"]')
    const realtor = section.locator('a[data-site="realtor"]')

    await expect(async () => {
      await section.getByRole('checkbox', { name: 'House', exact: true }).check()
      await expect(redfin).toHaveAttribute('href', /property-type=house/, { timeout: 500 })
    }).toPass()
    await section.getByRole('checkbox', { name: 'Townhouse' }).check()
    await section.getByRole('checkbox', { name: 'Manufactured' }).check()
    await section.getByLabel('Min beds').selectOption('2')
    await section.getByLabel('Max beds').selectOption('4')
    await section.getByLabel(/^Min price/).fill('150000')
    await section.getByLabel(/^Max price/).fill('410000')
    await expect(redfin).toHaveAttribute('href', `https://www.redfin.com/zipcode/${zip}/filter/property-type=house+townhouse+manufactured,min-price=150k,max-price=410k,min-beds=2,max-beds=4`)
    await expect(realtor).toHaveAttribute('href', `https://www.realtor.com/realestateandhomes-search/${zip}/type-single-family-home,townhome,mfd-mobile-home/beds-2-4/price-150000-410000`)
    await expect(section.locator('[data-testid^="ignored-"]')).toHaveCount(0)

    const more = section.getByRole('button', { name: 'More filters' })
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await expect(section.getByLabel('Min lot size')).toBeHidden()
    await more.click()
    await expect(more).toHaveAttribute('aria-expanded', 'true')
    await section.getByLabel('Min lot size').selectOption({ label: '1/4 acre' })
    await section.getByLabel('Garage spots').selectOption('2')
    await section.getByLabel('Stories').selectOption('2')
    await section.getByLabel('Year built').selectOption('1990')
    const zillow = section.locator('a[data-site="zillow"]')
    await expect(zillow).toHaveAttribute('href', /%22lot%22%3A%7B%22min%22%3A10890%7D/)
    await expect(zillow).toHaveAttribute('href', /%22parks%22%3A%7B%22min%22%3A2%7D/)
    await expect(zillow).toHaveAttribute('href', /%22built%22%3A%7B%22min%22%3A1990%7D/)
    await expect(redfin).toHaveAttribute('href', /min-year-built=1990,min-parking=2,min-lot-size=0\.25-acre,min-stories=2$/)
    await expect(realtor).toHaveAttribute('href', /\/lot-sqft-10890-na\//)
    await expect(section.getByTestId('ignored-zillow')).toHaveText('Zillow skips: stories.')
    await expect(section.getByTestId('ignored-realtor')).toHaveCount(0)
    await expect(realtor).toHaveAttribute('href', /\/features-g2s2\//)

    await section.getByLabel('Stories').selectOption({ label: 'Single story' })
    await expect(redfin).toHaveAttribute('href', /,max-stories=1$/)
    await expect(section.locator('a[data-site="zillow"]')).toHaveAttribute('href', /%22sto%22%3A%7B%22value%22%3Atrue%7D/)
    await expect(section.getByTestId('ignored-zillow')).toHaveCount(0)
    await expect(section.getByTestId('ignored-redfin')).toHaveCount(0)

    await section.getByRole('button', { name: 'Reset filters' }).click()
    await expect(section.getByRole('checkbox', { name: 'House', exact: true })).not.toBeChecked()
    await expect(redfin).toHaveAttribute('href', `https://www.redfin.com/zipcode/${zip}`)
  })

  test('flags a min above its max and still builds a usable link', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const section = page.getByTestId('search-homes')
    const redfin = section.locator('a[data-site="redfin"]')
    await expect(async () => {
      await section.getByLabel('Min beds').selectOption('4')
      await expect(redfin).toHaveAttribute('href', /min-beds=4/, { timeout: 500 })
    }).toPass()
    await section.getByLabel('Max beds').selectOption('2')
    await expect(section.getByRole('alert')).toHaveText('Min beds is above max beds.')
    await expect(section.getByLabel('Max beds')).toHaveAttribute('aria-invalid', 'true')
    expect(await redfin.getAttribute('href')).not.toContain('max-beds')
    await section.getByLabel('Max beds').selectOption('5')
    await expect(section.getByRole('alert')).toHaveText('')
  })

  test('the home type chips work from the keyboard', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const section = page.getByTestId('search-homes')
    const redfin = section.locator('a[data-site="redfin"]')
    await expect(async () => {
      await section.getByRole('checkbox', { name: 'Condo' }).focus()
      await page.keyboard.press('Space')
      await expect(redfin).toHaveAttribute('href', /property-type=condo/, { timeout: 500 })
    }).toPass()
    await expect(section.getByRole('group', { name: /Home type/ })).toContainText('1 selected')
  })

  test('no page shows an arrow glyph or emoji', async ({ page }) => {
    const glyphs = /[←-⇿■-◿☀-➿\u{1F000}-\u{1FFFF}]/u
    for (const url of ['/', '/metro/denver-co', ZIP_PAGE, '/glossary', '/sources', '/privacy']) {
      await page.goto(url)
      await page.waitForLoadState('networkidle')
      expect(await page.locator('body').innerText(), url).not.toMatch(glyphs)
    }
  })

  test('the ZIP detail defaults the max price to the comfortable price', async ({ page }) => {
    await page.goto(ZIP_PAGE)
    const section = page.getByTestId('zip-detail').getByTestId('search-homes')
    await expect(section).toBeVisible({ timeout: 20000 })
    await expect(section.getByRole('heading')).toHaveText('Search homes in 80202')
    const price = Number((await section.getByLabel(/^Max price/).inputValue()).replace(/\D/g, ''))
    expect(price).toBeGreaterThan(50000)
    expect(await section.locator('a[data-site="redfin"]').getAttribute('href')).toContain(`max-price=`)
  })
})

test.describe('Sponsored slot', () => {
  test('is labeled and complete when a sponsor covers the state (test fixture)', async ({ page }) => {
    await page.goto('/metro/denver-co')
    const card = page.getByTestId('sponsor-card')
    await expect(card).toBeVisible()
    await expect(card).toContainText('Sponsored')
    await expect(card).toContainText('Test Agent')
    await expect(card).toContainText('Example Realty Test Brokerage')
    await expect(card).toContainText('License TEST-000000, CO')
    await expect(card).toContainText('Equal Housing Opportunity')
    await expect(card.getByRole('link')).toHaveAttribute('rel', 'sponsored noopener')
    await expect(card.locator('form, input, textarea, select')).toHaveCount(0)
  })

  test('renders nothing where no sponsor is sold', async ({ page }) => {
    await page.goto('/metro/houston-tx')
    await expect(page.getByTestId('search-homes')).toBeVisible()
    await expect(page.getByTestId('sponsor-card')).toHaveCount(0)
    await expect(page.getByText('Sponsored', { exact: true })).toHaveCount(0)
  })

  test('shows in the ZIP detail for a covered ZIP', async ({ page }) => {
    await page.goto(ZIP_PAGE)
    await expect(page.getByTestId('zip-detail').getByTestId('sponsor-card')).toBeVisible({ timeout: 20000 })
  })
})

test.describe('InfoTip', () => {
  const tip = (page: import('playwright/test').Page) => page.getByTestId('zip-detail').getByRole('button', { name: 'About these tiers' })
  const bubble = (page: import('playwright/test').Page) => page.getByTestId('zip-detail').getByRole('tooltip')

  test('has an accessible name, a 24px target and a description link', async ({ page }) => {
    await page.goto(ZIP_PAGE)
    const button = tip(page)
    await expect(button).toBeVisible({ timeout: 20000 })
    const box = (await button.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(24)
    expect(box.height).toBeGreaterThanOrEqual(24)
    const describedBy = await button.getAttribute('aria-describedby')
    await expect(page.locator(`[id="${describedBy}"]`)).toContainText('annual income')
    await expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  test('opens on hover and stays open while the pointer is over the bubble', async ({ page }) => {
    await page.goto(ZIP_PAGE)
    await tip(page).hover()
    await expect(bubble(page)).toBeVisible()
    const box = (await bubble(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 })
    await page.waitForTimeout(400)
    await expect(bubble(page)).toBeVisible()
    await page.mouse.move(5, 5)
    await expect(bubble(page)).toBeHidden()
  })

  test('opens on keyboard focus, closes on Esc without closing the detail', async ({ page }) => {
    await page.goto(ZIP_PAGE)
    await expect(tip(page)).toBeVisible({ timeout: 20000 })
    await tip(page).focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(bubble(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(bubble(page)).toBeHidden()
    await expect(page.getByTestId('zip-detail')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('zip-detail')).toHaveCount(0)
  })

  test('the bubble links to the glossary entry', async ({ page, context }) => {
    await page.goto(ZIP_PAGE)
    await tip(page).click()
    const link = page.getByTestId('zip-detail').getByRole('link', { name: /Full definition in the glossary/ })
    await expect(link).toHaveAttribute('href', '/glossary#comfortable-price')
    const [popup] = await Promise.all([context.waitForEvent('page'), link.click()])
    await popup.waitForLoadState('domcontentloaded')
    await expect(popup.locator('#comfortable-price')).toBeVisible()
    await popup.close()
  })

  test.describe('on touch', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

    test('a tap opens it, a second tap closes it, and a tap elsewhere dismisses it', async ({ page }) => {
      await page.goto(ZIP_PAGE)
      await expect(tip(page)).toBeVisible({ timeout: 20000 })
      await page.waitForLoadState('networkidle')
      await tip(page).tap()
      await expect(bubble(page)).toBeVisible()
      await tip(page).tap()
      await expect(bubble(page)).toBeHidden()
      await tip(page).tap()
      await expect(bubble(page)).toBeVisible()
      await page.getByTestId('zip-detail').getByRole('heading', { name: '80202', exact: true }).tap()
      await expect(bubble(page)).toBeHidden()
    })

    test('the touch target is 44px and the bubble stays inside the viewport', async ({ page }) => {
      await page.goto(ZIP_PAGE)
      await expect(tip(page)).toBeVisible({ timeout: 20000 })
      const target = await tip(page).evaluate((el) => {
        const after = getComputedStyle(el, '::after')
        return { width: parseFloat(after.width), height: parseFloat(after.height) }
      })
      expect(target.width).toBeGreaterThanOrEqual(44)
      expect(target.height).toBeGreaterThanOrEqual(44)
      await page.waitForLoadState('networkidle')
      await tip(page).tap()
      const box = (await bubble(page).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(390)
    })
  })
})

test.describe('Glossary page', () => {
  test('renders every definition as text with anchors and a footer link', async ({ page }) => {
    await page.goto('/glossary')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Glossary')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://affordzip.com/glossary')
    await expect(page.getByTestId('glossary-entry')).toHaveCount(21)
    for (const id of ['take-home', 'comfortable-price', 'lender-max', 'dti-front', 'dti-back', 'pmi', 'closing-costs', 'stretch', 'over-budget', 'property-tax-effective-rate', 'hpi', 'acs', 'margin-of-error', 'drive-time-estimate', 'price-to-income', 'rent-vs-buy', 'homeowners-insurance', 'hoa', 'data-coverage', 'appreciation', 'rush-hour-estimate']) {
      expect((await page.locator(`#${id}`).innerText()).length, id).toBeGreaterThan(150)
    }
    await expect(page.locator('footer a[href="/glossary"]')).toBeVisible()
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1)
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0)
  })

  test('is in the sitemap and an anchor scrolls to its entry', async ({ page, request }) => {
    const index = await request.get('/sitemap-index.xml')
    expect(index.ok()).toBe(true)
    const shard = await request.get('/sitemap-0.xml')
    expect(await shard.text()).toContain('https://affordzip.com/glossary')
    await page.goto('/glossary#pmi')
    await expect(page.locator('#pmi')).toBeInViewport()
  })
})
