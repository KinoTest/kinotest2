import { parseRecoveryKey, type MasterKey } from '@kinotest/crypto'
import type { KeyWrapInput } from '@kinotest/shared'
import {
  IonButton,
  IonCheckbox,
  IonInput,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSpinner,
  IonText,
  useIonToast,
} from '@ionic/react'
import { useState, type FormEvent } from 'react'
import { ApiError } from '../lib/session.ts'
import { prepareSetup, saveSetup } from '../lib/vault.ts'
import { unlockVault } from '../lib/vaultKey.ts'
import { QUIZ, QUIZ_VERSION } from '../lib/vaultQuiz.ts'
import NewPassphraseForm, { passphraseHint } from './NewPassphraseForm.tsx'

type Prepared = { recoveryText: string; wraps: KeyWrapInput[]; key: MasterKey }
type Step =
  | { name: 'intro' }
  | { name: 'quiz'; index: number }
  | { name: 'passphrase' }
  | ({ name: 'recovery' } & Prepared)
  | ({ name: 'confirm' } & Prepared)

type Props = { onDone: () => void }

/** Same bytes, whatever the case, spaces or dashes typed (see parseRecoveryKey). */
async function sameKey(typed: string, shown: string) {
  try {
    const [a, b] = await Promise.all([parseRecoveryKey(typed), parseRecoveryKey(shown)])
    return a.every((x, i) => x === b[i])
  } catch {
    return false
  }
}

function download(text: string) {
  const body = [
    'Kinotest: código de recuperación',
    '',
    text,
    '',
    'Se esqueces o contrasinal, este código permíteche ver de novo os datos dos teus pacientes.',
    'Gárdao nun lugar seguro, mellor nun sitio distinto do teu correo.',
    'Se perdes o contrasinal e este código, os datos só poderán recuperarse se gardaches unha copia dos mesmos.',
  ].join('\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'kinotest-codigo-recuperacion.txt' })
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * First setup of the encryption: a short explanation, the three questions, the password («contrasinal») and the
 * recovery key, which has to be typed again before anything is saved. Nothing reaches the API until the end.
 * Plain words and short sentences (docs/plan-cifrado.md).
 */
export default function VaultSetup({ onDone }: Props) {
  const [step, setStep] = useState<Step>({ name: 'intro' })
  const [answer, setAnswer] = useState<number | null>(null)
  const [wrong, setWrong] = useState(false)
  const [saved, setSaved] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [presentToast] = useIonToast()

  if (step.name === 'intro')
    return (
      <div className="vault-panel">
        <h2>Protexe os datos dos teus pacientes</h2>
        <p>
          Protexer os datos dos teus pacientes non é unha opción: é unha obriga legal na maioría dos países de fala
          hispana.
        </p>
        <p>Por iso, só ti poderás ver eses datos. Nin sequera Kinotest pode velos.</p>
        <p>Para acceder aos datos dos teus pacientes necesitas estas tres cousas:</p>
        <ol className="vault-list">
          <li>
            <strong>O teu correo.</strong> Con el entras en Kinotest e ves as terapias que tes asignadas. Para entrar,
            enviámosche unha ligazón. Sen o correo non podes entrar.
          </li>
          <li>
            <strong>O teu contrasinal.</strong> Con el ves os datos dos teus pacientes. Vas crealo agora. Se o
            esqueces, só poderás ver os datos empregando o código de recuperación.
          </li>
          <li>
            <strong>O código de recuperación.</strong> Dámoscho agora e só o usas se esqueces o contrasinal. Gárdao
            nun lugar seguro: se perdes o contrasinal e mais o código, os datos só poderán
            recuperarse se gardaches unha copia dos mesmos.
          </li>
        </ol>
        <p>
          <strong>Lembra:</strong> como profesional, es responsable de conservar os datos dos teus pacientes e de gardar
          ben o contrasinal e o código de recuperación.
        </p>
        <p>Antes de crear o contrasinal, responde tres preguntas curtas para comprobar que está todo claro.</p>
        <IonButton expand="block" onClick={() => setStep({ name: 'quiz', index: 0 })}>
          Comezar
        </IonButton>
      </div>
    )

  if (step.name === 'quiz') {
    const q = QUIZ[step.index]!
    const next = () => {
      if (answer !== q.correct) return setWrong(true)
      setAnswer(null)
      setWrong(false)
      setStep(step.index + 1 < QUIZ.length ? { name: 'quiz', index: step.index + 1 } : { name: 'passphrase' })
    }
    return (
      <div className="vault-panel">
        <p className="vault-step">
          Pregunta {step.index + 1} de {QUIZ.length}
        </p>
        <h2>{q.question}</h2>
        <IonList inset>
          <IonRadioGroup
            value={answer}
            onIonChange={(e) => {
              setAnswer(e.detail.value as number)
              setWrong(false)
            }}
          >
            {q.answers.map((a, i) => (
              <IonItem key={i}>
                <IonRadio value={i} labelPlacement="end" justify="start" className="vault-answer">
                  {a}
                </IonRadio>
              </IonItem>
            ))}
          </IonRadioGroup>
        </IonList>
        {wrong && (
          <IonText color="danger">
            <p>Non é esa. {q.explanation} Proba outra vez.</p>
          </IonText>
        )}
        <IonButton expand="block" disabled={answer === null} onClick={next}>
          Seguinte
        </IonButton>
      </div>
    )
  }

  if (step.name === 'passphrase')
    return (
      <NewPassphraseForm
        title="Crea o teu contrasinal"
        submitLabel="Seguinte"
        error="Non se puido preparar. Téntao de novo."
        onSubmit={async (passphrase) => setStep({ name: 'recovery', ...(await prepareSetup(passphrase)) })}
      >
        <p>Con el verás os datos dos teus pacientes en calquera dispositivo.</p>
        {passphraseHint}
      </NewPassphraseForm>
    )

  if (step.name === 'recovery')
    return (
      <div className="vault-panel">
        <h2>Garda o teu código de recuperación</h2>
        <p>
          Se algún día esqueces o contrasinal, con este código poderás ver de novo os datos. Gárdao nun lugar seguro:
          descárgao, imprímeo ou anótao. Mellor nun sitio distinto do teu correo.
        </p>
        {/* Breaks only after a dash, never inside a group (copying still gives the plain text: see Copiar). */}
        <p className="vault-key">{step.recoveryText.replace(/-/g, '-\u200b')}</p>
        <IonButton expand="block" fill="outline" onClick={() => download(step.recoveryText)}>
          Descargar
        </IonButton>
        <IonButton
          expand="block"
          fill="outline"
          onClick={() =>
            void navigator.clipboard
              .writeText(step.recoveryText)
              .then(() => presentToast({ message: 'Copiado', duration: 1500 }))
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
        <IonButton expand="block" disabled={!saved} onClick={() => setStep({ ...step, name: 'confirm' })}>
          Seguinte
        </IonButton>
      </div>
    )

  const confirm = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    if (!(await sameKey(typed, step.recoveryText))) {
      setError('Non é igual ao código que che demos. Revísao.')
      setBusy(false)
      return
    }
    try {
      await saveSetup(step.wraps, QUIZ_VERSION)
      unlockVault(step.key)
      onDone()
    } catch (err) {
      // 409: another device finished the setup first; its keys are the ones that count.
      if (err instanceof ApiError && err.status === 409) onDone()
      else setError('Non se puido gardar. Téntao de novo.')
      setBusy(false)
    }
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
          <p>{error}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={!typed || busy}>
        {busy ? <IonSpinner name="crescent" /> : 'Rematar'}
      </IonButton>
      <IonButton fill="clear" expand="block" disabled={busy} onClick={() => setStep({ ...step, name: 'recovery' })}>
        Volver ao código
      </IonButton>
    </form>
  )
}
