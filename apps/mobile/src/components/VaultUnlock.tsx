import { CryptoError, type Bytes } from '@kinotest/crypto'
import type { VaultState } from '@kinotest/shared'
import { IonButton, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  hasPassphrase,
  importMasterKey,
  openWithRecoveryKey,
  passphraseWrap,
  putWrap,
  unlockWithPassphrase,
  wipe,
} from '../lib/vault.ts'
import { unlockVault } from '../lib/vaultKey.ts'
import NewPassphraseForm, { passphraseHint } from './NewPassphraseForm.tsx'

type Props = { state: Extract<VaultState, { setup: true }> }
type Mode = 'passphrase' | 'recovery' | 'newPassphrase'

const message = (err: unknown, mode: Mode) => {
  if (err instanceof CryptoError && err.code === 'decrypt')
    return mode === 'passphrase' ? 'O contrasinal non é correcto.' : 'Ese non é o teu código de recuperación.'
  if (err instanceof CryptoError) return 'Revisa o código: son 28 letras e números, en grupos de catro.'
  return 'Non se puido abrir. Téntao de novo.'
}

/**
 * Opens the patients' data with the password or, if forgotten, with the recovery key. After the recovery key the
 * therapist has to choose a new password before going on (the old one stops working).
 */
export default function VaultUnlock({ state }: Props) {
  const [mode, setMode] = useState<Mode>(hasPassphrase(state) ? 'passphrase' : 'recovery')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The raw master key between the recovery key and the new password: only in memory, wiped as soon as possible.
  const raw = useRef<Bytes | null>(null)
  useEffect(
    () => () => {
      if (raw.current) wipe(raw.current)
    },
    [],
  )

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'passphrase') unlockVault(await unlockWithPassphrase(state, value))
      else {
        raw.current = await openWithRecoveryKey(state, value)
        setValue('')
        setMode('newPassphrase')
      }
    } catch (err) {
      setError(message(err, mode))
    }
    setBusy(false)
  }

  const saveNewPassphrase = async (passphrase: string) => {
    const bytes = raw.current
    if (!bytes) throw new Error('Sen chave')
    await putWrap(await passphraseWrap(bytes, passphrase))
    const key = await importMasterKey(bytes)
    wipe(bytes)
    raw.current = null
    unlockVault(key)
  }

  if (mode === 'newPassphrase')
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

  const switchTo = (next: Mode) => {
    setMode(next)
    setValue('')
    setError(null)
  }

  return (
    <form className="vault-panel" onSubmit={(e) => void submit(e)}>
      <h2>Datos protexidos</h2>
      <p>
        {mode === 'passphrase'
          ? 'Escribe o teu contrasinal para ver os datos dos teus pacientes.'
          : 'Escribe o teu código de recuperación. Son 28 letras e números, en grupos de catro.'}
      </p>
      <IonList inset>
        <IonItem>
          <IonInput
            label={mode === 'passphrase' ? 'Contrasinal' : 'Código de recuperación'}
            labelPlacement="stacked"
            type={mode === 'passphrase' ? 'password' : 'text'}
            autocomplete={mode === 'passphrase' ? 'current-password' : 'off'}
            autocapitalize="off"
            value={value}
            onIonInput={(e) => setValue(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      {error && (
        <IonText color="danger">
          <p>{error}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={!value || busy}>
        {busy ? <IonSpinner name="crescent" /> : mode === 'passphrase' ? 'Abrir' : 'Seguinte'}
      </IonButton>
      {mode === 'passphrase' ? (
        <IonButton fill="clear" expand="block" onClick={() => switchTo('recovery')}>
          Esquecín o contrasinal
        </IonButton>
      ) : (
        hasPassphrase(state) && (
          <IonButton fill="clear" expand="block" onClick={() => switchTo('passphrase')}>
            Volver ao contrasinal
          </IonButton>
        )
      )}
    </form>
  )
}
