import { expect, test, TODOS_KEY } from './fixtures.ts'

test.describe('persistence', () => {
  test('keeps text, completed state, edits and custom order after a reload', async ({ app, page }) => {
    await app.goto()
    await app.add('Первая', 'Вторая', 'Третья', 'Четвёртая')
    await app.expectTitles(['Четвёртая', 'Третья', 'Вторая', 'Первая'])

    // Complete one task.
    await app.checkbox('Вторая').check()

    // Edit another.
    await app.editButton('Третья').click()
    await app.editField.fill('Третья (изменена)')
    await app.editField.press('Enter')

    // Move «Четвёртая» two places down (keyboard reorder: Space grabs, arrows move, Space drops).
    await app.settle()
    await app.row('Четвёртая').focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    await app.expectTitles(['Третья (изменена)', 'Вторая', 'Четвёртая', 'Первая'])

    // Delete one.
    await app.deleteButton('Первая').click()
    await app.expectTitles(['Третья (изменена)', 'Вторая', 'Четвёртая'])

    await page.reload()

    await app.expectTitles(['Третья (изменена)', 'Вторая', 'Четвёртая'])
    await expect(app.checkbox('Вторая')).toBeChecked()
    await expect(app.checkbox('Третья (изменена)')).not.toBeChecked()
    await expect(app.checkbox('Четвёртая')).not.toBeChecked()
    await expect(page.getByText('Выполнено 1 из 3')).toBeVisible()
  })

  test('stores the list as versioned JSON under a namespaced key', async ({ app }) => {
    await app.goto()
    await app.add('Купить молоко')
    await app.checkbox('Купить молоко').check()

    const stored = await app.stored()
    expect(stored).toEqual({
      version: 1,
      todos: [{ id: expect.any(String), title: 'Купить молоко', completed: true, createdAt: expect.any(Number) }],
    })
  })

  test('shows the same list in a newly opened tab', async ({ app, context }) => {
    await app.goto()
    await app.add('Из первой вкладки')

    const second = await context.newPage()
    await second.goto('./')
    await expect(second.getByRole('listitem', { name: 'Из первой вкладки' })).toBeVisible()
  })

  test('keeps two open tabs in sync', async ({ app, context }) => {
    await app.goto()
    const second = await context.newPage()
    await second.goto('./')
    const secondList = second.getByRole('list', { name: 'Задачи' }).getByRole('listitem')

    await app.add('Добавлена в первой')
    await expect(secondList).toHaveText(['Добавлена в первой'])

    await app.checkbox('Добавлена в первой').check()
    await expect(second.getByRole('checkbox', { name: 'Добавлена в первой' })).toBeChecked()

    await second.getByRole('button', { name: 'Удалить: Добавлена в первой' }).click()
    await expect(app.rows).toHaveCount(0)
  })

  test('opens with an empty list instead of crashing when the saved data is corrupted', async ({ app, page }) => {
    await app.goto()
    await page.evaluate((key) => window.localStorage.setItem(key, '{"version":1,"todos":[{"id":'), TODOS_KEY)
    await page.reload()

    await expect(page.getByText('Список пуст')).toBeVisible()
    await app.add('Новая')
    await page.reload()
    await app.expectTitles(['Новая'])
  })

  test('keeps the valid tasks of partly broken data', async ({ app, page }) => {
    await app.goto()
    await page.evaluate((key) => {
      const data = {
        version: 1,
        todos: [{ id: 'ok', title: 'Целая', completed: true, createdAt: 1 }, { id: 42 }, null, 'мусор'],
      }
      window.localStorage.setItem(key, JSON.stringify(data))
    }, TODOS_KEY)
    await page.reload()

    await app.expectTitles(['Целая'])
    await expect(app.checkbox('Целая')).toBeChecked()
  })

  test('warns when the browser refuses to save, and keeps working', async ({ app, page }) => {
    await page.addInitScript((key) => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name: string, value: string) {
        if (name === key) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
    }, TODOS_KEY)
    await app.goto()
    await app.add('Только в памяти')

    await expect(page.getByRole('alert')).toContainText('Браузер не даёт сохранить задачи')
    await app.checkbox('Только в памяти').check()
    await expect(app.checkbox('Только в памяти')).toBeChecked()
  })
})
