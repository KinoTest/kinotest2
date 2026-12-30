import { IonButton, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { isTooSimple, MIN_PASSPHRASE } from '../lib/vault.ts'

type Props = {
  title: string
  children: ReactNode // explanation above the fields
  submitLabel: string
  /** Throws to show `error`. */
  onSubmit: (passphrase: string) => Promise<void>
  error: string
  /** Not the password of the account (e.g. an export file): the browser must not save it over that one. */
  separate?: boolean
}

/** Choose a password («contrasinal»), typed twice. Used at the first setup, to change it, after using the
 * recovery key and for export files. */
export default function NewPassphraseForm({ title, children, submitLabel, onSubmit, error, separate = false }: Props) {
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const tooShort = pass.length < MIN_PASSPHRASE
  const tooSimple = !tooShort && isTooSimple(pass)
  const ok = !tooShort && !tooSimple && pass === pass2

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true)
    setFailed(false)
    try {
      await onSubmit(pass)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <form className="vault-panel" onSubmit={(e) => void submit(e)}>
      <h2>{title}</h2>
      {children}
      <IonList inset>
        <IonItem>
          <IonInput
            label="Contrasinal"
            labelPlacement="stacked"
            type="password"
            autocomplete={separate ? 'off' : 'new-password'}
            value={pass}
            onIonInput={(e) => setPass(String(e.detail.value ?? ''))}
          />
        </IonItem>
        <IonItem>
          <IonInput
            label="Repite o contrasinal"
            labelPlacement="stacked"
            type="password"
            autocomplete={separate ? 'off' : 'new-password'}
            value={pass2}
            onIonInput={(e) => setPass2(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      {pass && tooShort && <p className="vault-hint">Faltan {MIN_PASSPHRASE - pass.length} caracteres.</p>}
      {tooSimple && <p className="vault-hint">É doado de adiviñar: usa palabras distintas.</p>}
      {pass2 && pass !== pass2 && <p className="vault-hint">Os dous contrasinais non son iguais.</p>}
      {failed && (
        <IonText color="danger">
          <p>{error}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={!ok || busy}>
        {busy ? <IonSpinner name="crescent" /> : submitLabel}
      </IonButton>
    </form>
  )
}

/** The hint shown with the password fields. */
export const passphraseHint = (
  <p>
    Ten que ter polo menos {MIN_PASSPHRASE} caracteres. Un consello: usa tres ou catro palabras que recordes ben. É
    máis fácil de lembrar ca un contrasinal curto con símbolos.
  </p>
)
