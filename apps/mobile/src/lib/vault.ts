import { masterKeyProof, type Bytes } from '@kinotest/crypto'
import { VAULT_PROOF_HEADER, type KeyWrapInput, type KeyWrapKind, type VaultSetupInput, type VaultState } from '@kinotest/shared'
import { API_URL } from './api.ts'
import { apiJson } from './http.ts'
import { ApiError } from './session.ts'
import { vaultJson } from './vaultHttp.ts'

export * from './vaultCrypto.ts'

export const getVaultState = (): Promise<VaultState> => apiJson<VaultState>('/api/me/vault')

/** Adds or replaces one wrapped copy of the key of `vault` (e.g. a new passphrase). `raw`: that key, just opened. */
export const putWrap = async (vault: { generation: string }, raw: Bytes, wrap: KeyWrapInput): Promise<void> =>
  vaultJson<void>(vault, '/wraps', { method: 'PUT', body: wrap, headers: { [VAULT_PROOF_HEADER]: await masterKeyProof(raw) } })

/** Removes one wrapped copy: that password, passkey… no longer opens the data. */
export const deleteWrap = async (vault: { generation: string }, raw: Bytes, kind: KeyWrapKind, ref: string): Promise<void> =>
  vaultJson<void>(vault, `/wraps/${kind}/${ref}`, { method: 'DELETE', headers: { [VAULT_PROOF_HEADER]: await masterKeyProof(raw) } })

/** For a vault set up before the proof of the master key existed. */
export const registerProof = (vault: { generation: string }, proof: string): Promise<void> =>
  vaultJson<void>(vault, '/proof', { method: 'POST', headers: { [VAULT_PROOF_HEADER]: proof } })

/** The therapist has just typed the right recovery key. */
export const recoveryChecked = (vault: { generation: string }): Promise<void> =>
  vaultJson<void>(vault, '/recovery-check', { method: 'POST' })

export type ReminderKind = 'recovery' | 'copy'
/** Not now: ask again in a week. */
export const skipReminder = (vault: { generation: string }, kind: ReminderKind): Promise<void> =>
  vaultJson<void>(vault, kind === 'recovery' ? '/recovery-check/skip' : '/copy-reminder/skip', { method: 'POST' })

/** First setup, step 2: once the recovery key is confirmed. Returns which setup the key belongs to. */
export const saveSetup = (body: VaultSetupInput): Promise<{ generation: string }> =>
  apiJson<{ generation: string }>('/api/me/vault/setup', { method: 'POST', body })

/** Starting over, step 1: the API emails the link that confirms it. */
export const requestReset = (): Promise<void> => apiJson<void>('/api/me/vault/reset', { method: 'POST' })

/** Starting over, step 2: without a session, because the link may be opened in another browser. */
export async function confirmReset(token: string): Promise<{ archived: boolean }> {
  const res = await fetch(`${API_URL}/api/vault-reset/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
  if (!res.ok) throw new ApiError(res.status, 'Erro')
  return (await res.json()) as { archived: boolean }
}
