import type { ExportRecordInput, KeyWrapKind } from '@kinotest/shared'
import { Prisma } from '../../generated/prisma/client'
import { hashToken } from '../auth/tokens.ts'
import { prisma } from '../db.ts'
import type { CopyDates } from './reminders.ts'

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

/** The therapist has just shown that they have the recovery key. */
const checkedNow = () => ({ recoveryCheckedAt: new Date(), recoverySkips: 0, recoverySkippedUntil: null })

/** A unique-constraint violation (an id or a vault that already exists). */
export const isConflict = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'

/** Holds the vault until the transaction ends, so it cannot be reset meanwhile. False if `generation` is not the current one. */
async function holdVault(tx: Prisma.TransactionClient, userId: string, generation: string): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM "Vault" WHERE "userId" = ${userId} AND "generation" = ${generation} FOR SHARE`
  return rows.length > 0
}

/** Result of a change guarded by `version`: missing (404), changed meanwhile (409, with the current version) or done. */
export type Versioned<T> = { status: 'missing' } | { status: 'conflict'; version: number } | { status: 'ok'; value: T }

// Every query filters by the therapist: a record of another therapist behaves as if it did not exist.
export const vaultRepository = {
  getVault: (userId: string) =>
    prisma.vault.findUnique({ where: { userId }, include: { wraps: { select: wrapSelect, orderBy: { createdAt: 'asc' } } } }),

  /** Throws a conflict (isConflict) if the vault already exists. */
  createVault: (userId: string, quizVersion: number, proof: string, wraps: WrapData[]) => {
    const now = new Date()
    return prisma.vault.create({
      data: {
        userId,
        proofHash: hashToken(proof),
        quizVersion,
        quizAnsweredAt: now,
        recoveryCheckedAt: now,
        wraps: { create: wraps.map((w) => ({ ...wrapRow(userId, w), userId: undefined })) },
      },
    })
  },

  /** Is it the proof of the master key? A vault set up before proofs existed takes the first one it is given. */
  async checkProof(userId: string, generation: string, proof: string): Promise<boolean> {
    const proofHash = hashToken(proof)
    const { count } = await prisma.vault.updateMany({
      where: { userId, generation, OR: [{ proofHash: null }, { proofHash }] },
      data: { proofHash },
    })
    return count > 0
  },

  isCurrent: async (userId: string, generation: string) =>
    (await prisma.vault.count({ where: { userId, generation } })) > 0,

  /** Puts the check off. Nothing if it already is: two tabs asking at once count as one. */
  skipRecoveryCheck: (userId: string, now: Date, until: Date) =>
    prisma.vault.updateMany({
      where: { userId, OR: [{ recoverySkippedUntil: null }, { recoverySkippedUntil: { lte: now } }] },
      data: { recoverySkips: { increment: 1 }, recoverySkippedUntil: until },
    }),

  /**
   * Adds a wrapped copy or replaces the one of the same kind and ref. A new recovery key counts as checked.
   * False if the vault is no longer the one of `generation`.
   */
  putWrap: (userId: string, generation: string, w: WrapData) =>
    prisma.$transaction(async (tx) => {
      if (!(await holdVault(tx, userId, generation))) return false
      const row = wrapRow(userId, w)
      await tx.keyWrap.upsert({
        where: { userId_kind_ref: { userId, kind: w.kind, ref: w.ref } },
        create: row,
        update: { wrapped: row.wrapped, salt: row.salt, params: row.params },
      })
      if (w.kind === 'recovery') await tx.vault.update({ where: { userId }, data: checkedNow() })
      return true
    }),

  listWraps: (userId: string) => prisma.keyWrap.findMany({ where: { userId }, select: { kind: true, ref: true } }),

  async deleteWrap(userId: string, kind: KeyWrapKind, ref: string) {
    const { count } = await prisma.keyWrap.deleteMany({ where: { userId, kind, ref } })
    return count > 0
  },

  async recoveryChecked(userId: string) {
    const { count } = await prisma.vault.updateMany({ where: { userId }, data: checkedNow() })
    return count > 0
  },

  /** One of the whole account is a copy: whoever was putting it off starts again from zero. */
  async recordExport(userId: string, generation: string, input: ExportRecordInput) {
    const record = prisma.accountExport.create({ data: { userId, generation, ...input } })
    if (input.kind === 'plain' && input.patientId) return void (await record)
    const noSkips = prisma.vault.updateMany({ where: { userId, generation }, data: { copySkips: 0, copySkippedUntil: null } })
    await prisma.$transaction([record, noSkips])
  },

  /** What is needed to know if it is time for a copy (reminders.ts). */
  async copyDates(userId: string, generation: string): Promise<CopyDates> {
    const [last, patients, sessions] = await Promise.all([
      prisma.accountExport.findFirst({
        where: { userId, generation, patientId: null },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      prisma.vaultPatient.aggregate({ where: { therapistId: userId }, _min: { createdAt: true }, _max: { updatedAt: true } }),
      prisma.vaultSession.aggregate({ where: { patient: { therapistId: userId } }, _max: { updatedAt: true } }),
    ])
    const changes = [patients._max.updatedAt, sessions._max.updatedAt].filter((d) => d !== null)
    return {
      lastCopy: last?.createdAt ?? null,
      firstPatient: patients._min.createdAt,
      lastChange: changes.length > 0 ? new Date(Math.max(...changes.map((d) => d.getTime()))) : null,
    }
  },

  /** Puts the reminder of the copy off; like skipRecoveryCheck. */
  skipCopy: (userId: string, now: Date, until: Date) =>
    prisma.vault.updateMany({
      where: { userId, OR: [{ copySkippedUntil: null }, { copySkippedUntil: { lte: now } }] },
      data: { copySkips: { increment: 1 }, copySkippedUntil: until },
    }),

  // --- Starting over ---
  countRecentResetTokens: (userId: string, since: Date) =>
    prisma.vaultResetToken.count({ where: { userId, createdAt: { gte: since } } }),

  createResetToken: (data: { tokenHash: string; userId: string; generation: string; expiresAt: Date }) =>
    prisma.vaultResetToken.create({ data }),

  /**
   * Uses the link and leaves the therapist without a vault, ready for a new setup. The patients, still encrypted, are
   * set aside with the wrapped copies of their key until `archiveUntil`. Null if the link is not valid.
   */
  reset: (tokenHash: string, now: Date, archiveUntil: Date) =>
    prisma.$transaction(async (tx) => {
      const { count } = await tx.vaultResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      })
      if (!count) return null
      const { userId, generation, user } = await tx.vaultResetToken.findUniqueOrThrow({
        where: { tokenHash },
        select: { userId: true, generation: true, user: { select: { email: true } } },
      })
      // Locks the row: whoever is adding a patient (holdVault) finishes first, and nobody can add one afterwards.
      const vault = await tx.$queryRaw<unknown[]>`
        SELECT 1 FROM "Vault" WHERE "userId" = ${userId} AND "generation" = ${generation} FOR UPDATE`
      if (vault.length === 0) return null
      const archived = (await tx.vaultPatient.count({ where: { therapistId: userId } })) > 0
      if (archived) {
        const wraps = await tx.keyWrap.findMany({ where: { userId }, select: wrapSelect, orderBy: { createdAt: 'asc' } })
        const { id } = await tx.vaultArchive.create({
          data: {
            userId,
            archivedAt: now,
            expiresAt: archiveUntil,
            wraps: wraps.map((w) => ({ ...w, createdAt: w.createdAt.toISOString() })),
          },
        })
        await tx.vaultPatient.updateMany({ where: { therapistId: userId }, data: { therapistId: null, archiveId: id } })
      }
      await tx.vault.delete({ where: { userId } })
      return { email: user.email, archived }
    }),

  listArchives: (userId: string, now: Date) =>
    prisma.vaultArchive.findMany({
      where: { userId, expiresAt: { gt: now } },
      select: { id: true, archivedAt: true, expiresAt: true, wraps: true },
      orderBy: { archivedAt: 'desc' },
    }),

  /** Null if there is no such archive (or it expired). */
  async archivedPatients(userId: string, archiveId: string, now: Date) {
    const where = { id: archiveId, userId, expiresAt: { gt: now } }
    const archive = await prisma.vaultArchive.findFirst({
      where,
      select: { patients: { select: recordSelect, orderBy: { createdAt: 'asc' } } },
    })
    return archive && archive.patients
  },

  async archivedSessions(userId: string, archiveId: string, patientId: string, now: Date) {
    const rows = await prisma.vaultSession.findMany({
      where: { patientId, patient: { archive: { id: archiveId, userId, expiresAt: { gt: now } } } },
      select: sessionSelect,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    })
    return rows.map(sessionDto)
  },

  /** Expired archives (with their patients and sessions) and links that expired before `tokensBefore`. */
  async deleteExpired(now: Date, tokensBefore: Date) {
    const archives = await prisma.vaultArchive.deleteMany({ where: { expiresAt: { lte: now } } })
    const tokens = await prisma.vaultResetToken.deleteMany({ where: { expiresAt: { lt: tokensBefore } } })
    return { archives: archives.count, tokens: tokens.count }
  },

  // --- Patients ---
  listPatients: (therapistId: string) =>
    prisma.vaultPatient.findMany({ where: { therapistId }, select: recordSelect, orderBy: { createdAt: 'asc' } }),

  getPatient: (therapistId: string, id: string) =>
    prisma.vaultPatient.findFirst({ where: { id, therapistId }, select: recordSelect }),

  /** Null if the vault is no longer the one of `generation`; throws a conflict (isConflict) if the id is taken. */
  createPatient: (therapistId: string, generation: string, id: string, data: string) =>
    prisma.$transaction(async (tx) =>
      (await holdVault(tx, therapistId, generation))
        ? tx.vaultPatient.create({ data: { id, therapistId, data }, select: recordSelect })
        : null,
    ),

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
