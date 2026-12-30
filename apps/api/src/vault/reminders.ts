/** When the app has to remind the therapist of something. The dates are here so that it is the same on every device. */
const DAY_MS = 24 * 60 * 60 * 1000

/** The recovery key is asked for twice a year. */
const RECOVERY_CHECK_MS = 182 * DAY_MS
/** A copy is offered when the last one of the whole account is older than this. */
const COPY_MS = 30 * DAY_MS
/** Put off: again a week later. */
const SKIP_MS = 7 * DAY_MS

export const skipUntil = (now: Date) => new Date(now.getTime() + SKIP_MS)

const past = (date: Date, ms: number, now: Date) => date.getTime() + ms <= now.getTime()
const skipped = (until: Date | null, now: Date) => until !== null && until > now

export const isRecoveryDue = (v: { recoveryCheckedAt: Date; recoverySkippedUntil: Date | null }, now: Date): boolean =>
  past(v.recoveryCheckedAt, RECOVERY_CHECK_MS, now) && !skipped(v.recoverySkippedUntil, now)

export type CopyDates = {
  /** The last export of the whole account, with a password or not. */
  lastCopy: Date | null
  /** The oldest patient there is, and the last change in a patient or session. Null without patients. */
  firstPatient: Date | null
  lastChange: Date | null
}

/** Only with patients, and only if something changed since the last copy (deleting is not a change: the copy has more). */
export function isCopyDue({ lastCopy, firstPatient, lastChange }: CopyDates, skippedUntil: Date | null, now: Date): boolean {
  if (!firstPatient || !lastChange || skipped(skippedUntil, now)) return false
  if (lastCopy && lastChange <= lastCopy) return false
  return past(lastCopy ?? firstPatient, COPY_MS, now)
}
