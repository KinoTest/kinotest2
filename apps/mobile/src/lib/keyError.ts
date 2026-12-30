import { CryptoError } from '@kinotest/crypto'

export type VaultKeyMode = 'passphrase' | 'recovery'

/** What to tell the therapist when a password or a recovery key does not work. */
export const keyError = (err: unknown, mode: VaultKeyMode) => {
  if (err instanceof CryptoError && err.code === 'decrypt')
    return mode === 'passphrase' ? 'O contrasinal non é correcto.' : 'Ese non é o teu código de recuperación.'
  if (err instanceof CryptoError) return 'Revisa o código: son 28 letras e números, en grupos de catro.'
  return 'Non se puido abrir. Téntao de novo.'
}
