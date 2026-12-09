import { motion } from 'motion/react'
import type { Filter } from '../types'
import styles from './EmptyState.module.css'

interface EmptyStateProps {
  filter: Filter
  hasTodos: boolean
}

const COPY: Record<Filter | 'none', { title: string; text: string }> = {
  none: {
    title: 'Список пуст',
    text: 'Добавьте первую задачу\u00a0— она сохранится даже после перезагрузки страницы.',
  },
  all: { title: 'Список пуст', text: 'Добавьте задачу в поле выше.' },
  active: { title: 'Активных задач нет', text: 'Всё сделано\u00a0— можно выдохнуть.' },
  completed: { title: 'Пока ничего не выполнено', text: 'Отмечайте задачи галочкой\u00a0— они появятся здесь.' },
}

const EASE = [0.4, 0, 0.2, 1] as const

/**
 * Grows from zero height while the last rows collapse in the same spot (see App's list area), so the card
 * changes height smoothly instead of jumping; the text fades in only once the rows have faded out.
 * Must be rendered inside AnimatePresence for the exit.
 */
export function EmptyState({ filter, hasTodos }: EmptyStateProps) {
  const copy = COPY[hasTodos ? filter : 'none']
  return (
    <motion.div
      className={styles.reveal}
      initial={{ opacity: 0, height: 0 }}
      animate={{
        opacity: 1,
        height: 'auto',
        transition: { height: { duration: 0.32, ease: EASE }, opacity: { delay: 0.18, duration: 0.24 } },
      }}
      exit={{
        opacity: 0,
        height: 0,
        transition: { height: { duration: 0.24, ease: EASE }, opacity: { duration: 0.14 } },
      }}
    >
      <div className={styles.empty}>
        <svg className={styles.art} viewBox="0 0 120 96" aria-hidden="true">
          <rect className={styles.sheetBack} x="30" y="14" width="64" height="76" rx="12" />
          <rect className={styles.sheet} x="22" y="8" width="64" height="76" rx="12" />
          <circle className={styles.dot} cx="38" cy="30" r="5" />
          <rect className={styles.line} x="49" y="27.5" width="26" height="5" rx="2.5" />
          <circle className={styles.dot} cx="38" cy="46" r="5" />
          <rect className={styles.line} x="49" y="43.5" width="20" height="5" rx="2.5" />
          <circle className={styles.dotDone} cx="38" cy="62" r="5" />
          <path className={styles.tick} d="M35.6 62.2l1.7 1.7 3.2-3.4" />
          <rect className={styles.lineDone} x="49" y="59.5" width="23" height="5" rx="2.5" />
          <circle className={styles.spark} cx="98" cy="18" r="3" />
          <circle className={styles.spark} cx="106" cy="32" r="2" />
          <circle className={styles.spark} cx="14" cy="70" r="2.5" />
        </svg>
        <p className={styles.title}>{copy.title}</p>
        <p className={styles.text}>{copy.text}</p>
      </div>
    </motion.div>
  )
}
