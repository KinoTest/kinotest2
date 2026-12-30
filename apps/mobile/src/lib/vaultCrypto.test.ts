import { CryptoError, decryptRecord, encryptRecord, type Argon2Params } from '@kinotest/crypto'
import type { VaultState } from '@kinotest/shared'
import { describe, expect, it } from 'vitest'
import {
  importMasterKey,
  newRecoveryKey,
  openWithPassphrase,
  openWithRecoveryKey,
  passkeyWrap,
  passphraseWrap,
  prepareSetup,
  unlockWithPasskey,
  unlockWithPassphrase,
} from './vaultCrypto.ts'
import { isIdle } from './vaultKey.ts'

const FAST: Argon2Params = { memoryKiB: 64, iterations: 1, parallelism: 1 }

/** What GET /api/me/vault would return after saving this setup. */
async function setupState() {
  const prepared = await prepareSetup('unha frase longa de proba', FAST)
  const state: Extract<VaultState, { setup: true }> = {
    setup: true,
    generation: 'g1',
    hasProof: true,
    archives: [],
    quizVersion: 1,
    recoveryCheckedAt: new Date().toISOString(),
    recoveryDue: false,
    recoverySkips: 0,
    copyDue: false,
    copySkips: 0,
    lastCopyAt: null,
    wraps: prepared.wraps.map((w) => ({
      kind: w.kind,
      ref: w.ref ?? '',
      wrapped: w.wrapped,
      salt: w.salt ?? null,
      params: w.params ?? null,
      createdAt: new Date().toISOString(),
    })),
  }
  return { ...prepared, state }
}

describe('vault setup and unlock', () => {
  it('prepares a passphrase copy and a recovery copy', async () => {
    const { wraps, recoveryText } = await setupState()
    expect(wraps.map((w) => w.kind)).toEqual(['passphrase', 'recovery'])
    expect(wraps[0]).toMatchObject({ params: FAST })
    expect(recoveryText).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){6}$/)
  })

  it('a new recovery key opens the same master key, and the old one no longer does', async () => {
    const { state, key, recoveryText } = await setupState()
    const sealed = await encryptRecord(key, 'patient', 'p1', { name: 'Ana' })
    const { text, wrap } = await newRecoveryKey(await openWithPassphrase(state, 'unha frase longa de proba'))
    const wraps = state.wraps.map((w) => (w.kind === 'recovery' ? { ...w, wrapped: wrap.wrapped } : w))
    const opened = await importMasterKey(await openWithRecoveryKey({ wraps }, text))
    expect(await decryptRecord(opened, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
    await expect(openWithRecoveryKey({ wraps }, recoveryText)).rejects.toMatchObject({ code: 'decrypt' })
  })

  it('a passkey opens the same master key; another secret or another passkey does not', async () => {
    const { state, key, proof: setupProof } = await setupState()
    const sealed = await encryptRecord(key, 'patient', 'p1', { name: 'Ana' })
    const secret = (ref = 'cred1', byte = 7) => ({ ref, prf: new Uint8Array(32).fill(byte) })
    const used = secret()
    const wrap = await passkeyWrap(await openWithPassphrase(state, 'unha frase longa de proba'), used)
    expect(used.prf.every((b) => b === 0)).toBe(true) // wiped
    const stored = { kind: wrap.kind, ref: 'cred1', wrapped: wrap.wrapped, salt: null, params: null, createdAt: '' }
    const next = { ...state, wraps: [...state.wraps, stored, { ...stored, ref: 'cred2' }] }
    const { vault, proof } = await unlockWithPasskey(next, secret())
    expect(proof).toBe(setupProof)
    expect(await decryptRecord(vault, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
    await expect(unlockWithPasskey(next, secret('cred1', 8))).rejects.toMatchObject({ code: 'decrypt' })
    await expect(unlockWithPasskey(next, secret('cred2'))).rejects.toMatchObject({ code: 'decrypt' }) // bound to its id
  })

  it('the passphrase and the recovery key open the same master key', async () => {
    const { state, key, recoveryText, proof: setupProof } = await setupState()
    const sealed = await encryptRecord(key, 'patient', 'p1', { name: 'Ana' })
    const { vault: byPass, proof } = await unlockWithPassphrase(state, 'unha frase longa de proba')
    const byRecovery = await importMasterKey(await openWithRecoveryKey(state, recoveryText.toLowerCase().replace(/-/g, ' ')))
    expect(proof).toBe(setupProof)
    expect(await decryptRecord(byPass, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
    expect(await decryptRecord(byRecovery, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
  })

  it('a wrong passphrase or recovery key fails with CryptoError', async () => {
    const { state } = await setupState()
    await expect(unlockWithPassphrase(state, 'outra frase longa')).rejects.toMatchObject({ code: 'decrypt' })
    const other = (await setupState()).recoveryText
    await expect(openWithRecoveryKey(state, other)).rejects.toMatchObject({ code: 'decrypt' })
    await expect(openWithRecoveryKey(state, 'curta')).rejects.toBeInstanceOf(CryptoError)
  })

  it('after the recovery key, a new passphrase replaces the old one', async () => {
    const { state, key, recoveryText } = await setupState()
    const sealed = await encryptRecord(key, 'patient', 'p1', { name: 'Ana' })
    const raw = await openWithRecoveryKey(state, recoveryText)
    const wrap = await passphraseWrap(raw, 'outra frase longa nova', FAST)
    const next = { ...state, wraps: state.wraps.map((w) => (w.kind === 'passphrase' ? { ...w, ...wrap, salt: wrap.salt!, params: wrap.params! } : w)) }
    expect(await decryptRecord((await unlockWithPassphrase(next, 'outra frase longa nova')).vault, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
    await expect(unlockWithPassphrase(next, 'unha frase longa de proba')).rejects.toMatchObject({ code: 'decrypt' })
  })
})

describe('changing the passphrase', () => {
  it('needs the current one; the data and the recovery key stay the same', async () => {
    const { state, key, recoveryText } = await setupState()
    const sealed = await encryptRecord(key, 'patient', 'p1', { name: 'Ana' })
    await expect(openWithPassphrase(state, 'outra frase longa')).rejects.toMatchObject({ code: 'decrypt' })
    const wrap = await passphraseWrap(await openWithPassphrase(state, 'unha frase longa de proba'), 'a miña frase nova', FAST)
    const next = {
      ...state,
      wraps: state.wraps.map((w) => (w.kind === 'passphrase' ? { ...w, ...wrap, salt: wrap.salt!, params: wrap.params! } : w)),
    }
    expect(await decryptRecord((await unlockWithPassphrase(next, 'a miña frase nova')).vault, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
    await expect(unlockWithPassphrase(next, 'unha frase longa de proba')).rejects.toMatchObject({ code: 'decrypt' })
    const byRecovery = await importMasterKey(await openWithRecoveryKey(next, recoveryText))
    expect(await decryptRecord(byRecovery, 'patient', 'p1', sealed)).toEqual({ name: 'Ana' })
  })
})

describe('inactivity', () => {
  it('locks at the limit, not before', () => {
    expect(isIdle(4 * 60_000, 5 * 60_000)).toBe(false)
    expect(isIdle(5 * 60_000, 5 * 60_000)).toBe(true)
  })
})
