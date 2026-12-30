import { vaultResetConfirmSchema } from '@kinotest/shared'
import { Router } from 'express'
import { hashToken, newToken } from '../auth/tokens.ts'
import { prisma } from '../db.ts'
import { env } from '../env.ts'
import { mailer } from '../mail/index.ts'
import { validate } from '../middleware.ts'
import { vaultRepository as repo } from './repository.ts'

/**
 * Starting over when the password and the recovery key are lost (docs/plan-cifrado.md): nobody can open the data any
 * more, so the therapist sets up the encryption again. Asking for it needs a session; doing it, the link sent by
 * email. The old data is set aside, encrypted, for ARCHIVE_DAYS.
 */
export const ARCHIVE_DAYS = 30
const LINK_TTL_MS = 15 * 60 * 1000
const MAX_LINKS_PER_WINDOW = 3

export async function requestReset(userId: string): Promise<'sent' | 'not-set-up' | 'too-many'> {
  const vault = await repo.getVault(userId)
  if (!vault) return 'not-set-up'
  if ((await repo.countRecentResetTokens(userId, new Date(Date.now() - LINK_TTL_MS))) >= MAX_LINKS_PER_WINDOW)
    return 'too-many'
  const { email } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
  const token = newToken()
  await repo.createResetToken({
    tokenHash: hashToken(token),
    userId,
    generation: vault.generation,
    expiresAt: new Date(Date.now() + LINK_TTL_MS),
  })
  const url = `${env.APP_URL}/vault/reset?token=${token}`
  await mailer.send({
    to: email,
    subject: 'Confirma que queres empezar desde cero en Kinotest',
    text: `Pediches empezar desde cero porque perdeches o contrasinal dos datos dos teus pacientes e o código de recuperación. Os pacientes e as sesións que tes agora deixarán de verse.\n\nPara confirmalo, abre esta ligazón (caduca en 15 minutos):\n${url}\n\nSe non o pediches ti, non a abras: os teus datos seguen igual. Alguén puido usar a túa conta nun dispositivo coa sesión aberta.`,
    html: `<p>Pediches empezar desde cero porque perdeches o contrasinal dos datos dos teus pacientes e o código de recuperación. Os pacientes e as sesións que tes agora deixarán de verse.</p><p>Para confirmalo, abre esta ligazón (caduca en 15 minutos):</p><p><a href="${url}">Empezar desde cero</a></p><p>Se non o pediches ti, non a abras: os teus datos seguen igual. Alguén puido usar a túa conta nun dispositivo coa sesión aberta.</p>`,
  })
  return 'sent'
}

async function notifyReset(to: string, archived: boolean): Promise<void> {
  const kept = archived
    ? `Gardaremos os datos anteriores, cifrados, durante ${ARCHIVE_DAYS} días. Se atopas o contrasinal ou o código de antes, entra en Pacientes, configura o contrasinal novo e, no menú, escolle «Exportar e importar» para recuperalos.`
    : 'Non había pacientes gardados.'
  await mailer.send({
    to,
    subject: 'Empezaches desde cero en Kinotest',
    text: `Os datos dos teus pacientes quedaron baleiros para que poidas configurar un contrasinal novo.\n\n${kept}`,
    html: `<p>Os datos dos teus pacientes quedaron baleiros para que poidas configurar un contrasinal novo.</p><p>${kept}</p>`,
  })
}

/** Public: the token of the link is enough, since the email may be opened in another browser. */
export const vaultResetRouter = Router()

vaultResetRouter.post('/confirm', validate(vaultResetConfirmSchema), async (req, res) => {
  const now = new Date()
  const until = new Date(now.getTime() + ARCHIVE_DAYS * 24 * 60 * 60 * 1000)
  const done = await repo.reset(hashToken(req.body.token), now, until)
  if (!done) return void res.status(401).json({ error: 'Ligazón non válida ou caducada' })
  // Already done: a failure of the email must not look like a failure of the reset.
  await notifyReset(done.email, done.archived).catch((err: unknown) => console.error('[vault] erro no aviso', err))
  res.json({ archived: done.archived })
})
