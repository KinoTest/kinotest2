import { IonButton } from '@ionic/react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { confirmWord } from '../lib/confirmWord.ts'
import { useSession } from '../lib/session.ts'
import { getVaultState, skipReminder, type ReminderKind, type SetupState } from '../lib/vault.ts'
import { useMasterKey, type OpenVault } from '../lib/vaultKey.ts'
import CopyReminder from './CopyReminder.tsx'
import RecoveryCheck from './RecoveryCheck.tsx'
import VaultLayer from './VaultLayer.tsx'
import WordForm from './WordForm.tsx'

/** Only over the list: never over a patient or a session, where the therapist may be working. */
const LIST = '/patients'
/** The first times a button is enough to put it off; from then on, a word has to be typed. */
const EASY_SKIPS = 2

/** One at a time, and the recovery key first. */
const kindDue = (state: SetupState): ReminderKind | null =>
  state.recoveryDue ? 'recovery' : state.copyDue ? 'copy' : null

/**
 * Twice a year, asks for the recovery key; after a month without a copy, offers to make one. The API says when, so it
 * is the same on every device. Only one each time the data is unlocked, and it can always be put off for a week.
 */
export default function VaultReminder() {
  const session = useSession()
  const key = useMasterKey()
  const { pathname } = useLocation()
  const atList = !!session && !!key && pathname === LIST
  const [due, setDue] = useState<{ kind: ReminderKind; state: SetupState } | null>(null)
  // Nothing (more) to ask until it is unlocked again: do not call the API each time the therapist is back in the list.
  const settled = useRef<OpenVault | null>(null)
  // What was asked since it was unlocked. Solved in another page (a new recovery key): do not go on to the next one.
  const asked = useRef<{ key: OpenVault; kind: ReminderKind } | null>(null)

  useEffect(() => {
    if (!atList || settled.current === key) return
    let alive = true
    getVaultState().then(
      (state) => {
        if (!alive) return
        const kind = state.setup ? kindDue(state) : null
        const before = asked.current?.key === key ? asked.current.kind : kind
        if (state.setup && kind && kind === before) {
          asked.current = { key, kind }
          setDue({ kind, state })
        } else settled.current = key
      },
      () => {}, // no connection: another time
    )
    return () => {
      alive = false
      setDue(null)
    }
  }, [atList, key])

  if (!atList || !due) return null
  const settle = () => {
    settled.current = key
  }
  return (
    <Reminder
      vault={key}
      {...due}
      onSettled={settle}
      onDone={() => {
        settle()
        setDue(null)
      }}
    />
  )
}

type Props = {
  vault: OpenVault
  kind: ReminderKind
  state: SetupState
  /** Solved, though there is still something to read. */
  onSettled: () => void
  onDone: () => void
}

function Reminder({ vault, kind, state, onSettled, onDone }: Props) {
  const [skipping, setSkipping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [word] = useState(() => confirmWord('skip'))
  const recovery = kind === 'recovery'
  const skips = recovery ? state.recoverySkips : state.copySkips

  const skip = async () => {
    if (busy) return
    setBusy(true)
    try {
      await skipReminder(vault, kind)
    } catch {
      // Not saved: it will ask again next time, but it must not get in the way now.
    }
    onDone()
  }
  const later = () => (skips < EASY_SKIPS ? void skip() : setSkipping(true))

  return (
    <VaultLayer label={recovery ? 'Comprobación do código de recuperación' : 'Copia dos teus pacientes'}>
      {skipping ? (
        <div className="vault-panel">
          <WordForm word={word} submitLabel="Lembrarmo dentro dunha semana" color="primary" busy={busy} onConfirm={() => void skip()}>
            <h2>{recovery ? 'Aínda sen comprobar' : 'Aínda sen copia'}</h2>
            <p>
              Xa o deixaches para despois {skips} veces.{' '}
              {recovery
                ? 'Se esqueces o contrasinal e non tes o código, só poderás recuperar os datos dos teus pacientes se gardaches unha copia dos mesmos.'
                : 'Se perdes o contrasinal e o código de recuperación, só poderás recuperar o que estea nunha copia.'}
            </p>
          </WordForm>
          <IonButton expand="block" fill="clear" disabled={busy} onClick={() => setSkipping(false)}>
            Volver
          </IonButton>
        </div>
      ) : recovery ? (
        <RecoveryCheck vault={vault} onLater={later} onDone={onDone} />
      ) : (
        <CopyReminder lastCopyAt={state.lastCopyAt} onCopied={onSettled} onLater={later} onDone={onDone} />
      )}
    </VaultLayer>
  )
}
