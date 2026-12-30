import { CryptoError, decryptExport, isEncryptedExport } from '@kinotest/crypto'
import {
  IonButton,
  IonButtons,
  IonBackButton,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonProgressBar,
  IonSpinner,
  IonText,
  IonToolbar,
} from '@ionic/react'
import { arrowBack } from 'ionicons/icons'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import NewPassphraseForm, { passphraseHint } from '../components/NewPassphraseForm.tsx'
import PageTitle from '../components/PageTitle.tsx'
import VaultPage from '../components/VaultPage.tsx'
import { listPatients } from '../lib/patients.ts'
import { useSession } from '../lib/session.ts'
import { confirmWord, exportPlain, exportProtected, hasPatients, importIntoAccount } from '../lib/transfer.ts'
import { ExportFileError, parseExportText, type ImportResult, type TransferPatient } from '../lib/transferFile.ts'
import { useLeaveGuard } from '../lib/useLeaveGuard.ts'
import { useLoad } from '../lib/useLoad.ts'

type Step =
  | { name: 'menu' }
  | { name: 'protected' }
  | { name: 'plain' }
  | { name: 'exported'; unreadable: number; plain: boolean }
  | { name: 'password'; text: string }
  | { name: 'backup'; patients: TransferPatient[] }
  | { name: 'backedUp'; patients: TransferPatient[]; unreadable: number }
  | { name: 'confirm'; patients: TransferPatient[] }
  | { name: 'importing'; patients: TransferPatient[]; done: number }
  | { name: 'imported'; result: ImportResult }

const TITLES: Partial<Record<Step['name'], string>> = {
  protected: 'Exportar',
  plain: 'Exportar sen cifrar',
  exported: 'Exportar',
}

/** /patients/transfer: exporting the account to a file and importing one (docs/plan-cifrado.md). */
export default function Transfer() {
  return (
    <VaultPage>
      <TransferContent />
    </VaultPage>
  )
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const patientsText = (n: number) => count(n, 'paciente', 'pacientes')
const sessionsText = (n: number) => count(n, 'sesión', 'sesións')

const Failure = ({ children }: { children: ReactNode }) => (
  <IonText color="danger">
    <p role="alert">{children}</p>
  </IonText>
)

const Unreadable = ({ n }: { n: number }) =>
  n > 0 && (
    <Failure>
      {count(n, 'ficha ou sesión non se puido abrir e non vai', 'fichas ou sesións non se puideron abrir e non van')} no
      ficheiro.
    </Failure>
  )

const fileError = (err: unknown) =>
  err instanceof ExportFileError && err.code === 'newer'
    ? 'O ficheiro é dunha versión máis nova de Kinotest. Recarga a aplicación e téntao de novo.'
    : 'Ese ficheiro non é unha exportación de Kinotest ou está danado.'

function TransferContent() {
  const userId = useSession()?.user.id
  const [step, setStep] = useState<Step>({ name: 'menu' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useLeaveGuard(step.name === 'importing')

  const go = (next: Step) => {
    setError(null)
    setStep(next)
  }

  /** The file is readable: an account with data has to be exported first. */
  const opened = async (text: string) => {
    let patients: TransferPatient[]
    try {
      patients = parseExportText(text)
    } catch (err) {
      setStep({ name: 'menu' })
      setError(fileError(err))
      return
    }
    try {
      go({ name: (await hasPatients()) ? 'backup' : 'confirm', patients })
    } catch {
      setError('Non se puido comprobar que hai na túa conta. Téntao de novo.')
    }
  }

  const chooseFile = async (file: File) => {
    setBusy(true)
    setError(null)
    try {
      const text = await file.text()
      if (isEncryptedExport(text)) go({ name: 'password', text })
      else await opened(text)
    } catch {
      setError('Non se puido ler o ficheiro.')
    }
    setBusy(false)
  }

  const runImport = async (patients: TransferPatient[]) => {
    if (!userId) return
    go({ name: 'importing', patients, done: 0 })
    try {
      const result = await importIntoAccount(patients, userId, (done) => setStep({ name: 'importing', patients, done }))
      go({ name: 'imported', result })
    } catch {
      setStep({ name: 'confirm', patients })
      setError('A importación quedou a medias. Téntao de novo: seguirá onde quedou, sen repetir nada.')
    }
  }

  let body: ReactNode
  if (step.name === 'menu')
    body = <Menu busy={busy} onProtected={() => go({ name: 'protected' })} onPlain={() => go({ name: 'plain' })} onFile={(f) => void chooseFile(f)} />
  else if (step.name === 'protected')
    body = (
      <NewPassphraseForm
        key="protected"
        separate
        title="Contrasinal do ficheiro"
        submitLabel="Exportar"
        error="Non se puido exportar. Téntao de novo."
        onSubmit={async (password) => go({ name: 'exported', plain: false, unreadable: await exportProtected(password) })}
      >
        <p>O ficheiro levará todos os teus pacientes coas súas sesións.</p>
        <p>
          Crea un contrasinal para el. Farache falta para abrilo: <strong>se o esqueces, ninguén poderá abrir o ficheiro.</strong>
        </p>
        {passphraseHint}
      </NewPassphraseForm>
    )
  else if (step.name === 'plain')
    body = <PlainExport onDone={(unreadable) => go({ name: 'exported', plain: true, unreadable })} />
  else if (step.name === 'exported')
    body = (
      <>
        <h2>Ficheiro exportado</h2>
        <p>Búscao nas descargas deste dispositivo e gárdao nun lugar seguro.</p>
        {step.plain ? (
          <p>Calquera que teña o ficheiro pode lelo. Bórrao cando non o precises.</p>
        ) : (
          <p>Garda tamén o seu contrasinal, mellor nun sitio distinto.</p>
        )}
        <p>As imaxes dos remedios non van no ficheiro.</p>
        <Unreadable n={step.unreadable} />
        <IonButton expand="block" onClick={() => go({ name: 'menu' })}>
          Feito
        </IonButton>
      </>
    )
  else if (step.name === 'password') body = <FilePassword text={step.text} onOpen={opened} />
  else if (step.name === 'backup')
    body = (
      <NewPassphraseForm
        key="backup"
        separate
        title="Antes, garda o que xa tes"
        submitLabel="Exportar"
        error="Non se puido exportar. Téntao de novo."
        onSubmit={async (password) =>
          go({ name: 'backedUp', patients: step.patients, unreadable: await exportProtected(password) })
        }
      >
        <p>
          A túa conta xa ten pacientes. Antes de importar tes que exportalos a un ficheiro. Así poderás recuperalos se algo
          non sae como esperabas.
        </p>
        <p>Crea un contrasinal para ese ficheiro.</p>
        {passphraseHint}
      </NewPassphraseForm>
    )
  else if (step.name === 'backedUp')
    body = (
      <BackedUp unreadable={step.unreadable} onNext={() => go({ name: 'confirm', patients: step.patients })} />
    )
  else if (step.name === 'confirm') {
    const { patients } = step
    const sessions = patients.reduce((n, p) => n + p.sessions.length, 0)
    body = (
      <>
        <h2>Importar</h2>
        <p>
          O ficheiro ten {patientsText(patients.length)} e {sessionsText(sessions)}.
        </p>
        <p>Engadiranse aos que xa tes. O que xa está na túa conta non cambia nin se repite.</p>
        {error && <Failure>{error}</Failure>}
        <IonButton expand="block" disabled={patients.length === 0} onClick={() => void runImport(patients)}>
          Importar
        </IonButton>
      </>
    )
  } else if (step.name === 'importing')
    body = (
      <>
        <h2>Importando…</h2>
        <p>Non peches a aplicación.</p>
        <IonProgressBar value={step.done / step.patients.length} />
        <p className="vault-hint">
          {step.done} de {patientsText(step.patients.length)}
        </p>
      </>
    )
  else {
    const { patients, sessions, skippedPatients, skippedSessions } = step.result
    body = (
      <>
        <h2>Importación rematada</h2>
        <p>
          Engadidos: {patientsText(patients)} e {sessionsText(sessions)}.
        </p>
        {skippedPatients + skippedSessions > 0 && (
          <p>
            Xa estaban na túa conta: {patientsText(skippedPatients)} e {sessionsText(skippedSessions)}.
          </p>
        )}
        <IonButton expand="block" routerLink="/patients" routerDirection="back">
          Ver os meus pacientes
        </IonButton>
      </>
    )
  }

  return (
    <>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            {step.name === 'menu' || step.name === 'imported' ? (
              <IonBackButton defaultHref="/patients" text="" />
            ) : (
              <IonButton aria-label="Volver" disabled={step.name === 'importing'} onClick={() => go({ name: 'menu' })}>
                <IonIcon slot="icon-only" icon={arrowBack} />
              </IonButton>
            )}
          </IonButtons>
          <PageTitle kind="patient">{TITLES[step.name] ?? (step.name === 'menu' ? 'Exportar e importar' : 'Importar')}</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="vault-panel transfer">
          {body}
          {error && step.name !== 'confirm' && <Failure>{error}</Failure>}
        </div>
      </IonContent>
    </>
  )
}

type MenuProps = { busy: boolean; onProtected: () => void; onPlain: () => void; onFile: (file: File) => void }

function Menu({ busy, onProtected, onPlain, onFile }: MenuProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <h2>Exportar</h2>
      <p>Garda nun ficheiro os teus pacientes e as súas sesións. Protéxelo cun contrasinal.</p>
      <IonButton expand="block" onClick={onProtected}>
        Exportar con contrasinal
      </IonButton>
      <IonButton expand="block" fill="clear" onClick={onPlain}>
        Exportar sen cifrar
      </IonButton>
      <h2>Importar</h2>
      <p>Engade á túa conta os pacientes dun ficheiro exportado desde Kinotest, tamén se é doutra conta.</p>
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

/** The reminder (its version is PLAIN_TEXT_VERSION), a word to type, and then whose data to export. */
function PlainExport({ onDone }: { onDone: (unreadable: number) => void }) {
  const [word] = useState(confirmWord)
  const [typed, setTyped] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [patients, reload] = useLoad('patients', listPatients)
  const ok = typed.trim().toLowerCase() === word

  const run = async (patientId?: string) => {
    setBusy(true)
    setFailed(false)
    try {
      onDone(await exportPlain(patientId))
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  if (!confirmed)
    return (
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (ok) setConfirmed(true)
        }}
      >
        <h2>Pénsao antes de seguir</h2>
        <p>
          <strong>Calquera que teña o ficheiro poderá ler os datos dos teus pacientes.</strong> Son datos de saúde e ti es
          responsable de protexelos.
        </p>
        <p>
          Úsao só de xeito excepcional, por exemplo se unha persoa che pide os seus datos. Para gardar unha copia, exporta
          con contrasinal.
        </p>
        <p>
          Para continuar, escribe a palabra <strong>{word}</strong>.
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
        <IonButton type="submit" expand="block" color="danger" disabled={!ok}>
          Seguinte
        </IonButton>
      </form>
    )

  return (
    <>
      <h2>Que queres exportar?</h2>
      {failed && <Failure>Non se puido exportar. Téntao de novo.</Failure>}
      <IonButton expand="block" disabled={busy} onClick={() => void run()}>
        {busy ? <IonSpinner name="crescent" /> : 'Todos os pacientes'}
      </IonButton>
      <p>Ou só os datos dunha persoa:</p>
      {patients.status === 'loading' && <IonSpinner />}
      {patients.status === 'error' && <IonButton onClick={() => reload()}>Reintentar</IonButton>}
      {patients.status === 'ready' && (
        <IonList lines="full">
          {patients.value.map((p) => (
            <IonItem key={p.id} button disabled={busy} onClick={() => void run(p.id)}>
              <IonLabel className="ion-text-wrap">{p.name}</IonLabel>
            </IonItem>
          ))}
        </IonList>
      )}
    </>
  )
}

function FilePassword({ text, onOpen }: { text: string; onOpen: (plain: string) => Promise<void> }) {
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

function BackedUp({ unreadable, onNext }: { unreadable: number; onNext: () => void }) {
  const [saved, setSaved] = useState(false)
  return (
    <>
      <h2>Comproba que gardaches o ficheiro</h2>
      <p>Búscao nas descargas deste dispositivo e gárdao nun lugar seguro, co seu contrasinal noutro sitio.</p>
      <Unreadable n={unreadable} />
      <IonItem lines="none">
        <IonCheckbox checked={saved} onIonChange={(e) => setSaved(e.detail.checked)} labelPlacement="end" justify="start">
          Gardei o ficheiro e o contrasinal
        </IonCheckbox>
      </IonItem>
      <IonButton expand="block" disabled={!saved} onClick={onNext}>
        Seguinte
      </IonButton>
    </>
  )
}
