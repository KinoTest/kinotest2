import { open, seal } from './aead.ts'
import type { Bytes } from './bytes.ts'
import { CryptoError } from './errors.ts'
import { MASTER_KEY_BYTES } from './keys.ts'

export type WrapKind = 'passphrase' | 'prf' | 'recovery' | 'pin'

/** Binds a wrapped copy to its unlock method (and, for passkeys, to the credential). */
const aadFor = (kind: WrapKind, id = '') => `kinotest/wrap/v1/${kind}/${id}`

/**
 * Encrypts the raw master key with a key-encryption key (see kdf.ts). `id` names the instance, e.g. the passkey's
 * credential id. Output: `w1.<iv>.<ciphertext>`.
 */
export async function wrapMasterKey(raw: Bytes, kek: CryptoKey, kind: WrapKind, id?: string): Promise<string> {
  if (raw.length !== MASTER_KEY_BYTES) throw new CryptoError('format', 'Chave mestra de lonxitude incorrecta')
  return seal(kek, raw, aadFor(kind, id), 'w1')
}

/** Raw master key bytes: import them (importMasterKey) or wrap them again, and wipe them afterwards. */
export async function unwrapMasterKey(wrapped: string, kek: CryptoKey, kind: WrapKind, id?: string): Promise<Bytes> {
  const raw = await open(kek, wrapped, aadFor(kind, id), 'w1')
  if (raw.length !== MASTER_KEY_BYTES) throw new CryptoError('format', 'Chave mestra de lonxitude incorrecta')
  return raw
}
