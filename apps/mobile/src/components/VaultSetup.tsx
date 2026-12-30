import type { MasterKey } from '@kinotest/crypto'
import type { KeyWrapInput } from '@kinotest/shared'
import { IonButton, IonItem, IonList, IonRadio, IonRadioGroup, IonText } from '@ionic/react'
import { useState } from 'react'
import { ApiError } from '../lib/session.ts'
import { prepareSetup, saveSetup } from '../lib/vault.ts'
import { unlockVault } from '../lib/vaultKey.ts'
import { QUIZ, QUIZ_VERSION } from '../lib/vaultQuiz.ts'
import NewPassphraseForm, { passphraseHint } from './NewPassphraseForm.tsx'
import NewRecoveryCode from './NewRecoveryCode.tsx'

type Step =
  | { name: 'intro' }
  | { name: 'quiz'; index: number }
  | { name: 'passphrase' }
  | { name: 'recovery'; recoveryText: string; wraps: KeyWrapInput[]; key: MasterKey; proof: string }

type Props = { onDone: () => void }

/**
 * First setup of the encryption: a short explanation, the three questions, the password («contrasinal») and the
 * recovery key, which has to be typed again before anything is saved. Nothing reaches the API until the end.
 * Plain words and short sentences (docs/plan-cifrado.md).
 */
export default function VaultSetup({ onDone }: Props) {
  const [step, setStep] = useState<Step>({ name: 'intro' })
  const [answer, setAnswer] = useState<number | null>(null)
  const [wrong, setWrong] = useState(false)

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

  return (
    <NewRecoveryCode
      text={step.recoveryText}
      onConfirmed={async () => {
        try {
          const { generation } = await saveSetup({ wraps: step.wraps, proof: step.proof, quizVersion: QUIZ_VERSION })
          unlockVault({ ...step.key, generation })
        } catch (err) {
          // 409: another device finished the setup first; its keys are the ones that count.
          if (!(err instanceof ApiError && err.status === 409)) throw err
        }
        onDone()
      }}
    />
  )
}
