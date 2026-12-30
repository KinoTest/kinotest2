import { randomBytes, toBase64url, utf8, type Bytes } from './bytes.ts'
import { CryptoError } from './errors.ts'

export const MASTER_KEY_BYTES = 32

/**
 * The therapist's master key, ready to use. Its raw bytes only exist while it is created or wrapped again (after a
 * fresh unlock); the keys derived here are non-extractable.
 */
export type MasterKey = { records: CryptoKey }

const EMPTY_SALT = new Uint8Array(0)

/** HKDF-SHA-256 from input key material to a non-extractable AES-GCM-256 key. */
export async function aesKeyFrom(ikm: Bytes, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: EMPTY_SALT, info: utf8(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** HKDF-SHA-256 to raw bytes (`length` in bytes). */
export async function bitsFrom(ikm: Bytes, info: string, length = 32): Promise<Bytes> {
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: EMPTY_SALT, info: utf8(info) },
    base,
    length * 8,
  )
  return new Uint8Array(bits)
}

/** A new master key (raw bytes): wrap it for every unlock method, import it, then wipe it. */
export const generateMasterKeyBytes = (): Bytes => randomBytes(MASTER_KEY_BYTES)

/**
 * Shows the API that whoever asks has opened the master key, without telling anything about it (HKDF is one-way). The
 * API keeps only its hash.
 */
export const masterKeyProof = async (raw: Bytes): Promise<string> => toBase64url(await bitsFrom(raw, 'kinotest/proof/v1'))

export async function importMasterKey(raw: Bytes): Promise<MasterKey> {
  if (raw.length !== MASTER_KEY_BYTES) throw new CryptoError('format', 'Chave mestra de lonxitude incorrecta')
  return { records: await aesKeyFrom(raw, 'kinotest/records/v1') }
}
