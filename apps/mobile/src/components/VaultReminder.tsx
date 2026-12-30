import { IonButton, IonInput, IonItem, IonList, IonSpinner, useIonRouter, useIonToast } from '@ionic/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { confirmWord } from '../lib/confirmWord.ts'
import { keyError } from '../lib/keyError.ts'
import { useSession } from '../lib/session.ts'
import { getVaultState, openWithRecoveryKey, recoveryChecked, skipRecoveryCheck, wipe, type SetupState } from '../lib/vault.ts'
import { useMasterKey, type OpenVault } from '../lib/vaultKey.ts'
import { Failure } from './ExportFile.tsx'
import VaultLayer from './VaultLayer.tsx'
import WordForm from './WordForm.tsx'

/** Only over the list: never over a patient or a session, where the therapist may be working. */
const LIST = '/patients'
/** The first times a button is enough to put it off; from then on, a word has to be typed. */
const EASY_SKIPS = 2

/**
 * Twice a year, asks for the recovery key («código de recuperación») to make sure the therapist still has it. The API
 * says when (`recoveryDue`), so it is the same on every device. It can always be put off for a week.
 */
export default function VaultReminder() {
  const session = useSession()
  const key = useMasterKey()
  const { pathname } = useLocation()
  const atList = !!session && !!key && pathname === LIST
  const [due, setDue] = useState<SetupState | null>(null)
  // Nothing (more) to ask until it is unlocked again: do not call the API each time the therapist is back in the list.
  const settled = useRef<OpenVault | null>(null)

  useEffect(() => {
    if (!atList || settled.current === key) return
    let alive = true
    getVaultState().then(
      (state) => {
        if (!alive) return
        if (state.setup && state.recoveryDue) setDue(state)
        else settled.current = key
      },
      () => {}, // no connection: another time
    )
    return () => {
      alive = false
      setDue(null)
    }
  }, [atList, key])

  if (!atList || !due) return null
  return (
    <VaultLayer label="Comprobación do código de recuperación">
      <RecoveryCheck
        vault={key}
        skips={due.recoverySkips}
        onDone={() => {
          settled.current = key
          setDue(null)
        }}
      />
    </VaultLayer>
  )
}

function RecoveryCheck({ vault, skips, onDone }: { vault: OpenVault; skips: number; onDone: () => void }) {
  const [typed, setTyped] = useState('')
  const [skipping, setSkipping] = useState(false)
  const [word] = useState(() => confirmWord('skip'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [presentToast] = useIonToast()
  const router = useIonRouter()

  const check = async (e: FormEvent) => {
    e.preventDefault()
    if (!typed || busy) return
    setBusy(true)
    setError(null)
    try {
      const state = await getVaultState() // fresh: there may be a new one, made on another device
      if (!state.setup) throw new Error('Sen configurar')
      wipe(await openWithRecoveryKey(state, typed)) // here, never in the API
      await recoveryChecked(vault)
      void presentToast({ message: 'O código é correcto. Segue gardándoo ben.', duration: 3000 })
      onDone()
    } catch (err) {
      setError(keyError(err, 'recovery'))
      setBusy(false)
    }
  }

  const skip = async () => {
    setBusy(true)
    setError(null)
    try {
      await skipRecoveryCheck(vault)
    } catch {
      // Not saved: it will ask again next time, but it must not get in the way now.
    }
    onDone()
  }

  if (skipping)
    return (
      <div className="vault-panel">
        <WordForm word={word} submitLabel="Lembrarmo dentro dunha semana" color="primary" busy={busy} onConfirm={() => void skip()}>
          <h2>Aínda sen comprobar</h2>
          <p>
            Xa o deixaches para despois {skips} veces. Se esqueces o contrasinal e non tes o código, só poderás recuperar os
            datos dos teus pacientes se gardaches unha copia dos mesmos.
          </p>
        </WordForm>
        <IonButton expand="block" fill="clear" disabled={busy} onClick={() => setSkipping(false)}>
          Volver
        </IonButton>
      </div>
    )

  return (
    <form className="vault-panel" onSubmit={(e) => void check(e)}>
      <h2>Tes a man o código de recuperación?</h2>
      <p>
        Dúas veces ao ano comprobamos que o conservas. Se esqueces o contrasinal, precisarás este código para ver os datos
        dos teus pacientes.
      </p>
      <p>Búscao onde o gardaches e escríbeo aquí. Son 28 letras e números, en grupos de catro.</p>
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
      {error && <Failure>{error}</Failure>}
      <IonButton type="submit" expand="block" disabled={!typed || busy}>
        {busy ? <IonSpinner name="crescent" /> : 'Comprobar'}
      </IonButton>
      <IonButton expand="block" fill="outline" disabled={busy} onClick={() => router.push('/patients/recovery-code')}>
        Non o atopo: crear outro
      </IonButton>
      <IonButton
        expand="block"
        fill="clear"
        disabled={busy}
        onClick={() => (skips < EASY_SKIPS ? void skip() : setSkipping(true))}
      >
        Lembrarmo dentro dunha semana
      </IonButton>
    </form>
  )
}
