import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './fixtures'

const port = Number(process.env.E2E_PORT ?? 4173)
const AFFORD = `http://127.0.0.1:${process.env.E2E_AFFORD_PORT ?? port + 100}`
const MD = '/afford?income=95000&state=MD&filing=single&mode=buy&cash=40000'

test.describe('answer page without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('shows the headline numbers, tiers and the cheapest ZIP codes in plain HTML', async ({ page }) => {
    await page.goto(`${AFFORD}${MD}`)
    const headline = page.getByTestId('afford-headline')
    await expect(headline).toContainText('takes home about $5,959 a month')
    await expect(headline).toContainText('$244,000')
    await expect(headline).toContainText('$448,000')
    await expect(page.getByTestId('afford-tiers').getByRole('row', { name: /^Affordable/ })).toContainText('21')
    await expect(page.getByTestId('afford-cheapest').getByRole('row')).toHaveCount(11)
    await expect(page.getByTestId('afford-cheapest')).toContainText('21205 Baltimore, MD')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://affordzip.com${MD}`)
  })

  test('the map link carries the inputs in the share-link hash', async ({ page }) => {
    await page.goto(`${AFFORD}${MD}`)
    const href = await page.getByTestId('afford-map-link').getAttribute('href')
    expect(href).toMatch(/^\/#/)
    const hash = new URLSearchParams(href!.slice(2))
    expect(Object.fromEntries(hash)).toMatchObject({ inc: '95000', fst: 'MD', cash: '40000', view: 'state', state: 'MD' })
  })

  test('a bad request explains the valid parameters', async ({ request }) => {
    const response = await request.get(`${AFFORD}/afford?income=lots`)
    expect(response.status()).toBe(400)
    expect(await response.text()).toContain('<code>income</code>')
  })
})

test('the map link opens the app with the inputs of the answer', async ({ page, request }) => {
  const html = await (await request.get(`${AFFORD}${MD}`)).text()
  const href = html.match(/href="(\/#[^"]+)" data-testid="afford-map-link"/)![1].replaceAll('&amp;', '&')
  await page.goto(href)
  await expect(page.getByLabel('Annual Income')).toHaveValue('95,000')
})

test('the JSON variant carries the same numbers', async ({ request }) => {
  const response = await request.get(`${AFFORD}/afford.json?income=95000&state=MD&filing=single&mode=buy&cash=40000`)
  expect(response.status()).toBe(200)
  expect((await response.json()).takeHome.monthly).toBe(5959)
})

for (const theme of ['light', 'dark'] as const) {
  test.describe(`answer page in the ${theme} theme`, () => {
    test.use({ colorScheme: theme })

    for (const query of [MD, '/afford?income=75000&state=TX&filing=single&mode=rent', '/afford?income=abc']) {
      test(`passes axe: ${query}`, async ({ page }) => {
        await page.addInitScript((value) => window.localStorage.setItem('affordzip-theme', value), theme)
        await page.goto(`${AFFORD}${query}`)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([])
      })
    }
  })
}

test('phone width has no horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${AFFORD}${MD}`)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBe(0)
})
