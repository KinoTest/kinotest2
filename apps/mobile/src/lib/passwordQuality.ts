import type { ZxcvbnFactory } from '@zxcvbn-ts/core'
import { isTooSimple } from './vaultCrypto.ts'

/**
 * How hard a password is to guess (zxcvbn): common passwords, words, names, dates, runs. Worked out on the device; the
 * API is never told that someone chose a weak one. There is no Galician dictionary: the Spanish one covers most of it.
 */
let loading: Promise<ZxcvbnFactory> | null = null

async function load(): Promise<ZxcvbnFactory> {
  // Heavy (the dictionaries): only fetched where a password is chosen.
  const [core, common, es] = await Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-es-es'),
  ])
  return new core.ZxcvbnFactory({
    graphs: common.adjacencyGraphs,
    dictionary: { ...common.dictionary, ...es.dictionary },
  })
}

const checker = () =>
  (loading ??= load().catch((err: unknown) => {
    loading = null // no connection: try again next time
    throw err
  }))

/** Gets it ready before the therapist starts typing. */
export const preloadQuality = (): void => void checker().catch(() => {})

/** `weak` and `fair` need a confirmation to be used. */
export type Quality = 'weak' | 'fair' | 'good'

/** From 0 to 4: 3 resists someone who has the file and can try passwords slowly (Argon2id), 4 with plenty to spare. */
const GOOD_SCORE = 3
const FAIR_SCORE = 2
/** Without the dictionaries (no connection, or a slow one), only a long one is trusted. */
const LONG = 12
const MAX_WAIT_MS = 5000
const tooSlow = () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), MAX_WAIT_MS))
const OWN_WORDS = ['kinotest', 'contrasinal', 'paciente', 'pacientes', 'terapia', 'terapeuta', 'galiza', 'galego']

/** `email` of the therapist: the first thing that someone who knows them would try. */
export async function passwordQuality(password: string, email = ''): Promise<Quality> {
  try {
    const words = email.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)
    const { score } = (await Promise.race([checker(), tooSlow()])).check(password, [...OWN_WORDS, ...words])
    return score >= GOOD_SCORE ? 'good' : score >= FAIR_SCORE ? 'fair' : 'weak'
  } catch {
    return password.length < LONG || isTooSimple(password) ? 'weak' : 'good'
  }
}
