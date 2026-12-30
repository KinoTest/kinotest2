import { IonButton, IonIcon, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { fingerPrintOutline } from 'ionicons/icons'
import { useState, type FormEvent } from 'react'
import { keyError, passkeyError, type VaultKeyMode } from '../lib/keyError.ts'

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
  /** A button to open with the fingerprint or the face, if there is a passkey. Throws to show the error. */
  onPasskey?: () => Promise<void>
  /** While asking for the recovery key, a button for whoever lost it too. */
  onNoCode?: () => void
}

/** Asks for the password («contrasinal») or, if forgotten, the recovery key. Used to unlock and to change the password. */
export default function VaultKeyForm({ title, text, label, submitLabel, hasPassphrase, onSubmit, onPasskey, onNoCode }: Props) {
  const [mode, setMode] = useState<VaultKeyMode>(hasPassphrase ? 'passphrase' : 'recovery')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const byPassphrase = mode === 'passphrase'

  const run = async (action: () => Promise<void>, message: (err: unknown) => string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(message(err))
    }
    setBusy(false)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (value) void run(() => onSubmit(mode, value), (err) => keyError(err, mode))
  }

  const switchTo = (next: VaultKeyMode) => {
    setMode(next)
    setValue('')
    setError(null)
  }

  return (
    <form className="vault-panel" onSubmit={submit}>
      <h2>{byPassphrase ? title : 'Escribe o código de recuperación'}</h2>
      <p>{byPassphrase ? text : 'Son 28 letras e números, en grupos de catro.'}</p>
      {onPasskey && (
        <IonButton expand="block" fill="outline" disabled={busy} onClick={() => void run(onPasskey, passkeyError)}>
          <IonIcon slot="start" icon={fingerPrintOutline} aria-hidden="true" />
          Usar a pegada ou a cara
        </IonButton>
      )}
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
