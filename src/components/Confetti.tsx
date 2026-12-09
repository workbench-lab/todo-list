import { motion, useReducedMotion } from 'motion/react'
import type { Burst } from '../lib/confetti'
import styles from './Confetti.module.css'

interface ConfettiProps {
  burst: Burst | null
}

/** A small celebratory burst from the progress ring when the last task gets done. */
export function Confetti({ burst }: ConfettiProps) {
  const reduceMotion = useReducedMotion()
  if (!burst || reduceMotion) return null

  return (
    <span className={styles.layer} aria-hidden="true" key={burst.id}>
      {burst.pieces.map((piece, index) => (
        <motion.span
          key={index}
          className={styles.piece}
          data-wide={piece.wide || undefined}
          style={{ background: piece.color }}
          initial={{ x: 0, y: 0, scale: 0.3, opacity: 1, rotate: 0 }}
          animate={{
            x: piece.x,
            y: [0, piece.y, piece.y + 26],
            scale: [0.3, 1, 0.9],
            opacity: [1, 1, 0],
            rotate: piece.rotate,
          }}
          transition={{ duration: 1.1, delay: piece.delay, ease: 'easeOut', times: [0, 0.55, 1] }}
        />
      ))}
    </span>
  )
}
