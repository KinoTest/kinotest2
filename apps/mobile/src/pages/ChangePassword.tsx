import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonToolbar,
  useIonRouter,
  useIonToast,
} from '@ionic/react'
import { useState } from 'react'
import NewPassphraseForm, { passphraseHint } from '../components/NewPassphraseForm.tsx'
import PageTitle from '../components/PageTitle.tsx'
import VaultKeyForm from '../components/VaultKeyForm.tsx'
import VaultPage from '../components/VaultPage.tsx'
import type { VaultKeyMode } from '../lib/keyError.ts'
import { useRawKey } from '../lib/useRawKey.ts'
import { passphraseWrap, putWrap } from '../lib/vault.ts'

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
  const raw = useRawKey()

  const check = async (mode: VaultKeyMode, value: string) => {
    if (await raw.open(mode, value)) setChecked(true)
  }
  const checkPasskey = async () => {
    if (await raw.openPasskey()) setChecked(true)
  }

  const save = async (passphrase: string) => {
    const { bytes, generation } = raw.get()
    await putWrap({ generation }, bytes, await passphraseWrap(bytes, passphrase))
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
              onPasskey={raw.hasPasskey ? checkPasskey : undefined}
            />
          )}
        </div>
      </IonContent>
    </>
  )
}
