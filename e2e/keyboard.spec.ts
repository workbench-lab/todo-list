import { expect, test } from './fixtures.ts'

test.describe('keyboard only', () => {
  test.skip(({ isMobile }) => isMobile, 'keyboard flows are checked on the desktop project')

  test('add, complete, edit, delete and reorder without a mouse; the result survives a reload', async ({
    app,
    page,
  }) => {
    await app.goto()

    // «/» jumps to the new-task field from anywhere.
    await page.locator('body').press('/')
    await expect(app.input).toBeFocused()
    await expect(app.input).toHaveValue('')

    for (const title of ['Первая', 'Вторая', 'Третья', 'Четвёртая']) {
      await page.keyboard.type(title)
      await page.keyboard.press('Enter')
    }
    await app.expectTitles(['Четвёртая', 'Третья', 'Вторая', 'Первая'])
    await expect(app.input).toBeFocused()

    // Tab order: field → (disabled «Добавить» is skipped) → three filters → the list (one tab stop).
    for (let step = 0; step < 4; step++) await page.keyboard.press('Tab')
    await expect(app.row('Четвёртая')).toBeFocused()

    // Arrow keys move between rows.
    await page.keyboard.press('ArrowDown')
    await expect(app.row('Третья')).toBeFocused()

    // Tab into the row: the checkbox; Space completes the task.
    await page.keyboard.press('Tab')
    await expect(app.checkbox('Третья')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(app.checkbox('Третья')).toBeChecked()

    // Back to the row; Enter edits, Enter saves and gives the focus back to the row.
    await page.keyboard.press('Shift+Tab')
    await expect(app.row('Третья')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(app.editField).toBeFocused()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Третья (изменена)')
    await page.keyboard.press('Enter')
    await expect(app.row('Третья (изменена)')).toBeFocused()

    // Delete removes the focused row; the focus moves to the next one.
    await page.keyboard.press('ArrowDown')
    await expect(app.row('Вторая')).toBeFocused()
    await page.keyboard.press('Delete')
    await app.expectTitles(['Четвёртая', 'Третья (изменена)', 'Первая'])
    await expect(app.row('Первая')).toBeFocused()

    // Reorder: Space grabs the row, arrows move it, Space drops it. Move «Четвёртая» to the bottom.
    await page.keyboard.press('Home')
    await expect(app.row('Четвёртая')).toBeFocused()
    await app.settle()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Space')
    await app.expectTitles(['Третья (изменена)', 'Первая', 'Четвёртая'])
    await expect(app.row('Четвёртая')).toBeFocused()

    await page.reload()
    await app.expectTitles(['Третья (изменена)', 'Первая', 'Четвёртая'])
    await expect(app.checkbox('Третья (изменена)')).toBeChecked()
  })

  test('Escape cancels a keyboard move', async ({ app, page }) => {
    await app.goto()
    await app.add('A', 'B', 'C')
    await app.settle()

    await app.row('C').focus()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await app.expectTitles(['B', 'A', 'C'])
    await page.keyboard.press('Escape')

    await app.expectTitles(['C', 'B', 'A'])
    expect(await app.storedTitles()).toEqual(['C', 'B', 'A'])
  })

  test('Backspace also deletes the focused row, and the last deletion returns the focus to the field', async ({
    app,
    page,
  }) => {
    await app.goto()
    await app.add('Единственная')
    await app.row('Единственная').focus()
    await page.keyboard.press('Backspace')

    await expect(app.rows).toHaveCount(0)
    await expect(app.input).toBeFocused()
  })

  test('«/» jumps to the new-task field from a focused checkbox too', async ({ app, page }) => {
    await app.goto()
    await app.add('Задача')
    await app.checkbox('Задача').focus()
    await page.keyboard.press('/')
    await expect(app.input).toBeFocused()
  })

  test('«/» typed inside a text field stays a character', async ({ app, page }) => {
    await app.goto()
    await app.input.fill('')
    await app.input.press('a')
    await page.keyboard.type('/b')
    await expect(app.input).toHaveValue('a/b')
  })

  test('every interactive element shows a visible focus indicator', async ({ app, page }) => {
    await app.goto()
    await app.add('Готовая', 'Задача')
    // Complete one task from the keyboard: it enables «Очистить выполненные» (a disabled button cannot take
    // focus) and keeps the keyboard modality, so programmatic focus below matches :focus-visible as a Tab would.
    await app.checkbox('Готовая').focus()
    await page.keyboard.press('Space')
    await expect(app.checkbox('Готовая')).toBeChecked()

    const targets = [
      app.input,
      app.filter('Все'),
      app.row('Задача'),
      app.checkbox('Задача'),
      app.editButton('Задача'),
      app.deleteButton('Задача'),
      app.clearCompletedButton,
      page.getByRole('button', { name: /тему$/ }),
    ]
    // Styles change with CSS transitions: compare only once they have finished.
    const transitionsDone = () =>
      page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {}))))

    for (const target of targets) {
      await target.focus()
      await transitionsDone()
      // Compare the focused look with the blurred look of the element or of its visual stand-in.
      const focused = await target.evaluate(describeFocusRing)
      await target.evaluate((element) => (element as HTMLElement).blur())
      await transitionsDone()
      const blurred = await target.evaluate(describeFocusRing)
      expect(focused, `focus ring for ${target}`).not.toEqual(blurred)
    }

    function describeFocusRing(element: Element) {
      const parts = [element, element.parentElement, element.nextElementSibling, element.firstElementChild]
      return parts
        .filter((part): part is Element => part !== null)
        .map((part) => {
          const style = getComputedStyle(part)
          return [style.outlineStyle, style.outlineWidth, style.boxShadow, style.borderColor].join('|')
        })
        .join('||')
    }
  })
})
