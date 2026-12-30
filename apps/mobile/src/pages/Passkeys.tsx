import type { StoredWrap } from '@kinotest/shared'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonSpinner,
  IonText,
  IonToolbar,
  useIonAlert,
  useIonToast,
} from '@ionic/react'
import { useState } from 'react'
import PageTitle from '../components/PageTitle.tsx'
import VaultKeyForm from '../components/VaultKeyForm.tsx'
import VaultPage from '../components/VaultPage.tsx'
import { passkeyError, type VaultKeyMode } from '../lib/keyError.ts'
import { askPasskey, createPasskey, passkeysAvailable } from '../lib/passkey.ts'
import { useSession } from '../lib/session.ts'
import { useRawKey } from '../lib/useRawKey.ts'
import { deleteWrap, getVaultState, passkeysOf, passkeyWrap, putWrap } from '../lib/vault.ts'

/** /patients/passkeys: open the patients' data with the fingerprint, the face or the PIN of the device (lib/passkey.ts). */
export default function Passkeys() {
  return (
    <VaultPage>
      <PasskeysContent />
    </VaultPage>
  )
}

function PasskeysContent() {
  const [passkeys, setPasskeys] = useState<StoredWrap[] | null>(null)
  // Created but not tried yet: nothing is saved until it opens the data.
  const [created, setCreated] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [presentToast] = useIonToast()
  const [presentAlert] = useIonAlert()
  const user = useSession()?.user
  const raw = useRawKey()

  const reload = async () => {
    const state = await getVaultState()
    if (state.setup) setPasskeys(passkeysOf(state))
  }
  const check = async (mode: VaultKeyMode, value: string) => {
    if (await raw.open(mode, value)) await reload()
  }
  const checkPasskey = async () => {
    if (await raw.openPasskey()) await reload()
  }

  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(passkeyError(err))
    }
    setBusy(false)
  }

  const create = () =>
    run(async () => {
      if (user && passkeys) setCreated(await createPasskey(user, passkeys.map((p) => p.ref)))
    })

  const activate = () =>
    run(async () => {
      if (!created) return
      const secret = await askPasskey([created])
      const key = raw.get()
      await putWrap(key, key.bytes, await passkeyWrap(key.bytes, secret))
      setCreated(null)
      void presentToast({ message: 'Listo. Xa podes abrir os datos sen escribir o contrasinal.', duration: 4000 })
      await reload()
    })

  const remove = (ref: string) =>
    void presentAlert({
      header: 'Quitar este acceso?',
      message: 'Deixará de abrir os datos. O contrasinal e o código de recuperación seguen valendo.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Quitar',
          role: 'destructive',
          handler: () =>
            void run(async () => {
              const key = raw.get()
              await deleteWrap(key, key.bytes, 'prf', ref)
              await reload()
            }),
        },
      ],
    })

  const failure = error && (
    <IonText color="danger">
      <p role="alert">{error}</p>
    </IonText>
  )

  let body
  if (!passkeys)
    body = (
      <VaultKeyForm
        title="Escribe o teu contrasinal"
        text="Antes de cambiar como se abren os datos, temos que comprobar que es ti."
        label="Contrasinal"
        submitLabel="Seguinte"
        hasPassphrase
        onSubmit={check}
        onPasskey={raw.hasPasskey ? checkPasskey : undefined}
      />
    )
  else if (created)
    body = (
      <>
        <h2>Agora compróbaa</h2>
        <p>A chave de acceso xa está creada. Úsaa unha vez para comprobar que abre os teus datos.</p>
        {failure}
        <IonButton expand="block" disabled={busy} onClick={() => void activate()}>
          {busy ? <IonSpinner name="crescent" /> : 'Comprobar e activar'}
        </IonButton>
        <IonButton expand="block" fill="clear" disabled={busy} onClick={() => (setCreated(null), setError(null))}>
          Cancelar
        </IonButton>
      </>
    )
  else
    body = (
      <>
        <h2>Abrir sen escribir o contrasinal</h2>
        <p>
          Podes abrir os datos dos teus pacientes coa pegada, coa cara ou co PIN co que desbloqueas este dispositivo. O
          teu dispositivo chámalle «chave de acceso» ou «passkey».
        </p>
        <p>
          <strong>Non esquezas o contrasinal nin o código de recuperación:</strong> seguirás precisándoos noutros
          dispositivos ou se perdes este.
        </p>
        <p>
          Quen poida desbloquear este dispositivo tamén poderá abrir os datos. Non o actives nun dispositivo compartido.
        </p>
        {passkeys.length > 0 && (
          <IonList inset>
            {passkeys.map((p) => (
              <IonItem key={p.ref}>
                <IonLabel>Creada o {new Date(p.createdAt).toLocaleDateString()}</IonLabel>
                <IonButton slot="end" fill="clear" color="danger" disabled={busy} onClick={() => remove(p.ref)}>
                  Quitar
                </IonButton>
              </IonItem>
            ))}
          </IonList>
        )}
        {failure}
        {passkeysAvailable() ? (
          <IonButton expand="block" disabled={busy} onClick={() => void create()}>
            {busy ? <IonSpinner name="crescent" /> : passkeys.length > 0 ? 'Activar neste dispositivo' : 'Activar'}
          </IonButton>
        ) : (
          <p>Este navegador non o permite.</p>
        )}
      </>
    )

  return (
    <>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/patients" text="" />
          </IonButtons>
          <PageTitle kind="patient">Pegada ou cara</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="vault-panel transfer">{body}</div>
      </IonContent>
    </>
  )
}
