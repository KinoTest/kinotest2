import { expect, it, vi } from 'vitest'
import { passwordQuality } from './passwordQuality.ts'

it('weak: common, short, dates, runs, and what is known of the therapist', async () => {
  for (const p of ['123456', 'aaaaaaaaaaaa', 'abcdefghijkl', 'qwerty123', 'lucia2019', 'h7Kp2x', 'contrasinal1', 'kinotest2026'])
    expect(await passwordQuality(p), p).toBe('weak')
  expect(await passwordQuality('zutrenka-1985', 'zutrenka.vol@example.com')).not.toBe('good')
})

it('fair: neither', async () => {
  for (const p of ['Marzo2026!', 'h7Kp2xQ9']) expect(await passwordQuality(p), p).toBe('fair')
})

it('good: a few words, in Galician too', async () => {
  for (const p of ['casa verde mar', 'tres gatos no tellado', 'un can e un gato', 'vaca lúa pedra']) expect(await passwordQuality(p), p).toBe('good')
})

it('without the dictionaries (no connection), only a long one that is not trivial', async () => {
  vi.resetModules()
  vi.doMock('@zxcvbn-ts/core', () => {
    throw new Error('offline')
  })
  const { passwordQuality: offline } = await import('./passwordQuality.ts')
  expect(await offline('gatos rubios')).toBe('good')
  expect(await offline('gatos')).toBe('weak')
  expect(await offline('123456789012')).toBe('weak')
})
