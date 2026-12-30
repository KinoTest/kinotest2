import type { KeyWrapKind } from '@kinotest/shared'
import { Prisma } from '../../generated/prisma/client'
import { prisma } from '../db.ts'

export type WrapData = {
  kind: KeyWrapKind
  ref: string
  wrapped: string
  salt?: string | undefined
  params?: { memoryKiB: number; iterations: number; parallelism: number } | undefined
}

const wrapSelect = { kind: true, ref: true, wrapped: true, salt: true, params: true, createdAt: true } as const
const recordSelect = { id: true, data: true, version: true, createdAt: true, updatedAt: true } as const
const sessionSelect = { ...recordSelect, date: true } as const

const toDay = (date: Date) => date.toISOString().slice(0, 10)
const fromDay = (day: string) => new Date(`${day}T00:00:00Z`)
const sessionDto = <T extends { date: Date }>(row: T) => ({ ...row, date: toDay(row.date) })

const wrapRow = (userId: string, w: WrapData) => ({
  userId,
  kind: w.kind,
  ref: w.ref,
  wrapped: w.wrapped,
  salt: w.salt ?? null,
  params: w.params ?? Prisma.DbNull,
})

/** A unique-constraint violation (an id or a vault that already exists). */
export const isConflict = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'

/** Result of a change guarded by `version`: missing (404), changed meanwhile (409, with the current version) or done. */
export type Versioned<T> = { status: 'missing' } | { status: 'conflict'; version: number } | { status: 'ok'; value: T }

// Every query filters by the therapist: a record of another therapist behaves as if it did not exist.
export const vaultRepository = {
  getVault: (userId: string) =>
    prisma.vault.findUnique({ where: { userId }, include: { wraps: { select: wrapSelect, orderBy: { createdAt: 'asc' } } } }),

  /** Throws a conflict (isConflict) if the vault already exists. */
  createVault: (userId: string, quizVersion: number, wraps: WrapData[]) => {
    const now = new Date()
    return prisma.vault.create({
      data: {
        userId,
        quizVersion,
        quizAnsweredAt: now,
        recoveryCheckedAt: now,
        wraps: { create: wraps.map((w) => ({ ...wrapRow(userId, w), userId: undefined })) },
      },
    })
  },

  /** Adds a wrapped copy or replaces the one of the same kind and ref. A new recovery key counts as checked. */
  putWrap: (userId: string, w: WrapData) =>
    prisma.$transaction(async (tx) => {
      const row = wrapRow(userId, w)
      await tx.keyWrap.upsert({
        where: { userId_kind_ref: { userId, kind: w.kind, ref: w.ref } },
        create: row,
        update: { wrapped: row.wrapped, salt: row.salt, params: row.params },
      })
      if (w.kind === 'recovery') await tx.vault.update({ where: { userId }, data: { recoveryCheckedAt: new Date() } })
    }),

  listWraps: (userId: string) => prisma.keyWrap.findMany({ where: { userId }, select: { kind: true, ref: true } }),

  async deleteWrap(userId: string, kind: KeyWrapKind, ref: string) {
    const { count } = await prisma.keyWrap.deleteMany({ where: { userId, kind, ref } })
    return count > 0
  },

  async recoveryChecked(userId: string) {
    const { count } = await prisma.vault.updateMany({ where: { userId }, data: { recoveryCheckedAt: new Date() } })
    return count > 0
  },

  recordPlainExport: (userId: string, textVersion: number, patientId?: string) =>
    prisma.plainExport.create({ data: { userId, textVersion, patientId: patientId ?? null } }),

  // --- Patients ---
  listPatients: (therapistId: string) =>
    prisma.vaultPatient.findMany({ where: { therapistId }, select: recordSelect, orderBy: { createdAt: 'asc' } }),

  getPatient: (therapistId: string, id: string) =>
    prisma.vaultPatient.findFirst({ where: { id, therapistId }, select: recordSelect }),

  /** Throws a conflict (isConflict) if the id is taken. */
  createPatient: (therapistId: string, id: string, data: string) =>
    prisma.vaultPatient.create({ data: { id, therapistId, data }, select: recordSelect }),

  async updatePatient(therapistId: string, id: string, data: string, version: number): Promise<Versioned<unknown>> {
    const { count } = await prisma.vaultPatient.updateMany({
      where: { id, therapistId, version },
      data: { data, version: { increment: 1 } },
    })
    if (count) return { status: 'ok', value: await prisma.vaultPatient.findFirst({ where: { id }, select: recordSelect }) }
    const current = await prisma.vaultPatient.findFirst({ where: { id, therapistId }, select: { version: true } })
    return current ? { status: 'conflict', version: current.version } : { status: 'missing' }
  },

  async deletePatient(therapistId: string, id: string) {
    const { count } = await prisma.vaultPatient.deleteMany({ where: { id, therapistId } })
    return count > 0
  },

  // --- Sessions (newest first, by date and then creation) ---
  async listSessions(therapistId: string, patientId: string) {
    const rows = await prisma.vaultSession.findMany({
      where: { patientId, patient: { therapistId } },
      select: sessionSelect,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    })
    return rows.map(sessionDto)
  },

  async getSession(therapistId: string, patientId: string, id: string) {
    const row = await prisma.vaultSession.findFirst({ where: { id, patientId, patient: { therapistId } }, select: sessionSelect })
    return row && sessionDto(row)
  },

  /** null if the patient is not this therapist's; throws a conflict (isConflict) if the id is taken. */
  async createSession(therapistId: string, patientId: string, s: { id: string; date: string; data: string }) {
    const patient = await prisma.vaultPatient.findFirst({ where: { id: patientId, therapistId }, select: { id: true } })
    if (!patient) return null
    const row = await prisma.vaultSession.create({
      data: { id: s.id, patientId, date: fromDay(s.date), data: s.data },
      select: sessionSelect,
    })
    return sessionDto(row)
  },

  async updateSession(
    therapistId: string,
    patientId: string,
    id: string,
    s: { date?: string | undefined; data: string; version: number },
  ): Promise<Versioned<unknown>> {
    const where = { id, patientId, patient: { therapistId } }
    const { count } = await prisma.vaultSession.updateMany({
      where: { ...where, version: s.version },
      data: { data: s.data, version: { increment: 1 }, ...(s.date ? { date: fromDay(s.date) } : {}) },
    })
    if (count) return { status: 'ok', value: await this.getSession(therapistId, patientId, id) }
    const current = await prisma.vaultSession.findFirst({ where, select: { version: true } })
    return current ? { status: 'conflict', version: current.version } : { status: 'missing' }
  },

  async deleteSession(therapistId: string, patientId: string, id: string) {
    const { count } = await prisma.vaultSession.deleteMany({ where: { id, patientId, patient: { therapistId } } })
    return count > 0
  },
}
