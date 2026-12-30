import { CryptoError, decryptExport } from '@kinotest/crypto'
import { IonButton, IonInput, IonItem, IonList, IonSpinner, IonText } from '@ionic/react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'

// Choosing and opening an export file: to import it (pages/Transfer.tsx) or only to check it (VaultReset.tsx).

export const Failure = ({ children }: { children: ReactNode }) => (
  <IonText color="danger">
    <p role="alert">{children}</p>
  </IonText>
)

export function FileButton({ onFile, busy = false }: { onFile: (file: File) => void; busy?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // choosing the same file again must fire the event
          if (file) onFile(file)
        }}
      />
      <IonButton expand="block" fill="outline" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <IonSpinner name="crescent" /> : 'Escoller un ficheiro'}
      </IonButton>
    </>
  )
}

export function FilePassword({ text, onOpen }: { text: string; onOpen: (plain: string) => Promise<void> | void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await onOpen(await decryptExport(text, password))
    } catch (err) {
      setError(
        err instanceof CryptoError && err.code === 'decrypt'
          ? 'O contrasinal non é correcto ou o ficheiro está danado.'
          : 'Non se puido abrir o ficheiro.',
      )
    }
    setBusy(false)
  }

  return (
    <form onSubmit={(e) => void submit(e)}>
      <h2>Contrasinal do ficheiro</h2>
      <p>Escribe o contrasinal que creaches ao exportalo.</p>
      <IonList inset>
        <IonItem>
          <IonInput
            label="Contrasinal"
            labelPlacement="stacked"
            type="password"
            autocomplete="off"
            value={password}
            onIonInput={(e) => setPassword(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      {error && <Failure>{error}</Failure>}
      <IonButton type="submit" expand="block" disabled={!password || busy}>
        {busy ? <IonSpinner name="crescent" /> : 'Abrir'}
      </IonButton>
    </form>
  )
}
