import { z } from 'zod'
import type { Remedy } from './schemas.ts'

/** Upper bounds of one therapy session. */
export const MAX_SESSION_NOTES = 50_000
export const MAX_SESSION_REMEDIES = 300

/** A calendar day, "YYYY-MM-DD" (the therapist's local date, no time zone). */
export const sessionDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
  }, { message: 'Data non válida' })

/**
 * A remedy as stored in a session: a copy taken when it was chosen, so the session can still be read when the
 * therapy changes, expires or is unassigned. `trail` holds the names of the categories above it (the therapy
 * itself not included); `path` and `contentItemId` say where it was taken from.
 */
export type SessionRemedy = {
  contentItemId: string
  therapyTitle: string
  path: number[]
  trail: string[]
  remedy: Remedy
}

/** The first words of some Markdown, as plain text on one line (for lists). */
export function notesPreview(markdown: string, max = 160): string {
  const text = markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links and images: keep the text
    .replace(/^\s{0,3}(?:#{1,6}|>|[*+-]|\d+\.)\s+/gm, '') // block markers at the start of a line
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`
}
