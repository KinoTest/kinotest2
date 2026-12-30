import { CryptoError } from '@kinotest/crypto'
import { IonButton, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { useState, type FormEvent } from 'react'

export type VaultKeyMode = 'passphrase' | 'recovery'

const message = (err: unknown, mode: VaultKeyMode) => {
  if (err instanceof CryptoError && err.code === 'decrypt')
    return mode === 'passphrase' ? 'O contrasinal non é correcto.' : 'Ese non é o teu código de recuperación.'
  if (err instanceof CryptoError) return 'Revisa o código: son 28 letras e números, en grupos de catro.'
  return 'Non se puido abrir. Téntao de novo.'
}

type Props = {
  title: string
  /** Explanation, label and button while asking for the password (those of the recovery key are always the same). */
  text: string
  label: string
  submitLabel: string
  /** False if the account has no password: only the recovery key is asked for. */
  hasPassphrase: boolean
  /** Throws to show the error (CryptoError: wrong or mistyped). */
  onSubmit: (mode: VaultKeyMode, value: string) => Promise<void>
  /** While asking for the recovery key, a button for whoever lost it too. */
  onNoCode?: () => void
}

/** Asks for the password («contrasinal») or, if forgotten, the recovery key. Used to unlock and to change the password. */
export default function VaultKeyForm({ title, text, label, submitLabel, hasPassphrase, onSubmit, onNoCode }: Props) {
  const [mode, setMode] = useState<VaultKeyMode>(hasPassphrase ? 'passphrase' : 'recovery')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const byPassphrase = mode === 'passphrase'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!value || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(mode, value)
    } catch (err) {
      setError(message(err, mode))
    }
    setBusy(false)
  }

  const switchTo = (next: VaultKeyMode) => {
    setMode(next)
    setValue('')
    setError(null)
  }

  return (
    <form className="vault-panel" onSubmit={(e) => void submit(e)}>
      <h2>{byPassphrase ? title : 'Escribe o código de recuperación'}</h2>
      <p>{byPassphrase ? text : 'Son 28 letras e números, en grupos de catro.'}</p>
      <IonList inset>
        <IonItem>
          <IonInput
            key={mode}
            label={byPassphrase ? label : 'Código de recuperación'}
            labelPlacement="stacked"
            type={byPassphrase ? 'password' : 'text'}
            autocomplete={byPassphrase ? 'current-password' : 'off'}
            autocapitalize="off"
            value={value}
            onIonInput={(e) => setValue(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      {error && (
        <IonText color="danger">
          <p role="alert">{error}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={!value || busy}>
        {busy ? <IonSpinner name="crescent" /> : byPassphrase ? submitLabel : 'Seguinte'}
      </IonButton>
      {byPassphrase ? (
        <IonButton fill="clear" expand="block" disabled={busy} onClick={() => switchTo('recovery')}>
          Esquecín o contrasinal
        </IonButton>
      ) : (
        hasPassphrase && (
          <IonButton fill="clear" expand="block" disabled={busy} onClick={() => switchTo('passphrase')}>
            Volver ao contrasinal
          </IonButton>
        )
      )}
      {!byPassphrase && onNoCode && (
        <IonButton fill="clear" expand="block" color="medium" disabled={busy} onClick={onNoCode}>
          Tampouco teño o código
        </IonButton>
      )}
    </form>
  )
}
