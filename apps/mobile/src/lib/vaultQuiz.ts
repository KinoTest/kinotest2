/**
 * The questions answered when setting up the encryption (docs/plan-cifrado.md, «Inscrición: tres preguntas").
 * Changing a text means a new QUIZ_VERSION: the API stores the version each therapist answered.
 * Version 2 (the answer to question 3 mentions the copy the therapist may have kept) asks about the password
 * («contrasinal»): the PIN arrives later (it will be version 3).
 * Plain words and short sentences: many therapists are not used to these topics. The order follows the use of the
 * app: signing in (email), seeing the data (password), recovering it (recovery key).
 */
export const QUIZ_VERSION = 2

export type QuizQuestion = { question: string; answers: string[]; correct: number; explanation: string }

export const QUIZ: QuizQuestion[] = [
  {
    question: 'Como entras en Kinotest?',
    answers: [
      'Cun nome de usuario e un contrasinal.',
      'Cunha ligazón que chega ao meu correo. Sen ese correo non podo entrar.',
      'Chamando aos responsables de Kinotest.',
    ],
    correct: 1,
    explanation: 'Cada vez que entras, enviámosche unha ligazón ao teu correo. Se perdes ese correo, non poderás entrar.',
  },
  {
    question: 'Para que serve o teu contrasinal?',
    answers: ['Para entrar en Kinotest.', 'Para ver os datos dos teus pacientes.', 'Para cambiar o teu correo.'],
    correct: 1,
    explanation: 'Entras coa ligazón que chega ao teu correo. O contrasinal serve para ver os datos dos teus pacientes.',
  },
  {
    question: 'Esqueciches o contrasinal e perdiches o código de recuperación. Que pasa cos datos dos teus pacientes?',
    answers: [
      'Kinotest pode recuperalos.',
      'Recupéranse cunha ligazón nova ao correo.',
      'Só poderei recuperalos se gardei unha copia.',
    ],
    correct: 2,
    explanation: 'Só ti tes as chaves dos datos. Ninguén, nin sequera Kinotest, pode abrilos sen elas.',
  },
]
