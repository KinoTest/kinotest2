import { CryptoError, type Bytes } from '@kinotest/crypto'
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonList,
  IonSpinner,
  IonText,
  IonToolbar,
  useIonRouter,
  useIonToast,
} from '@ionic/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import NewPassphraseForm, { passphraseHint } from '../components/NewPassphraseForm.tsx'
import PageTitle from '../components/PageTitle.tsx'
import VaultPage from '../components/VaultPage.tsx'
import { getVaultState, openWithPassphrase, passphraseWrap, putWrap, wipe } from '../lib/vault.ts'

/** /patients/password: a new password («contrasinal») for the patients' data, knowing the current one. */
export default function ChangePassword() {
  return (
    <VaultPage>
      <ChangePasswordContent />
    </VaultPage>
  )
}

function ChangePasswordContent() {
  const [current, setCurrent] = useState('')
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [presentToast] = useIonToast()
  const router = useIonRouter()
  // The raw master key between the current password and the new one: only in memory, wiped as soon as possible.
  const raw = useRef<Bytes | null>(null)
  const gone = useRef(false)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      if (raw.current) wipe(raw.current)
      raw.current = null
    }
  }, [])

  const check = async (e: FormEvent) => {
    e.preventDefault()
    if (!current || busy) return
    setBusy(true)
    setError(null)
    try {
      const state = await getVaultState() // fresh: it may have been changed on another device
      if (!state.setup) throw new Error('Sen configurar')
      const bytes = await openWithPassphrase(state, current)
      if (gone.current) return wipe(bytes) // locked or left meanwhile
      raw.current = bytes
      setCurrent('')
      setChecked(true)
    } catch (err) {
      const wrong = err instanceof CryptoError && err.code === 'decrypt'
      setError(wrong ? 'O contrasinal non é correcto.' : 'Non se puido comprobar. Téntao de novo.')
    }
    setBusy(false)
  }

  const save = async (passphrase: string) => {
    if (!raw.current) throw new Error('Sen chave')
    await putWrap(await passphraseWrap(raw.current, passphrase))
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
            <form onSubmit={(e) => void check(e)}>
              <h2>Escribe o contrasinal actual</h2>
              <p>É o que usas para ver os datos dos teus pacientes.</p>
              <IonList inset>
                <IonItem>
                  <IonInput
                    label="Contrasinal actual"
                    labelPlacement="stacked"
                    type="password"
                    autocomplete="current-password"
                    value={current}
                    onIonInput={(e) => setCurrent(String(e.detail.value ?? ''))}
                  />
                </IonItem>
              </IonList>
              {error && (
                <IonText color="danger">
                  <p role="alert">{error}</p>
                </IonText>
              )}
              <IonButton type="submit" expand="block" disabled={!current || busy}>
                {busy ? <IonSpinner name="crescent" /> : 'Seguinte'}
              </IonButton>
              <p className="vault-hint">
                Se non o lembras, bloquea os datos co cadeado da lista de pacientes e escolle «Esquecín o contrasinal».
                Precisarás o código de recuperación.
              </p>
            </form>
          )}
        </div>
      </IonContent>
    </>
  )
}
