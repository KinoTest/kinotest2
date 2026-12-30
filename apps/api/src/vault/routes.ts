import {
  exportRecordSchema,
  createEncryptedPatientSchema,
  createEncryptedSessionSchema,
  hasRequiredWraps,
  keyWrapKinds,
  keyWrapSchema,
  VAULT_GENERATION_HEADER,
  VAULT_PROOF_HEADER,
  updateEncryptedPatientSchema,
  updateEncryptedSessionSchema,
  vaultProofSchema,
  vaultSetupSchema,
  type ExportRecordInput,
  type KeyWrapKind,
  type StoredWrap,
  type VaultState,
} from '@kinotest/shared'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { getAuth } from '../auth/middleware.ts'
import { validate } from '../middleware.ts'
import { notifyNewRecoveryKey } from './notices.ts'
import { isCopyDue, isRecoveryDue, skipUntil } from './reminders.ts'
import { isConflict, vaultRepository as repo, type Versioned } from './repository.ts'
import { requestReset } from './reset.ts'

/**
 * End-to-end encrypted patients and sessions, and the wrapped copies of the master key (docs/plan-cifrado.md).
 * Mounted at /api/me/vault, behind requireAuth. The API never sees a key or a plaintext.
 */
export const vaultRouter = Router()

const notFound = (res: Response) => res.status(404).json({ error: 'Non atopado' })
const conflict = (res: Response, error: string, extra: object = {}) => res.status(409).json({ error, ...extra })

function sendVersioned(res: Response, result: Versioned<unknown>) {
  if (result.status === 'missing') return void notFound(res)
  if (result.status === 'conflict')
    return void conflict(res, 'Cambiou noutro dispositivo: volve cargalo', { version: result.version })
  res.json(result.value)
}

// The keys were replaced (the therapist started over): what the app holds no longer belongs here. Not a 409: that is
// for a record changed on another device, which the app can solve.
const staleVault = (res: Response) =>
  res.status(412).json({ error: 'O contrasinal destes datos cambiou: recarga a aplicación' })

const generationOf = (req: Request) => req.get(VAULT_GENERATION_HEADER) ?? ''

async function requireGeneration(req: Request, res: Response, next: NextFunction) {
  if (!(await repo.isCurrent(getAuth(res).userId, generationOf(req)))) return void staleVault(res)
  next()
}
/**
 * To change the wrapped copies a session is not enough: whoever stole one could lock the therapist out. The app has to
 * show that it has just opened the master key, with the password or the recovery key.
 */
async function requireProof(req: Request, res: Response, next: NextFunction) {
  const proof = vaultProofSchema.safeParse(req.get(VAULT_PROOF_HEADER))
  if (!proof.success || !(await repo.checkProof(getAuth(res).userId, generationOf(req), proof.data)))
    return void res.status(403).json({ error: 'Falta a proba de que se abriron os datos' })
  next()
}

// Everything that uses the key the app holds. The paths left out: the state, the setup, starting over and archives.
vaultRouter.use(['/wraps', '/proof', '/recovery-check', '/copy-reminder', '/exports', '/patients'], requireGeneration)
vaultRouter.use(['/wraps', '/proof'], requireProof)

// --- Keys ---

vaultRouter.get('/', async (_req, res) => {
  const { userId } = getAuth(res)
  const vault = await repo.getVault(userId)
  const now = new Date()
  const [archives, copy] = vault
    ? await Promise.all([repo.listArchives(userId, now), repo.copyDates(userId, vault.generation)])
    : [[], null]
  const state: VaultState = vault && copy
    ? {
        setup: true,
        generation: vault.generation,
        hasProof: vault.proofHash !== null,
        quizVersion: vault.quizVersion,
        recoveryCheckedAt: vault.recoveryCheckedAt.toISOString(),
        recoveryDue: isRecoveryDue(vault, now),
        recoverySkips: vault.recoverySkips,
        copyDue: isCopyDue(copy, vault.copySkippedUntil, now),
        copySkips: vault.copySkips,
        lastCopyAt: copy.lastCopy?.toISOString() ?? null,
        wraps: vault.wraps.map((w) => ({ ...w, createdAt: w.createdAt.toISOString() })),
        archives: archives.map((a) => ({
          id: a.id,
          archivedAt: a.archivedAt.toISOString(),
          expiresAt: a.expiresAt.toISOString(),
          wraps: a.wraps as StoredWrap[],
        })),
      }
    : { setup: false }
  res.json(state)
})

// Once per therapist: a recovery key and a passphrase or passkey are required (see vaultSetupSchema).
vaultRouter.post('/setup', validate(vaultSetupSchema), async (req, res) => {
  const { wraps, quizVersion, proof } = req.body
  const keys = wraps.map((w: { kind: string; ref: string }) => `${w.kind}/${w.ref}`)
  if (new Set(keys).size !== keys.length) return void res.status(400).json({ error: 'Copias repetidas' })
  try {
    const { generation } = await repo.createVault(getAuth(res).userId, quizVersion, proof, wraps)
    res.status(201).json({ generation })
  } catch (err) {
    if (isConflict(err)) return void conflict(res, 'O cifrado xa está configurado')
    throw err
  }
})

// Starting over, for whoever lost the password and the recovery key: a link by email confirms it (see reset.ts).
vaultRouter.post('/reset', async (_req, res) => {
  const result = await requestReset(getAuth(res).userId)
  if (result === 'not-set-up') return void conflict(res, 'O cifrado aínda non está configurado')
  if (result === 'too-many') return void res.status(429).json({ error: 'Pediches varias ligazóns seguidas. Agarda uns minutos' })
  res.status(202).json({ ok: true })
})

// What there was before starting over: read only, and still encrypted with the old key.
vaultRouter.get('/archives/:id/patients', async (req: Request<{ id: string }>, res) => {
  const patients = await repo.archivedPatients(getAuth(res).userId, req.params.id, new Date())
  if (!patients) return void notFound(res)
  res.json(patients)
})

vaultRouter.get(
  '/archives/:id/patients/:patientId/sessions',
  async (req: Request<{ id: string; patientId: string }>, res) => {
    res.json(await repo.archivedSessions(getAuth(res).userId, req.params.id, req.params.patientId, new Date()))
  },
)

// Adds or replaces one wrapped copy (same kind and ref). A new recovery key replaces the old one.
vaultRouter.put('/wraps', validate(keyWrapSchema), async (req, res) => {
  if (!(await repo.putWrap(getAuth(res).userId, generationOf(req), req.body))) return void staleVault(res)
  if (req.body.kind === 'recovery') await notifyNewRecoveryKey(getAuth(res).userId)
  res.status(204).end()
})

// Registers the proof of a vault set up before proofs existed (checkProof does it).
vaultRouter.post('/proof', (_req, res) => void res.status(204).end())

// Removing a copy must leave a recovery key and a passphrase or passkey.
vaultRouter.delete('/wraps/:kind{/:ref}', async (req: Request<{ kind: string; ref?: string }>, res) => {
  const userId = getAuth(res).userId
  const kind = req.params.kind as KeyWrapKind
  if (!keyWrapKinds.includes(kind)) return void notFound(res)
  const ref = req.params.ref ?? ''
  const wraps = await repo.listWraps(userId)
  if (!wraps.some((w) => w.kind === kind && w.ref === ref)) return void notFound(res)
  const rest = wraps.filter((w) => !(w.kind === kind && w.ref === ref)).map((w) => w.kind)
  if (!hasRequiredWraps(rest))
    return void conflict(res, 'Ten que quedar o código de recuperación e unha frase de paso ou passkey')
  await repo.deleteWrap(userId, kind, ref)
  res.status(204).end()
})

// The periodic check: the app has just opened the recovery copy with the key the therapist typed.
vaultRouter.post('/recovery-check', async (_req, res) => {
  if (!(await repo.recoveryChecked(getAuth(res).userId))) return void conflict(res, 'O cifrado aínda non está configurado')
  res.status(204).end()
})

vaultRouter.post('/recovery-check/skip', async (_req, res) => {
  const now = new Date()
  await repo.skipRecoveryCheck(getAuth(res).userId, now, skipUntil(now))
  res.status(204).end()
})

vaultRouter.post('/copy-reminder/skip', async (_req, res) => {
  const now = new Date()
  await repo.skipCopy(getAuth(res).userId, now, skipUntil(now))
  res.status(204).end()
})

// Exports are made in the app; here only when, with a password or not (and then which reminder was shown) and whose data.
vaultRouter.post('/exports', validate(exportRecordSchema), async (req, res) => {
  const userId = getAuth(res).userId
  const input: ExportRecordInput = req.body
  if (input.kind === 'plain' && input.patientId && !(await repo.getPatient(userId, input.patientId)))
    return void notFound(res)
  await repo.recordExport(userId, generationOf(req), input)
  res.status(204).end()
})

// --- Patients (the order by name is up to the app: the API cannot read names) ---

vaultRouter.get('/patients', async (_req, res) => {
  res.json(await repo.listPatients(getAuth(res).userId))
})

vaultRouter.post('/patients', validate(createEncryptedPatientSchema), async (req, res) => {
  try {
    const patient = await repo.createPatient(getAuth(res).userId, generationOf(req), req.body.id, req.body.data)
    if (!patient) return void staleVault(res)
    res.status(201).json(patient)
  } catch (err) {
    if (isConflict(err)) return void conflict(res, 'Ese id xa existe')
    throw err
  }
})

vaultRouter.get('/patients/:id', async (req: Request<{ id: string }>, res) => {
  const patient = await repo.getPatient(getAuth(res).userId, req.params.id)
  if (!patient) return void notFound(res)
  res.json(patient)
})

vaultRouter.put('/patients/:id', validate(updateEncryptedPatientSchema), async (req: Request<{ id: string }>, res) => {
  sendVersioned(res, await repo.updatePatient(getAuth(res).userId, req.params.id, req.body.data, req.body.version))
})

// Also deletes the patient's sessions.
vaultRouter.delete('/patients/:id', async (req: Request<{ id: string }>, res) => {
  if (!(await repo.deletePatient(getAuth(res).userId, req.params.id))) return void notFound(res)
  res.status(204).end()
})

// --- Sessions ---

type SessionParams = { patientId: string; id: string }

vaultRouter.get('/patients/:patientId/sessions', async (req: Request<{ patientId: string }>, res) => {
  const userId = getAuth(res).userId
  if (!(await repo.getPatient(userId, req.params.patientId))) return void notFound(res)
  res.json(await repo.listSessions(userId, req.params.patientId))
})

vaultRouter.post(
  '/patients/:patientId/sessions',
  validate(createEncryptedSessionSchema),
  async (req: Request<{ patientId: string }>, res) => {
    try {
      const session = await repo.createSession(getAuth(res).userId, req.params.patientId, req.body)
      if (!session) return void notFound(res)
      res.status(201).json(session)
    } catch (err) {
      if (isConflict(err)) return void conflict(res, 'Ese id xa existe')
      throw err
    }
  },
)

vaultRouter.get('/patients/:patientId/sessions/:id', async (req: Request<SessionParams>, res) => {
  const session = await repo.getSession(getAuth(res).userId, req.params.patientId, req.params.id)
  if (!session) return void notFound(res)
  res.json(session)
})

vaultRouter.put(
  '/patients/:patientId/sessions/:id',
  validate(updateEncryptedSessionSchema),
  async (req: Request<SessionParams>, res) => {
    sendVersioned(res, await repo.updateSession(getAuth(res).userId, req.params.patientId, req.params.id, req.body))
  },
)

vaultRouter.delete('/patients/:patientId/sessions/:id', async (req: Request<SessionParams>, res) => {
  if (!(await repo.deleteSession(getAuth(res).userId, req.params.patientId, req.params.id))) return void notFound(res)
  res.status(204).end()
})
