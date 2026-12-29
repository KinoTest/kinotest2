import { describe, expect, it } from 'vitest'
import {
  generateMasterKeyBytes,
  kekFromPassphrase,
  kekFromPin,
  kekFromPrf,
  kekFromRecoveryKey,
  pinSecrets,
  pinVerifier,
  randomBytes,
  unwrapMasterKey,
  wrapMasterKey,
} from '../src/index.ts'
import { FAST } from './helpers.ts'

describe('wrapping the master key', () => {
  it('passphrase: round-trips, NFKC-normalised; a wrong passphrase fails', async () => {
    const raw = generateMasterKeyBytes()
    const salt = randomBytes(16)
    const wrapped = await wrapMasterKey(raw, await kekFromPassphrase('café con leite', salt, FAST), 'passphrase')
    expect(wrapped).toMatch(/^w1\./)
    // "é" typed as e + combining accent must still match
    const again = await kekFromPassphrase('cafe\u0301 con leite', salt, FAST)
    expect(await unwrapMasterKey(wrapped, again, 'passphrase')).toEqual(raw)
    const wrong = await kekFromPassphrase('cafe con leite', salt, FAST)
    await expect(unwrapMasterKey(wrapped, wrong, 'passphrase')).rejects.toMatchObject({ code: 'decrypt' })
  })

  it('a wrapped copy only opens for its kind and id', async () => {
    const raw = generateMasterKeyBytes()
    const prf = randomBytes(32)
    const wrapped = await wrapMasterKey(raw, await kekFromPrf(prf), 'prf', 'cred-1')
    expect(await unwrapMasterKey(wrapped, await kekFromPrf(prf), 'prf', 'cred-1')).toEqual(raw)
    await expect(unwrapMasterKey(wrapped, await kekFromPrf(prf), 'prf', 'cred-2')).rejects.toMatchObject({ code: 'decrypt' })
    await expect(unwrapMasterKey(wrapped, await kekFromPrf(prf), 'recovery', 'cred-1')).rejects.toMatchObject({ code: 'decrypt' })
  })

  it('kekFromPrf does not wipe the caller’s buffer', async () => {
    const prf = randomBytes(32)
    const copy = new Uint8Array(prf)
    await kekFromPrf(prf.buffer)
    expect(prf).toEqual(copy)
  })

  it('recovery key bytes', async () => {
    const raw = generateMasterKeyBytes()
    const rk = randomBytes(16)
    const wrapped = await wrapMasterKey(raw, await kekFromRecoveryKey(rk), 'recovery')
    expect(await unwrapMasterKey(wrapped, await kekFromRecoveryKey(rk), 'recovery')).toEqual(raw)
    expect(rk.some((b) => b !== 0)).toBe(true) // the caller's bytes are left alone
  })
})

describe('PIN', () => {
  const setup = async () => {
    const deviceSecret = randomBytes(32)
    const salt = randomBytes(16)
    const serverShare = randomBytes(32)
    const raw = generateMasterKeyBytes()
    const { proof, partial } = await pinSecrets('4821', deviceSecret, salt, FAST)
    const verifier = await pinVerifier(proof)
    const wrapped = await wrapMasterKey(raw, await kekFromPin(partial, serverShare), 'pin')
    return { deviceSecret, salt, serverShare, raw, verifier, wrapped }
  }

  it('the right PIN on the same device gives the same proof and opens the key', async () => {
    const s = await setup()
    const { proof, partial } = await pinSecrets('4821', s.deviceSecret, s.salt, FAST)
    expect(await pinVerifier(proof)).toEqual(s.verifier)
    expect(await unwrapMasterKey(s.wrapped, await kekFromPin(partial, s.serverShare), 'pin')).toEqual(s.raw)
  })

  it('a wrong PIN or another device gives another proof', async () => {
    const s = await setup()
    const wrongPin = await pinSecrets('4822', s.deviceSecret, s.salt, FAST)
    const otherDevice = await pinSecrets('4821', randomBytes(32), s.salt, FAST)
    expect(await pinVerifier(wrongPin.proof)).not.toEqual(s.verifier)
    expect(await pinVerifier(otherDevice.proof)).not.toEqual(s.verifier)
  })

  it('without the server share the key does not open', async () => {
    const s = await setup()
    const { partial } = await pinSecrets('4821', s.deviceSecret, s.salt, FAST)
    await expect(unwrapMasterKey(s.wrapped, await kekFromPin(partial, randomBytes(32)), 'pin')).rejects.toMatchObject({
      code: 'decrypt',
    })
  })

  it('kekFromPin wipes the partial secret', async () => {
    const s = await setup()
    const { partial } = await pinSecrets('4821', s.deviceSecret, s.salt, FAST)
    await kekFromPin(partial, s.serverShare)
    expect(partial.every((b) => b === 0)).toBe(true)
  })
})
