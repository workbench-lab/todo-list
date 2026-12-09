import { useId, useState, type Ref } from 'react'
import { MAX_TITLE_LENGTH, normalizeTitle } from '../lib/todos'
import { PlusIcon } from './icons'
import styles from './TodoInput.module.css'

interface TodoInputProps {
  onAdd: (title: string) => void
  inputRef: Ref<HTMLInputElement>
}

const COUNTER_THRESHOLD = MAX_TITLE_LENGTH - 40

export function TodoInput({ onAdd, inputRef }: TodoInputProps) {
  const [value, setValue] = useState('')
  const counterId = useId()
  const canSubmit = normalizeTitle(value).length > 0
  const showCounter = value.length >= COUNTER_THRESHOLD

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        if (!canSubmit) return
        onAdd(value)
        setValue('')
      }}
    >
      <div className={styles.field}>
        <PlusIcon className={styles.leadingIcon} size={20} />
        <input
          ref={inputRef}
          className={styles.input}
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Что нужно сделать?"
          aria-label="Новая задача"
          maxLength={MAX_TITLE_LENGTH}
          autoComplete="off"
          enterKeyHint="done"
          aria-keyshortcuts="/"
          aria-describedby={showCounter ? counterId : undefined}
        />
        {showCounter ? (
          // Read as the field's description, not live: a live counter would speak on every keystroke.
          <span id={counterId} className={styles.counter} data-limit={value.length >= MAX_TITLE_LENGTH || undefined}>
            {value.length}/{MAX_TITLE_LENGTH}
          </span>
        ) : (
          value.length === 0 && (
            <kbd className={styles.shortcut} title="Нажмите «/», чтобы перейти к вводу" aria-hidden="true">
              /
            </kbd>
          )
        )}
      </div>
      <button className={styles.submit} type="submit" disabled={!canSubmit}>
        <PlusIcon size={18} strokeWidth={2.4} className={styles.submitIcon} />
        <span className={styles.submitLabel}>Добавить</span>
      </button>
    </form>
  )
}
