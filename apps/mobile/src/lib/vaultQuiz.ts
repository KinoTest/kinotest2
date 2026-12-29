/**
 * The questions answered when setting up the encryption (docs/plan-cifrado.md, «Inscrición: tres preguntas").
 * Changing a text means a new QUIZ_VERSION: the API stores the version each therapist answered.
 * Version 1 asks about the passphrase: the PIN arrives later (it will be version 2).
 */
export const QUIZ_VERSION = 1

export type QuizQuestion = { question: string; answers: string[]; correct: number; explanation: string }

export const QUIZ: QuizQuestion[] = [
  {
    question: 'Para que serve a túa frase de paso?',
    answers: [
      'Para entrar en Kinotest.',
      'Para abrir os datos dos teus pacientes.',
      'Para recuperar os datos se perdes a clave de recuperación.',
    ],
    correct: 1,
    explanation:
      'Entras coa ligazón que chega ao teu correo. A frase de paso abre os datos dos teus pacientes, que van cifrados.',
  },
  {
    question: 'Como entrarás en Kinotest?',
    answers: [
      'Co meu nome de usuaria e un contrasinal.',
      'Cunha ligazón que chega ao meu correo. Se perdo o acceso a ese correo, non poderei entrar.',
      'Pedíndolle acceso aos responsables de Kinotest.',
    ],
    correct: 1,
    explanation: 'Cada vez que entras, Kinotest envíache unha ligazón ao teu correo. Sen ese correo non podes entrar.',
  },
  {
    question:
      'Se esqueces a frase de paso e non tes a clave de recuperación, que pasa cos datos dos teus pacientes?',
    answers: [
      'Kinotest pode restablecelos.',
      'Recupéranse pedindo unha ligazón nova ao correo.',
      'Pérdense para sempre, sen remedio.',
    ],
    correct: 2,
    explanation:
      'Só ti tes as chaves dos teus datos. Ninguén, nin sequera os responsables de Kinotest, pode abrilos sen elas.',
  },
]
