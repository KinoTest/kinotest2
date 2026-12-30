import { generateMasterKeyBytes, importMasterKey } from '@kinotest/crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearDrafts, dropDraft, hasDrafts, keepDraft, readDraft } from './drafts.ts'
import { ConflictError, mergePatch, openPatient, openSession, saveWithMerge, sealPatient, sealSession } from './records.ts'
import { lockVault, unlockVault } from './vaultKey.ts'

const newKey = async () => ({ ...(await importMasterKey(generateMasterKeyBytes())), generation: 'g1' })

describe('encrypted records', () => {
  it('a patient and a session come back as they were', async () => {
    const key = await newKey()
    const patient = { name: 'Ana', notes: '**Notas**' }
    expect(await openPatient(key, 'p', await sealPatient(key, 'p', patient))).toMatchObject(patient)
    const remedy = { type: 'remedy' as const, name: 'R', description: '', images: [] }
    const session = { notes: 'n', remedies: [{ contentItemId: 't', therapyTitle: 'T', path: [0], trail: [], remedy }] }
    expect(await openSession(key, 's', await sealSession(key, 's', session))).toMatchObject(session)
  })

  it('a record does not open under another id or with another key', async () => {
    const key = await newKey()
    const sealed = await sealPatient(key, 'p', { name: 'Ana', notes: '' })
    await expect(openPatient(key, 'q', sealed)).rejects.toMatchObject({ code: 'decrypt' })
    await expect(openPatient(await newKey(), 'p', sealed)).rejects.toMatchObject({ code: 'decrypt' })
  })
})

describe('changes made on two devices', () => {
  const base = { name: 'Ana', notes: 'a', version: 1 }
  const conflict = () => Object.assign(new Error('409'), { status: 409 })

  it('joins changes to different fields, on the stored version', () => {
    expect(mergePatch(base, { name: 'Ana B', notes: 'a', version: 2 }, { notes: 'b' })).toEqual({
      name: 'Ana B',
      notes: 'b',
      version: 2,
    })
  })

  it('the same field changed twice is a conflict, unless both agree', () => {
    expect(mergePatch(base, { ...base, notes: 'x', version: 2 }, { notes: 'b' })).toBeNull()
    expect(mergePatch(base, { ...base, notes: 'b', version: 2 }, { notes: 'b' })).toMatchObject({ notes: 'b' })
  })

  it('saveWithMerge retries over the stored version', async () => {
    const put = vi.fn(async (v: typeof base) => v)
    put.mockRejectedValueOnce(conflict())
    await saveWithMerge(base, { notes: 'b' }, put, async () => ({ name: 'Ana B', notes: 'a', version: 2 }))
    expect(put).toHaveBeenLastCalledWith({ name: 'Ana B', notes: 'b', version: 2 })
  })

  it('saveWithMerge reports a real conflict and passes other errors on', async () => {
    const current = { name: 'Ana', notes: 'x', version: 2 }
    const put = vi.fn(async (): Promise<typeof base> => Promise.reject(conflict()))
    const err = await saveWithMerge(base, { notes: 'b' }, put, async () => current).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ConflictError)
    expect((err as ConflictError<typeof base>).current).toBe(current)
    expect(put).toHaveBeenCalledTimes(1)
    const offline = async () => Promise.reject(new TypeError('offline'))
    await expect(saveWithMerge(base, { notes: 'b' }, offline, async () => current)).rejects.toThrow('offline')
  })
})

describe('drafts kept while locked', () => {
  afterEach(() => {
    clearDrafts()
    lockVault()
  })

  it('needs the same key to come back, and stays until dropped', async () => {
    const key = await newKey()
    keepDraft(key, 'a', { notes: 'x' })
    expect(hasDrafts()).toBe(true)
    await expect(readDraft('a')).rejects.toThrow('bloqueados')
    unlockVault(key)
    expect(await readDraft('a')).toEqual({ notes: 'x' })
    expect(await readDraft('a')).toEqual({ notes: 'x' })
    dropDraft('a')
    expect(await readDraft('a')).toBeNull()
  })

  it('a draft of another key is dropped', async () => {
    keepDraft(await newKey(), 'a', 1)
    unlockVault(await newKey())
    expect(await readDraft('a')).toBeNull()
    expect(hasDrafts()).toBe(false)
  })
})
