import type { MasterKey } from '@kinotest/crypto'
import { useSyncExternalStore } from 'react'

/**
 * The master key and which setup of the encryption it belongs to. The API refuses requests made with an old one (the
 * therapist started over on another device): see vaultJson.
 */
export type OpenVault = MasterKey & { generation: string }

/**
 * The unlocked master key, only in memory (never stored). It is shared with the app's other open tabs
 * (BroadcastChannel carries the CryptoKey, which stays non-extractable) and so is the lock. It locks itself after a
 * while without use, longer on touch screens than with a mouse (docs/plan-cifrado.md, «Desbloqueo e bloqueo»).
 */
export const INACTIVITY_MS = {
  touch: 15 * 60_000,
  mouse: 5 * 60_000,
}

let key: OpenVault | null = null
let lastActivity = Date.now()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

type Message = { type: 'key'; key: OpenVault } | { type: 'lock' } | { type: 'ask' } | { type: 'activity' }
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kinotest-vault')
const post = (m: Message) => channel?.postMessage(m)

function set(next: OpenVault | null) {
  key = next
  lastActivity = Date.now()
  emit()
}

export function unlockVault(next: OpenVault): void {
  set(next)
  post({ type: 'key', key: next })
}

export function lockVault(): void {
  if (!key) return
  set(null)
  post({ type: 'lock' })
}

export const getMasterKey = (): OpenVault | null => key

/** For reading and writing records: the pages that do it are only mounted while unlocked (VaultPage). */
export function requireMasterKey(): OpenVault {
  if (!key) throw new Error('Os datos están bloqueados')
  return key
}

export const useMasterKey = (): OpenVault | null =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => key,
  )

channel?.addEventListener('message', (e: MessageEvent<Message>) => {
  const m = e.data
  if (m.type === 'key') set(m.key)
  else if (m.type === 'lock') set(null)
  else if (m.type === 'ask' && key) post({ type: 'key', key })
  else if (m.type === 'activity') lastActivity = Date.now()
})
post({ type: 'ask' }) // a tab opened later takes the key from one already unlocked

// --- Inactivity ---

const limit = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? INACTIVITY_MS.touch : INACTIVITY_MS.mouse

let lastShared = 0
function activity() {
  if (!key) return
  const now = Date.now()
  lastActivity = now
  // Other tabs count this activity too (at most every 30 s), or an idle tab would lock the one in use.
  if (now - lastShared > 30_000) {
    lastShared = now
    post({ type: 'activity' })
  }
}

/** Long work with the data (exporting, importing) counts as use, or it would be locked halfway. */
export const keepUnlocked = activity

/** True when `idleMs` without use is over the limit (exported for tests). */
export const isIdle = (idleMs: number, limitMs: number): boolean => idleMs >= limitMs

function check() {
  if (key && isIdle(Date.now() - lastActivity, limit())) lockVault()
}

if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove']) window.addEventListener(type, activity, { passive: true })
  // Timers sleep while the app is in the background: check again when it comes back.
  document.addEventListener('visibilitychange', check)
  setInterval(check, 15_000)
}
