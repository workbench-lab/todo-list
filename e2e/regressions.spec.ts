import { expect, test } from './fixtures.ts'

const seed = (todos: Array<[string, boolean]>) =>
  JSON.stringify({
    version: 1,
    todos: todos.map(([title, completed], index) => ({ id: `r${index}`, title, completed, createdAt: index })),
  })

test.beforeEach(async ({ page }) => {
  await page.addInitScript((data) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('todo-list:v1', data)
      sessionStorage.setItem('seeded', '1')
    }
  }, seed([['Первая', true], ['Вторая', true]]))
})

test('the check mark in the progress ring is upright and centred', async ({ page }) => {
  await page.goto('./')
  const geometry = await page.evaluate(() => {
    const ring = document.querySelector('[role="img"]')!.getBoundingClientRect()
    const icon = document.querySelector('[role="img"] span svg')!
    const box = icon.getBoundingClientRect()
    return {
      transform: getComputedStyle(icon).transform,
      dx: Math.abs(box.x + box.width / 2 - (ring.x + ring.width / 2)),
      dy: Math.abs(box.y + box.height / 2 - (ring.y + ring.height / 2)),
    }
  })
  expect(geometry.transform).toBe('none')
  expect(geometry.dx).toBeLessThan(1)
  expect(geometry.dy).toBeLessThan(1)
})

test('the card is centred vertically when the list is short', async ({ page }) => {
  await page.goto('./')
  const offset = await page.evaluate(() => {
    const card = document.querySelector('main > section')!.getBoundingClientRect()
    return Math.abs((card.top + card.bottom) / 2 - window.innerHeight / 2)
  })
  // The hint line below the card shifts it up a little, which is intended.
  expect(offset).toBeLessThan(40)
})

test('a dragged row cannot leave the list', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse drag')
  await page.goto('./')
  const row = page.getByRole('listitem').last()
  await row.hover()
  const handle = row.locator('[title="Перетащите, чтобы изменить порядок"]')
  const box = (await handle.boundingBox())!
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight)

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  for (let step = 1; step <= 20; step++) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + step * 30)

  const during = await page.evaluate(() => {
    const list = document.querySelector('ul')!.getBoundingClientRect()
    const rows = [...document.querySelectorAll('li')].map((li) => li.getBoundingClientRect())
    return {
      overflowBelow: Math.max(...rows.map((r) => r.bottom)) - list.bottom,
      pageHeight: document.documentElement.scrollHeight,
    }
  })
  await page.mouse.up()

  // A couple of px of slack for the lift scale while dragging.
  expect(during.overflowBelow).toBeLessThan(3)
  expect(during.pageHeight).toBeLessThanOrEqual(pageHeight)
})
