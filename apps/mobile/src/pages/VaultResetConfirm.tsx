import { IonButton, IonContent, IonPage, IonSpinner, IonText, useIonRouter } from '@ionic/react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ApiError } from '../lib/session.ts'
import { confirmReset } from '../lib/vault.ts'
import { lockVault } from '../lib/vaultKey.ts'

/**
 * /vault/reset: the link that confirms starting over (components/VaultReset.tsx). It needs no session: the email may
 * be opened in another browser. The button stops email scanners that open links from confirming it.
 */
export default function VaultResetConfirm() {
  const router = useIonRouter()
  const { search } = useLocation()
  const token = new URLSearchParams(search).get('token')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  // Remove the token from the address bar (history, Referer). The router keeps its own copy.
  useEffect(() => {
    if (token) window.history.replaceState(null, '', window.location.pathname)
  }, [token])

  const confirm = async () => {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      await confirmReset(token)
      lockVault() // a key open in this browser belongs to the data just set aside
      setDone(true)
    } catch (err) {
      setError(
        err instanceof ApiError && (err.status === 401 || err.status === 400)
          ? 'A ligazón non é válida ou caducou. Pide outra desde a aplicación.'
          : 'Non se puido completar. Téntao de novo.',
      )
    }
    setBusy(false)
  }

  return (
    <IonPage>
      <IonContent>
        <div className="vault-panel transfer">
          {done ? (
            <>
              <h2>Xa podes empezar desde cero</h2>
              <p>Volve á pantalla onde o pediches, ou continúa aquí, e crea o contrasinal novo.</p>
              <IonButton expand="block" onClick={() => router.push('/patients', 'root', 'replace')}>
                Continuar aquí
              </IonButton>
            </>
          ) : (
            <>
              <h2>Empezar desde cero</h2>
              <p>
                A lista de pacientes quedará baleira e poderás crear un contrasinal e un código novos. Gardaremos os datos de
                agora, cifrados, durante 30 días.
              </p>
              <p>Se non o pediches ti, pecha esta páxina: os teus datos seguen igual.</p>
              {(error || !token) && (
                <IonText color="danger">
                  <p role="alert">{error ?? 'Falta a ligazón. Ábrea desde o correo.'}</p>
                </IonText>
              )}
              <IonButton expand="block" color="danger" disabled={!token || busy} onClick={() => void confirm()}>
                {busy ? <IonSpinner name="crescent" /> : 'Empezar desde cero'}
              </IonButton>
            </>
          )}
        </div>
      </IonContent>
    </IonPage>
  )
}
