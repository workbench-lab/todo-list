import { test as base, expect, type Locator, type Page } from '@playwright/test'

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const TODOS_KEY = 'todo-list:v1'
export const THEME_KEY = 'todo-list:theme'

export interface StoredTodo {
  id: string
  title: string
  completed: boolean
  createdAt: number
}

/** A small page object: the selectors a user would use (roles and accessible names), nothing tied to CSS. */
export class TodoApp {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
  }

  get input(): Locator {
    return this.page.getByRole('textbox', { name: 'Новая задача' })
  }

  get addButton(): Locator {
    return this.page.getByRole('button', { name: 'Добавить' })
  }

  get list(): Locator {
    return this.page.getByRole('list', { name: 'Задачи' })
  }

  get rows(): Locator {
    return this.list.getByRole('listitem')
  }

  get editField(): Locator {
    return this.page.getByRole('textbox', { name: 'Изменить задачу' })
  }

  get toast(): Locator {
    return this.page.getByText(/^(Задача удалена|Удалено задач: \d+)$/)
  }

  get undoButton(): Locator {
    return this.page.getByRole('button', { name: 'Отменить' })
  }

  get clearCompletedButton(): Locator {
    return this.page.getByRole('button', { name: 'Очистить выполненные' })
  }

  get filters(): Locator {
    return this.page.getByRole('group', { name: 'Показать задачи' })
  }

  /** A filter tab by its label; its accessible name also carries the count («Активные: 2»). */
  filter(label: 'Все' | 'Активные' | 'Выполненные'): Locator {
    return this.filters.getByRole('button', { name: new RegExp(`^${label}\\s*:`) })
  }

  row(title: string): Locator {
    // A completed row is labelled «title, выполнена».
    return this.list.getByRole('listitem', { name: new RegExp(`^${escapeRegExp(title)}(, выполнена)?$`) })
  }

  checkbox(title: string): Locator {
    return this.row(title).getByRole('checkbox')
  }

  editButton(title: string): Locator {
    return this.page.getByRole('button', { name: `Редактировать: ${title}`, exact: true })
  }

  deleteButton(title: string): Locator {
    return this.page.getByRole('button', { name: `Удалить: ${title}`, exact: true })
  }

  handle(title: string): Locator {
    return this.row(title).locator('[title="Перетащите, чтобы изменить порядок"]')
  }

  async goto(path = './') {
    await this.page.goto(path)
    await expect(this.page.getByRole('heading', { level: 1, name: 'Мои задачи' })).toBeVisible()
  }

  /** Adds tasks with Enter, in the given order (each new one goes on top). */
  async add(...titles: string[]) {
    for (const title of titles) {
      await this.input.fill(title)
      await this.input.press('Enter')
      await expect(this.row(title)).toBeVisible()
    }
  }

  /** Asserts the visible order of the rows (auto-retries while rows animate in and out). */
  async expectTitles(titles: string[]) {
    await expect(this.rows).toHaveText(titles)
  }

  /**
   * Waits until no row is entering or leaving, so that boxes measured for a drag are final:
   * while a row animates, motion writes its height in px; at rest it is `auto`.
   */
  async settle() {
    await expect(this.list.locator('li[style*="height:"]:not([style*="height: auto"])')).toHaveCount(0)
  }

  async stored(): Promise<{ version: number; todos: StoredTodo[] } | null> {
    return this.page.evaluate((key) => {
      const raw = window.localStorage.getItem(key)
      return raw === null ? null : JSON.parse(raw)
    }, TODOS_KEY)
  }

  async storedTitles(): Promise<string[]> {
    return ((await this.stored())?.todos ?? []).map((todo) => todo.title)
  }

  /** Whether the document scrolls sideways (the classic responsive bug). */
  async horizontalOverflow(): Promise<number> {
    return this.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  }
}

/**
 * Every test gets a fresh browser context (so localStorage starts empty) and fails on any console error
 * or uncaught exception in the page.
 */
export const test = base.extend<{ app: TodoApp; expectedPageErrors: RegExp[]; failOnPageErrors: void }>({
  /** Errors a test provokes on purpose, e.g. by blocking a request: `test.use({ expectedPageErrors: [/…/] })`. */
  expectedPageErrors: [[], { option: true }],
  failOnPageErrors: [
    async ({ page, expectedPageErrors }, provide) => {
      const errors: string[] = []
      const record = (text: string) => {
        if (!expectedPageErrors.some((pattern) => pattern.test(text))) errors.push(text)
      }
      page.on('console', (message) => {
        if (message.type() === 'error') record(`console.error: ${message.text()}`)
      })
      page.on('pageerror', (error) => record(`uncaught: ${error.message}`))
      await provide()
      expect(errors, 'the page logged errors').toEqual([])
    },
    { auto: true },
  ],
  app: async ({ page }, provide) => {
    await provide(new TodoApp(page))
  },
})

export { expect }
