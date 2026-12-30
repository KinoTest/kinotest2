import { ExportFileError } from './transferFile.ts'

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
export const patientsText = (n: number) => count(n, 'paciente', 'pacientes')
export const sessionsText = (n: number) => count(n, 'sesión', 'sesións')

export const fileError = (err: unknown) =>
  err instanceof ExportFileError && err.code === 'newer'
    ? 'O ficheiro é dunha versión máis nova de Kinotest. Recarga a aplicación e téntao de novo.'
    : 'Ese ficheiro non é unha exportación de Kinotest ou está danado.'
