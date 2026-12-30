// Encrypted records: opening them and saving a change over one that may have changed on another device.
// No API here, so it can be tested without a session.
import { decryptRecord, encryptRecord, type MasterKey, type RecordType } from '@kinotest/crypto'
import {
  MAX_SEALED_LENGTH,
  patientRecordSchema,
  RECORD_VERSION,
  sessionRecordSchema,
  type PatientRecord,
  type SessionRecord,
} from '@kinotest/shared'

/** A record that cannot be saved as it is; the message is for the user. */
export class RecordError extends Error {}

/** The same field changed on another device: `current` is what is stored now. */
export class ConflictError<T> extends Error {
  current: T
  constructor(current: T) {
    super('Cambiou noutro dispositivo')
    this.current = current
  }
}

async function seal(key: MasterKey, type: RecordType, id: string, value: unknown): Promise<string> {
  const data = await encryptRecord(key, type, id, value)
  if (data.length > MAX_SEALED_LENGTH) throw new RecordError('Hai demasiados datos para gardalos xuntos.')
  return data
}

export const sealPatient = (key: MasterKey, id: string, r: Omit<PatientRecord, 'v'>): Promise<string> =>
  seal(key, 'patient', id, patientRecordSchema.parse({ v: RECORD_VERSION, name: r.name, notes: r.notes }))

export const openPatient = async (key: MasterKey, id: string, data: string): Promise<PatientRecord> =>
  patientRecordSchema.parse(await decryptRecord(key, 'patient', id, data))

export const sealSession = (key: MasterKey, id: string, r: Omit<SessionRecord, 'v'>): Promise<string> =>
  seal(key, 'session', id, sessionRecordSchema.parse({ v: RECORD_VERSION, notes: r.notes, remedies: r.remedies }))

export const openSession = async (key: MasterKey, id: string, data: string): Promise<SessionRecord> =>
  sessionRecordSchema.parse(await decryptRecord(key, 'session', id, data))

/** Opens every row it can; `unreadable` counts the damaged ones, which must not hide the others. */
export async function openRows<R, T>(rows: R[], open: (row: R) => Promise<T>): Promise<{ items: T[]; unreadable: number }> {
  const opened = await Promise.allSettled(rows.map(open))
  const items = opened.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  return { items, unreadable: rows.length - items.length }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** `patch` (made over `base`) on top of `current`; null if both changed the same field to different values. */
export function mergePatch<T extends object>(base: T, current: T, patch: Partial<T>): T | null {
  for (const field of Object.keys(patch) as (keyof T)[]) {
    if (!same(current[field], base[field]) && !same(current[field], patch[field])) return null
  }
  return { ...current, ...patch }
}

const isVersionConflict = (err: unknown) => err instanceof Error && 'status' in err && err.status === 409

/**
 * Saves `patch` over `base`. If the record changed meanwhile (the API answers 409), the patch is applied to the
 * stored version when they touch different fields; if not, throws ConflictError and the user decides.
 */
export async function saveWithMerge<T extends object>(
  base: T,
  patch: Partial<T>,
  put: (value: T) => Promise<T>,
  reload: () => Promise<T>,
): Promise<T> {
  try {
    return await put({ ...base, ...patch })
  } catch (err) {
    if (!isVersionConflict(err)) throw err
  }
  const current = await reload()
  const merged = mergePatch(base, current, patch)
  if (!merged) throw new ConflictError(current)
  return put(merged)
}
