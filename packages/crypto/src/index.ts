// End-to-end encryption of patients and sessions (see docs/plan-cifrado.md). WebCrypto + Argon2id (hash-wasm).
export { fromBase64url, randomBytes, toBase64url, wipe, type Bytes } from './bytes.ts'
export { CryptoError, type CryptoErrorCode } from './errors.ts'
export { decryptExport, encryptExport, isEncryptedExport, type EncryptedExportFile } from './exportFile.ts'
export {
  ARGON2_EXPORT,
  ARGON2_MAX,
  ARGON2_UNLOCK,
  kekFromPassphrase,
  kekFromPin,
  kekFromPrf,
  kekFromRecoveryKey,
  pinSecrets,
  pinVerifier,
  SALT_BYTES,
  type Argon2Params,
} from './kdf.ts'
export { generateMasterKeyBytes, importMasterKey, MASTER_KEY_BYTES, masterKeyProof, type MasterKey } from './keys.ts'
export { decryptRecord, encryptRecord, type RecordType } from './records.ts'
export { generateRecoveryKey, parseRecoveryKey, RECOVERY_KEY_BYTES } from './recovery.ts'
export { unwrapMasterKey, wrapMasterKey, type WrapKind } from './wrap.ts'
