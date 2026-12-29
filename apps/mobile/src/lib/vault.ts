import type { KeyWrapInput, VaultState } from '@kinotest/shared'
import { apiJson } from './http.ts'

export * from './vaultCrypto.ts'

export const getVaultState = (): Promise<VaultState> => apiJson<VaultState>('/api/me/vault')

/** First setup, step 2: once the recovery key is confirmed. */
export const saveSetup = (wraps: KeyWrapInput[], quizVersion: number): Promise<void> =>
  apiJson<void>('/api/me/vault/setup', { method: 'POST', body: { wraps, quizVersion } })
