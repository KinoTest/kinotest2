import { IonButton, IonInput, IonItem, IonList, IonSpinner } from '@ionic/react'
import { useState, type FormEvent, type ReactNode } from 'react'

type Props = {
  word: string
  submitLabel: string
  onConfirm: () => void
  busy?: boolean
  color?: string
  /** The explanation, above «Para continuar, escribe a palabra…». */
  children: ReactNode
  /** What will happen next, in the same paragraph as the word. */
  after?: string
}

/** Something not to be done without thinking: a word has to be typed first. */
export default function WordForm({ word, submitLabel, onConfirm, busy = false, color = 'danger', children, after }: Props) {
  const [typed, setTyped] = useState('')
  const ok = typed.trim().toLowerCase() === word

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (ok && !busy) onConfirm()
      }}
    >
      {children}
      <p>
        Para continuar, escribe a palabra <strong>{word}</strong>.{after && ` ${after}`}
      </p>
      <IonList inset>
        <IonItem>
          <IonInput
            label="Palabra"
            labelPlacement="stacked"
            autocomplete="off"
            autocapitalize="off"
            value={typed}
            onIonInput={(e) => setTyped(String(e.detail.value ?? ''))}
          />
        </IonItem>
      </IonList>
      <IonButton type="submit" expand="block" color={color} disabled={!ok || busy}>
        {busy ? <IonSpinner name="crescent" /> : submitLabel}
      </IonButton>
    </form>
  )
}
