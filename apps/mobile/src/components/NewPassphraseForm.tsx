import { IonButton, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { confirmWord } from '../lib/confirmWord.ts'
import { passwordQuality, preloadQuality, type Quality } from '../lib/passwordQuality.ts'
import { useSession } from '../lib/session.ts'
import { MIN_PASSPHRASE } from '../lib/vault.ts'
import PasswordQuality from './PasswordQuality.tsx'
import WordForm from './WordForm.tsx'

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

/**
 * Choose a password («contrasinal»), typed twice. Used at the first setup, to change it, after using the recovery key
 * and for export files. Instead of asking for symbols or a great length, it says if it is easy to guess; to use it
 * anyway, a word has to be typed.
 */
export default function NewPassphraseForm({ title, children, submitLabel, onSubmit, error, separate = false }: Props) {
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [checked, setChecked] = useState<{ pass: string; quality: Quality } | null>(null)
  // The word to type to use one that is not good, once the therapist has asked to.
  const [warning, setWarning] = useState<{ word: string; quality: Quality } | null>(null)
  const email = useSession()?.user.email
  const missing = MIN_PASSPHRASE - [...pass].length
  const ok = missing <= 0 && pass === pass2

  useEffect(preloadQuality, [])
  useEffect(() => {
    if (missing > 0) return
    let alive = true
    const timer = setTimeout(() => {
      void passwordQuality(pass, email).then((quality) => alive && setChecked({ pass, quality }))
    }, 250)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [pass, missing, email])
  const quality = missing <= 0 && checked?.pass === pass ? checked.quality : null

  const run = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await onSubmit(pass)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true) // the first check may take a moment
    const found = await passwordQuality(pass, email)
    if (found === 'good') return run()
    setBusy(false)
    setFailed(false)
    setWarning({ word: confirmWord('weak'), quality: found })
  }

  const failure = failed && (
    <IonText color="danger">
      <p role="alert">{error}</p>
    </IonText>
  )

  if (warning)
    return (
      <div className="vault-panel">
        <WordForm word={warning.word} submitLabel="Usar este contrasinal" busy={busy} onConfirm={() => void run()}>
          <h2>Queres usar este contrasinal?</h2>
          <PasswordQuality quality={warning.quality} />
          <p>
            <strong>Quen o acerte podería ver os datos dos teus pacientes</strong>, e ti es
            responsable de protexelos.
          </p>
        </WordForm>
        {failure}
        <IonButton expand="block" fill="outline" disabled={busy} onClick={() => setWarning(null)}>
          Elixir outro
        </IonButton>
      </div>
    )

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
            disabled={busy}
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
            disabled={busy}
            autocomplete={separate ? 'off' : 'new-password'}
            value={pass2}
            onIonInput={(e) => setPass2(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      <div aria-live="polite">
        {pass && missing > 0 && (
          <p className="vault-hint">{missing === 1 ? 'Falta 1 carácter.' : `Faltan ${missing} caracteres.`}</p>
        )}
        {quality && <PasswordQuality quality={quality} />}
      </div>
      {pass2 && pass !== pass2 && <p className="vault-hint">Os dous contrasinais non son iguais.</p>}
      {failure}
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
