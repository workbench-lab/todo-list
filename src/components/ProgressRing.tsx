import { motion } from 'motion/react'
import { CheckIcon } from './icons'
import styles from './ProgressRing.module.css'

interface ProgressRingProps {
  completed: number
  total: number
}

const SIZE = 64
const STROKE = 6
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function ProgressRing({ completed, total }: ProgressRingProps) {
  const ratio = total === 0 ? 0 : completed / total
  const percent = Math.round(ratio * 100)
  const done = total > 0 && completed === total

  return (
    <div
      className={styles.ring}
      data-done={done || undefined}
      role="img"
      aria-label={total === 0 ? 'Задач пока нет' : `Выполнено ${percent}%`}
    >
      <svg className={styles.circle} width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle className={styles.track} cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} strokeWidth={STROKE} />
        <motion.circle
          className={styles.progress}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          strokeWidth={STROKE}
          strokeDasharray={CIRCUMFERENCE}
          initial={false}
          animate={{ strokeDashoffset: CIRCUMFERENCE * (1 - ratio) }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </svg>
      <span className={styles.label} aria-hidden="true">
        {done ? <CheckIcon size={22} strokeWidth={2.6} /> : `${percent}%`}
      </span>
    </div>
  )
}
