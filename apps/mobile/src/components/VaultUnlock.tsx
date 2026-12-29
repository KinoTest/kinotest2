import { CryptoError } from '@kinotest/crypto'
import type { VaultState } from '@kinotest/shared'
import { IonButton, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { useState, type FormEvent } from 'react'
import { hasPassphrase, unlockWithPassphrase, unlockWithRecoveryKey } from '../lib/vault.ts'
import { unlockVault } from '../lib/vaultKey.ts'

type Props = { state: Extract<VaultState, { setup: true }> }

const message = (err: unknown, mode: 'passphrase' | 'recovery') => {
  if (err instanceof CryptoError && err.code === 'decrypt')
    return mode === 'passphrase' ? 'A frase de paso non é correcta.' : 'Esa non é a túa clave de recuperación.'
  if (err instanceof CryptoError) return 'Revisa a clave: ten 28 caracteres en grupos de catro.'
  return 'Non se puido desbloquear. Téntao de novo.'
}

/** Opens the patients' data with the passphrase or, if forgotten, with the recovery key. */
export default function VaultUnlock({ state }: Props) {
  const [mode, setMode] = useState<'passphrase' | 'recovery'>(hasPassphrase(state) ? 'passphrase' : 'recovery')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      unlockVault(mode === 'passphrase' ? await unlockWithPassphrase(state, value) : await unlockWithRecoveryKey(state, value))
    } catch (err) {
      setError(message(err, mode))
      setBusy(false)
    }
  }

  const switchTo = (next: 'passphrase' | 'recovery') => {
    setMode(next)
    setValue('')
    setError(null)
  }

  return (
    <form className="vault-panel" onSubmit={(e) => void submit(e)}>
      <h2>Datos bloqueados</h2>
      <p>
        {mode === 'passphrase'
          ? 'Os datos dos teus pacientes van cifrados. Escribe a túa frase de paso para abrilos.'
          : 'Escribe a túa clave de recuperación (28 caracteres, en grupos de catro).'}
      </p>
      <IonList inset>
        <IonItem>
          <IonInput
            label={mode === 'passphrase' ? 'Frase de paso' : 'Clave de recuperación'}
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
        {busy ? <IonSpinner name="crescent" /> : 'Desbloquear'}
      </IonButton>
      {mode === 'passphrase' ? (
        <IonButton fill="clear" expand="block" onClick={() => switchTo('recovery')}>
          Esquecín a frase de paso
        </IonButton>
      ) : (
        hasPassphrase(state) && (
          <IonButton fill="clear" expand="block" onClick={() => switchTo('passphrase')}>
            Usar a frase de paso
          </IonButton>
        )
      )}
    </form>
  )
}
