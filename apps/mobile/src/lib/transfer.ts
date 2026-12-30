import { encryptExport } from '@kinotest/crypto'
import type { PlainExportInput } from '@kinotest/shared'
import { downloadText } from './download.ts'
import { apiJson } from './http.ts'
import { addPatient, patientIds, readPatients } from './patients.ts'
import { addSession, readSessions, sessionIds } from './sessions.ts'
import { importPatients, toExportText, type ImportResult, type TransferPatient } from './transferFile.ts'
import { getMasterKey, keepUnlocked, requireMasterKey } from './vaultKey.ts'

/** Version of the reminder shown before exporting without a password (pages/Transfer.tsx): raise it if it changes. */
export const PLAIN_TEXT_VERSION = 1

/** What the therapist types to confirm it, a different one each time. */
const CONFIRM_WORDS = ['exportar', 'gardar', 'continuar', 'entendo', 'acepto']
export const confirmWord = (): string => CONFIRM_WORDS[Math.floor(Math.random() * CONFIRM_WORDS.length)]!

const recordPlainExport = (body: PlainExportInput): Promise<void> =>
  apiJson<void>('/api/me/vault/plain-exports', { method: 'POST', body })

/** The data was locked (or the account changed) halfway: nothing else may be read or written with that key. */
const stillUnlocked = (key: unknown) => {
  if (getMasterKey() !== key) throw new Error('Os datos están bloqueados')
  keepUnlocked()
}

/** Everything in the account, or one patient. `unreadable`: damaged records, which the file cannot carry. */
async function readAccount(patientId?: string): Promise<{ patients: TransferPatient[]; unreadable: number }> {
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

const today = () => new Date().toLocaleDateString('sv') // YYYY-MM-DD, local

/** The whole account, encrypted with a password of its own. Returns how many damaged records were left out. */
export async function exportProtected(password: string): Promise<number> {
  const { patients, unreadable } = await readAccount()
  const text = await encryptExport(toExportText(patients), password)
  downloadText(`kinotest-${today()}-protexido.json`, text, 'application/json')
  return unreadable
}

/** Without a password: recorded in the API first. */
export async function exportPlain(patientId?: string): Promise<number> {
  const { patients, unreadable } = await readAccount(patientId)
  await recordPlainExport({ textVersion: PLAIN_TEXT_VERSION, ...(patientId && { patientId }) })
  downloadText(`kinotest-${today()}-sen-cifrar.json`, toExportText(patients), 'application/json')
  return unreadable
}

export const hasPatients = async (): Promise<boolean> => (await patientIds()).length > 0

export function importIntoAccount(
  patients: TransferPatient[],
  userId: string,
  onProgress: (done: number) => void,
): Promise<ImportResult> {
  const key = requireMasterKey()
  return importPatients(
    patients,
    userId,
    {
      patientIds,
      sessionIds,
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
