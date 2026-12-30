import type { Bytes } from '@kinotest/crypto'
import { useCallback, useEffect, useRef } from 'react'
import type { VaultKeyMode } from './keyError.ts'
import { getVaultState, openWithPassphrase, openWithRecoveryKey, wipe } from './vault.ts'

export type RawKey = { bytes: Bytes; generation: string }

/**
 * The raw master key between checking who asks and saving a new copy of it (a new password or recovery key): only in
 * memory, wiped when the component goes away.
 */
export function useRawKey() {
  const raw = useRef<RawKey | null>(null)
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      if (raw.current) wipe(raw.current.bytes)
      raw.current = null
    }
  }, [])

  /** Opens it with the password or the recovery key; throws if wrong. False if the data was locked or left meanwhile. */
  const open = useCallback(async (mode: VaultKeyMode, value: string): Promise<boolean> => {
    const state = await getVaultState() // fresh: it may have been changed on another device
    if (!state.setup) throw new Error('Sen configurar')
    const bytes = await (mode === 'passphrase' ? openWithPassphrase(state, value) : openWithRecoveryKey(state, value))
    if (gone.current) {
      wipe(bytes)
      return false
    }
    raw.current = { bytes, generation: state.generation }
    return true
  }, [])

  const get = useCallback((): RawKey => {
    if (!raw.current) throw new Error('Sen chave')
    return raw.current
  }, [])

  return { open, get }
}
