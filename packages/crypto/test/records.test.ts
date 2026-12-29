import { describe, expect, it } from 'vitest'
import { CryptoError, decryptRecord, encryptRecord, fromBase64url, generateMasterKeyBytes, importMasterKey, toBase64url } from '../src/index.ts'

const key = async () => importMasterKey(generateMasterKeyBytes())

describe('base64url', () => {
  it('round-trips, without padding or + /', () => {
    const bytes = new Uint8Array([0, 251, 255, 62, 63, 1])
    const text = toBase64url(bytes)
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(fromBase64url(text)).toEqual(bytes)
    expect(fromBase64url('')).toEqual(new Uint8Array(0))
  })

  it('rejects other characters', () => {
    expect(() => fromBase64url('ab+c')).toThrow(CryptoError)
    expect(() => fromBase64url('abcde')).toThrow(CryptoError)
  })
})

describe('records', () => {
  const patient = { name: 'Ana Pérez', notes: '**Alerxias**: ningunha' }

  it('round-trips a JSON value', async () => {
    const k = await key()
    const sealed = await encryptRecord(k, 'patient', 'p1', patient)
    expect(sealed).toMatch(/^r1\.[\w-]+\.[\w-]+$/)
    expect(sealed).not.toContain('Ana')
    expect(await decryptRecord(k, 'patient', 'p1', sealed)).toEqual(patient)
  })

  it('uses a fresh IV every time', async () => {
    const k = await key()
    expect(await encryptRecord(k, 'patient', 'p1', patient)).not.toBe(await encryptRecord(k, 'patient', 'p1', patient))
  })

  it('does not open with another id, type or key', async () => {
    const k = await key()
    const sealed = await encryptRecord(k, 'patient', 'p1', patient)
    const fails = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'decrypt' })
    await fails(decryptRecord(k, 'patient', 'p2', sealed))
    await fails(decryptRecord(k, 'session', 'p1', sealed))
    await fails(decryptRecord(await key(), 'patient', 'p1', sealed))
  })

  it('detects tampering and rejects malformed input', async () => {
    const k = await key()
    const sealed = await encryptRecord(k, 'patient', 'p1', patient)
    const [prefix, iv, ct] = sealed.split('.')
    const flipped = ct!.slice(0, -2) + (ct!.at(-2) === 'A' ? 'B' : 'A') + ct!.at(-1)
    await expect(decryptRecord(k, 'patient', 'p1', `${prefix}.${iv}.${flipped}`)).rejects.toMatchObject({ code: 'decrypt' })
    await expect(decryptRecord(k, 'patient', 'p1', `w1.${iv}.${ct}`)).rejects.toMatchObject({ code: 'format' })
    await expect(decryptRecord(k, 'patient', 'p1', 'r1.abc')).rejects.toMatchObject({ code: 'format' })
  })

  it('the same raw master key always gives the same record key', async () => {
    const raw = generateMasterKeyBytes()
    const sealed = await encryptRecord(await importMasterKey(raw), 'session', 's1', { notes: 'x' })
    expect(await decryptRecord(await importMasterKey(raw), 'session', 's1', sealed)).toEqual({ notes: 'x' })
  })

  it('rejects a master key of the wrong length', async () => {
    await expect(importMasterKey(new Uint8Array(16))).rejects.toMatchObject({ code: 'format' })
  })
})
