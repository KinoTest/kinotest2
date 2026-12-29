// The cryptographic side of the vault (no network): first setup and unlocking. API calls live in vault.ts.
import {
  ARGON2_UNLOCK,
  fromBase64url,
  generateMasterKeyBytes,
  generateRecoveryKey,
  importMasterKey,
  kekFromPassphrase,
  kekFromRecoveryKey,
  parseRecoveryKey,
  randomBytes,
  SALT_BYTES,
  toBase64url,
  unwrapMasterKey,
  wipe,
  wrapMasterKey,
  type Argon2Params,
  type MasterKey,
} from '@kinotest/crypto'
import type { KeyWrapInput, VaultState } from '@kinotest/shared'

/** Minimum length of the passphrase. Several words are easier to remember than a short password with symbols. */
export const MIN_PASSPHRASE = 12

export type SetupState = Extract<VaultState, { setup: true }>

/** First setup, step 1: the material, kept in memory while the therapist writes down and confirms the recovery key. */
export async function prepareSetup(
  passphrase: string,
  params: Argon2Params = ARGON2_UNLOCK,
): Promise<{ recoveryText: string; wraps: KeyWrapInput[]; key: MasterKey }> {
  const raw = generateMasterKeyBytes()
  try {
    const salt = randomBytes(SALT_BYTES)
    const recovery = await generateRecoveryKey()
    const wraps: KeyWrapInput[] = [
      {
        kind: 'passphrase',
        wrapped: await wrapMasterKey(raw, await kekFromPassphrase(passphrase, salt, params), 'passphrase'),
        salt: toBase64url(salt),
        params,
      },
      { kind: 'recovery', wrapped: await wrapMasterKey(raw, await kekFromRecoveryKey(recovery.bytes), 'recovery') },
    ]
    wipe(recovery.bytes)
    return { recoveryText: recovery.text, wraps, key: await importMasterKey(raw) }
  } finally {
    wipe(raw)
  }
}

async function open(wrapped: string, kek: CryptoKey, kind: 'passphrase' | 'recovery'): Promise<MasterKey> {
  const raw = await unwrapMasterKey(wrapped, kek, kind)
  try {
    return await importMasterKey(raw)
  } finally {
    wipe(raw)
  }
}

const wrapOf = (state: SetupState, kind: 'passphrase' | 'recovery') => {
  const w = state.wraps.find((x) => x.kind === kind)
  if (!w) throw new Error(`Sen copia «${kind}»`)
  return w
}

/** Throws CryptoError `decrypt` if the passphrase is wrong. */
export async function unlockWithPassphrase(state: SetupState, passphrase: string): Promise<MasterKey> {
  const w = wrapOf(state, 'passphrase')
  const kek = await kekFromPassphrase(passphrase, fromBase64url(w.salt ?? ''), w.params as Argon2Params)
  return open(w.wrapped, kek, 'passphrase')
}

/** Throws CryptoError `format` / `checksum` (mistyped) or `decrypt` (another key). */
export async function unlockWithRecoveryKey(state: SetupState, text: string): Promise<MasterKey> {
  const bytes = await parseRecoveryKey(text)
  try {
    return await open(wrapOf(state, 'recovery').wrapped, await kekFromRecoveryKey(bytes), 'recovery')
  } finally {
    wipe(bytes)
  }
}

export const hasPassphrase = (state: SetupState): boolean => state.wraps.some((w) => w.kind === 'passphrase')
