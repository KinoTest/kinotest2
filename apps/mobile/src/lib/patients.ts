import { MAX_PATIENT_NOTES, type EncryptedPatient } from '@kinotest/shared'
import { sortPatients } from './patientList.ts'
import { openPatient, openRows, saveWithMerge, sealPatient } from './records.ts'
import { vaultJson } from './vaultHttp.ts'
import { requireMasterKey, type OpenVault } from './vaultKey.ts'

export { MAX_PATIENT_NOTES }

/** One row of the list of patients. */
export type PatientSummary = { id: string; name: string }

/** A decrypted patient. `notes` is Markdown, '' when there are none. */
export type PatientDetail = PatientSummary & { notes: string; version: number; createdAt: string; updatedAt: string }

const base = '/patients'
const one = (id: string) => `${base}/${encodeURIComponent(id)}`

async function open(key: OpenVault, { data, ...row }: EncryptedPatient): Promise<PatientDetail> {
  const { name, notes } = await openPatient(key, row.id, data)
  return { ...row, name, notes }
}

export async function listPatients(): Promise<PatientSummary[]> {
  const key = requireMasterKey()
  const rows = await vaultJson<EncryptedPatient[]>(key, base)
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

/** Every patient with their notes, to export them. */
export const readPatients = async (key: OpenVault) =>
  openRows(await vaultJson<EncryptedPatient[]>(key, base), (row) => open(key, row))

/** The ids already stored (no need to decrypt anything). */
export const patientIds = async (key: OpenVault): Promise<string[]> =>
  (await vaultJson<EncryptedPatient[]>(key, base)).map((p) => p.id)

const load = async (key: OpenVault, id: string) => open(key, await vaultJson<EncryptedPatient>(key, one(id)))

export const getPatient = async (id: string): Promise<PatientDetail> => load(requireMasterKey(), id)

export async function addPatient(key: OpenVault, id: string, p: { name: string; notes: string }): Promise<PatientDetail> {
  const data = await sealPatient(key, id, p)
  return open(key, await vaultJson<EncryptedPatient>(key, base, { method: 'POST', body: { id, data } }))
}

/** The id is made here: the encrypted block is bound to it. */
export const createPatient = async (name: string): Promise<PatientDetail> =>
  addPatient(requireMasterKey(), crypto.randomUUID(), { name, notes: '' })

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
      return open(key, await vaultJson<EncryptedPatient>(key, one(p.id), { method: 'PUT', body }))
    },
    () => load(key, patient.id),
  )
}

export const deletePatient = async (id: string): Promise<void> =>
  vaultJson<void>(requireMasterKey(), one(id), { method: 'DELETE' })
