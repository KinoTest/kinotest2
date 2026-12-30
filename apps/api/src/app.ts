import cors from 'cors'
import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import { assignmentsRouter } from './assignments/routes.ts'
import { authRouter } from './auth/routes.ts'
import { env } from './env.ts'
import { contentRouter } from './content/routes.ts'
import { meRouter } from './me/routes.ts'
import { vaultResetRouter } from './vault/reset.ts'
import { usersRouter } from './users/routes.ts'

export const app = express()

app.set('trust proxy', 1)
app.use(cors({ origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()) }))
// API answers carry personal and health data (patients, sessions): never let the browser keep them on disk.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
// Content documents can weigh hundreds of KB, so only these routes take big bodies. It goes before
// the global parser, which skips a body that is already parsed.
app.use('/api/content', express.json({ limit: '2mb' }))
app.use('/api/me/vault', express.json({ limit: '4mb' })) // encrypted sessions: notes and remedy copies, in base64url
app.use(express.json())

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})
app.use('/api/auth', authRouter)
app.use('/api/content', contentRouter)
app.use('/api/assignments', assignmentsRouter)
app.use('/api/users', usersRouter)
app.use('/api/me', meRouter)
app.use('/api/vault-reset', vaultResetRouter)

// Must be last and keep the 4 parameters so Express treats it as an error handler.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = (err as { status?: number }).status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: 'Petición non válida' })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Erro interno' })
})