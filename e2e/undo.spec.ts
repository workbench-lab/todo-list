import { expect, test } from './fixtures.ts'

test.describe('delete and undo', () => {
  test.beforeEach(async ({ app }) => {
    await app.goto()
    await app.add('A', 'B', 'C')
    await app.expectTitles(['C', 'B', 'A'])
  })

  test('undo puts a deleted task back in its place, with its state, and it stays after a reload', async ({
    app,
    page,
  }) => {
    await app.checkbox('B').check()
    await app.deleteButton('B').click()

    await app.expectTitles(['C', 'A'])
    await expect(app.toast).toHaveText('Задача удалена')
    expect(await app.storedTitles()).toEqual(['C', 'A'])

    await app.undoButton.click()

    await app.expectTitles(['C', 'B', 'A'])
    await expect(app.checkbox('B')).toBeChecked()
    await expect(app.toast).toBeHidden()

    await page.reload()
    await app.expectTitles(['C', 'B', 'A'])
    await expect(app.checkbox('B')).toBeChecked()
  })

  test('collects several deletions in one toast and restores them all in order', async ({ app }) => {
    await app.deleteButton('C').click()
    await app.deleteButton('A').click()
    await app.expectTitles(['B'])
    await expect(app.toast).toHaveText('Удалено задач: 2')

    await app.undoButton.click()
    await app.expectTitles(['C', 'B', 'A'])
  })

  test('«Очистить выполненные» removes completed tasks and can be undone', async ({ app }) => {
    await expect(app.clearCompletedButton).toBeDisabled()
    await app.checkbox('C').check()
    await app.checkbox('A').check()

    await app.clearCompletedButton.click()
    await app.expectTitles(['B'])
    await expect(app.toast).toHaveText('Удалено задач: 2')
    await expect(app.clearCompletedButton).toBeDisabled()

    await app.undoButton.click()
    await app.expectTitles(['C', 'B', 'A'])
    await expect(app.checkbox('C')).toBeChecked()
    await expect(app.checkbox('A')).toBeChecked()
  })

  test('Ctrl+Z undoes while the toast is visible', async ({ app, page, isMobile }) => {
    test.skip(isMobile, 'keyboard shortcut')
    await app.deleteButton('B').click()
    await app.expectTitles(['C', 'A'])

    await page.keyboard.press('Control+z')
    await app.expectTitles(['C', 'B', 'A'])
  })

  test('Ctrl+Z also works right after ticking a checkbox', async ({ app, page, isMobile }) => {
    test.skip(isMobile, 'keyboard shortcut')
    await app.deleteButton('B').click()
    await app.expectTitles(['C', 'A'])
    await app.checkbox('C').check()
    await expect(app.checkbox('C')).toBeFocused()
    await expect(app.toast).toBeVisible()

    await page.keyboard.press('Control+z')
    await app.expectTitles(['C', 'B', 'A'])
  })

  test('the toast goes away by itself after about 6 seconds and the deletion becomes final', async ({
    app,
    page,
  }) => {
    await app.deleteButton('B').click()
    await expect(app.toast).toBeVisible()

    await expect(app.toast).toBeHidden({ timeout: 9_000 })
    await page.reload()
    await app.expectTitles(['C', 'A'])
  })

  test('the countdown pauses while the pointer is over the toast', async ({ app, page, isMobile }) => {
    test.skip(isMobile, 'no hover on touch screens')
    await app.deleteButton('B').click()
    await app.undoButton.hover()

    // Proving that something does NOT happen needs real time to pass: longer than the 6 s countdown.
    await page.waitForTimeout(7_000)
    await expect(app.toast).toBeVisible()

    await page.mouse.move(1, 1)
    await expect(app.toast).toBeHidden({ timeout: 9_000 })
  })

  test('the toast fits the screen and keeps the undo button reachable', async ({ app, page }) => {
    await app.deleteButton('B').click()
    await expect(app.undoButton).toBeVisible()
    const viewport = page.viewportSize()!
    // The toast springs in from below; measure it once it has come to rest.
    await expect
      .poll(async () => {
        const rest = await app.undoButton.boundingBox()
        return rest ? rest.y + rest.height : Infinity
      })
      .toBeLessThanOrEqual(viewport.height)
    const box = await app.undoButton.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height)
    expect(await app.horizontalOverflow()).toBeLessThanOrEqual(0)
  })
})
