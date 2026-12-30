import type { Bytes } from '@kinotest/crypto'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { VaultKeyMode } from './keyError.ts'
import { askPasskey, passkeysAvailable } from './passkey.ts'
import {
  getVaultState,
  openWithPasskey,
  openWithPassphrase,
  openWithRecoveryKey,
  passkeysOf,
  wipe,
  type SetupState,
} from './vault.ts'

export type RawKey = { bytes: Bytes; generation: string }

/**
 * The raw master key between checking who asks and saving a new copy of it (a new password or recovery key): only in
 * memory, wiped when the component goes away.
 */
export function useRawKey() {
  const raw = useRef<RawKey | null>(null)
  const gone = useRef(false)
  // Read beforehand: the browser only shows the passkey dialog right after a tap, without waiting for the API.
  const [withPasskeys, setWithPasskeys] = useState<SetupState | null>(null)
  useEffect(() => {
    if (!passkeysAvailable()) return
    let alive = true
    getVaultState().then(
      (state) => alive && state.setup && passkeysOf(state).length > 0 && setWithPasskeys(state),
      () => {}, // the password is still there
    )
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      if (raw.current) wipe(raw.current.bytes)
      raw.current = null
    }
  }, [])

  const keep = useCallback((bytes: Bytes, generation: string): boolean => {
    if (gone.current) {
      wipe(bytes)
      return false
    }
    raw.current = { bytes, generation }
    return true
  }, [])

  /** Opens it with the password or the recovery key; throws if wrong. False if the data was locked or left meanwhile. */
  const open = useCallback(async (mode: VaultKeyMode, value: string): Promise<boolean> => {
    const state = await getVaultState() // fresh: it may have been changed on another device
    if (!state.setup) throw new Error('Sen configurar')
    const bytes = await (mode === 'passphrase' ? openWithPassphrase(state, value) : openWithRecoveryKey(state, value))
    return keep(bytes, state.generation)
  }, [keep])

  /** The same with a passkey. Only if `hasPasskey`. */
  const openPasskey = useCallback(async (): Promise<boolean> => {
    if (!withPasskeys) throw new Error('Sen passkeys')
    const secret = await askPasskey(passkeysOf(withPasskeys).map((p) => p.ref))
    return keep(await openWithPasskey(withPasskeys, secret), withPasskeys.generation)
  }, [keep, withPasskeys])

  const get = useCallback((): RawKey => {
    if (!raw.current) throw new Error('Sen chave')
    return raw.current
  }, [])

  return { open, openPasskey, hasPasskey: withPasskeys !== null, get }
}
