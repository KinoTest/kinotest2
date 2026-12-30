/** What the therapist types to confirm something, a different one each time so that it is read. */
const WORDS = {
  export: ['exportar', 'gardar', 'continuar', 'entendo', 'acepto'],
  weak: ['arriscar', 'aceptar', 'acepto', 'continuar', 'entendo'],
  skip: ['saltar', 'adiar', 'despois', 'continuar', 'entendo'],
}
export const confirmWord = (kind: keyof typeof WORDS): string =>
  WORDS[kind][Math.floor(Math.random() * WORDS[kind].length)]!
