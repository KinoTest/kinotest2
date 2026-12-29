import { argon2id } from 'hash-wasm'
import { concat, utf8, wipe, type Bytes } from './bytes.ts'
import { CryptoError } from './errors.ts'
import { aesKeyFrom, bitsFrom } from './keys.ts'

export type Argon2Params = { memoryKiB: number; iterations: number; parallelism: number }

/** Unlocking on the device (passphrase, PIN): about a second on a phone. */
export const ARGON2_UNLOCK: Argon2Params = { memoryKiB: 64 * 1024, iterations: 3, parallelism: 1 }
/** Export files can be attacked offline forever: costlier. */
export const ARGON2_EXPORT: Argon2Params = { memoryKiB: 128 * 1024, iterations: 4, parallelism: 1 }
/** Upper bounds accepted when reading parameters from a file (a crafted file must not exhaust memory). */
export const ARGON2_MAX: Argon2Params = { memoryKiB: 1024 * 1024, iterations: 20, parallelism: 4 }

export const SALT_BYTES = 16

export function checkArgon2Params(p: Argon2Params): void {
  const ok = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max
  if (!ok(p.memoryKiB, 8, ARGON2_MAX.memoryKiB) || !ok(p.iterations, 1, ARGON2_MAX.iterations) || !ok(p.parallelism, 1, ARGON2_MAX.parallelism))
    throw new CryptoError('format', 'Parámetros de Argon2id fóra de rango')
}

/** Argon2id of a human secret (NFKC-normalised, so the same text typed on another device matches). */
export async function argon2(secret: string, salt: Bytes, params: Argon2Params): Promise<Bytes> {
  checkArgon2Params(params)
  if (salt.length < 8) throw new CryptoError('format', 'Sal demasiado curto')
  const out = await argon2id({
    password: utf8(secret.normalize('NFKC')),
    salt,
    memorySize: params.memoryKiB,
    iterations: params.iterations,
    parallelism: params.parallelism,
    hashLength: 32,
    outputType: 'binary',
  })
  return new Uint8Array(out)
}

async function kekFromSecret(ikm: Bytes, info: string): Promise<CryptoKey> {
  try {
    return await aesKeyFrom(ikm, info)
  } finally {
    wipe(ikm)
  }
}

/** Key-encryption key from a passphrase. */
export const kekFromPassphrase = async (passphrase: string, salt: Bytes, params: Argon2Params = ARGON2_UNLOCK) =>
  kekFromSecret(await argon2(passphrase, salt, params), 'kinotest/kek/passphrase/v1')

/** Key-encryption key from the WebAuthn PRF output of a passkey (already uniform: no Argon2id). */
export const kekFromPrf = (prfOutput: ArrayBuffer | Uint8Array) =>
  kekFromSecret(new Uint8Array(prfOutput.slice(0)), 'kinotest/kek/prf/v1')

/** Key-encryption key from the bytes of a recovery key (see recovery.ts). */
export const kekFromRecoveryKey = (recoveryKey: Bytes) =>
  kekFromSecret(new Uint8Array(recoveryKey), 'kinotest/kek/recovery/v1')

/**
 * PIN, step 1 (on the device). `proof` goes to the API, which keeps only `pinVerifier(proof)`, counts attempts and,
 * if it matches, answers with its share. `partial` stays in memory for step 2. Both depend on a secret that never
 * leaves the device, so the API cannot try PINs on its own, and a copy of the disk is useless without the API.
 */
export async function pinSecrets(
  pin: string,
  deviceSecret: Bytes,
  salt: Bytes,
  params: Argon2Params = ARGON2_UNLOCK,
): Promise<{ proof: Bytes; partial: Bytes }> {
  const stretched = await argon2(pin, salt, params)
  const ikm = concat(stretched, deviceSecret)
  wipe(stretched)
  try {
    return { proof: await bitsFrom(ikm, 'kinotest/pin/proof/v1'), partial: await bitsFrom(ikm, 'kinotest/pin/kek/v1') }
  } finally {
    wipe(ikm)
  }
}

/** PIN, step 2: the key-encryption key, once the API has returned its share. Wipes `partial`. */
export async function kekFromPin(partial: Bytes, serverShare: Bytes): Promise<CryptoKey> {
  const ikm = concat(partial, serverShare)
  wipe(partial)
  return kekFromSecret(ikm, 'kinotest/kek/pin/v1')
}

/** What the API stores to check a PIN proof (SHA-256, compared in constant time on the server). */
export async function pinVerifier(proof: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', proof))
}
