import { test, expect } from './fixtures'
import type { Page } from 'playwright/test'

const DARK_SURFACE = 'rgb(14, 20, 32)'
const LIGHT_SURFACE = 'rgb(255, 255, 255)'

const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('dark'))
const themeColor = (page: Page) => page.locator('meta[name=theme-color]').getAttribute('content')
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('affordzip-theme'))
const themeButton = (page: Page, name: 'Light' | 'System' | 'Dark') =>
  page.getByRole('group', { name: 'Color theme' }).first().getByRole('button', { name })

const PAGES = ['/', '/metro', '/metro/denver-co', '/methodology', '/sources', '/about', '/privacy', '/terms', '/no-such-page']

test.describe('Dark mode', () => {
  test.describe('follows the operating system', () => {
    test.use({ colorScheme: 'dark' })

    for (const path of PAGES) {
      test(`${path} paints dark before scripts finish and syncs the theme color`, async ({ page }) => {
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        expect(await isDark(page)).toBe(true)
        expect(await themeColor(page)).toBe('#0e1420')
        const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
        expect(background).toBe(DARK_SURFACE)
      })
    }
  })

  test.describe('light operating system', () => {
    test.use({ colorScheme: 'light' })

    test('pages stay light and keep the brand theme color', async ({ page }) => {
      await page.goto('/privacy')
      expect(await isDark(page)).toBe(false)
      expect(await themeColor(page)).toBe('#1d4ed8')
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(LIGHT_SURFACE)
    })
  })

  test.describe('manual choice', () => {
    test.use({ colorScheme: 'dark' })

    test('persists across reloads and pages and can return to system', async ({ page }) => {
      await page.goto('/privacy')
      await themeButton(page, 'Dark').waitFor()
      await expect(themeButton(page, 'System')).toHaveAttribute('aria-pressed', 'true')

      await themeButton(page, 'Light').click()
      expect(await isDark(page)).toBe(false)
      expect(await themeColor(page)).toBe('#1d4ed8')
      expect(await stored(page)).toBe('light')

      await page.reload()
      expect(await isDark(page)).toBe(false)
      await expect(themeButton(page, 'Light')).toHaveAttribute('aria-pressed', 'true')

      await page.goto('/about')
      expect(await isDark(page)).toBe(false)

      await themeButton(page, 'System').click()
      expect(await stored(page)).toBeNull()
      expect(await isDark(page)).toBe(true)
    })

    test('an explicit dark choice wins over a light operating system', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light' })
      await page.goto('/terms')
      await themeButton(page, 'Dark').click()
      expect(await isDark(page)).toBe(true)
      await page.reload()
      expect(await isDark(page)).toBe(true)
    })

    test('follows the operating system live while on system', async ({ page }) => {
      await page.goto('/privacy')
      await themeButton(page, 'System').waitFor()
      await page.emulateMedia({ colorScheme: 'light' })
      await expect.poll(() => isDark(page)).toBe(false)
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect.poll(() => isDark(page)).toBe(true)
    })

    test('stores only the theme, never anything typed into the tool', async ({ page }) => {
      await page.goto('/')
      await page.getByLabel('Annual Income').fill('91234')
      await page.getByLabel('Annual Income').blur()
      await page.getByLabel(/Work ZIP code/).fill('80202')
      await page.getByRole('button', { name: 'Dark theme' }).click()
      const keys = await page.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)))
      expect(keys.sort()).toEqual(['affordzip-theme', 'affordzip:onboarding-done'])
      const dump = await page.evaluate(() => JSON.stringify(localStorage))
      expect(dump).not.toMatch(/91234|80202/)
    })
  })

  test.describe('map', () => {
    test.use({ colorScheme: 'dark' })

    test('loads the dark basemap and swaps in place when the theme changes', async ({ page }) => {
      const styles: string[] = []
      page.on('request', (r) => {
        if (r.url().includes('/styles/')) styles.push(r.url().split('/styles/')[1])
      })
      await page.goto('/?inc=150000&view=state&state=MD')
      const map = page.getByTestId('map')
      await expect(map).toHaveAttribute('data-view', 'zip-polygons', { timeout: 30000 })
      expect(styles).toEqual(['dark'])
      const polygons = await map.getAttribute('data-polygon-count')
      const fieldCount = await map.getAttribute('data-field-count')
      expect(Number(fieldCount)).toBeGreaterThan(0)

      await page.getByRole('button', { name: 'Dark theme' }).click()
      await expect.poll(() => styles).toEqual(['dark', 'positron'])
      await expect(map).toHaveAttribute('data-map-ready', 'true')
      await expect(map).toHaveAttribute('data-view', 'zip-polygons')
      await expect(map).toHaveAttribute('data-polygon-count', polygons!)
      await expect(map).toHaveAttribute('data-field-count', fieldCount!)
      await expect(page.getByRole('region', { name: 'Map legend' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'false')
    })
  })
})
