import type { KeyWrapInput } from '@kinotest/shared'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonToolbar,
  useIonRouter,
  useIonToast,
} from '@ionic/react'
import { useState } from 'react'
import NewRecoveryCode from '../components/NewRecoveryCode.tsx'
import PageTitle from '../components/PageTitle.tsx'
import VaultKeyForm from '../components/VaultKeyForm.tsx'
import VaultPage from '../components/VaultPage.tsx'
import type { VaultKeyMode } from '../lib/keyError.ts'
import { useRawKey } from '../lib/useRawKey.ts'
import { newRecoveryKey, putWrap } from '../lib/vault.ts'

type Step = { name: 'check' } | { name: 'lost' } | { name: 'code'; text: string; wrap: KeyWrapInput }

/** /patients/recovery-code: a new recovery key («código de recuperación»), for whoever cannot find the one they had. */
export default function NewRecoveryKey() {
  return (
    <VaultPage>
      <NewRecoveryKeyContent />
    </VaultPage>
  )
}

function NewRecoveryKeyContent() {
  const [step, setStep] = useState<Step>({ name: 'check' })
  const [presentToast] = useIonToast()
  const router = useIonRouter()
  const raw = useRawKey()

  const check = async (mode: VaultKeyMode, value: string) => {
    if (await raw.open(mode, value)) setStep({ name: 'code', ...(await newRecoveryKey(raw.get().bytes)) })
  }
  const checkPasskey = async () => {
    if (await raw.openPasskey()) setStep({ name: 'code', ...(await newRecoveryKey(raw.get().bytes)) })
  }

  let body
  if (step.name === 'check')
    body = (
      <VaultKeyForm
        title="Escribe o teu contrasinal"
        text="Para crear un código novo, antes temos que comprobar que es ti."
        label="Contrasinal"
        submitLabel="Seguinte"
        hasPassphrase
        onSubmit={check}
        onPasskey={raw.hasPasskey ? checkPasskey : undefined}
        onNoCode={() => setStep({ name: 'lost' })}
      />
    )
  else if (step.name === 'lost')
    body = (
      <div className="vault-panel">
        <h2>Garda unha copia agora mesmo</h2>
        <p>
          Sen o contrasinal nin o código non podemos crear outro. Pero aínda tes os datos abertos:{' '}
          <strong>expórtaos antes de que se pechen.</strong>
        </p>
        <p>
          Despois, na pantalla que pide o contrasinal, poderás empezar desde cero cun contrasinal e un código novos, e
          importar a copia.
        </p>
        <IonButton expand="block" onClick={() => router.push('/patients/transfer')}>
          Exportar os datos
        </IonButton>
        <IonButton expand="block" fill="clear" onClick={() => setStep({ name: 'check' })}>
          Volver
        </IonButton>
      </div>
    )
  else
    body = (
      <NewRecoveryCode
        text={step.text}
        onConfirmed={async () => {
          const key = raw.get()
          await putWrap(key, key.bytes, step.wrap)
          void presentToast({ message: 'Código novo gardado. O anterior xa non serve.', duration: 4000 })
          router.push('/patients', 'back')
        }}
      >
        <p>O código anterior deixará de servir cando remates.</p>
      </NewRecoveryCode>
    )

  return (
    <>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/patients" text="" />
          </IonButtons>
          <PageTitle kind="patient">Código de recuperación</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="vault-panel transfer">{body}</div>
      </IonContent>
    </>
  )
}
