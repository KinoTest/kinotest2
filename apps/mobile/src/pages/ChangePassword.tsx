import type { Bytes } from '@kinotest/crypto'
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonToolbar,
  useIonRouter,
  useIonToast,
} from '@ionic/react'
import { useEffect, useRef, useState } from 'react'
import NewPassphraseForm, { passphraseHint } from '../components/NewPassphraseForm.tsx'
import PageTitle from '../components/PageTitle.tsx'
import VaultKeyForm, { type VaultKeyMode } from '../components/VaultKeyForm.tsx'
import VaultPage from '../components/VaultPage.tsx'
import { getVaultState, openWithPassphrase, openWithRecoveryKey, passphraseWrap, putWrap, wipe } from '../lib/vault.ts'

/** /patients/password: a new password («contrasinal») for the patients' data, with the current one or, if forgotten, the recovery key. */
export default function ChangePassword() {
  return (
    <VaultPage>
      <ChangePasswordContent />
    </VaultPage>
  )
}

function ChangePasswordContent() {
  const [checked, setChecked] = useState(false)
  const [presentToast] = useIonToast()
  const router = useIonRouter()
  // The raw master key between checking who asks and the new password: only in memory, wiped as soon as possible.
  const raw = useRef<Bytes | null>(null)
  const generation = useRef('')
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      if (raw.current) wipe(raw.current)
      raw.current = null
    }
  }, [])

  const check = async (mode: VaultKeyMode, value: string) => {
    const state = await getVaultState() // fresh: it may have been changed on another device
    if (!state.setup) throw new Error('Sen configurar')
    const bytes = await (mode === 'passphrase' ? openWithPassphrase(state, value) : openWithRecoveryKey(state, value))
    if (gone.current) return wipe(bytes) // locked or left meanwhile
    raw.current = bytes
    generation.current = state.generation
    setChecked(true)
  }

  const save = async (passphrase: string) => {
    if (!raw.current) throw new Error('Sen chave')
    await putWrap({ generation: generation.current }, await passphraseWrap(raw.current, passphrase))
    void presentToast({ message: 'Contrasinal cambiado.', duration: 3000 })
    router.push('/patients', 'back')
  }

  return (
    <>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/patients" text="" />
          </IonButtons>
          <PageTitle kind="patient">Cambiar o contrasinal</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="vault-panel transfer">
          {checked ? (
            <NewPassphraseForm
              title="Crea un contrasinal novo"
              submitLabel="Gardar"
              error="Non se puido gardar o contrasinal. Téntao de novo."
              onSubmit={save}
            >
              <p>O anterior deixará de funcionar en todos os teus dispositivos. O código de recuperación non cambia.</p>
              {passphraseHint}
            </NewPassphraseForm>
          ) : (
            <VaultKeyForm
              title="Escribe o contrasinal actual"
              text="É o que usas para ver os datos dos teus pacientes."
              label="Contrasinal actual"
              submitLabel="Seguinte"
              hasPassphrase
              onSubmit={check}
            />
          )}
        </div>
      </IonContent>
    </>
  )
}
