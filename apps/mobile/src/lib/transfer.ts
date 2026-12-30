import { encryptExport, type MasterKey } from '@kinotest/crypto'
import type { ExportRecordInput, EncryptedPatient, EncryptedSession } from '@kinotest/shared'
import { downloadText } from './download.ts'
import { apiJson } from './http.ts'
import { addPatient, patientIds, readPatients } from './patients.ts'
import { openPatient, openRows, openSession } from './records.ts'
import { addSession, readSessions, sessionIds } from './sessions.ts'
import { importPatients, toExportText, type ImportResult, type TransferPatient } from './transferFile.ts'
import { vaultJson } from './vaultHttp.ts'
import { getMasterKey, keepUnlocked, requireMasterKey } from './vaultKey.ts'

/** Version of the reminder shown before exporting without a password (pages/Transfer.tsx): raise it if it changes. */
export const PLAIN_TEXT_VERSION = 1

/** What the therapist types to confirm it, a different one each time. */
const CONFIRM_WORDS = ['exportar', 'gardar', 'continuar', 'entendo', 'acepto']
export const confirmWord = (): string => CONFIRM_WORDS[Math.floor(Math.random() * CONFIRM_WORDS.length)]!

const recordExport = (vault: { generation: string }, body: ExportRecordInput): Promise<void> =>
  vaultJson<void>(vault, '/exports', { method: 'POST', body })

/** The data was locked (or the account changed) halfway: nothing else may be read or written with that key. */
const stillUnlocked = (key: unknown) => {
  if (getMasterKey() !== key) throw new Error('Os datos están bloqueados')
  keepUnlocked()
}

export type ReadResult = { patients: TransferPatient[]; unreadable: number }

/** Everything in the account, or one patient. `unreadable`: damaged records, which the file cannot carry. */
async function readAccount(patientId?: string): Promise<ReadResult> {
  const key = requireMasterKey()
  const all = await readPatients(key)
  let unreadable = patientId ? 0 : all.unreadable
  const patients: TransferPatient[] = []
  for (const p of all.items) {
    if (patientId && p.id !== patientId) continue
    stillUnlocked(key)
    const sessions = await readSessions(key, p.id)
    unreadable += sessions.unreadable
    patients.push({
      id: p.id,
      name: p.name,
      notes: p.notes,
      sessions: sessions.items.map(({ id, date, notes, remedies }) => ({ id, date, notes, remedies })),
    })
  }
  stillUnlocked(key)
  if (patientId && patients.length === 0) throw new Error('Non se atopou o paciente')
  return { patients, unreadable }
}

/** What was set aside when starting over, opened with its old key (it is imported like a file). */
export async function readArchive(archiveId: string, oldKey: MasterKey): Promise<ReadResult> {
  const base = `/api/me/vault/archives/${encodeURIComponent(archiveId)}/patients`
  const all = await openRows(await apiJson<EncryptedPatient[]>(base), async (row) => ({
    id: row.id,
    ...(await openPatient(oldKey, row.id, row.data)),
  }))
  let unreadable = all.unreadable
  const patients: TransferPatient[] = []
  for (const { id, name, notes } of all.items) {
    keepUnlocked()
    const rows = await apiJson<EncryptedSession[]>(`${base}/${encodeURIComponent(id)}/sessions`)
    const sessions = await openRows(rows, async (row) => {
      const record = await openSession(oldKey, row.id, row.data)
      return { id: row.id, date: row.date, notes: record.notes, remedies: record.remedies }
    })
    unreadable += sessions.unreadable
    patients.push({ id, name, notes, sessions: sessions.items })
  }
  return { patients, unreadable }
}

const today = () => new Date().toLocaleDateString('sv') // YYYY-MM-DD, local

/** The whole account, encrypted with a password of its own. Returns how many damaged records were left out. */
export async function exportProtected(password: string): Promise<number> {
  const vault = requireMasterKey()
  const { patients, unreadable } = await readAccount()
  const text = await encryptExport(toExportText(patients), password)
  downloadText(`kinotest-${today()}-protexido.json`, text, 'application/json')
  // Not waited for, and it may fail: having the copy matters more than recording it.
  void recordExport(vault, { kind: 'protected' }).catch(() => {})
  return unreadable
}

/** Without a password: recorded in the API first, and if that fails there is no file. */
export async function exportPlain(patientId?: string): Promise<number> {
  const vault = requireMasterKey()
  const { patients, unreadable } = await readAccount(patientId)
  await recordExport(vault, { kind: 'plain', textVersion: PLAIN_TEXT_VERSION, ...(patientId && { patientId }) })
  downloadText(`kinotest-${today()}-sen-cifrar.json`, toExportText(patients), 'application/json')
  return unreadable
}

export const hasPatients = async (): Promise<boolean> => (await patientIds(requireMasterKey())).length > 0

export function importIntoAccount(
  patients: TransferPatient[],
  onProgress: (done: number) => void,
): Promise<ImportResult> {
  const key = requireMasterKey()
  return importPatients(
    patients,
    key.generation,
    {
      patientIds: () => patientIds(key),
      sessionIds: (patientId) => sessionIds(key, patientId),
      addPatient: async (id, p) => {
        stillUnlocked(key)
        await addPatient(key, id, p)
      },
      addSession: async (patientId, id, s) => {
        stillUnlocked(key)
        await addSession(key, patientId, id, s)
      },
    },
    onProgress,
  )
}
