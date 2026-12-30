import { VAULT_GENERATION_HEADER } from '@kinotest/shared'
import { apiJson, type JsonInit } from './http.ts'
import { ApiError } from './session.ts'
import { getMasterKey, lockVault } from './vaultKey.ts'

/**
 * A request about data encrypted with the key of `vault` (`path` under /api/me/vault). 412: the therapist started over
 * on another device and that key is no longer good. Then the data is locked, and VaultGate asks the API what to show.
 */
export async function vaultJson<T>(vault: { generation: string }, path: string, init: JsonInit = {}): Promise<T> {
  try {
    return await apiJson<T>(`/api/me/vault${path}`, { ...init, headers: { ...init.headers, [VAULT_GENERATION_HEADER]: vault.generation } })
  } catch (err) {
    if (err instanceof ApiError && err.status === 412 && getMasterKey()?.generation === vault.generation) lockVault()
    throw err
  }
}
