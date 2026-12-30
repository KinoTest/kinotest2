import type { Bytes } from '@kinotest/crypto'
import type { VaultState } from '@kinotest/shared'
import { useEffect, useRef, useState } from 'react'
import { askPasskey, passkeysAvailable } from '../lib/passkey.ts'
import type { VaultKeyMode } from '../lib/keyError.ts'
import {
  hasPassphrase,
  importMasterKey,
  openWithRecoveryKey,
  passkeysOf,
  passphraseWrap,
  putWrap,
  registerProof,
  unlockWithPasskey,
  unlockWithPassphrase,
  wipe,
} from '../lib/vault.ts'
import { unlockVault } from '../lib/vaultKey.ts'
import NewPassphraseForm, { passphraseHint } from './NewPassphraseForm.tsx'
import VaultReset from './VaultReset.tsx'
import VaultKeyForm from './VaultKeyForm.tsx'

type Props = {
  state: Extract<VaultState, { setup: true }>
  /** The therapist started over: ask the API again what to show. */
  onReset: () => void
}

/**
 * Opens the patients' data with a passkey, with the password or, if forgotten, with the recovery key. After the recovery key the
 * therapist has to choose a new password before going on (the old one stops working).
 */
export default function VaultUnlock({ state, onReset }: Props) {
  const [startingOver, setStartingOver] = useState(false)
  const [recovered, setRecovered] = useState(false)
  // The raw master key between the recovery key and the new password: only in memory, wiped as soon as possible.
  const raw = useRef<Bytes | null>(null)
  useEffect(
    () => () => {
      if (raw.current) wipe(raw.current)
    },
    [],
  )

  const unlock = ({ vault, proof }: Awaited<ReturnType<typeof unlockWithPassphrase>>) => {
    // Set up before the proof existed. Not waited for: if it fails, another time.
    if (!state.hasProof) void registerProof(state, proof).catch(() => {})
    unlockVault(vault)
  }

  const passkeys = passkeysAvailable() ? passkeysOf(state).map((p) => p.ref) : []
  const withPasskey = async () => unlock(await unlockWithPasskey(state, await askPasskey(passkeys)))

  const submit = async (mode: VaultKeyMode, value: string) => {
    if (mode === 'passphrase') return unlock(await unlockWithPassphrase(state, value))
    raw.current = await openWithRecoveryKey(state, value)
    setRecovered(true)
  }

  const saveNewPassphrase = async (passphrase: string) => {
    const bytes = raw.current
    if (!bytes) throw new Error('Sen chave')
    await putWrap(state, bytes, await passphraseWrap(bytes, passphrase))
    const key = await importMasterKey(bytes)
    wipe(bytes)
    raw.current = null
    unlockVault({ ...key, generation: state.generation })
  }

  if (recovered)
    return (
      <NewPassphraseForm
        title="Crea un contrasinal novo"
        submitLabel="Gardar e entrar"
        error="Non se puido gardar o contrasinal. Téntao de novo."
        onSubmit={saveNewPassphrase}
      >
        <p>O código de recuperación é correcto. Agora crea un contrasinal novo: o anterior deixa de funcionar.</p>
        {passphraseHint}
      </NewPassphraseForm>
    )

  if (startingOver)
    return <VaultReset generation={state.generation} onBack={() => setStartingOver(false)} onReset={onReset} />

  return (
    <VaultKeyForm
      title="Datos protexidos"
      text="Escribe o teu contrasinal para ver os datos dos teus pacientes."
      label="Contrasinal"
      submitLabel="Abrir"
      hasPassphrase={hasPassphrase(state)}
      onSubmit={submit}
      onPasskey={passkeys.length > 0 ? withPasskey : undefined}
      onNoCode={() => setStartingOver(true)}
    />
  )
}
