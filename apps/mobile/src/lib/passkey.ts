import { toBase64url, fromBase64url } from '@kinotest/crypto'

/**
 * Passkeys with the WebAuthn PRF extension: besides asking for the fingerprint, the face or the PIN of the device, the
 * passkey gives a secret that only it can compute, which opens a wrapped copy of the master key. Not used to sign in,
 * so the API checks nothing (the challenge is not verified): what counts is whether the secret opens the copy.
 * They belong to the domain of the app: on another one they have to be created again.
 */

/** Fixed: another one would give another secret, and the wrapped copies would no longer open. */
const PRF_SALT = new TextEncoder().encode('kinotest/passkey-prf/v1')

export type PasskeySecret = { ref: string; prf: Uint8Array }

export type PasskeyErrorCode =
  | 'cancelled' // or timed out: the browser does not tell them apart
  | 'exists' // this device already has one of this account
  | 'unsupported' // it does not give the secret (some password managers, Windows 10…)
export class PasskeyError extends Error {
  code: PasskeyErrorCode
  constructor(code: PasskeyErrorCode) {
    super(code)
    this.code = code
  }
}

/** Can this browser use passkeys at all? Whether they give the secret is only known by trying (createPasskey, askPasskey). */
export const passkeysAvailable = (): boolean => typeof PublicKeyCredential !== 'undefined' && !!navigator.credentials

const challenge = () => crypto.getRandomValues(new Uint8Array(32)) // required by the browser, not verified
const descriptors = (refs: string[]) => refs.map((ref) => ({ type: 'public-key' as const, id: fromBase64url(ref) }))

function translate(err: unknown): never {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'AbortError') throw new PasskeyError('cancelled')
    if (err.name === 'InvalidStateError') throw new PasskeyError('exists')
    if (err.name === 'NotSupportedError') throw new PasskeyError('unsupported')
  }
  throw err
}

/** Creates one and returns its id. It is of no use until askPasskey gets its secret, to be asked for with another tap. */
export async function createPasskey(user: { id: string; email: string }, existing: string[]): Promise<string> {
  const credential = (await navigator.credentials
    .create({
      publicKey: {
        challenge: challenge(),
        rp: { name: 'Kinotest' },
        user: { id: new TextEncoder().encode(user.id), name: user.email, displayName: user.email },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256 (Windows Hello)
        ],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
        excludeCredentials: descriptors(existing),
        extensions: { prf: {} },
      },
    })
    .catch(translate)) as PublicKeyCredential | null
  if (!credential) throw new PasskeyError('cancelled')
  // Only a clear «no» counts here: some say nothing until they are used.
  if (credential.getClientExtensionResults().prf?.enabled === false) throw new PasskeyError('unsupported')
  return toBase64url(new Uint8Array(credential.rawId))
}

/** Asks for one of these passkeys and returns which and its secret. The caller wipes it. */
export async function askPasskey(refs: string[]): Promise<PasskeySecret> {
  const credential = (await navigator.credentials
    .get({
      publicKey: {
        challenge: challenge(),
        allowCredentials: descriptors(refs),
        userVerification: 'required', // the secret is a different one without it
        extensions: { prf: { eval: { first: PRF_SALT } } },
      },
    })
    .catch(translate)) as PublicKeyCredential | null
  if (!credential) throw new PasskeyError('cancelled')
  const secret = credential.getClientExtensionResults().prf?.results?.first
  if (!secret) throw new PasskeyError('unsupported')
  const prf = ArrayBuffer.isView(secret)
    ? new Uint8Array(secret.buffer, secret.byteOffset, secret.byteLength)
    : new Uint8Array(secret)
  if (prf.length !== 32) throw new PasskeyError('unsupported')
  return { ref: toBase64url(new Uint8Array(credential.rawId)), prf }
}
