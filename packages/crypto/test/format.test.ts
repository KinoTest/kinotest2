import { describe, expect, it } from 'vitest'
import { decryptRecord, importMasterKey, kekFromPassphrase, masterKeyProof, unwrapMasterKey } from '../src/index.ts'
import { FAST } from './helpers.ts'

// Written once with this version of the package. If these fail, the stored format changed: data saved on servers
// and devices would stop opening. Change the format only with a new prefix (r2, w2…) and keep reading the old one.
const RAW = new Uint8Array(32).map((_, i) => i)
const SALT = new Uint8Array(16).map((_, i) => 100 + i)
const RECORD = 'r1.hvD7pTOKqKcDpqQK.QZUbwlwjfDBQKZave6vyvpz5o62fmCmuvQBhZrIt'
const WRAPPED = 'w1.s7mtpomnvhs5mIWP.n292-CldL-ch8qSz0lqpqpfzSNIP7bhrPalVQHg50n-lZTGWQOoYN3XK9DX7fSeR'

describe('stored formats stay readable', () => {
  it('record r1', async () => {
    expect(await decryptRecord(await importMasterKey(RAW), 'patient', 'golden', RECORD)).toEqual({ name: 'Ana' })
  })

  it('proof of the master key (the API keeps its hash)', async () => {
    expect(await masterKeyProof(RAW)).toBe('ng4sYuGq1gYb0PO6lqz85pvHWWTH-9njp3APyCWim3k')
  })

  it('wrapped master key w1 (passphrase, Argon2id + HKDF)', async () => {
    const kek = await kekFromPassphrase('frase de proba', SALT, FAST)
    expect(await unwrapMasterKey(WRAPPED, kek, 'passphrase')).toEqual(RAW)
  })
})
