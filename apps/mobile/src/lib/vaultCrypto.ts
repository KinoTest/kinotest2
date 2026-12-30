// The cryptographic side of the vault (no network): first setup and unlocking. API calls live in vault.ts.
import {
  ARGON2_UNLOCK,
  fromBase64url,
  generateMasterKeyBytes,
  generateRecoveryKey,
  importMasterKey,
  kekFromPassphrase,
  kekFromPrf,
  kekFromRecoveryKey,
  masterKeyProof,
  parseRecoveryKey,
  randomBytes,
  SALT_BYTES,
  toBase64url,
  unwrapMasterKey,
  wipe,
  wrapMasterKey,
  type Argon2Params,
  type Bytes,
  type MasterKey,
} from '@kinotest/crypto'
import type { KeyWrapInput, StoredWrap, VaultState } from '@kinotest/shared'
import type { PasskeySecret } from './passkey.ts'
import type { OpenVault } from './vaultKey.ts'

/** Minimum length of the passphrase. Above it, a weak one can still be used after a warning (passwordQuality.ts). */
export const MIN_PASSPHRASE = 6

/** Long but trivial: few different characters («aaaaaaaaaaaa», «121212121212») or a run («123456789012», «abcdefghijkl»). */
export function isTooSimple(passphrase: string): boolean {
  const chars = [...passphrase.toLowerCase()]
  const steps = chars.slice(1).map((c, i) => c.codePointAt(0)! - chars[i]!.codePointAt(0)!)
  const inRun = steps.filter((s) => Math.abs(s) <= 1).length
  return new Set(chars).size < 6 || inRun > steps.length * 0.7
}

export type SetupState = Extract<VaultState, { setup: true }>
/** Where the wrapped copies are: the current vault, or what was set aside when starting over. */
type WithWraps = Pick<SetupState, 'wraps'>

/** A wrapped copy of the raw master key for a passphrase (shown to users as «contrasinal»), with a new salt. */
export async function passphraseWrap(
  raw: Bytes,
  passphrase: string,
  params: Argon2Params = ARGON2_UNLOCK,
): Promise<KeyWrapInput> {
  const salt = randomBytes(SALT_BYTES)
  return {
    kind: 'passphrase',
    wrapped: await wrapMasterKey(raw, await kekFromPassphrase(passphrase, salt, params), 'passphrase'),
    salt: toBase64url(salt),
    params,
  }
}

/** A new recovery key («código de recuperación») and the raw master key wrapped with it. */
export async function newRecoveryKey(raw: Bytes): Promise<{ text: string; wrap: KeyWrapInput }> {
  const { bytes, text } = await generateRecoveryKey()
  try {
    return { text, wrap: { kind: 'recovery', wrapped: await wrapMasterKey(raw, await kekFromRecoveryKey(bytes), 'recovery') } }
  } finally {
    wipe(bytes)
  }
}

/** A wrapped copy of the raw master key for a passkey. Wipes its secret. */
export async function passkeyWrap(raw: Bytes, { ref, prf }: PasskeySecret): Promise<KeyWrapInput> {
  try {
    return { kind: 'prf', ref, wrapped: await wrapMasterKey(raw, await kekFromPrf(prf), 'prf', ref) }
  } finally {
    prf.fill(0)
  }
}

/** First setup, step 1: the material, kept in memory while the therapist writes down and confirms the recovery key. */
export async function prepareSetup(
  passphrase: string,
  params: Argon2Params = ARGON2_UNLOCK,
): Promise<{ recoveryText: string; wraps: KeyWrapInput[]; key: MasterKey; proof: string }> {
  const raw = generateMasterKeyBytes()
  try {
    const recovery = await newRecoveryKey(raw)
    const wraps: KeyWrapInput[] = [
      await passphraseWrap(raw, passphrase, params),
      recovery.wrap,
    ]
    return { recoveryText: recovery.text, wraps, key: await importMasterKey(raw), proof: await masterKeyProof(raw) }
  } finally {
    wipe(raw)
  }
}

const wrapOf = (state: WithWraps, kind: 'passphrase' | 'recovery') => {
  const w = state.wraps.find((x) => x.kind === kind)
  if (!w) throw new Error(`Sen copia «${kind}»`)
  return w
}

/** The raw master key, to wrap it again with a new passphrase. The caller wipes it. Throws CryptoError `decrypt` if wrong. */
export async function openWithPassphrase(state: WithWraps, passphrase: string): Promise<Bytes> {
  const w = wrapOf(state, 'passphrase')
  const kek = await kekFromPassphrase(passphrase, fromBase64url(w.salt ?? ''), w.params as Argon2Params)
  return unwrapMasterKey(w.wrapped, kek, 'passphrase')
}

export const passkeysOf = (state: WithWraps): StoredWrap[] => state.wraps.filter((w) => w.kind === 'prf')

/** The raw master key, opened with a passkey. The caller wipes it. Wipes the secret. Throws CryptoError `decrypt` if it is another one. */
export async function openWithPasskey(state: WithWraps, { ref, prf }: PasskeySecret): Promise<Bytes> {
  try {
    const w = passkeysOf(state).find((x) => x.ref === ref)
    if (!w) throw new Error('Sen copia desa passkey')
    return await unwrapMasterKey(w.wrapped, await kekFromPrf(prf), 'prf', ref)
  } finally {
    prf.fill(0)
  }
}

type Unlocked = { vault: OpenVault; proof: string }

/** The key, and the proof of having opened it (see registerProof). Throws CryptoError `decrypt` if the passphrase is wrong. */
export const unlockWithPassphrase = async (state: SetupState, passphrase: string): Promise<Unlocked> =>
  unlockRaw(state, await openWithPassphrase(state, passphrase))

export const unlockWithPasskey = async (state: SetupState, secret: PasskeySecret): Promise<Unlocked> =>
  unlockRaw(state, await openWithPasskey(state, secret))

/** Wipes `raw`. */
async function unlockRaw(state: SetupState, raw: Bytes): Promise<Unlocked> {
  try {
    return {
      vault: { ...(await importMasterKey(raw)), generation: state.generation },
      proof: await masterKeyProof(raw),
    }
  } finally {
    wipe(raw)
  }
}

/**
 * The raw master key, opened with the recovery key: the app then asks for a new passphrase (passphraseWrap) before
 * unlocking. The caller wipes it. Throws CryptoError `format` / `checksum` (mistyped) or `decrypt` (another key).
 */
export async function openWithRecoveryKey(state: WithWraps, text: string): Promise<Bytes> {
  const bytes = await parseRecoveryKey(text)
  try {
    return await unwrapMasterKey(wrapOf(state, 'recovery').wrapped, await kekFromRecoveryKey(bytes), 'recovery')
  } finally {
    wipe(bytes)
  }
}

export { importMasterKey, wipe }

export const hasPassphrase = (state: WithWraps): boolean => state.wraps.some((w) => w.kind === 'passphrase')
