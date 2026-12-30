import { vaultIdSchema } from '@kinotest/shared'
import { describe, expect, it } from 'vitest'
import {
  importedId,
  importPatients,
  parseExportText,
  toExportText,
  type ImportStore,
  type TransferPatient,
} from './transferFile.ts'
import { isTooSimple } from './vaultCrypto.ts'

const remedy = {
  contentItemId: 't1',
  therapyTitle: 'Terapia',
  path: [0, 2],
  trail: ['Categoría'],
  remedy: { type: 'remedy' as const, name: 'Remedio', description: '**d**', images: ['a/b.webp'] },
}
const patients: TransferPatient[] = [
  {
    id: 'p1',
    name: 'Ana',
    notes: 'ñ\n* unha',
    sessions: [
      { id: 's2', date: '2026-12-29', notes: 'tarde', remedies: [remedy] },
      { id: 's1', date: '2026-12-29', notes: 'mañá', remedies: [] },
    ],
  },
  { id: 'p2', name: 'Bea', notes: '', sessions: [] },
]

function memoryStore(failAfter = Infinity) {
  const data = new Map<string, { name: string; sessions: Map<string, string> }>()
  let writes = 0
  const write = () => {
    if (++writes > failAfter) throw new Error('offline')
  }
  const store: ImportStore = {
    patientIds: async () => [...data.keys()],
    sessionIds: async (id) => [...data.get(id)!.sessions.keys()],
    addPatient: async (id, p) => {
      write()
      data.set(id, { name: p.name, sessions: new Map() })
    },
    addSession: async (pid, id, s) => {
      write()
      data.get(pid)!.sessions.set(id, s.notes)
    },
  }
  return { store, data, recover: () => (failAfter = Infinity) }
}

describe('export file', () => {
  it('comes back as it was, and does not change shape (files must open years later)', () => {
    const text = toExportText(patients, new Date('2026-12-30T10:00:00Z'))
    expect(parseExportText(text)).toEqual(patients)
    expect(JSON.parse(text)).toMatchObject({
      format: 'kinotest-export',
      formatVersion: 1,
      exportado: '2026-12-30T10:00:00.000Z',
      pacientes: [
        {
          id: 'p1',
          nome: 'Ana',
          sesions: [
            {
              data: '2026-12-29',
              remedios: [{ nome: 'Remedio', terapia: 'Terapia', orixe: { terapia: 't1', camino: [0, 2] } }],
            },
            {},
          ],
        },
        { nome: 'Bea' },
      ],
    })
  })

  it('rejects other files, damaged ones and those of a later version', () => {
    const file = JSON.parse(toExportText(patients))
    const code = (v: unknown) => {
      try {
        parseExportText(typeof v === 'string' ? v : JSON.stringify(v))
        return 'ok'
      } catch (e) {
        return (e as { code: string }).code
      }
    }
    expect(code('non é json')).toBe('invalid')
    expect(code({ a: 1 })).toBe('invalid')
    expect(code(null)).toBe('invalid')
    expect(code({ ...file, formatVersion: 2 })).toBe('newer')
    expect(code({ ...file, pacientes: [{ ...file.pacientes[0], nome: '' }] })).toBe('invalid')
    file.pacientes[0].sesions[0].data = '2026-02-31'
    expect(code(file)).toBe('invalid')
  })
})

describe('import', () => {
  it('ids are valid, stable and different per account and type', async () => {
    const id = await importedId('u1', 'patient', 'x')
    expect(vaultIdSchema.safeParse(id).success).toBe(true)
    expect(await importedId('u1', 'patient', 'x')).toBe(id)
    expect(await importedId('u2', 'patient', 'x')).not.toBe(id)
    expect(await importedId('u1', 'session', 'x')).not.toBe(id)
  })

  it('adds everything once, oldest session first; importing again adds nothing', async () => {
    const { store, data } = memoryStore()
    expect(await importPatients(patients, 'u', store)).toMatchObject({ patients: 2, sessions: 2 })
    expect([...[...data.values()][0]!.sessions.values()]).toEqual(['mañá', 'tarde'])
    expect(await importPatients(patients, 'u', store)).toEqual({
      patients: 0,
      sessions: 0,
      skippedPatients: 2,
      skippedSessions: 2,
    })
  })

  it('in the account of origin, only adds what is missing', async () => {
    const { store, data } = memoryStore()
    data.set('p1', { name: 'Ana (cambiada)', sessions: new Map([['s1', 'mañá']]) })
    expect(await importPatients(patients, 'u', store)).toEqual({
      patients: 1,
      sessions: 1,
      skippedPatients: 1,
      skippedSessions: 1,
    })
    expect(data.get('p1')!.name).toBe('Ana (cambiada)')
  })

  it('an import cut halfway goes on without repeating', async () => {
    const { store, data, recover } = memoryStore(2)
    await expect(importPatients(patients, 'u', store)).rejects.toThrow('offline')
    recover()
    await importPatients(patients, 'u', store)
    expect([...data.values()].map((p) => p.sessions.size)).toEqual([2, 0])
  })
})

it('isTooSimple: trivial passwords, not phrases', () => {
  for (const p of ['aaaaaaaaaaaa', '121212121212', '123456789012', 'abcdefghijkl']) expect(isTooSimple(p)).toBe(true)
  for (const p of ['casa verde mar', 'contrasinal de proba', 'un can e un gato']) expect(isTooSimple(p)).toBe(false)
})
