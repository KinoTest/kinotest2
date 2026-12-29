import { describe, expect, it } from 'vitest'
import { api, login } from './helpers.ts'

describe('Cache-Control', () => {
  it('every API answer is no-store, errors included', async () => {
    const { accessToken } = await login('cache@test.com')
    const ok = await api().get('/api/me/vault/patients').set({ Authorization: `Bearer ${accessToken}` }).expect(200)
    expect(ok.headers['cache-control']).toBe('no-store')
    const unauthorized = await api().get('/api/me/vault/patients').expect(401)
    expect(unauthorized.headers['cache-control']).toBe('no-store')
  })

  it('health is not affected', async () => {
    const res = await api().get('/health').expect(200)
    expect(res.headers['cache-control']).toBeUndefined()
  })
})
