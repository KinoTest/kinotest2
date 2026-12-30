import { IonButton } from '@ionic/react'
import { exportProtected } from '../lib/transfer.ts'
import { count } from '../lib/transferText.ts'
import { Failure } from './ExportFile.tsx'
import NewPassphraseForm, { passphraseHint } from './NewPassphraseForm.tsx'

/** Damaged records, which the file cannot carry. */
export const Unreadable = ({ n }: { n: number }) =>
  n > 0 && (
    <Failure>
      {count(n, 'ficha ou sesión non se puido abrir e non vai', 'fichas ou sesións non se puideron abrir e non van')} no
      ficheiro.
    </Failure>
  )

/** The whole account to a file, encrypted with a password of its own. */
export function ProtectedExport({ onDone }: { onDone: (unreadable: number) => void }) {
  return (
    <NewPassphraseForm
      separate
      title="Contrasinal do ficheiro"
      submitLabel="Exportar"
      error="Non se puido exportar. Téntao de novo."
      onSubmit={async (password) => onDone(await exportProtected(password))}
    >
      <p>O ficheiro levará todos os teus pacientes coas súas sesións.</p>
      <p>
        Crea un contrasinal para el. Farache falta para abrilo: <strong>se o esqueces, ninguén poderá abrir o ficheiro.</strong>
      </p>
      {passphraseHint}
    </NewPassphraseForm>
  )
}

export function Exported({ plain, unreadable, onDone }: { plain: boolean; unreadable: number; onDone: () => void }) {
  return (
    <>
      <h2>Ficheiro exportado</h2>
      <p>Búscao nas descargas deste dispositivo e gárdao nun lugar seguro.</p>
      {plain ? (
        <p>Calquera que teña o ficheiro pode lelo. Bórrao cando non o precises.</p>
      ) : (
        <p>Garda tamén o seu contrasinal, mellor nun sitio distinto.</p>
      )}
      <p>As imaxes dos remedios non van no ficheiro.</p>
      <Unreadable n={unreadable} />
      <IonButton expand="block" onClick={onDone}>
        Feito
      </IonButton>
    </>
  )
}
