import { test, expect } from './fixtures'

const map = (page: import('playwright/test').Page) => page.getByTestId('map')

test.describe('Map rendering', () => {
  test('emits no style, expression or console errors across choropleth, ZIP polygons, hover and commute', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => ['error', 'warning'].includes(msg.type()) && errors.push(msg.text()))

    await page.goto('/?inc=150000&view=state&state=CO')
    await expect(page.getByRole('heading', { name: 'Colorado', level: 2 })).toBeVisible({ timeout: 20000 })
    await expect(map(page)).toHaveAttribute('data-view', 'zip-polygons', { timeout: 20000 })

    const box = (await map(page).boundingBox())!
    for (const [x, y] of [[0.4, 0.5], [0.5, 0.5], [0.6, 0.45]]) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
    }

    await page.getByRole('button', { name: /All states/ }).click()
    await expect(map(page)).toHaveAttribute('data-view', 'choropleth', { timeout: 20000 })
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await page.waitForTimeout(300)

    await page.getByLabel(/^Work location/).fill('80202')
    await page.getByRole('button', { name: 'Set', exact: true }).click()
    await expect(page.getByTestId('commute-count')).toBeVisible({ timeout: 20000 })
    await expect(map(page)).toHaveAttribute('data-reach-count', /^[1-9]\d*$/)

    expect(errors).toEqual([])
  })

  test('the legend collapses and expands', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.goto('/?inc=150000&view=state&state=CO')
    const legend = page.getByRole('region', { name: 'Map legend' })
    const toggle = legend.getByRole('button')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false', { timeout: 20000 })
    await toggle.click()
    await expect(legend).toContainText('Above budget, within lender max')
    await toggle.click()
    await expect(legend.getByText('Above lender max')).toBeHidden()
  })
})
