import { open, seal } from './aead.ts'
import { fromUtf8, utf8 } from './bytes.ts'
import { CryptoError } from './errors.ts'
import type { MasterKey } from './keys.ts'

export type RecordType = 'patient' | 'session'

/** A ciphertext only opens as the record it was written for: it cannot be moved to another id or type. */
const aadFor = (type: RecordType, id: string) => `kinotest/record/v1/${type}/${id}`

/** Encrypts a record as JSON. Output: `r1.<iv>.<ciphertext>`. */
export const encryptRecord = (key: MasterKey, type: RecordType, id: string, value: unknown): Promise<string> =>
  seal(key.records, utf8(JSON.stringify(value)), aadFor(type, id), 'r1')

/** The decrypted JSON value. It is `unknown`: validate it (Zod) before use. */
export async function decryptRecord(key: MasterKey, type: RecordType, id: string, sealed: string): Promise<unknown> {
  const bytes = await open(key.records, sealed, aadFor(type, id), 'r1')
  try {
    return JSON.parse(fromUtf8(bytes))
  } catch {
    throw new CryptoError('format', 'O contido descifrado non é JSON')
  }
}
