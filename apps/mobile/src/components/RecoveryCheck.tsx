import { IonButton, IonInput, IonItem, IonList, IonSpinner, useIonRouter, useIonToast } from '@ionic/react'
import { useState, type FormEvent } from 'react'
import { keyError } from '../lib/keyError.ts'
import { getVaultState, openWithRecoveryKey, recoveryChecked, wipe } from '../lib/vault.ts'
import type { OpenVault } from '../lib/vaultKey.ts'
import { Failure } from './ExportFile.tsx'

type Props = {
  vault: OpenVault
  onLater: () => void
  onDone: () => void
}

/** Asks for the recovery key («código de recuperación») to make sure the therapist still has it. */
export default function RecoveryCheck({ vault, onLater, onDone }: Props) {
  const [typed, setTyped] = useState('')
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
      <IonButton expand="block" fill="clear" disabled={busy} onClick={onLater}>
        Lembrarmo dentro dunha semana
      </IonButton>
    </form>
  )
}
