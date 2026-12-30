import type { VaultState } from '@kinotest/shared'
import { IonButton, IonSpinner } from '@ionic/react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useSession } from '../lib/session.ts'
import { clearDrafts, useHasDrafts } from '../lib/drafts.ts'
import { useLeaveGuard } from '../lib/useLeaveGuard.ts'
import { getVaultState } from '../lib/vault.ts'
import { useMasterKey } from '../lib/vaultKey.ts'
import VaultLayer from './VaultLayer.tsx'
import VaultSetup from './VaultSetup.tsx'
import VaultUnlock from './VaultUnlock.tsx'

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; state: VaultState }

/** The section that needs the master key (patients and sessions). Therapies never ask for it. */
const LOCKED_SECTION = '/patients'

/** Covers the Patients section (VaultLayer) while the data is locked: first setup or unlock. */
export default function VaultGate() {
  const session = useSession()
  const key = useMasterKey()
  const { pathname } = useLocation()
  const active = !!session && !key && pathname.startsWith(LOCKED_SECTION)
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  // Another account may sign in: start again from the API.
  const signedIn = !!session
  useEffect(() => {
    if (signedIn) return
    setLoad({ status: 'loading' })
    clearDrafts()
  }, [signedIn])

  // A draft kept while locked lives only in memory: ask before reloading or closing the page.
  const hasDrafts = useHasDrafts()
  useLeaveGuard(active && hasDrafts)

  // Dialogs hang from the app, above this layer, and can show a patient's name.
  useEffect(() => {
    if (key) return
    for (const el of document.querySelectorAll<HTMLIonAlertElement | HTMLIonActionSheetElement>('ion-alert, ion-action-sheet'))
      void el.dismiss()
  }, [key])

  useEffect(() => {
    if (!active) return
    let alive = true
    getVaultState().then(
      (state) => alive && setLoad({ status: 'ready', state }),
      () => alive && setLoad({ status: 'error' }),
    )
    return () => {
      alive = false
    }
  }, [active, attempt])

  if (!active) return null

  let body
  if (load.status === 'loading') body = <IonSpinner name="crescent" />
  else if (load.status === 'error')
    body = (
      <div className="vault-panel">
        <p>Non se puido comprobar o estado do cifrado.</p>
        <IonButton onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</IonButton>
      </div>
    )
  else if (!load.state.setup) body = <VaultSetup onDone={() => setAttempt((n) => n + 1)} />
  else body = <VaultUnlock key={load.state.generation} state={load.state} onReset={() => setAttempt((n) => n + 1)} />

  return <VaultLayer label="Datos protexidos dos pacientes">{body}</VaultLayer>
}
