import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/db.ts'
import { outbox } from '../src/mail/memory.ts'
import { vaultRepository } from '../src/vault/repository.ts'
import { api, login } from './helpers.ts'

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })
const asTherapist = async (n = 1) => bearer((await login(`v${n}@test.com`)).accessToken)

// The API cannot tell real ciphertexts from these: it only checks the shape.
const b64 = (n: number) => 'A'.repeat(n)
const sealed = (tag = 'x') => `r1.${b64(16)}.${b64(30)}${tag}`
const wrapped = (tag = 'x') => `w1.${b64(16)}.${b64(60)}${tag}`
const argon = { memoryKiB: 65536, iterations: 3, parallelism: 1 }
const passphrase = { kind: 'passphrase', wrapped: wrapped('p'), salt: b64(22), params: argon }
const recovery = { kind: 'recovery', wrapped: wrapped('r') }
const prf = (ref: string) => ({ kind: 'prf', ref, wrapped: wrapped(ref) })

const proof = b64(43)
const setup = (auth: Record<string, string>, wraps: object[] = [passphrase, recovery]) =>
  api().post('/api/me/vault/setup').set(auth).send({ wraps, quizVersion: 1, proof })

/** The same headers plus the generation of the current vault and the proof, as the app sends them. */
const opened = async (auth: Record<string, string>) => ({
  ...auth,
  'X-Vault-Proof': proof,
  'X-Vault-Generation': (await api().get('/api/me/vault').set(auth).expect(200)).body.generation as string,
})
/** A therapist with the encryption already set up. */
const withVault = async (n = 1) => {
  const auth = await asTherapist(n)
  await setup(auth).expect(201)
  return opened(auth)
}

describe('vault: keys', () => {
  it('401 without token', async () => {
    await api().get('/api/me/vault').expect(401)
    await api().get('/api/me/vault/patients').expect(401)
  })

  it('setup once, then the state lists the wrapped copies', async () => {
    const auth = await asTherapist()
    expect((await api().get('/api/me/vault').set(auth).expect(200)).body).toEqual({ setup: false })
    await setup(auth).expect(201)
    await setup(auth).expect(409)
    const { body } = await api().get('/api/me/vault').set(auth).expect(200)
    expect(body).toMatchObject({ setup: true, quizVersion: 1 })
    expect(body.wraps).toEqual([
      expect.objectContaining({ kind: 'passphrase', ref: '', salt: b64(22), params: argon }),
      expect.objectContaining({ kind: 'recovery', ref: '', salt: null, params: null }),
    ])
  })

  it('setup needs a recovery key and a passphrase or passkey, well formed', async () => {
    const auth = await asTherapist()
    await setup(auth, [passphrase, prf('c1')]).expect(400) // no recovery
    await setup(auth, [recovery, { kind: 'pin', ref: 'd1', wrapped: wrapped(), salt: b64(22), params: argon }]).expect(400)
    await setup(auth, [{ ...passphrase, salt: undefined }, recovery]).expect(400) // passphrase without salt
    await setup(auth, [{ ...recovery, ref: 'x' }, passphrase]).expect(400) // recovery with a ref
    await setup(auth, [{ ...recovery, wrapped: 'not-a-key' }, passphrase]).expect(400)
    await setup(auth, [recovery, recovery, passphrase]).expect(400) // repeated
    await setup(auth, [recovery, prf('c1')]).expect(201)
  })

  it('adds and replaces copies; a new recovery key counts as checked', async () => {
    const plain = await asTherapist()
    await api().put('/api/me/vault/wraps').set(plain).send(prf('c1')).expect(412) // no vault yet
    await setup(plain).expect(201)
    const auth = await opened(plain)
    await prisma.vault.updateMany({ data: { recoveryCheckedAt: new Date('2020-01-01') } })
    await api().put('/api/me/vault/wraps').set(auth).send(prf('c1')).expect(204)
    await api().put('/api/me/vault/wraps').set(auth).send({ ...recovery, wrapped: wrapped('new') }).expect(204)
    const { body } = await api().get('/api/me/vault').set(auth).expect(200)
    expect(body.wraps.map((w: { kind: string }) => w.kind).sort()).toEqual(['passphrase', 'prf', 'recovery'])
    expect(body.wraps.find((w: { kind: string }) => w.kind === 'recovery').wrapped).toBe(wrapped('new'))
    expect(body.recoveryDue).toBe(false)
    expect(outbox.filter((m) => m.subject.includes('código de recuperación novo'))).toHaveLength(1) // not for the passkey
    expect(new Date(body.recoveryCheckedAt).getFullYear()).toBeGreaterThan(2020)
  })

  it('changing the copies needs the proof of the master key, not only a session', async () => {
    const auth = await withVault()
    const wrong = { ...auth, 'X-Vault-Proof': 'B'.repeat(43) }
    const { 'X-Vault-Proof': _, ...none } = auth
    for (const headers of [wrong, none, { ...auth, 'X-Vault-Proof': 'short' }]) {
      await api().put('/api/me/vault/wraps').set(headers).send({ ...passphrase, wrapped: wrapped('z') }).expect(403)
      await api().delete('/api/me/vault/wraps/passphrase').set(headers).expect(403)
      await api().post('/api/me/vault/proof').set(headers).expect(403)
    }
    const { body } = await api().get('/api/me/vault').set(auth).expect(200)
    expect(body.hasProof).toBe(true)
    expect(body.wraps[0].wrapped).toBe(wrapped('p'))
    expect(JSON.stringify(body)).not.toContain((await prisma.vault.findFirstOrThrow()).proofHash)
    await api().get('/api/me/vault/patients').set(none).expect(200) // the rest does not need it
  })

  it('a vault from before the proof takes the first one, and only that one', async () => {
    const auth = await withVault()
    await prisma.vault.updateMany({ data: { proofHash: null } })
    expect((await api().get('/api/me/vault').set(auth)).body.hasProof).toBe(false)
    await api().post('/api/me/vault/proof').set(auth).expect(204)
    expect((await api().get('/api/me/vault').set(auth)).body.hasProof).toBe(true)
    await api().post('/api/me/vault/proof').set({ ...auth, 'X-Vault-Proof': 'B'.repeat(43) }).expect(403)
    await api().put('/api/me/vault/wraps').set(auth).send(prf('c1')).expect(204)
  })

  it('a copy can be removed only if a recovery key and a passphrase or passkey remain', async () => {
    const auth = await withVault()
    await api().delete('/api/me/vault/wraps/passphrase').set(auth).expect(409)
    await api().delete('/api/me/vault/wraps/recovery').set(auth).expect(409)
    await api().put('/api/me/vault/wraps').set(auth).send(prf('c1')).expect(204)
    await api().delete('/api/me/vault/wraps/passphrase').set(auth).expect(204)
    await api().delete('/api/me/vault/wraps/prf/c1').set(auth).expect(409) // now the only one
    await api().delete('/api/me/vault/wraps/prf/other').set(auth).expect(404)
    await api().delete('/api/me/vault/wraps/nonsense').set(auth).expect(404)
  })

  it('recovery check updates the date', async () => {
    const plain = await asTherapist()
    await api().post('/api/me/vault/recovery-check').set(plain).expect(412)
    await setup(plain).expect(201)
    const auth = await opened(plain)
    await prisma.vault.updateMany({ data: { recoveryCheckedAt: new Date('2020-01-01') } })
    await api().post('/api/me/vault/recovery-check').set(auth).expect(204)
    const { body } = await api().get('/api/me/vault').set(auth).expect(200)
    expect(new Date(body.recoveryCheckedAt).getFullYear()).toBeGreaterThan(2020)
  })

  it('asks for the recovery key twice a year, and again a week after being put off', async () => {
    const DAY = 24 * 60 * 60 * 1000
    const auth = await withVault()
    const state = async () => {
      const { recoveryDue, recoverySkips } = (await api().get('/api/me/vault').set(auth).expect(200)).body
      return { recoveryDue, recoverySkips }
    }
    const ago = (days: number) => new Date(Date.now() - days * DAY)
    const skip = () => api().post('/api/me/vault/recovery-check/skip').set(auth).expect(204)
    expect(await state()).toEqual({ recoveryDue: false, recoverySkips: 0 })
    await prisma.vault.updateMany({ data: { recoveryCheckedAt: ago(181) } })
    expect((await state()).recoveryDue).toBe(false)
    await prisma.vault.updateMany({ data: { recoveryCheckedAt: ago(183) } })
    expect((await state()).recoveryDue).toBe(true)
    await skip()
    await skip() // another tab: counts once
    expect(await state()).toEqual({ recoveryDue: false, recoverySkips: 1 })
    const { recoverySkippedUntil } = await prisma.vault.findFirstOrThrow()
    expect((recoverySkippedUntil!.getTime() - Date.now()) / DAY).toBeCloseTo(7, 1)
    await prisma.vault.updateMany({ data: { recoverySkippedUntil: ago(0) } })
    expect(await state()).toEqual({ recoveryDue: true, recoverySkips: 1 })
    await api().post('/api/me/vault/recovery-check').set(auth).expect(204)
    expect(await state()).toEqual({ recoveryDue: false, recoverySkips: 0 })
  })

  it("another therapist's vault is invisible", async () => {
    const t1 = await asTherapist(1)
    const t2 = await asTherapist(2)
    await setup(t1).expect(201)
    expect((await api().get('/api/me/vault').set(t2).expect(200)).body).toEqual({ setup: false })
  })
})

describe('vault: patients', () => {
  it('create with an app id, read, update with version, delete', async () => {
    const auth = await withVault()
    const id = randomUUID()
    const created = await api().post('/api/me/vault/patients').set(auth).send({ id, data: sealed('a') }).expect(201)
    expect(created.body).toMatchObject({ id, data: sealed('a'), version: 1 })
    await api().post('/api/me/vault/patients').set(auth).send({ id, data: sealed() }).expect(409) // id taken

    const updated = await api().put(`/api/me/vault/patients/${id}`).set(auth).send({ data: sealed('b'), version: 1 }).expect(200)
    expect(updated.body).toMatchObject({ data: sealed('b'), version: 2 })
    const stale = await api().put(`/api/me/vault/patients/${id}`).set(auth).send({ data: sealed('c'), version: 1 }).expect(409)
    expect(stale.body.version).toBe(2)

    expect((await api().get('/api/me/vault/patients').set(auth).expect(200)).body).toEqual([
      expect.objectContaining({ id, data: sealed('b'), version: 2 }),
    ])
    await api().delete(`/api/me/vault/patients/${id}`).set(auth).expect(204)
    await api().get(`/api/me/vault/patients/${id}`).set(auth).expect(404)
  })

  it('rejects bad ids and data that is not an encrypted block', async () => {
    const auth = await withVault()
    await api().post('/api/me/vault/patients').set(auth).send({ id: 'p1', data: sealed() }).expect(400)
    await api().post('/api/me/vault/patients').set(auth).send({ id: randomUUID(), data: '{"name":"Ana"}' }).expect(400)
  })

  it("another therapist's patient behaves as if it did not exist", async () => {
    const t1 = await withVault(1)
    const t2 = await withVault(2)
    const id = randomUUID()
    await api().post('/api/me/vault/patients').set(t1).send({ id, data: sealed() }).expect(201)
    expect((await api().get('/api/me/vault/patients').set(t2).expect(200)).body).toEqual([])
    await api().get(`/api/me/vault/patients/${id}`).set(t2).expect(404)
    await api().put(`/api/me/vault/patients/${id}`).set(t2).send({ data: sealed(), version: 1 }).expect(404)
    await api().delete(`/api/me/vault/patients/${id}`).set(t2).expect(404)
    await api().post('/api/me/vault/patients').set(t2).send({ id, data: sealed() }).expect(409) // ids are global
  })
})

describe('vault: sessions', () => {
  const newPatient = async (auth: Record<string, string>) => {
    const id = randomUUID()
    await api().post('/api/me/vault/patients').set(auth).send({ id, data: sealed() }).expect(201)
    return id
  }
  const base = (patientId: string) => `/api/me/vault/patients/${patientId}/sessions`

  it('lists newest first, by date and then creation', async () => {
    const auth = await withVault()
    const p = await newPatient(auth)
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()]
    await api().post(base(p)).set(auth).send({ id: a, date: '2026-11-01', data: sealed('a') }).expect(201)
    await api().post(base(p)).set(auth).send({ id: b, date: '2026-12-01', data: sealed('b') }).expect(201)
    await api().post(base(p)).set(auth).send({ id: c, date: '2026-11-01', data: sealed('c') }).expect(201)
    const { body } = await api().get(base(p)).set(auth).expect(200)
    expect(body.map((s: { id: string }) => s.id)).toEqual([b, c, a])
    expect(body[0]).toMatchObject({ date: '2026-12-01', version: 1 })
  })

  it('updates data and date with version, and deletes', async () => {
    const auth = await withVault()
    const p = await newPatient(auth)
    const id = randomUUID()
    await api().post(base(p)).set(auth).send({ id, date: '2026-11-01', data: sealed() }).expect(201)
    const res = await api().put(`${base(p)}/${id}`).set(auth).send({ date: '2026-11-02', data: sealed('b'), version: 1 }).expect(200)
    expect(res.body).toMatchObject({ date: '2026-11-02', data: sealed('b'), version: 2 })
    await api().put(`${base(p)}/${id}`).set(auth).send({ data: sealed('c'), version: 1 }).expect(409)
    await api().put(`${base(p)}/${id}`).set(auth).send({ date: '2026-02-30', data: sealed(), version: 2 }).expect(400)
    await api().delete(`${base(p)}/${id}`).set(auth).expect(204)
    await api().get(`${base(p)}/${id}`).set(auth).expect(404)
  })

  it("sessions of another therapist's patient are out of reach", async () => {
    const t1 = await withVault(1)
    const t2 = await withVault(2)
    const p = await newPatient(t1)
    const id = randomUUID()
    await api().post(base(p)).set(t1).send({ id, date: '2026-11-01', data: sealed() }).expect(201)
    await api().get(base(p)).set(t2).expect(404)
    await api().post(base(p)).set(t2).send({ id: randomUUID(), date: '2026-11-01', data: sealed() }).expect(404)
    await api().get(`${base(p)}/${id}`).set(t2).expect(404)
    await api().put(`${base(p)}/${id}`).set(t2).send({ data: sealed(), version: 1 }).expect(404)
    await api().delete(`${base(p)}/${id}`).set(t2).expect(404)
  })

  it('deleting a patient deletes its sessions', async () => {
    const auth = await withVault()
    const p = await newPatient(auth)
    await api().post(base(p)).set(auth).send({ id: randomUUID(), date: '2026-11-01', data: sealed() }).expect(201)
    await api().delete(`/api/me/vault/patients/${p}`).set(auth).expect(204)
    expect(await prisma.vaultSession.count({ where: { patientId: p } })).toBe(0)
  })

  it('takes a large encrypted session (notes and remedy copies)', async () => {
    const auth = await withVault()
    const p = await newPatient(auth)
    const data = `r1.${b64(16)}.${b64(2_500_000)}`
    await api().post(base(p)).set(auth).send({ id: randomUUID(), date: '2026-11-01', data }).expect(201)
  })
})

describe('vault: exports', () => {
  const url = '/api/me/vault/exports'

  it('records the kind, the reminder and the scope, and only for own patients', async () => {
    const t1 = await withVault(1)
    const t2 = await withVault(2)
    const generation = t1['X-Vault-Generation']
    const patientId = randomUUID()
    await api().post('/api/me/vault/patients').set(t1).send({ id: patientId, data: sealed() }).expect(201)
    await api().post(url).send({ kind: 'protected' }).expect(401)
    await api().post(url).set(t1).send({}).expect(400)
    await api().post(url).set(t1).send({ kind: 'plain' }).expect(400) // without a password, the reminder is a must
    await api().post(url).set(t2).send({ kind: 'plain', textVersion: 1, patientId }).expect(404)
    await api().post(url).set(t1).send({ kind: 'plain', textVersion: 1, patientId }).expect(204)
    await api().post(url).set(t1).send({ kind: 'plain', textVersion: 1 }).expect(204)
    await api().post(url).set(t1).send({ kind: 'protected' }).expect(204)
    await api().post(url).set({ ...t1, 'X-Vault-Generation': randomUUID() }).send({ kind: 'protected' }).expect(412)
    await api().delete(`/api/me/vault/patients/${patientId}`).set(t1).expect(204)
    const rows = await prisma.accountExport.findMany({ orderBy: { createdAt: 'asc' } })
    expect(rows).toEqual([
      expect.objectContaining({ kind: 'plain', textVersion: 1, patientId, generation }), // outlives the patient
      expect.objectContaining({ kind: 'plain', textVersion: 1, patientId: null, generation }),
      expect.objectContaining({ kind: 'protected', textVersion: null, patientId: null, generation }),
    ])
  })
})

describe('vault: reminder to make a copy', () => {
  const DAY = 24 * 60 * 60 * 1000
  const ago = (days: number) => new Date(Date.now() - days * DAY)

  it('after a month without a copy of the whole account, only if something changed', async () => {
    const auth = await withVault()
    const other = await withVault(2)
    const post = (path: string, body?: object) => api().post(`/api/me/vault${path}`).set(auth).send(body)
    const state = async () => {
      const { copyDue, copySkips, lastCopyAt } = (await api().get('/api/me/vault').set(auth).expect(200)).body
      return { copyDue, copySkips, copied: lastCopyAt !== null }
    }
    const due = async () => (await state()).copyDue
    await prisma.vault.updateMany({ data: { createdAt: ago(90) } })
    expect(await due()).toBe(false) // no patients
    const id = randomUUID()
    await post('/patients', { id, data: sealed() }).expect(201)
    expect(await due()).toBe(false) // new
    await prisma.vaultPatient.updateMany({ data: { createdAt: ago(31), updatedAt: ago(31) } })
    expect(await state()).toEqual({ copyDue: true, copySkips: 0, copied: false })
    expect((await api().get('/api/me/vault').set(other)).body.copyDue).toBe(false)

    await post('/copy-reminder/skip').expect(204)
    await post('/copy-reminder/skip').expect(204) // another tab: counts once
    expect(await state()).toEqual({ copyDue: false, copySkips: 1, copied: false })
    await prisma.vault.updateMany({ data: { copySkippedUntil: ago(0) } })
    await post('/exports', { kind: 'plain', textVersion: 1, patientId: id }).expect(204) // one person is not a copy
    expect(await state()).toEqual({ copyDue: true, copySkips: 1, copied: false })
    await post('/exports', { kind: 'protected' }).expect(204)
    expect(await state()).toEqual({ copyDue: false, copySkips: 0, copied: true })

    await prisma.accountExport.updateMany({ data: { createdAt: ago(31) } })
    await prisma.vaultPatient.updateMany({ data: { createdAt: ago(60), updatedAt: ago(40) } })
    expect(await due()).toBe(false) // nothing new since the copy
    await post(`/patients/${id}/sessions`, { id: randomUUID(), date: '2026-11-01', data: sealed('s') }).expect(201)
    expect(await due()).toBe(true)
    await prisma.accountExport.updateMany({ data: { createdAt: ago(29) } })
    expect(await due()).toBe(false)
    await prisma.accountExport.updateMany({ data: { generation: 'before-starting-over' } })
    expect(await state()).toEqual({ copyDue: true, copySkips: 0, copied: false })
  })
})

describe('vault: starting over', () => {
  const DAY = 24 * 60 * 60 * 1000
  const patients = '/api/me/vault/patients'
  const confirm = (token: string) => api().post('/api/vault-reset/confirm').send({ token })
  const askLink = async (auth: Record<string, string>) => {
    await api().post('/api/me/vault/reset').set(auth).expect(202)
    return /vault\/reset\?token=([\w-]+)/.exec(outbox.at(-1)!.text)![1]!
  }
  const addPatient = async (auth: Record<string, string>) => {
    const id = randomUUID()
    await api().post(patients).set(auth).send({ id, data: sealed('old') }).expect(201)
    await api().post(`${patients}/${id}/sessions`).set(auth).send({ id: randomUUID(), date: '2026-11-01', data: sealed('s') }).expect(201)
    return id
  }

  it('needs a session to ask and the link to do it; the link works once', async () => {
    await api().post('/api/me/vault/reset').expect(401)
    const plain = await asTherapist()
    await api().post('/api/me/vault/reset').set(plain).expect(409) // nothing set up
    const auth = await withVault()
    const token = await askLink(auth)
    expect((await api().get('/api/me/vault').set(auth)).body.setup).toBe(true) // asking changes nothing
    await confirm('x'.repeat(43)).expect(401)
    await api().post('/api/auth/verify').send({ token }).expect(401) // not a link to sign in
    expect((await confirm(token).expect(200)).body).toEqual({ archived: false })
    expect(outbox.at(-1)!.subject).toContain('Empezaches desde cero')
    expect((await api().get('/api/me/vault').set(auth)).body).toEqual({ setup: false })
    await confirm(token).expect(401)
  })

  it('sets the old data aside, readable only by its therapist and only until it expires', async () => {
    const auth = await withVault()
    const other = await withVault(2)
    const id = await addPatient(auth)
    const theirs = await addPatient(other)
    await confirm(await askLink(auth)).expect(200)

    await setup(auth).expect(201)
    const fresh = await opened(auth)
    expect(fresh['X-Vault-Generation']).not.toBe(auth['X-Vault-Generation'])
    expect((await api().get(patients).set(fresh).expect(200)).body).toEqual([])
    await api().get(`${patients}/${id}`).set(fresh).expect(404)
    expect((await api().get(patients).set(other).expect(200)).body).toEqual([expect.objectContaining({ id: theirs })])

    const { archives } = (await api().get('/api/me/vault').set(fresh)).body
    expect(archives).toHaveLength(1)
    expect(archives[0].wraps).toEqual([
      expect.objectContaining({ kind: 'passphrase', wrapped: wrapped('p'), salt: b64(22), params: argon }),
      expect.objectContaining({ kind: 'recovery', wrapped: wrapped('r') }),
    ])
    const days = (new Date(archives[0].expiresAt).getTime() - Date.now()) / DAY
    expect(days).toBeGreaterThan(29.9)
    const url = `/api/me/vault/archives/${archives[0].id}/patients`
    expect((await api().get(url).set(fresh).expect(200)).body).toEqual([expect.objectContaining({ id, data: sealed('old') })])
    expect((await api().get(`${url}/${id}/sessions`).set(fresh).expect(200)).body).toHaveLength(1)
    await api().get(url).set(other).expect(404)
    expect((await api().get(`${url}/${id}/sessions`).set(other).expect(200)).body).toEqual([])

    await vaultRepository.deleteExpired(new Date(), new Date())
    expect(await prisma.vaultPatient.count({ where: { id } })).toBe(1)
    await prisma.vaultArchive.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } })
    await api().get(url).set(fresh).expect(404)
    await vaultRepository.deleteExpired(new Date(), new Date())
    expect(await prisma.vaultPatient.count({ where: { id } })).toBe(0)
    expect(await prisma.vaultSession.count({ where: { patientId: id } })).toBe(0)
    expect(await prisma.vaultPatient.count({ where: { id: theirs } })).toBe(1)
  })

  it('refuses a device that still holds the old key', async () => {
    const old = await withVault()
    const id = await addPatient(old)
    await confirm(await askLink(old)).expect(200)
    const refused = async () => {
      await api().get(patients).set(old).expect(412)
      await api().post(patients).set(old).send({ id: randomUUID(), data: sealed() }).expect(412)
      await api().put(`${patients}/${id}`).set(old).send({ data: sealed(), version: 1 }).expect(412)
      await api().put('/api/me/vault/wraps').set(old).send(passphrase).expect(412)
    }
    await refused()
    await setup(old).expect(201)
    await refused()
    const { 'X-Vault-Generation': _, ...without } = old
    await api().get(patients).set(without).expect(412)
  })

  it('a link asked for before starting over does not touch the new data', async () => {
    const auth = await withVault()
    const [first, second] = [await askLink(auth), await askLink(auth)]
    await confirm(first).expect(200)
    await setup(auth).expect(201)
    await confirm(second).expect(401)
    expect((await api().get('/api/me/vault').set(auth)).body.setup).toBe(true)
  })

  it('limits how many links can be asked for', async () => {
    const auth = await withVault()
    for (let i = 0; i < 3; i++) await askLink(auth)
    await api().post('/api/me/vault/reset').set(auth).expect(429)
  })
})
