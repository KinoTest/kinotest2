import type { Argon2Params } from '../src/index.ts'

/** Cheap Argon2id for tests (the real parameters take about a second each). */
export const FAST: Argon2Params = { memoryKiB: 64, iterations: 1, parallelism: 1 }
