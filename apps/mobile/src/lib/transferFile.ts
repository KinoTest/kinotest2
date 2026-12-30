// The export file and importing it (docs/plan-cifrado.md, «Exportar e importar»). No API here: transfer.ts connects it.
import {
  accountExportSchema,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  patientRecordSchema,
  RECORD_VERSION,
  sessionDateSchema,
  sessionRecordSchema,
  type AccountExport,
  type SessionRemedy,
} from '@kinotest/shared'

export type TransferSession = { id: string; date: string; notes: string; remedies: SessionRemedy[] }
export type TransferPatient = { id: string; name: string; notes: string; sessions: TransferSession[] }

export function toExportText(patients: TransferPatient[], now = new Date()): string {
  const file: AccountExport = {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_VERSION,
    exportado: now.toISOString(),
    pacientes: patients.map((p) => ({
      id: p.id,
      nome: p.name,
      notas: p.notes,
      sesions: p.sessions.map((s) => ({
        id: s.id,
        data: s.date,
        notas: s.notes,
        remedios: s.remedies.map((r) => ({
          nome: r.remedy.name,
          terapia: r.therapyTitle,
          categorias: r.trail,
          descricion: r.remedy.description,
          imaxes: r.remedy.images,
          orixe: { terapia: r.contentItemId, camino: r.path },
        })),
      })),
    })),
  }
  return JSON.stringify(file, null, 2)
}

/** `newer`: made by a later version of the app. `invalid`: not an export, or damaged. */
export class ExportFileError extends Error {
  code: 'newer' | 'invalid'
  constructor(code: 'newer' | 'invalid') {
    super(code)
    this.code = code
  }
}

/** Reads and checks the whole file before anything is imported. Throws ExportFileError. */
export function parseExportText(text: string): TransferPatient[] {
  let raw: unknown
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new ExportFileError('invalid')
  }
  const head = raw as { format?: unknown; formatVersion?: unknown } | null
  if (head?.format === EXPORT_FORMAT && typeof head.formatVersion === 'number' && head.formatVersion > EXPORT_VERSION)
    throw new ExportFileError('newer')
  const file = accountExportSchema.safeParse(raw)
  if (!file.success) throw new ExportFileError('invalid')
  try {
    return file.data.pacientes.map((p) => {
      const { name, notes } = patientRecordSchema.parse({ v: RECORD_VERSION, name: p.nome, notes: p.notas })
      const sessions = p.sesions.map((s) => {
        const remedies = s.remedios.map((r) => ({
          contentItemId: r.orixe.terapia,
          therapyTitle: r.terapia,
          path: r.orixe.camino,
          trail: r.categorias,
          remedy: { type: 'remedy', name: r.nome, description: r.descricion, images: r.imaxes },
        }))
        const record = sessionRecordSchema.parse({ v: RECORD_VERSION, notes: s.notas, remedies })
        return { id: s.id, date: sessionDateSchema.parse(s.data), notes: record.notes, remedies: record.remedies }
      })
      return { id: p.id, name, notes, sessions }
    })
  } catch {
    throw new ExportFileError('invalid')
  }
}

/**
 * The id of an imported record: always the same for one setup of the encryption and an original id, so importing a file again (or
 * going on with an import that was cut) finds what is already there. It cannot be the original one, which may still
 * be in use in the account the file came from (ids are unique across accounts), nor depend on the account alone: after
 * starting over, the records set aside keep their ids for a while.
 */
export async function importedId(generation: string, type: 'patient' | 'session', originId: string): Promise<string> {
  const text = JSON.stringify(['kinotest/import/v1', generation, type, originId])
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 16)
  b[6] = (b[6]! & 0x0f) | 0x80 // UUID version 8 (custom)
  b[8] = (b[8]! & 0x3f) | 0x80
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/** Where the records go. */
export type ImportStore = {
  patientIds: () => Promise<string[]>
  sessionIds: (patientId: string) => Promise<string[]>
  addPatient: (id: string, p: TransferPatient) => Promise<unknown>
  addSession: (patientId: string, id: string, s: TransferSession) => Promise<unknown>
}

export type ImportResult = { patients: number; sessions: number; skippedPatients: number; skippedSessions: number }

/** Adds what is missing; what the account already has is never changed. */
export async function importPatients(
  patients: TransferPatient[],
  generation: string,
  store: ImportStore,
  onProgress: (done: number) => void = () => {},
): Promise<ImportResult> {
  const result: ImportResult = { patients: 0, sessions: 0, skippedPatients: 0, skippedSessions: 0 }
  const known = new Set(await store.patientIds())
  let done = 0
  for (const p of patients) {
    const newId = await importedId(generation, 'patient', p.id)
    const id = known.has(p.id) ? p.id : newId
    const exists = known.has(id)
    if (exists) result.skippedPatients += 1
    else {
      await store.addPatient(id, p)
      known.add(id)
      result.patients += 1
    }
    const knownSessions = new Set(exists ? await store.sessionIds(id) : [])
    // The file goes newest first: added in reverse, so sessions of the same day keep their order.
    for (const s of [...p.sessions].reverse()) {
      const sid = await importedId(generation, 'session', s.id)
      if (knownSessions.has(s.id) || knownSessions.has(sid)) result.skippedSessions += 1
      else {
        await store.addSession(id, sid, s)
        knownSessions.add(sid)
        result.sessions += 1
      }
    }
    onProgress(++done)
  }
  return result
}
