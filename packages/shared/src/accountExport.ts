import { z } from 'zod'

// The export file of an account: JSON meant to be read by a person too, so its keys are in Galician. A file may be
// opened years later: never change this shape. If it has to change, raise the version and keep reading the old ones.

export const EXPORT_FORMAT = 'kinotest-export'
export const EXPORT_VERSION = 1

/** Only the shape: the limits of each value are those of the records (patientRecordSchema, sessionRecordSchema). */
export const accountExportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  formatVersion: z.literal(EXPORT_VERSION),
  exportado: z.string(), // ISO date and time
  pacientes: z.array(
    z.object({
      id: z.string().min(1).max(100),
      nome: z.string(),
      notas: z.string(),
      sesions: z.array(
        z.object({
          id: z.string().min(1).max(100),
          data: z.string(), // YYYY-MM-DD
          notas: z.string(),
          remedios: z.array(
            z.object({
              nome: z.string(),
              terapia: z.string(),
              categorias: z.array(z.string()),
              descricion: z.string(),
              imaxes: z.array(z.string()),
              orixe: z.object({ terapia: z.string(), camino: z.array(z.number()) }),
            }),
          ),
        }),
      ),
    }),
  ),
})
export type AccountExport = z.infer<typeof accountExportSchema>
