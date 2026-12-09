import { expect, test } from './fixtures.ts'

test('the four required features work and survive a reload', async ({ page }) => {
  await page.goto('./')
  const input = page.getByRole('textbox', { name: 'Новая задача' })

  // 1. Add
  await input.fill('Купить молоко')
  await input.press('Enter')
  await input.fill('Позвонить маме')
  await page.getByRole('button', { name: 'Добавить' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(2)

  // 2. Complete
  await page.getByRole('checkbox', { name: 'Купить молоко' }).check()
  await expect(page.getByRole('checkbox', { name: 'Купить молоко' })).toBeChecked()

  // 3. Delete
  await page.getByRole('button', { name: 'Удалить: Позвонить маме' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)

  // 4. Persist
  await page.reload()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('checkbox', { name: 'Купить молоко' })).toBeChecked()
})

test('has a Russian title, language and a favicon', async ({ page }) => {
  await page.goto('./')
  await expect(page).toHaveTitle('Список задач')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
  const favicon = await page.locator('link[rel="icon"]').getAttribute('href')
  expect(favicon).toBeTruthy()
  const response = await page.request.get(new URL(favicon!, page.url()).toString())
  expect(response.ok()).toBe(true)
})
