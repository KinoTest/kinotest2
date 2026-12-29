import { randomBytes, type Bytes } from './bytes.ts'
import { CryptoError } from './errors.ts'

/** Crockford's Base32: no I, L, O or U, so the key is easy to read aloud and to copy by hand. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const RECOVERY_KEY_BYTES = 16 // 128 bits
const CHARS = 28 // 16 bytes + 1 checksum byte = 136 bits -> 28 characters (4 padding bits)
const GROUP = 4

const checksum = async (key: Bytes): Promise<number> => new Uint8Array(await crypto.subtle.digest('SHA-256', key))[0]!

function encode(bytes: Uint8Array): string {
  let out = ''
  let buffer = 0
  let bits = 0
  for (const b of bytes) {
    buffer = (buffer << 8) | b
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(buffer >> (bits - 5)) & 31]
      bits -= 5
    }
    buffer &= (1 << bits) - 1
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31]
  return out
}

function decode(text: string, length: number): Bytes | null {
  const out = new Uint8Array(length)
  let buffer = 0
  let bits = 0
  let i = 0
  for (const c of text) {
    buffer = (buffer << 5) | ALPHABET.indexOf(c)
    bits += 5
    if (bits >= 8) {
      if (i < length) out[i++] = (buffer >> (bits - 8)) & 255
      bits -= 8
    }
    buffer &= (1 << bits) - 1
  }
  return i === length && buffer === 0 ? out : null // the padding bits must be zero
}

/** A new recovery key: the bytes (for kekFromRecoveryKey) and the text shown to the therapist (`XXXX-XXXX-…`). */
export async function generateRecoveryKey(): Promise<{ bytes: Bytes; text: string }> {
  const bytes = randomBytes(RECOVERY_KEY_BYTES)
  const all = new Uint8Array([...bytes, await checksum(bytes)])
  const chars = encode(all)
  return { bytes, text: chars.match(new RegExp(`.{${GROUP}}`, 'g'))!.join('-') }
}

/**
 * Reads a recovery key as typed or pasted: case, spaces, dashes and invisible characters do not matter, and O / I / L count as 0 / 1 / 1.
 * Throws CryptoError `format` (wrong length or characters) or `checksum` (a mistyped character).
 */
export async function parseRecoveryKey(input: string): Promise<Bytes> {
  // Also invisible characters and dash variants, which copying from a screen or a document can bring along.
  const text = input
    .toUpperCase()
    .replace(/[\s\-\u2010-\u2015\u2212\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
  if (text.length !== CHARS) throw new CryptoError('format', `O código de recuperación ten ${CHARS} caracteres`)
  if ([...text].some((c) => !ALPHABET.includes(c))) throw new CryptoError('format', 'Carácter non válido no código')
  const all = decode(text, RECOVERY_KEY_BYTES + 1)
  if (!all) throw new CryptoError('checksum', 'O código de recuperación non é correcto')
  const bytes = all.slice(0, RECOVERY_KEY_BYTES)
  if ((await checksum(bytes)) !== all[RECOVERY_KEY_BYTES]) throw new CryptoError('checksum', 'O código de recuperación non é correcto')
  return bytes
}
