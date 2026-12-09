import { expect, test } from './fixtures.ts'

test.describe('editing', () => {
  test.beforeEach(async ({ app }) => {
    await app.goto()
    await app.add('Купить молоко', 'Позвонить маме')
  })

  test('double-click edits the text, Enter saves and the change survives a reload', async ({
    app,
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'double-click is the mouse shortcut; touch uses the pencil button')
    await page.getByText('Купить молоко', { exact: true }).dblclick()
    await expect(app.editField).toBeFocused()
    await expect(app.editField).toHaveValue('Купить молоко')

    await app.editField.fill('  Купить   кефир ')
    await app.editField.press('Enter')

    await expect(app.editField).toBeHidden()
    await app.expectTitles(['Позвонить маме', 'Купить кефир'])
    await expect(app.row('Купить кефир')).toBeFocused()

    await page.reload()
    await app.expectTitles(['Позвонить маме', 'Купить кефир'])
  })

  test('the pencil button edits and the check button saves', async ({ app }) => {
    await app.editButton('Позвонить маме').click()
    await expect(app.editField).toBeFocused()
    await expect(app.deleteButton('Позвонить маме')).toBeHidden()

    await app.editField.fill('Позвонить папе')
    await app.page.getByRole('button', { name: 'Сохранить изменения' }).click()

    await expect(app.editField).toBeHidden()
    await app.expectTitles(['Позвонить папе', 'Купить молоко'])
    expect(await app.storedTitles()).toEqual(['Позвонить папе', 'Купить молоко'])
  })

  test('Escape cancels the edit', async ({ app }) => {
    await app.editButton('Купить молоко').click()
    await app.editField.fill('Что-то другое')
    await app.editField.press('Escape')

    await expect(app.editField).toBeHidden()
    await app.expectTitles(['Позвонить маме', 'Купить молоко'])
  })

  test('emptying the text cancels the edit instead of deleting the task', async ({ app }) => {
    await app.editButton('Купить молоко').click()
    await app.editField.fill('   ')
    await app.editField.press('Enter')

    await expect(app.editField).toBeHidden()
    await app.expectTitles(['Позвонить маме', 'Купить молоко'])
    expect(await app.storedTitles()).toEqual(['Позвонить маме', 'Купить молоко'])
  })

  test('clicking elsewhere saves the edit', async ({ app, page }) => {
    await app.editButton('Купить молоко').click()
    await app.editField.fill('Купить хлеб')
    await page.getByRole('heading', { name: 'Мои задачи' }).click()

    await expect(app.editField).toBeHidden()
    await app.expectTitles(['Позвонить маме', 'Купить хлеб'])
  })

  test('editing does not change the completed state or the position', async ({ app }) => {
    await app.checkbox('Позвонить маме').check()
    await app.editButton('Позвонить маме').click()
    await app.editField.fill('Позвонить маме вечером')
    await app.editField.press('Enter')

    await app.expectTitles(['Позвонить маме вечером', 'Купить молоко'])
    await expect(app.checkbox('Позвонить маме вечером')).toBeChecked()
  })
})
