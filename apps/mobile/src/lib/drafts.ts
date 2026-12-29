// Unsaved drafts while the data is locked. Locking unmounts what the pages show (VaultPage), so a draft being
// written is encrypted with the master key and kept, only in memory, until the therapist unlocks again.
import { decryptRecord, encryptRecord, type MasterKey } from '@kinotest/crypto'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { getMasterKey, requireMasterKey, useMasterKey } from './vaultKey.ts'

const drafts = new Map<string, Promise<string>>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const recordId = (id: string) => `draft/${id}`

export function keepDraft(key: MasterKey, id: string, value: unknown): void {
  const sealed = encryptRecord(key, 'session', recordId(id), value)
  sealed.catch(() => {}) // readDraft handles it
  drafts.set(id, sealed)
  emit()
}

export function dropDraft(id: string): void {
  if (drafts.delete(id)) emit()
}

export function clearDrafts(): void {
  drafts.clear()
  emit()
}

/** The draft kept when the data was locked, or null. It stays kept until its editor saves, discards or leaves. */
export async function readDraft<T>(id: string): Promise<T | null> {
  const sealed = drafts.get(id)
  if (!sealed) return null
  const key = requireMasterKey()
  try {
    return (await decryptRecord(key, 'session', recordId(id), await sealed)) as T
  } catch {
    dropDraft(id)
    return null
  }
}

export const hasDrafts = (): boolean => drafts.size > 0

export const useHasDrafts = (): boolean =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, hasDrafts)

/**
 * Keeps `value` if the component goes away because the data was locked; leaving the page in any other way drops it.
 * `null` = nothing to keep; `undefined` = still loading (what was kept before stays).
 */
export function useKeepDraft(id: string, value: unknown): void {
  const key = useMasterKey()
  const latest = useRef({ key, id, value })
  useEffect(() => {
    latest.current = { key, id, value }
  })
  useEffect(
    () => () => {
      const last = latest.current
      if (last.value === undefined) return
      if (last.key && last.value !== null && getMasterKey() !== last.key) keepDraft(last.key, last.id, last.value)
      else dropDraft(last.id)
    },
    [],
  )
}
