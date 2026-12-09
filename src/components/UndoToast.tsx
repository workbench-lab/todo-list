import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isTextEntry } from '../lib/dom'
import styles from './UndoToast.module.css'

export interface ToastState {
  /** Changes on every new removal so the countdown restarts. */
  id: number
  count: number
}

interface UndoToastProps {
  toast: ToastState | null
  onUndo: () => void
  onExpire: () => void
  duration?: number
}

export function UndoToast({ toast, onUndo, onExpire, duration = 6000 }: UndoToastProps) {
  // Kept across new removals (the pointer is still over the toast), so the countdown stays paused.
  const [hovered, setHovered] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  // A toast that closes under the pointer gets no pointerleave: forget both when it closes, during render
  // (React's pattern for state that follows a prop), so the next toast does not start paused.
  const open = toast !== null
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (!open) {
      setHovered(false)
      setFocusWithin(false)
    }
  }
  const paused = open && (hovered || focusWithin)
  const remaining = useRef(duration)
  const onExpireRef = useRef(onExpire)
  const onUndoRef = useRef(onUndo)

  useEffect(() => {
    onExpireRef.current = onExpire
    onUndoRef.current = onUndo
  })

  const toastId = toast?.id

  // A new removal restarts the countdown.
  useEffect(() => {
    remaining.current = duration
  }, [toastId, duration])

  useEffect(() => {
    if (toastId === undefined || paused) return
    const startedAt = performance.now()
    const timer = window.setTimeout(() => onExpireRef.current(), remaining.current)
    return () => {
      window.clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (performance.now() - startedAt))
    }
  }, [toastId, paused])

  // Ctrl/Cmd+Z undoes the removal while the toast is shown, unless it would undo typing in a text field.
  // An empty single-line field has nothing of its own to undo (focus lands in the new-task field after the
  // last row is deleted), so there the shortcut still undoes the removal.
  useEffect(() => {
    if (toastId === undefined) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.code !== 'KeyZ') return
      const target = event.target
      if (isTextEntry(target) && !(target instanceof HTMLInputElement && target.value === '')) return
      event.preventDefault()
      onUndoRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toastId])

  return createPortal(
    <div className={styles.region}>
      <AnimatePresence>
        {toast && (
          <motion.div
            key="undo-toast"
            className={styles.toast}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            data-undo-toast=""
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            onFocus={() => setFocusWithin(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false)
            }}
          >
            <span className={styles.message}>
              {toast.count === 1 ? 'Задача удалена' : `Удалено задач: ${toast.count}`}
            </span>
            <button type="button" className={styles.undo} onClick={onUndo}>
              Отменить
            </button>
            <span
              key={toast.id}
              className={styles.progress}
              style={{ animationDuration: `${duration}ms`, animationPlayState: paused ? 'paused' : 'running' }}
              aria-hidden="true"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  )
}
