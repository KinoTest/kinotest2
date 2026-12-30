import { parseRecoveryKey } from '@kinotest/crypto'
import {
  IonButton,
  IonCheckbox,
  IonInput,
  IonItem,
  IonList,
  IonSpinner,
  IonText,
  useIonToast,
} from '@ionic/react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { downloadText, today } from '../lib/download.ts'

type Props = {
  text: string
  /** Once it has been typed again: saves it. Throws to show an error. */
  onConfirmed: () => Promise<void>
  /** Anything to add above the code. */
  children?: ReactNode
}

/** Same bytes, whatever the case, spaces or dashes typed (see parseRecoveryKey). */
async function sameKey(typed: string, shown: string) {
  try {
    const [a, b] = await Promise.all([parseRecoveryKey(typed), parseRecoveryKey(shown)])
    return a.every((x, i) => x === b[i])
  } catch {
    return false
  }
}

function downloadCode(text: string) {
  const body = [
    'Kinotest: código de recuperación',
    `Creado o ${today()}. Se tes outro máis antigo, xa non serve.`,
    '',
    text,
    '',
    'Se esqueces o contrasinal, este código permíteche ver de novo os datos dos teus pacientes.',
    'Gárdao nun lugar seguro, mellor nun sitio distinto do teu correo.',
    'Se perdes o contrasinal e este código, os datos só poderán recuperarse se gardaches unha copia dos mesmos.',
  ].join('\n')
  downloadText(`kinotest-codigo-recuperacion-${today()}.txt`, body, 'text/plain')
}

/** Shows a new recovery key («código de recuperación») and asks for it again, so that it is really kept, before saving. */
export default function NewRecoveryCode({ text, onConfirmed, children }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [saved, setSaved] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [presentToast] = useIonToast()

  if (!confirming)
    return (
      <div className="vault-panel">
        <h2>Garda o teu código de recuperación</h2>
        <p>
          Se algún día esqueces o contrasinal, con este código poderás ver de novo os datos. Gárdao nun lugar seguro:
          descárgao, imprímeo ou anótao. Mellor nun sitio distinto do teu correo.
        </p>
        {children}
        {/* Breaks only after a dash, never inside a group (copying still gives the plain text: see Copiar). */}
        <p className="vault-key">{text.replace(/-/g, '-\u200b')}</p>
        <IonButton expand="block" fill="outline" onClick={() => downloadCode(text)}>
          Descargar
        </IonButton>
        <IonButton
          expand="block"
          fill="outline"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(() => presentToast({ message: 'Copiado', duration: 1500 }))
          }
        >
          Copiar
        </IonButton>
        <IonText color="danger">
          <p>
            Se perdes o contrasinal e este código, os datos dos teus pacientes só poderán recuperarse se gardaches unha
            copia dos mesmos.
          </p>
        </IonText>
        <IonItem lines="none">
          <IonCheckbox checked={saved} onIonChange={(e) => setSaved(e.detail.checked)} labelPlacement="end" justify="start">
            Gardei o código nun lugar seguro
          </IonCheckbox>
        </IonItem>
        <IonButton expand="block" disabled={!saved} onClick={() => setConfirming(true)}>
          Seguinte
        </IonButton>
      </div>
    )

  const confirm = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    if (!(await sameKey(typed, text))) setError('Non é igual ao código que che demos. Revísao.')
    else
      try {
        await onConfirmed()
      } catch {
        setError('Non se puido gardar. Téntao de novo.')
      }
    setBusy(false)
  }

  return (
    <form className="vault-panel" onSubmit={(e) => void confirm(e)}>
      <h2>Escribe o código de recuperación</h2>
      <p>Escríbeo tal como o gardaches. Así comprobamos que está ben.</p>
      <IonList inset>
        <IonItem>
          <IonInput
            label="Código de recuperación"
            labelPlacement="stacked"
            autocomplete="off"
            autocapitalize="off"
            value={typed}
            onIonInput={(e) => setTyped(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      {error && (
        <IonText color="danger">
          <p role="alert">{error}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={!typed || busy}>
        {busy ? <IonSpinner name="crescent" /> : 'Rematar'}
      </IonButton>
      <IonButton fill="clear" expand="block" disabled={busy} onClick={() => setConfirming(false)}>
        Volver ao código
      </IonButton>
    </form>
  )
}
