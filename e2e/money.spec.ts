import { test, expect } from './fixtures'

const FIXED_INPUTS = 'inc=100000&fst=TX&fil=single&dp=20&rate=6.5&term=30&cp=30'

test.describe('Dollar amounts for fixed inputs', () => {
  test('shows the hand-checked take-home, comfortable price and lender max price', async ({ page }) => {
    await page.goto(`/?${FIXED_INPUTS}`)
    await expect(page.getByTestId('take-home')).toContainText('$6,598/mo')
    await expect(page.getByTestId('take-home')).toContainText('$13,170/yr')
    const buy = page.getByTestId('buy-results')
    await expect(buy).toContainText('$310,469')
    await expect(buy).toContainText('$369,706')
  })

  test('more monthly debts lower the lender max price', async ({ page }) => {
    await page.goto(`/?${FIXED_INPUTS}&debt=1500`)
    await expect(page.getByTestId('buy-results')).toContainText('$230,194')
    await expect(page.getByTestId('buy-results')).not.toContainText('$369,706')
  })

  test('switching to rent swaps the buy results for monthly rent budgets', async ({ page }) => {
    await page.goto(`/?${FIXED_INPUTS}`)
    await expect(page.getByTestId('buy-results')).toBeVisible()
    await page.getByRole('button', { name: 'Rent', exact: true }).click()
    await expect(page.getByTestId('buy-results')).toHaveCount(0)
    const rent = page.getByTestId('rent-results')
    await expect(rent).toContainText('$1,979/mo')
    await expect(rent).toContainText('$2,333/mo')
  })

  test('a ZIP info box scores buying and renting separately', async ({ page }) => {
    await page.goto('/?inc=150000&fst=TX&view=zip&state=CO&zip=80202')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('80202', { timeout: 20000 })
    await expect(dialog).toContainText('Buy: Unaffordable')
    await expect(dialog).toContainText('Rent: Affordable')
  })
})

test.describe('Content security policy', () => {
  test('refuses inline script that the build did not hash', async ({ page }) => {
    await page.goto('/about')
    const ran = await page.evaluate(() => {
      const probe = window as unknown as { __cspProbe?: number }
      const script = document.createElement('script')
      script.textContent = 'window.__cspProbe = 1'
      document.head.appendChild(script)
      return probe.__cspProbe === 1
    })
    expect(ran).toBe(false)
  })
})
