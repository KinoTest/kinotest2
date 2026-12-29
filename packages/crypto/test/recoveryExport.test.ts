import { describe, expect, it } from 'vitest'
import { decryptExport, encryptExport, generateRecoveryKey, isEncryptedExport, parseRecoveryKey } from '../src/index.ts'
import { FAST } from './helpers.ts'

describe('recovery key', () => {
  it('is 7 groups of 4 Crockford characters and parses back', async () => {
    const { bytes, text } = await generateRecoveryKey()
    expect(text).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){6}$/)
    expect(bytes).toHaveLength(16)
    expect(await parseRecoveryKey(text)).toEqual(bytes)
  })

  it('ignores case, spaces and dashes, and reads O / I / L as 0 / 1 / 1', async () => {
    for (let n = 0; n < 20; n++) {
      const { bytes, text } = await generateRecoveryKey()
      const typed = text.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')
      expect(await parseRecoveryKey(`  ${typed} `)).toEqual(bytes)
    }
  })

  it('ignores invisible characters and dash variants pasted along', async () => {
    const { bytes, text } = await generateRecoveryKey()
    expect(await parseRecoveryKey(text.replace(/-/g, '-\u200b'))).toEqual(bytes)
    expect(await parseRecoveryKey(`\ufeff${text.replace(/-/g, '\u2013')}`)).toEqual(bytes)
  })

  it('detects a mistyped character', async () => {
    const { text } = await generateRecoveryKey()
    let caught = 0
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '-') continue
      const typo = text.slice(0, i) + (text[i] === '7' ? '8' : '7') + text.slice(i + 1)
      caught += await parseRecoveryKey(typo).then(
        () => 0,
        (e: { code: string }) => (e.code === 'checksum' ? 1 : 0),
      )
    }
    expect(caught).toBeGreaterThanOrEqual(26) // one checksum byte: a typo slips through 1 time in 256
  })

  it('rejects the wrong length or characters', async () => {
    const { text } = await generateRecoveryKey()
    await expect(parseRecoveryKey(text.slice(0, -1))).rejects.toMatchObject({ code: 'format' })
    await expect(parseRecoveryKey(text.slice(0, -1) + 'U')).rejects.toMatchObject({ code: 'format' })
  })
})

describe('export file', () => {
  const json = JSON.stringify({ patients: [{ name: 'Ana', notes: 'ñ €' }] }, null, 2)

  it('round-trips with the password and is recognised', async () => {
    const file = await encryptExport(json, 'unha frase longa de proba', FAST)
    expect(isEncryptedExport(file)).toBe(true)
    expect(isEncryptedExport(json)).toBe(false)
    expect(file).not.toContain('Ana')
    expect(JSON.parse(file)).toMatchObject({ format: 'kinotest-export-encrypted', version: 1, kdf: { algorithm: 'argon2id', ...FAST } })
    expect(await decryptExport(file, 'unha frase longa de proba')).toBe(json)
  })

  it('a wrong password fails', async () => {
    const file = await encryptExport(json, 'correcta', FAST)
    await expect(decryptExport(file, 'incorrecta')).rejects.toMatchObject({ code: 'decrypt' })
  })

  it('changing the header parameters makes it fail', async () => {
    const f = JSON.parse(await encryptExport(json, 'correcta', FAST))
    f.kdf.iterations = 2
    await expect(decryptExport(JSON.stringify(f), 'correcta')).rejects.toMatchObject({ code: 'decrypt' })
  })

  it('rejects parameters that would exhaust memory, and foreign files', async () => {
    const f = JSON.parse(await encryptExport(json, 'correcta', FAST))
    f.kdf.memoryKiB = 64 * 1024 * 1024
    await expect(decryptExport(JSON.stringify(f), 'correcta')).rejects.toMatchObject({ code: 'format' })
    await expect(decryptExport(json, 'correcta')).rejects.toMatchObject({ code: 'format' })
    await expect(decryptExport('non é json', 'correcta')).rejects.toMatchObject({ code: 'format' })
  })
})
