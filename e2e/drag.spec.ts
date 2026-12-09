import type { Locator, Page } from '@playwright/test'
import { expect, test, type TodoApp } from './fixtures.ts'

/** Centre of an element's box. */
async function centre(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`no box for ${locator}`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}

/** Presses on `from`, moves in small steps (like a hand) down to `toY`, releases. */
async function mouseDrag(page: Page, from: Locator, toY: number) {
  const start = await centre(from)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x, start.y + 4, { steps: 2 })
  await page.mouse.move(start.x, toY, { steps: 20 })
  await page.mouse.up()
}

/** Just below the vertical middle of a row: far enough for the dragged row to swap past it. */
async function belowMiddleOf(app: TodoApp, title: string) {
  const { box } = await centre(app.row(title))
  return box.y + box.height * 0.8
}

test.describe('drag and drop with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'mouse only')

  test.beforeEach(async ({ app }) => {
    await app.goto()
    await app.add('Первая', 'Вторая', 'Третья')
    await app.expectTitles(['Третья', 'Вторая', 'Первая'])
    await app.settle()
  })

  test('the grip handle is hidden until the row is hovered', async ({ app }) => {
    await app.page.mouse.move(0, 0)
    await expect(app.handle('Вторая')).toHaveCSS('opacity', '0')
    await app.row('Вторая').hover()
    await expect(app.handle('Вторая')).toHaveCSS('opacity', '1')
    await expect(app.handle('Вторая')).toHaveCSS('cursor', 'grab')
  })

  test('dragging a row by its handle reorders the list, and the order survives a reload', async ({ app, page }) => {
    await app.row('Третья').hover()
    await mouseDrag(page, app.handle('Третья'), await belowMiddleOf(app, 'Первая'))

    await app.expectTitles(['Вторая', 'Первая', 'Третья'])
    await expect.poll(() => app.storedTitles()).toEqual(['Вторая', 'Первая', 'Третья'])

    await page.reload()
    await app.expectTitles(['Вторая', 'Первая', 'Третья'])
  })

  test('dragging upwards works too', async ({ app, page }) => {
    await app.row('Первая').hover()
    const top = await centre(app.row('Третья'))
    await mouseDrag(page, app.handle('Первая'), top.box.y + top.box.height * 0.2)
    await app.expectTitles(['Первая', 'Третья', 'Вторая'])
  })

  test('dragging by the text does not move the row', async ({ app, page }) => {
    await mouseDrag(page, page.getByText('Третья', { exact: true }), await belowMiddleOf(app, 'Первая'))
    await app.settle()
    await app.expectTitles(['Третья', 'Вторая', 'Первая'])
  })

  test('a drop does not toggle or delete anything by accident', async ({ app, page }) => {
    await app.row('Третья').hover()
    await mouseDrag(page, app.handle('Третья'), await belowMiddleOf(app, 'Вторая'))
    await app.expectTitles(['Вторая', 'Третья', 'Первая'])
    for (const title of ['Первая', 'Вторая', 'Третья']) await expect(app.checkbox(title)).not.toBeChecked()
    await expect(app.toast).toBeHidden()
  })

  test('in a filtered view only the visible tasks swap places', async ({ app, page }) => {
    await app.add('Четвёртая')
    await app.checkbox('Вторая').check()
    await app.filter('Активные').click()
    await app.expectTitles(['Четвёртая', 'Третья', 'Первая'])
    await app.settle()

    await app.row('Четвёртая').hover()
    await mouseDrag(page, app.handle('Четвёртая'), await belowMiddleOf(app, 'Первая'))
    await app.expectTitles(['Третья', 'Первая', 'Четвёртая'])

    await app.filter('Все').click()
    // «Вторая» (completed, hidden) keeps its slot; the visible ones fill the others in the new order.
    await app.expectTitles(['Третья', 'Первая', 'Вторая', 'Четвёртая'])
  })
})

test.describe('drag and drop on a touch screen', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch only')
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch drag is simulated through CDP')

  test('the grip handle is always visible and dragging it reorders the list', async ({ app, page }) => {
    await app.goto()
    await app.add('Первая', 'Вторая', 'Третья')
    await app.settle()

    const opacity = await app.handle('Третья').evaluate((element) => Number(getComputedStyle(element).opacity))
    expect(opacity).toBeGreaterThan(0.3)

    const start = await centre(app.handle('Третья'))
    const endY = await belowMiddleOf(app, 'Первая')
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: string, y?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart' | 'touchMove' | 'touchEnd',
        touchPoints: y === undefined ? [] : [{ x: start.x, y, id: 1 }],
      })

    await touch('touchStart', start.y)
    for (let step = 1; step <= 20; step++) await touch('touchMove', start.y + ((endY - start.y) * step) / 20)
    await touch('touchEnd')

    await app.expectTitles(['Вторая', 'Первая', 'Третья'])
    await page.reload()
    await app.expectTitles(['Вторая', 'Первая', 'Третья'])
  })

  test('swiping over a row (not the handle) scrolls instead of dragging', async ({ app, page }) => {
    await app.goto()
    await app.add('Первая', 'Вторая', 'Третья')
    await app.settle()

    const start = await centre(page.getByText('Третья', { exact: true }))
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y, id: 1 }] })
    for (let step = 1; step <= 10; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: start.x, y: start.y + step * 14, id: 1 }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await app.settle()
    await app.expectTitles(['Третья', 'Вторая', 'Первая'])
  })
})
