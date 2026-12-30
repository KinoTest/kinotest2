import { isEncryptedExport } from '@kinotest/crypto'
import { IonButton, IonInput, IonItem, IonList, IonSpinner } from '@ionic/react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, useSession } from '../lib/session.ts'
import { parseExportText, type TransferPatient } from '../lib/transferFile.ts'
import { fileError, patientsText, sessionsText } from '../lib/transferText.ts'
import { getVaultState, requestReset } from '../lib/vault.ts'
import { Failure, FileButton, FilePassword } from './ExportFile.tsx'

type Step =
  | { name: 'calm' }
  | { name: 'copy' }
  | { name: 'password'; text: string }
  | { name: 'copyOk'; patients: TransferPatient[] }
  | { name: 'confirm'; hasCopy: boolean }
  | { name: 'waiting' }

type Props = {
  /** The vault that is going to be left behind. */
  generation: string
  onBack: () => void
  onReset: () => void
}

const WORD = 'empezar'
const POLL_MS = 4000

/**
 * Starting over, for whoever lost the password and the recovery key (docs/plan-cifrado.md, «Empezar desde cero»). No
 * hurry: first look for the key or a device still open, then check the copy, and only then ask for the link that
 * confirms it. Nothing changes until that link is opened (pages/VaultResetConfirm.tsx).
 */
export default function VaultReset({ generation, onBack, onReset }: Props) {
  const email = useSession()?.user.email
  const [step, setStep] = useState<Step>({ name: 'calm' })
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const go = (next: Step) => {
    setError(null)
    setStep(next)
  }

  // While waiting for the link, which may be opened on another device: go on by itself once it is confirmed.
  const waiting = step.name === 'waiting'
  const done = useRef(onReset)
  useEffect(() => {
    done.current = onReset
  })
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => {
      getVaultState().then(
        (state) => {
          if (!state.setup || state.generation !== generation) done.current()
        },
        () => {}, // offline for a moment: the next one will tell
      )
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [waiting, generation])

  const read = (text: string) => {
    try {
      go({ name: 'copyOk', patients: parseExportText(text) })
    } catch (err) {
      setStep({ name: 'copy' })
      setError(fileError(err))
    }
  }

  const chooseFile = async (file: File) => {
    setError(null)
    try {
      const text = await file.text()
      if (isEncryptedExport(text)) go({ name: 'password', text })
      else read(text)
    } catch {
      setError('Non se puido ler o ficheiro.')
    }
  }

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      await requestReset()
      setStep({ name: 'waiting' })
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? 'Pediches varias ligazóns seguidas. Agarda uns minutos.'
          : 'Non se puido enviar a ligazón. Téntao de novo.',
      )
    }
    setBusy(false)
  }

  let body: ReactNode
  let back: { label: string; onClick: () => void } | null = { label: 'Volver', onClick: () => go({ name: 'calm' }) }

  if (step.name === 'calm') {
    back = { label: 'Seguir buscando', onClick: onBack }
    body = (
      <>
        <h2>Tómate o tempo que precises</h2>
        <p>Sen o contrasinal nin o código, ninguén pode abrir os teus datos. Pero non hai présa: aínda non se borra nada.</p>
        <ul className="vault-list">
          <li>
            <strong>Busca o código con calma.</strong> Mira nas descargas, nos papeis e onde gardas os contrasinais.
          </li>
          <li>
            <strong>Mira se tes Kinotest aberto noutro dispositivo ou pestana.</strong> Se ves alí os teus pacientes, non
            recargues a páxina: abre o menú da lista, escolle «Exportar e importar» e exporta os datos agora mesmo. Os
            datos péchanse aos poucos minutos sen uso.
          </li>
        </ul>
        <p>Se non atopas nada, podes empezar desde cero cun contrasinal e un código novos.</p>
        <IonButton expand="block" onClick={() => go({ name: 'copy' })}>
          Empezar desde cero
        </IonButton>
      </>
    )
  } else if (step.name === 'copy')
    body = (
      <>
        <h2>Tes unha copia dos teus datos?</h2>
        <p>
          É o ficheiro que se descarga ao exportar. Compróbaa agora: así saberás se poderás recuperar os teus pacientes.
          Só se abre neste dispositivo.
        </p>
        <FileButton onFile={(f) => void chooseFile(f)} />
        <IonButton expand="block" fill="clear" onClick={() => go({ name: 'confirm', hasCopy: false })}>
          Non teño copia
        </IonButton>
      </>
    )
  else if (step.name === 'password') {
    back = { label: 'Volver', onClick: () => go({ name: 'copy' }) }
    body = <FilePassword text={step.text} onOpen={read} />
  } else if (step.name === 'copyOk') {
    back = { label: 'Escoller outro ficheiro', onClick: () => go({ name: 'copy' }) }
    const sessions = step.patients.reduce((n, p) => n + p.sessions.length, 0)
    body = (
      <>
        <h2>A copia funciona</h2>
        <p>
          Ten {patientsText(step.patients.length)} e {sessionsText(sessions)}. Gárdaa ben, co seu contrasinal: poderás
          importala despois de empezar desde cero.
        </p>
        <IonButton expand="block" onClick={() => go({ name: 'confirm', hasCopy: true })}>
          Seguinte
        </IonButton>
      </>
    )
  } else if (step.name === 'confirm')
    body = (
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (typed.trim().toLowerCase() === WORD && !busy) void send()
        }}
      >
        <h2>Empezar desde cero</h2>
        <p>
          {step.hasCopy
            ? 'A lista de pacientes quedará baleira ata que importes a copia.'
            : 'A lista de pacientes quedará baleira. Sen unha copia, non poderás volver ver os pacientes nin as sesións que tes agora.'}
        </p>
        <p>
          Gardaremos os datos de agora, cifrados, durante 30 días. Se nese tempo aparece o contrasinal ou o código, poderás
          recuperalos. Despois bórranse para sempre.
        </p>
        <p>As túas terapias non cambian.</p>
        <p>
          Para continuar, escribe a palabra <strong>{WORD}</strong>. Enviarémosche unha ligazón ao correo para confirmalo.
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
        <IonButton type="submit" expand="block" color="danger" disabled={busy || typed.trim().toLowerCase() !== WORD}>
          {busy ? <IonSpinner name="crescent" /> : 'Enviar a ligazón'}
        </IonButton>
      </form>
    )
  else {
    back = { label: 'Cancelar', onClick: onBack }
    body = (
      <>
        <h2>Mira o teu correo</h2>
        <p>
          Enviamos unha ligazón a <strong>{email}</strong>. Ábrea e confirma. Caduca en 15 minutos.
        </p>
        <p>Cando a confirmes, esta pantalla seguirá soa. Mentres non a abras, non cambia nada.</p>
        <div className="state">
          <IonSpinner />
        </div>
        <IonButton expand="block" fill="outline" disabled={busy} onClick={() => void send()}>
          Enviar outra ligazón
        </IonButton>
      </>
    )
  }

  return (
    <div className="vault-panel">
      {body}
      {error && <Failure>{error}</Failure>}
      <IonButton expand="block" fill="clear" disabled={busy} onClick={back.onClick}>
        {back.label}
      </IonButton>
    </div>
  )
}
