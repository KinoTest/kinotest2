import { IonButton } from '@ionic/react'
import { useState } from 'react'
import { Exported, ProtectedExport } from './ProtectedExport.tsx'

type Props = {
  lastCopyAt: string | null
  /** The file is made: there is nothing more to ask, even if the therapist leaves without closing this. */
  onCopied: () => void
  onLater: () => void
  onDone: () => void
}

/** After a month without a copy of the whole account (and with changes since then), offers to make it right here. */
export default function CopyReminder({ lastCopyAt, onCopied, onLater, onDone }: Props) {
  const [step, setStep] = useState<{ name: 'ask' | 'export' } | { name: 'exported'; unreadable: number }>({ name: 'ask' })

  if (step.name === 'exported')
    return (
      <div className="vault-panel">
        <Exported plain={false} unreadable={step.unreadable} onDone={onDone} />
      </div>
    )

  if (step.name === 'export')
    return (
      <div className="vault-panel">
        <ProtectedExport
          onDone={(unreadable) => {
            onCopied()
            setStep({ name: 'exported', unreadable })
          }}
        />
        <IonButton expand="block" fill="clear" onClick={() => setStep({ name: 'ask' })}>
          Volver
        </IonButton>
      </div>
    )

  return (
    <div className="vault-panel">
      <h2>Fai unha copia dos teus pacientes</h2>
      <p>
        {lastCopyAt
          ? `A última copia é do ${new Date(lastCopyAt).toLocaleDateString()}, e desde entón houbo cambios.`
          : 'Aínda non gardaches ningunha copia.'}
      </p>
      <p>
        Se perdes o contrasinal e o código de recuperación, só poderás recuperar os datos dos teus pacientes cunha copia.
      </p>
      <IonButton expand="block" onClick={() => setStep({ name: 'export' })}>
        Facer unha copia
      </IonButton>
      <IonButton expand="block" fill="clear" onClick={onLater}>
        Lembrarmo dentro dunha semana
      </IonButton>
    </div>
  )
}
