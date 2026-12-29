/**
 * `format`: the input is not something this package wrote (or uses unsupported parameters).
 * `decrypt`: wrong key or tampered data (AES-GCM cannot tell them apart).
 * `checksum`: a recovery key was mistyped.
 */
export type CryptoErrorCode = 'format' | 'decrypt' | 'checksum'

export class CryptoError extends Error {
  readonly code: CryptoErrorCode
  constructor(code: CryptoErrorCode, message: string) {
    super(message)
    this.name = 'CryptoError'
    this.code = code
  }
}
