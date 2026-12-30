import { prisma } from '../db.ts'
import { mailer } from '../mail/index.ts'

/** A new recovery key was saved: tell the therapist, in case someone else did it. Never throws: the change is already done. */
export async function notifyNewRecoveryKey(userId: string): Promise<void> {
  const done = 'Creouse un código de recuperación novo para ver os datos dos teus pacientes. O anterior xa non serve: podes borralo.'
  const warning =
    'Se non fuches ti, alguén puido usar a túa conta nun dispositivo coa sesión aberta. Entra en Pacientes e, no menú, escolle «Código de recuperación novo» para crear outro.'
  try {
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
    await mailer.send({
      to: email,
      subject: 'Tes un código de recuperación novo en Kinotest',
      text: `${done}\n\n${warning}`,
      html: `<p>${done}</p><p>${warning}</p>`,
    })
  } catch (err) {
    console.error('[vault] erro no aviso', err)
  }
}
