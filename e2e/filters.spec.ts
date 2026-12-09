import { expect, test } from './fixtures.ts'

test.describe('filters', () => {
  test('are hidden until there is a task', async ({ app }) => {
    await app.goto()
    await expect(app.filters).toBeHidden()
    await expect(app.clearCompletedButton).toBeHidden()
    await app.add('Первая')
    await expect(app.filters).toBeVisible()
  })

  test('show counts, filter the list and keep the choice in the URL across a reload', async ({ app, page }) => {
    await app.goto()
    await app.add('A', 'B', 'C')
    await app.checkbox('B').check()

    await expect(app.filter('Все')).toHaveAttribute('aria-pressed', 'true')
    await expect(app.filter('Все')).toContainText('3')
    await expect(app.filter('Активные')).toContainText('2')
    await expect(app.filter('Выполненные')).toContainText('1')

    await app.filter('Активные').click()
    await app.expectTitles(['C', 'A'])
    await expect(app.filter('Активные')).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/#\/active$/)

    await page.reload()
    await app.expectTitles(['C', 'A'])
    await expect(app.filter('Активные')).toHaveAttribute('aria-pressed', 'true')

    await app.filter('Выполненные').click()
    await app.expectTitles(['B'])
    await expect(page).toHaveURL(/#\/completed$/)

    await app.filter('Все').click()
    await app.expectTitles(['C', 'B', 'A'])
    expect(new URL(page.url()).hash).toBe('')
  })

  test('open from a link to a filter', async ({ app, page }) => {
    await app.goto()
    await app.add('A', 'B')
    await app.checkbox('A').check()

    await app.goto('./#/completed')
    await app.expectTitles(['A'])
    await expect(app.filter('Выполненные')).toHaveAttribute('aria-pressed', 'true')

    // Changing the hash by hand (or with back/forward) switches the view too.
    await page.evaluate(() => {
      window.location.hash = '#/active'
    })
    await app.expectTitles(['B'])
  })

  test('hide a task that stops matching and explain an empty view', async ({ app, page }) => {
    await app.goto()
    await app.add('Единственная')
    await app.filter('Активные').click()

    // click(), not check(): the row leaves the «Активные» view right away, so its checkbox cannot be re-read.
    await app.checkbox('Единственная').click()
    await expect(app.rows).toHaveCount(0)
    await expect(page.getByText('Всё сделано — можно выдохнуть.')).toBeVisible()
    await expect(app.filter('Активные')).toContainText('0')

    await app.filter('Выполненные').click()
    await app.expectTitles(['Единственная'])
    await app.checkbox('Единственная').click()
    await expect(app.rows).toHaveCount(0)
    await expect(page.getByText('Пока ничего не выполнено')).toBeVisible()
  })

  test('switch to «Все» when a task is added in the «Выполненные» view', async ({ app, page }) => {
    await app.goto()
    await app.add('Старая')
    await app.checkbox('Старая').check()
    await app.filter('Выполненные').click()

    await app.add('Новая')
    await expect(app.filter('Все')).toHaveAttribute('aria-pressed', 'true')
    await app.expectTitles(['Новая', 'Старая'])
    expect(new URL(page.url()).hash).toBe('')
  })
})
