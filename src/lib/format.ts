const pluralRules = new Intl.PluralRules('ru-RU')

/**
 * Russian plural form: pluralize(1, ['задача', 'задачи', 'задач']) → 'задача',
 * 3 → 'задачи', 5 → 'задач', 21 → 'задача'.
 */
export function pluralize(count: number, [one, few, many]: readonly [string, string, string]): string {
  const rule = pluralRules.select(count)
  if (rule === 'one') return one
  if (rule === 'few') return few
  return many
}

export const TASK_FORMS = ['задача', 'задачи', 'задач'] as const

const dateFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })

/** «Среда, 9 декабря» */
export function formatToday(date: Date): string {
  const text = dateFormatter.format(date)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Local calendar date as YYYY-MM-DD (toISOString would give the UTC date, wrong near midnight). */
export function toLocalDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}
