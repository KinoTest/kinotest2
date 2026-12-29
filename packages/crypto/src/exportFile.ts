import { open, seal } from './aead.ts'
import { fromBase64url, fromUtf8, randomBytes, toBase64url, utf8, wipe } from './bytes.ts'
import { CryptoError } from './errors.ts'
import { ARGON2_EXPORT, argon2, checkArgon2Params, SALT_BYTES, type Argon2Params } from './kdf.ts'
import { aesKeyFrom } from './keys.ts'

const FORMAT = 'kinotest-export-encrypted' as const

/**
 * A password-protected export file. It does not depend on any account key, so it opens in a new account.
 * The header is authenticated (AAD): changing the parameters makes decryption fail.
 */
export type EncryptedExportFile = {
  format: typeof FORMAT
  version: 1
  kdf: { algorithm: 'argon2id'; salt: string } & Argon2Params
  data: string // `e1.<iv>.<ciphertext>`
}

const headerAad = (f: Omit<EncryptedExportFile, 'data'>) =>
  JSON.stringify([f.format, f.version, f.kdf.algorithm, f.kdf.salt, f.kdf.memoryKiB, f.kdf.iterations, f.kdf.parallelism])

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, params: Argon2Params): Promise<CryptoKey> {
  const stretched = await argon2(password, salt, params)
  try {
    return await aesKeyFrom(stretched, 'kinotest/export/v1')
  } finally {
    wipe(stretched)
  }
}

/** Encrypts the export (already serialised, e.g. JSON) with a password. Returns the file text. */
export async function encryptExport(plaintext: string, password: string, params: Argon2Params = ARGON2_EXPORT): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const header = {
    format: FORMAT,
    version: 1 as const,
    kdf: { algorithm: 'argon2id' as const, salt: toBase64url(salt), ...params },
  }
  const data = await seal(await keyFor(password, salt, params), utf8(plaintext), headerAad(header), 'e1')
  return JSON.stringify({ ...header, data } satisfies EncryptedExportFile, null, 2)
}

function parse(text: string): EncryptedExportFile | null {
  try {
    const f = JSON.parse(text) as Partial<EncryptedExportFile> | null
    return f?.format === FORMAT ? (f as EncryptedExportFile) : null
  } catch {
    return null
  }
}

/** True if the text is a password-protected export (otherwise treat it as a plain export). */
export const isEncryptedExport = (text: string): boolean => parse(text) !== null

/** Throws CryptoError `format` (not a protected export, unsupported version or parameters) or `decrypt` (wrong password). */
export async function decryptExport(text: string, password: string): Promise<string> {
  const f = parse(text)
  if (!f || f.version !== 1 || f.kdf?.algorithm !== 'argon2id' || typeof f.data !== 'string')
    throw new CryptoError('format', 'Non é un ficheiro de exportación protexido compatible')
  const { salt, memoryKiB, iterations, parallelism } = f.kdf
  const params = { memoryKiB, iterations, parallelism }
  checkArgon2Params(params)
  const key = await keyFor(password, fromBase64url(salt), params)
  return fromUtf8(await open(key, f.data, headerAad(f), 'e1'))
}
