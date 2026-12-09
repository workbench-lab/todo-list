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
  }, seed([['Первая', true], ['Вторая', true], ['Третья', false], ['Четвёртая', false], ['Пятая', false]]))
})

test('the check mark in the progress ring is upright and centred', async ({ page }) => {
  // The check only shows when every task is done.
  await page.addInitScript((data) => localStorage.setItem('todo-list:v1', data), seed([['Первая', true], ['Вторая', true]]))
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

test('switching tabs moves neither the card nor the tab highlight out of the tab bar', async ({ page }) => {
  await page.goto('./')
  const tabs = ['Активные', 'Выполненные', 'Все', 'Активные']
  const cardTop = () => page.evaluate(() => document.querySelector('main > section')!.getBoundingClientRect().top)
  const top0 = await cardTop()
  for (const tab of tabs) {
    await page.getByRole('button', { name: new RegExp(`^${tab}`) }).click()
    for (let frame = 0; frame < 8; frame++) {
      const state = await page.evaluate(() => {
        const bar = document.querySelector('[role="group"]')!.getBoundingClientRect()
        const pill = document.querySelector('[aria-pressed] > span:first-child')!.getBoundingClientRect()
        return {
          top: document.querySelector('main > section')!.getBoundingClientRect().top,
          pillInside: pill.top >= bar.top - 1 && pill.bottom <= bar.bottom + 1,
        }
      })
      expect(state.top).toBeCloseTo(top0, 0)
      expect(state.pillInside).toBe(true)
      await page.waitForTimeout(40)
    }
  }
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

test('leaving an empty tab removes its empty state', async ({ page }) => {
  await page.addInitScript((data) => localStorage.setItem('todo-list:v1', data), seed([['Первая', true], ['Вторая', true]]))
  await page.goto('./')
  await page.getByRole('button', { name: /^Активные/ }).click()
  await expect(page.getByText('Активных задач нет')).toBeVisible()
  await page.getByRole('button', { name: /^Все/ }).click()
  await expect(page.getByText('Активных задач нет')).toHaveCount(0)
  await expect(page.locator('svg[viewBox="0 0 120 96"]')).toHaveCount(0)
})
