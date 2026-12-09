import { motion } from 'motion/react'
import type { TodoStats } from '../lib/todos'
import type { Filter } from '../types'
import styles from './FilterTabs.module.css'

interface FilterTabsProps {
  filter: Filter
  stats: TodoStats
  onChange: (filter: Filter) => void
}

const FILTERS: ReadonlyArray<{ value: Filter; label: string; count: (stats: TodoStats) => number }> = [
  { value: 'all', label: 'Все', count: (stats) => stats.total },
  { value: 'active', label: 'Активные', count: (stats) => stats.active },
  { value: 'completed', label: 'Выполненные', count: (stats) => stats.completed },
]

export function FilterTabs({ filter, stats, onChange }: FilterTabsProps) {
  return (
    <div className={styles.tabs} role="group" aria-label="Показать задачи">
      {FILTERS.map(({ value, label, count }) => {
        const selected = value === filter
        return (
          <button
            key={value}
            type="button"
            className={styles.tab}
            aria-pressed={selected}
            onClick={() => onChange(value)}
          >
            {selected && (
              <motion.span
                layoutId="filter-pill"
                className={styles.pill}
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <span className={styles.label}>{label}</span>
            <span className={styles.count}>
              <span className="visually-hidden">: </span>
              {count(stats)}
            </span>
          </button>
        )
      })}
    </div>
  )
}
