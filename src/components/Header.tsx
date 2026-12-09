import { formatToday, toLocalDateString } from '../lib/format'
import type { TodoStats } from '../lib/todos'
import type { Theme } from '../types'
import { ProgressRing } from './ProgressRing'
import { ThemeToggle } from './ThemeToggle'
import styles from './Header.module.css'

interface HeaderProps {
  now: Date
  stats: TodoStats
  theme: Theme
  onToggleTheme: (origin?: { x: number; y: number }) => void
}

function statusText({ total, completed }: TodoStats): string {
  if (total === 0) return 'Начните с первой задачи'
  if (completed === total) return 'Все задачи выполнены\u00a0— отличная работа!'
  return `Выполнено ${completed} из ${total}`
}

export function Header({ now, stats, theme, onToggleTheme }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.topRow}>
        <time className={styles.date} dateTime={toLocalDateString(now)}>
          {formatToday(now)}
        </time>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </div>
      <div className={styles.titleRow}>
        <div className={styles.titles}>
          <h1 className={styles.title} id="app-title">
            Мои задачи
          </h1>
          {/* Not a live region: App's announcer already speaks every change, once. */}
          <p className={styles.status}>{statusText(stats)}</p>
        </div>
        <ProgressRing completed={stats.completed} total={stats.total} />
      </div>
    </header>
  )
}
