import type { Page } from '@playwright/test'
import { expect, test, type TodoApp } from './fixtures.ts'

const LONG_WORD = 'Сверхдлинноесловобезединогопробела'.repeat(6).slice(0, 200)
const LONG_SENTENCE =
  'Подготовить подробный отчёт о проделанной работе за квартал и отправить его руководителю до пятницы'

/**
 * Gaps between the card's inner edges and each block inside it (the input row, the filters, every row of the
 * list, the footer). Content that is wider than the card shows up as a negative or lopsided gap.
 */
async function cardGaps(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('section[aria-labelledby="app-title"]')!
    const cardBox = card.getBoundingClientRect()
    const blocks = [
      ...card.querySelectorAll(':scope > form, :scope > [role="group"], :scope > footer, :scope li'),
    ]
    return blocks.map((block) => {
      const box = block.getBoundingClientRect()
      return {
        block: block.tagName.toLowerCase() + (block.getAttribute('aria-label') ? `[${block.getAttribute('aria-label')!.slice(0, 20)}]` : ''),
        left: Math.round(box.left - cardBox.left),
        right: Math.round(cardBox.right - box.right),
      }
    })
  })
}

async function expectContentInsideCard(page: Page) {
  for (const gap of await cardGaps(page)) {
    expect(gap.left, `${gap.block} sticks out on the left`).toBeGreaterThanOrEqual(0)
    expect(gap.right, `${gap.block} sticks out on the right`).toBeGreaterThanOrEqual(0)
    expect(Math.abs(gap.left - gap.right), `${gap.block} is off-centre in the card`).toBeLessThanOrEqual(1)
  }
}

async function expectRowControlsVisible(app: TodoApp, title: string) {
  const viewport = app.page.viewportSize()!
  for (const control of [app.checkbox(title), app.editButton(title), app.deleteButton(title)]) {
    const box = await control.boundingBox()
    expect(box, `${control} has no box`).not.toBeNull()
    expect(box!.x, `${control} starts off-screen`).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width, `${control} ends off-screen`).toBeLessThanOrEqual(viewport.width)
  }
}

test.describe('layout at the project viewport', () => {
  test('nothing scrolls sideways: empty, full, editing and with the toast', async ({ app }) => {
    await app.goto()
    expect(await app.horizontalOverflow()).toBeLessThanOrEqual(0)

    await app.add(LONG_WORD, LONG_SENTENCE, 'Короткая')
    await app.settle()
    expect(await app.horizontalOverflow()).toBeLessThanOrEqual(0)
    await expectContentInsideCard(app.page)
    for (const title of [LONG_WORD, LONG_SENTENCE, 'Короткая']) await expectRowControlsVisible(app, title)

    await app.editButton(LONG_SENTENCE).click()
    await expect(app.editField).toBeVisible()
    expect(await app.horizontalOverflow()).toBeLessThanOrEqual(0)
    await app.editField.press('Escape')

    await app.deleteButton('Короткая').click()
    await expect(app.toast).toBeVisible()
    expect(await app.horizontalOverflow()).toBeLessThanOrEqual(0)
  })

  test('long text wraps inside its row and never runs under the buttons', async ({ app, page }) => {
    await app.goto()
    await app.add(LONG_WORD)
    await app.settle()

    const text = page.getByText(LONG_WORD, { exact: true })
    const textBox = (await text.boundingBox())!
    const editBox = (await app.editButton(LONG_WORD).boundingBox())!
    const rowBox = (await app.row(LONG_WORD).boundingBox())!
    expect(textBox.x + textBox.width).toBeLessThanOrEqual(editBox.x)
    expect(textBox.height).toBeGreaterThan(40)
    expect(rowBox.height).toBeGreaterThanOrEqual(textBox.height)
  })

  test('the new-task field and the «Добавить» button sit on one line', async ({ app }) => {
    await app.goto()
    const field = (await app.input.boundingBox())!
    const button = (await app.addButton.boundingBox())!
    expect(Math.abs(field.y + field.height / 2 - (button.y + button.height / 2))).toBeLessThanOrEqual(4)
    expect(field.x + field.width).toBeLessThanOrEqual(button.x)
  })

  test('touch targets are large enough on phones', async ({ app, isMobile }) => {
    test.skip(!isMobile, 'touch only')
    await app.goto()
    await app.add('Задача')
    await app.settle()
    for (const control of [app.checkbox('Задача'), app.editButton('Задача'), app.deleteButton('Задача'), app.addButton]) {
      const box = (await control.boundingBox())!
      expect(Math.min(box.width, box.height), `${control} is too small to tap`).toBeGreaterThanOrEqual(36)
    }
  })
})

test.describe('layout on narrow phones', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone widths are checked on the mobile project')

  for (const width of [320, 360, 375]) {
    test(`fits a ${width}px wide screen without sideways scrolling`, async ({ app, page }) => {
      await page.setViewportSize({ width, height: 740 })
      await app.goto()
      expect(await app.horizontalOverflow(), 'empty list').toBeLessThanOrEqual(0)

      await app.add(LONG_SENTENCE, 'Купить молоко')
      await app.settle()
      expect(await app.horizontalOverflow(), 'with tasks').toBeLessThanOrEqual(0)
      await expectContentInsideCard(page)
      await expectRowControlsVisible(app, 'Купить молоко')
    })
  }
})
