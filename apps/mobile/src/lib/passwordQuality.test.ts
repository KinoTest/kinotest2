import { expect, it, vi } from 'vitest'
import { isWeak } from './passwordQuality.ts'

it('weak: common, short, dates, runs, and what is known of the therapist', async () => {
  for (const p of ['123456', 'aaaaaaaaaaaa', 'abcdefghijkl', 'qwerty123', 'lucia2019', 'Marzo2026!', 'h7Kp2x', 'contrasinal1', 'kinotest2026'])
    expect(await isWeak(p), p).toBe(true)
  expect(await isWeak('zutrenka-1985', 'zutrenka.vol@example.com')).toBe(true)
})

it('good: a few words, in Galician too', async () => {
  for (const p of ['casa verde mar', 'tres gatos no tellado', 'un can e un gato', 'vaca lúa pedra']) expect(await isWeak(p), p).toBe(false)
})

it('without the dictionaries (no connection), only a long one that is not trivial', async () => {
  vi.resetModules()
  vi.doMock('@zxcvbn-ts/core', () => {
    throw new Error('offline')
  })
  const { isWeak: offline } = await import('./passwordQuality.ts')
  expect(await offline('gatos rubios')).toBe(false)
  expect(await offline('gatos')).toBe(true)
  expect(await offline('123456789012')).toBe(true)
})
