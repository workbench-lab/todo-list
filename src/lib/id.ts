/**
 * crypto.randomUUID() exists only in secure contexts (https, localhost);
 * the fallback keeps the app working when it is opened over plain http, e.g. by LAN IP on a phone.
 */
export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const random = Math.random().toString(36).slice(2, 10)
  return `${Date.now().toString(36)}-${random}-${Math.random().toString(36).slice(2, 10)}`
}
