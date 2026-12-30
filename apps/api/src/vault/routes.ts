import {
  createEncryptedPatientSchema,
  createEncryptedSessionSchema,
  hasRequiredWraps,
  keyWrapKinds,
  keyWrapSchema,
  plainExportSchema,
  updateEncryptedPatientSchema,
  updateEncryptedSessionSchema,
  vaultSetupSchema,
  type KeyWrapKind,
  type VaultState,
} from '@kinotest/shared'
import { Router, type Request, type Response } from 'express'
import { getAuth } from '../auth/middleware.ts'
import { validate } from '../middleware.ts'
import { isConflict, vaultRepository as repo, type Versioned } from './repository.ts'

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

// --- Keys ---

vaultRouter.get('/', async (_req, res) => {
  const vault = await repo.getVault(getAuth(res).userId)
  const state: VaultState = vault
    ? {
        setup: true,
        quizVersion: vault.quizVersion,
        recoveryCheckedAt: vault.recoveryCheckedAt.toISOString(),
        wraps: vault.wraps.map((w) => ({ ...w, createdAt: w.createdAt.toISOString() })),
      }
    : { setup: false }
  res.json(state)
})

// Once per therapist: a recovery key and a passphrase or passkey are required (see vaultSetupSchema).
vaultRouter.post('/setup', validate(vaultSetupSchema), async (req, res) => {
  const { wraps, quizVersion } = req.body
  const keys = wraps.map((w: { kind: string; ref: string }) => `${w.kind}/${w.ref}`)
  if (new Set(keys).size !== keys.length) return void res.status(400).json({ error: 'Copias repetidas' })
  try {
    await repo.createVault(getAuth(res).userId, quizVersion, wraps)
  } catch (err) {
    if (isConflict(err)) return void conflict(res, 'O cifrado xa está configurado')
    throw err
  }
  res.status(201).end()
})

// Adds or replaces one wrapped copy (same kind and ref). A new recovery key replaces the old one.
// TODO(plan-cifrado): require a proof of holding the master key, so a stolen access token cannot change the copies.
vaultRouter.put('/wraps', validate(keyWrapSchema), async (req, res) => {
  const userId = getAuth(res).userId
  if (!(await repo.getVault(userId))) return void conflict(res, 'O cifrado aínda non está configurado')
  await repo.putWrap(userId, req.body)
  res.status(204).end()
})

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

// An export without a password is made in the app; here only when, which reminder was shown and whose data.
vaultRouter.post('/plain-exports', validate(plainExportSchema), async (req, res) => {
  const userId = getAuth(res).userId
  const { textVersion, patientId } = req.body
  if (patientId && !(await repo.getPatient(userId, patientId))) return void notFound(res)
  await repo.recordPlainExport(userId, textVersion, patientId)
  res.status(204).end()
})

// --- Patients (the order by name is up to the app: the API cannot read names) ---

vaultRouter.get('/patients', async (_req, res) => {
  res.json(await repo.listPatients(getAuth(res).userId))
})

vaultRouter.post('/patients', validate(createEncryptedPatientSchema), async (req, res) => {
  try {
    res.status(201).json(await repo.createPatient(getAuth(res).userId, req.body.id, req.body.data))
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
