import type { MasterKey } from '@kinotest/crypto'
import { MAX_PATIENT_NOTES, type EncryptedPatient } from '@kinotest/shared'
import { apiJson } from './http.ts'
import { sortPatients } from './patientList.ts'
import { openPatient, saveWithMerge, sealPatient } from './records.ts'
import { requireMasterKey } from './vaultKey.ts'

export { MAX_PATIENT_NOTES }

/** One row of the list of patients. */
export type PatientSummary = { id: string; name: string }

/** A decrypted patient. `notes` is Markdown, '' when there are none. */
export type PatientDetail = PatientSummary & { notes: string; version: number; createdAt: string; updatedAt: string }

const base = '/api/me/vault/patients'
const one = (id: string) => `${base}/${encodeURIComponent(id)}`

async function open(key: MasterKey, { data, ...row }: EncryptedPatient): Promise<PatientDetail> {
  const { name, notes } = await openPatient(key, row.id, data)
  return { ...row, name, notes }
}

export async function listPatients(): Promise<PatientSummary[]> {
  const key = requireMasterKey()
  const rows = await apiJson<EncryptedPatient[]>(base)
  return sortPatients(
    await Promise.all(
      rows.map((row) =>
        open(key, row).then(
          ({ id, name }) => ({ id, name }),
          // One damaged record must not hide the others.
          () => ({ id: row.id, name: '(Non se pode abrir)' }),
        ),
      ),
    ),
  )
}

const load = async (key: MasterKey, id: string) => open(key, await apiJson<EncryptedPatient>(one(id)))

export const getPatient = async (id: string): Promise<PatientDetail> => load(requireMasterKey(), id)

export async function createPatient(name: string): Promise<PatientDetail> {
  const key = requireMasterKey()
  const id = crypto.randomUUID() // the encrypted block is bound to its id
  const data = await sealPatient(key, id, { name, notes: '' })
  return open(key, await apiJson<EncryptedPatient>(base, { method: 'POST', body: { id, data } }))
}

/** `patient` is the one the change was made over. Throws ConflictError if the same field changed elsewhere. */
export async function updatePatient(
  patient: PatientDetail,
  patch: { name?: string; notes?: string },
): Promise<PatientDetail> {
  const key = requireMasterKey()
  return saveWithMerge(
    patient,
    patch,
    async (p) => {
      const body = { data: await sealPatient(key, p.id, p), version: p.version }
      return open(key, await apiJson<EncryptedPatient>(one(p.id), { method: 'PUT', body }))
    },
    () => load(key, patient.id),
  )
}

export const deletePatient = (id: string): Promise<void> => apiJson<void>(one(id), { method: 'DELETE' })
