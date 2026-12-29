import { fromBase64url, randomBytes, toBase64url, utf8, type Bytes } from './bytes.ts'
import { CryptoError } from './errors.ts'

const IV_BYTES = 12

/**
 * AES-GCM with a fresh random IV. Output: `<prefix>.<iv>.<ciphertext>` in base64url. The `aad` (additional data)
 * is authenticated but not stored: decrypting with another `aad` fails, which binds a ciphertext to its place.
 */
export async function seal(key: CryptoKey, plaintext: Bytes, aad: string, prefix: string): Promise<string> {
  const iv = randomBytes(IV_BYTES)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(aad) }, key, plaintext)
  return `${prefix}.${toBase64url(iv)}.${toBase64url(new Uint8Array(ct))}`
}

export async function open(key: CryptoKey, sealed: string, aad: string, prefix: string): Promise<Bytes> {
  const parts = sealed.split('.')
  if (parts.length !== 3 || parts[0] !== prefix) throw new CryptoError('format', `Non é un bloque «${prefix}»`)
  const iv = fromBase64url(parts[1]!)
  const ct = fromBase64url(parts[2]!)
  if (iv.length !== IV_BYTES || ct.length < 16) throw new CryptoError('format', 'Bloque truncado')
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: utf8(aad) }, key, ct))
  } catch {
    throw new CryptoError('decrypt', 'Non se puido descifrar: chave incorrecta ou datos alterados')
  }
}
