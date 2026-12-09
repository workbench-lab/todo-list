import { expect, test, THEME_KEY } from './fixtures.ts'

const LIGHT_BG = 'rgb(244, 243, 239)'
const DARK_BG = 'rgb(11, 13, 18)'

test.describe('theme', () => {
  test.describe('with a light system theme', () => {
    test.use({ colorScheme: 'light' })

    test('starts light, switches to dark and remembers the choice after a reload', async ({ app, page }) => {
      await app.goto()
      const html = page.locator('html')
      await expect(html).toHaveAttribute('data-theme', 'light')
      await expect(html).toHaveCSS('background-color', LIGHT_BG)

      await page.getByRole('button', { name: 'Включить тёмную тему' }).click()
      await expect(html).toHaveAttribute('data-theme', 'dark')
      await expect(html).toHaveCSS('background-color', DARK_BG)
      await expect(html).toHaveCSS('color-scheme', 'dark')
      await expect(page.getByRole('button', { name: 'Включить светлую тему' })).toBeVisible()
      expect(await page.evaluate((key) => window.localStorage.getItem(key), THEME_KEY)).toBe('dark')

      await page.reload()
      await expect(html).toHaveAttribute('data-theme', 'dark')
      await expect(page.getByRole('button', { name: 'Включить светлую тему' })).toBeVisible()

      await page.getByRole('button', { name: 'Включить светлую тему' }).click()
      await expect(html).toHaveAttribute('data-theme', 'light')
    })

    test.describe('before the app bundle runs', () => {
      // The bundle is blocked on purpose below, which the browser reports as a console error.
      test.use({ expectedPageErrors: [/Failed to load resource/] })

      test('the saved theme is applied by the inline script (no flash of the wrong theme)', async ({ page }) => {
        await page.addInitScript((key) => window.localStorage.setItem(key, 'dark'), THEME_KEY)
        await page.route('**/assets/*.js', (route) => route.abort())
        await page.goto('./')
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
        await expect(page.locator('html')).toHaveCSS('background-color', DARK_BG)
      })
    })
  })

  test.describe('with a dark system theme', () => {
    test.use({ colorScheme: 'dark' })

    test('follows the system theme by default', async ({ app, page }) => {
      await app.goto()
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expect(page.locator('html')).toHaveCSS('background-color', DARK_BG)
      await expect(page.getByRole('button', { name: 'Включить светлую тему' })).toBeVisible()
    })

    test('a saved light choice wins over the dark system theme', async ({ app, page }) => {
      await app.goto()
      await page.getByRole('button', { name: 'Включить светлую тему' }).click()
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
      await expect(page.locator('html')).toHaveCSS('background-color', LIGHT_BG)
    })
  })
})
