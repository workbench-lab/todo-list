/** Input types that take no typed text, so page shortcuts stay active while they have focus. */
const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
])

/** True for elements the user types into (text fields, textareas, selects, contenteditable), not checkboxes. */
export function isTextEntry(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true
  }
  return target instanceof HTMLInputElement && !NON_TEXT_INPUT_TYPES.has(target.type)
}

function isApplePlatform(): boolean {
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform
  return /mac|iphone|ipad|ipod/i.test(platform)
}

/**
 * The spoken hint for the undo shortcut («Чтобы отменить, нажмите Ctrl+Z», ⌘Z on Apple devices),
 * or an empty string on touch screens, where there is usually no keyboard to press it on.
 */
export function undoShortcutHint(): string {
  if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return ''
  return `Чтобы отменить, нажмите ${isApplePlatform() ? '⌘Z' : 'Ctrl+Z'}`
}
