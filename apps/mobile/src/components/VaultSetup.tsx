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
import { MIN_PASSPHRASE, prepareSetup, saveSetup } from '../lib/vault.ts'
import { unlockVault } from '../lib/vaultKey.ts'
import { QUIZ, QUIZ_VERSION } from '../lib/vaultQuiz.ts'

type Step =
  | { name: 'intro' }
  | { name: 'quiz'; index: number }
  | { name: 'passphrase' }
  | { name: 'recovery'; recoveryText: string; wraps: KeyWrapInput[]; key: MasterKey }
  | { name: 'confirm'; recoveryText: string; wraps: KeyWrapInput[]; key: MasterKey }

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
    'Kinotest: clave de recuperación',
    '',
    text,
    '',
    'Abre os datos dos teus pacientes se esqueces a frase de paso.',
    'Gárdaa nun lugar seguro e distinto da conta do teu correo. Sen ela e sen a frase de paso,',
    'os datos pérdense para sempre, sen remedio.',
  ].join('\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'kinotest-clave-recuperacion.txt' })
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * First setup of the encryption: the three questions, the passphrase and the recovery key, which has to be typed
 * again before anything is saved. Nothing reaches the API until the end (docs/plan-cifrado.md).
 */
export default function VaultSetup({ onDone }: Props) {
  const [step, setStep] = useState<Step>({ name: 'intro' })
  const [answer, setAnswer] = useState<number | null>(null)
  const [wrong, setWrong] = useState(false)
  const [pass, setPass] = useState('')
  const [pass2, setPass2] = useState('')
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
          Os datos dos teus pacientes gárdanse cifrados: só se poden abrir coas túas chaves. Nin sequera os responsables
          de Kinotest poden lelos.
        </p>
        <p>Antes de empezar, responde tres preguntas e crea a túa frase de paso e a túa clave de recuperación.</p>
        <IonButton expand="block" onClick={() => setStep({ name: 'quiz', index: 0 })}>
          Empezar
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
            <p>Non é esa. {q.explanation} Téntao de novo.</p>
          </IonText>
        )}
        <IonButton expand="block" disabled={answer === null} onClick={next}>
          Seguinte
        </IonButton>
      </div>
    )
  }

  if (step.name === 'passphrase') {
    const tooShort = pass.length < MIN_PASSPHRASE
    const submit = async (e: FormEvent) => {
      e.preventDefault()
      if (tooShort || pass !== pass2 || busy) return
      setBusy(true)
      try {
        setStep({ name: 'recovery', ...(await prepareSetup(pass)) })
        setPass('')
        setPass2('')
      } catch {
        setError('Non se puido preparar o cifrado. Téntao de novo.')
      }
      setBusy(false)
    }
    return (
      <form className="vault-panel" onSubmit={(e) => void submit(e)}>
        <h2>A túa frase de paso</h2>
        <p>
          Abre os datos dos teus pacientes en calquera dispositivo. Usa polo menos {MIN_PASSPHRASE} caracteres: varias
          palabras son máis fáciles de lembrar ca un contrasinal curto.
        </p>
        <IonList inset>
          <IonItem>
            <IonInput
              label="Frase de paso"
              labelPlacement="stacked"
              type="password"
              autocomplete="new-password"
              value={pass}
              onIonInput={(e) => setPass(String(e.detail.value ?? ''))}
            />
          </IonItem>
          <IonItem>
            <IonInput
              label="Repítea"
              labelPlacement="stacked"
              type="password"
              autocomplete="new-password"
              value={pass2}
              onIonInput={(e) => setPass2(String(e.detail.value ?? ''))}
            />
          </IonItem>
        </IonList>
        {pass && tooShort && <p className="vault-hint">Faltan {MIN_PASSPHRASE - pass.length} caracteres.</p>}
        {pass2 && pass !== pass2 && <p className="vault-hint">As dúas frases non coinciden.</p>}
        {error && (
          <IonText color="danger">
            <p>{error}</p>
          </IonText>
        )}
        <IonButton type="submit" expand="block" disabled={tooShort || pass !== pass2 || busy}>
          {busy ? <IonSpinner name="crescent" /> : 'Seguinte'}
        </IonButton>
      </form>
    )
  }

  if (step.name === 'recovery')
    return (
      <div className="vault-panel">
        <h2>A túa clave de recuperación</h2>
        <p>
          Se esqueces a frase de paso, esta clave é a única forma de abrir os datos. Gárdaa nun lugar seguro e distinto
          da conta do teu correo: descárgaa, imprímea ou cópiaa no teu xestor de contrasinais.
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
              .then(() => presentToast({ message: 'Copiada', duration: 1500 }))
          }
        >
          Copiar
        </IonButton>
        <IonText color="danger">
          <p>Sen a frase de paso e sen esta clave, os datos dos teus pacientes pérdense para sempre, sen remedio.</p>
        </IonText>
        <IonItem lines="none">
          <IonCheckbox checked={saved} onIonChange={(e) => setSaved(e.detail.checked)} labelPlacement="end" justify="start">
            Gardei a clave nun lugar seguro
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
      setError('Non coincide coa clave que se mostrou. Revísaa.')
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
      <h2>Confirma a clave de recuperación</h2>
      <p>Escríbea tal como a gardaches, para comprobar que está ben.</p>
      <IonList inset>
        <IonItem>
          <IonInput
            label="Clave de recuperación"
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
        Volver á clave
      </IonButton>
    </form>
  )
}
