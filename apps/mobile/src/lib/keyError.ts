import { CryptoError } from '@kinotest/crypto'
import { PasskeyError } from './passkey.ts'

export type VaultKeyMode = 'passphrase' | 'recovery'

/** What to tell the therapist when a password or a recovery key does not work. */
export const keyError = (err: unknown, mode: VaultKeyMode) => {
  if (err instanceof CryptoError && err.code === 'decrypt')
    return mode === 'passphrase' ? 'O contrasinal non é correcto.' : 'Ese non é o teu código de recuperación.'
  if (err instanceof CryptoError) return 'Revisa o código: son 28 letras e números, en grupos de catro.'
  return 'Non se puido abrir. Téntao de novo.'
}

/** The same for a passkey: creating it, trying it or opening the data with it. */
export const passkeyError = (err: unknown) => {
  if (err instanceof PasskeyError)
    return {
      cancelled: 'Non se completou. Téntao de novo ou usa o contrasinal.',
      exists: 'Este dispositivo xa ten unha chave de acceso para os teus datos.',
      unsupported: 'Este dispositivo, ou o seu xestor de contrasinais, non permite abrir os datos así. Usa o contrasinal.',
    }[err.code]
  if (err instanceof CryptoError) return 'Esa chave de acceso non abre os teus datos. Usa o contrasinal.'
  return 'Algo fallou. Téntao de novo.'
}
