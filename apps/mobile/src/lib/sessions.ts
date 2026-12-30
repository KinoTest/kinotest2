import { notesPreview, type EncryptedSession, type SessionRemedy } from '@kinotest/shared'
import { openRows, openSession, saveWithMerge, sealSession } from './records.ts'
import { vaultJson } from './vaultHttp.ts'
import { requireMasterKey, type OpenVault } from './vaultKey.ts'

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

const base = (patientId: string) => `/patients/${encodeURIComponent(patientId)}/sessions`
const one = (patientId: string, id: string) => `${base(patientId)}/${encodeURIComponent(id)}`

async function open(key: OpenVault, { data, ...row }: EncryptedSession): Promise<SessionDetail> {
  const { notes, remedies } = await openSession(key, row.id, data)
  return { ...row, notes, remedies }
}

export async function listSessions(patientId: string): Promise<SessionSummary[]> {
  const key = requireMasterKey()
  const rows = await vaultJson<EncryptedSession[]>(key, base(patientId))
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

/** Every session of a patient, newest first, to export them. */
export const readSessions = async (key: OpenVault, patientId: string) =>
  openRows(await vaultJson<EncryptedSession[]>(key, base(patientId)), (row) => open(key, row))

/** The ids already stored (no need to decrypt anything). */
export const sessionIds = async (key: OpenVault, patientId: string): Promise<string[]> =>
  (await vaultJson<EncryptedSession[]>(key, base(patientId))).map((s) => s.id)

const load = async (key: OpenVault, patientId: string, id: string) =>
  open(key, await vaultJson<EncryptedSession>(key, one(patientId, id)))

export const getSession = async (patientId: string, id: string): Promise<SessionDetail> =>
  load(requireMasterKey(), patientId, id)

type NewSession = { date: string; notes: string; remedies: SessionRemedy[] }

export async function addSession(key: OpenVault, patientId: string, id: string, s: NewSession): Promise<SessionDetail> {
  const body = { id, date: s.date, data: await sealSession(key, id, s) }
  return open(key, await vaultJson<EncryptedSession>(key, base(patientId), { method: 'POST', body }))
}

/** The id is made here: the encrypted block is bound to it. */
export const createSession = async (patientId: string, s: NewSession): Promise<SessionDetail> =>
  addSession(requireMasterKey(), patientId, crypto.randomUUID(), s)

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
      return open(key, await vaultJson<EncryptedSession>(key, one(patientId, s.id), { method: 'PUT', body }))
    },
    () => load(key, patientId, session.id),
  )
}

export const deleteSession = async (patientId: string, id: string): Promise<void> =>
  vaultJson<void>(requireMasterKey(), one(patientId, id), { method: 'DELETE' })
