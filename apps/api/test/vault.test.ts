import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/db.ts'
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

const setup = (auth: Record<string, string>, wraps: object[] = [passphrase, recovery]) =>
  api().post('/api/me/vault/setup').set(auth).send({ wraps, quizVersion: 1 })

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
    const auth = await asTherapist()
    await api().put('/api/me/vault/wraps').set(auth).send(prf('c1')).expect(409) // no vault yet
    await setup(auth).expect(201)
    await prisma.vault.updateMany({ data: { recoveryCheckedAt: new Date('2020-01-01') } })
    await api().put('/api/me/vault/wraps').set(auth).send(prf('c1')).expect(204)
    await api().put('/api/me/vault/wraps').set(auth).send({ ...recovery, wrapped: wrapped('new') }).expect(204)
    const { body } = await api().get('/api/me/vault').set(auth).expect(200)
    expect(body.wraps.map((w: { kind: string }) => w.kind).sort()).toEqual(['passphrase', 'prf', 'recovery'])
    expect(body.wraps.find((w: { kind: string }) => w.kind === 'recovery').wrapped).toBe(wrapped('new'))
    expect(new Date(body.recoveryCheckedAt).getFullYear()).toBeGreaterThan(2020)
  })

  it('a copy can be removed only if a recovery key and a passphrase or passkey remain', async () => {
    const auth = await asTherapist()
    await setup(auth).expect(201)
    await api().delete('/api/me/vault/wraps/passphrase').set(auth).expect(409)
    await api().delete('/api/me/vault/wraps/recovery').set(auth).expect(409)
    await api().put('/api/me/vault/wraps').set(auth).send(prf('c1')).expect(204)
    await api().delete('/api/me/vault/wraps/passphrase').set(auth).expect(204)
    await api().delete('/api/me/vault/wraps/prf/c1').set(auth).expect(409) // now the only one
    await api().delete('/api/me/vault/wraps/prf/other').set(auth).expect(404)
    await api().delete('/api/me/vault/wraps/nonsense').set(auth).expect(404)
  })

  it('recovery check updates the date', async () => {
    const auth = await asTherapist()
    await api().post('/api/me/vault/recovery-check').set(auth).expect(409)
    await setup(auth).expect(201)
    await prisma.vault.updateMany({ data: { recoveryCheckedAt: new Date('2020-01-01') } })
    await api().post('/api/me/vault/recovery-check').set(auth).expect(204)
    const { body } = await api().get('/api/me/vault').set(auth).expect(200)
    expect(new Date(body.recoveryCheckedAt).getFullYear()).toBeGreaterThan(2020)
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
    const auth = await asTherapist()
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
    const auth = await asTherapist()
    await api().post('/api/me/vault/patients').set(auth).send({ id: 'p1', data: sealed() }).expect(400)
    await api().post('/api/me/vault/patients').set(auth).send({ id: randomUUID(), data: '{"name":"Ana"}' }).expect(400)
  })

  it("another therapist's patient behaves as if it did not exist", async () => {
    const t1 = await asTherapist(1)
    const t2 = await asTherapist(2)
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
    const auth = await asTherapist()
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
    const auth = await asTherapist()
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
    const t1 = await asTherapist(1)
    const t2 = await asTherapist(2)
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
    const auth = await asTherapist()
    const p = await newPatient(auth)
    await api().post(base(p)).set(auth).send({ id: randomUUID(), date: '2026-11-01', data: sealed() }).expect(201)
    await api().delete(`/api/me/vault/patients/${p}`).set(auth).expect(204)
    expect(await prisma.vaultSession.count({ where: { patientId: p } })).toBe(0)
  })

  it('takes a large encrypted session (notes and remedy copies)', async () => {
    const auth = await asTherapist()
    const p = await newPatient(auth)
    const data = `r1.${b64(16)}.${b64(2_500_000)}`
    await api().post(base(p)).set(auth).send({ id: randomUUID(), date: '2026-11-01', data }).expect(201)
  })
})

describe('vault: exports without a password', () => {
  const url = '/api/me/vault/plain-exports'

  it('records the reminder and the scope, and only for own patients', async () => {
    const t1 = await asTherapist(1)
    const t2 = await asTherapist(2)
    const id = randomUUID()
    await api().post('/api/me/vault/patients').set(t1).send({ id, data: sealed() }).expect(201)
    await api().post(url).send({ textVersion: 1 }).expect(401)
    await api().post(url).set(t1).send({}).expect(400)
    await api().post(url).set(t2).send({ textVersion: 1, patientId: id }).expect(404)
    await api().post(url).set(t1).send({ textVersion: 1, patientId: id }).expect(204)
    await api().post(url).set(t1).send({ textVersion: 1 }).expect(204)
    await api().delete(`/api/me/vault/patients/${id}`).set(t1).expect(204)
    const rows = await prisma.plainExport.findMany({ orderBy: { createdAt: 'asc' } })
    expect(rows.map((r) => r.patientId)).toEqual([id, null]) // outlives the patient
  })
})
