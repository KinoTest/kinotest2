import type { MasterKey } from '@kinotest/crypto'
import { notesPreview, type EncryptedSession, type SessionRemedy } from '@kinotest/shared'
import { apiJson } from './http.ts'
import { openSession, saveWithMerge, sealSession } from './records.ts'
import { requireMasterKey } from './vaultKey.ts'

/** One row of the patient's sessions (newest first). `date` is "YYYY-MM-DD". */
export type SessionSummary = { id: string; date: string; notesPreview: string }

/** A decrypted session. */
export type SessionDetail = {
  id: string
  date: string
  notes: string
  remedies: SessionRemedy[]
  version: number
  createdAt: string
  updatedAt: string
}

const base = (patientId: string) => `/api/me/vault/patients/${encodeURIComponent(patientId)}/sessions`
const one = (patientId: string, id: string) => `${base(patientId)}/${encodeURIComponent(id)}`

async function open(key: MasterKey, { data, ...row }: EncryptedSession): Promise<SessionDetail> {
  const { notes, remedies } = await openSession(key, row.id, data)
  return { ...row, notes, remedies }
}

export async function listSessions(patientId: string): Promise<SessionSummary[]> {
  const key = requireMasterKey()
  const rows = await apiJson<EncryptedSession[]>(base(patientId))
  return Promise.all(
    rows.map((row) =>
      open(key, row).then(
        ({ id, date, notes }) => ({ id, date, notesPreview: notesPreview(notes) }),
        // One damaged record must not hide the others.
        () => ({ id: row.id, date: row.date, notesPreview: '(Non se pode abrir)' }),
      ),
    ),
  )
}

const load = async (key: MasterKey, patientId: string, id: string) =>
  open(key, await apiJson<EncryptedSession>(one(patientId, id)))

export const getSession = async (patientId: string, id: string): Promise<SessionDetail> =>
  load(requireMasterKey(), patientId, id)

export async function createSession(
  patientId: string,
  s: { date: string; notes: string; remedies: SessionRemedy[] },
): Promise<SessionDetail> {
  const key = requireMasterKey()
  const id = crypto.randomUUID() // the encrypted block is bound to its id
  const body = { id, date: s.date, data: await sealSession(key, id, s) }
  return open(key, await apiJson<EncryptedSession>(base(patientId), { method: 'POST', body }))
}

/** `session` is the one the change was made over. Throws ConflictError if the same field changed elsewhere. */
export async function updateSession(
  patientId: string,
  session: SessionDetail,
  patch: { notes?: string; remedies?: SessionRemedy[] },
): Promise<SessionDetail> {
  const key = requireMasterKey()
  return saveWithMerge(
    session,
    patch,
    async (s) => {
      const body = { date: s.date, data: await sealSession(key, s.id, s), version: s.version }
      return open(key, await apiJson<EncryptedSession>(one(patientId, s.id), { method: 'PUT', body }))
    },
    () => load(key, patientId, session.id),
  )
}

export const deleteSession = (patientId: string, id: string): Promise<void> =>
  apiJson<void>(one(patientId, id), { method: 'DELETE' })
