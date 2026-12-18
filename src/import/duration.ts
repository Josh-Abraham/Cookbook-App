const ISO_DURATION = /^P(?:(\d{1,6})W)?(?:(\d{1,6})D)?(?:T(?:(\d{1,6})H)?(?:(\d{1,6})M)?(?:(\d{1,6})S)?)?$/i

const MINUTES_PER_HOUR = 60
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR

/** Whole minutes in an ISO 8601 duration; 0 when missing, invalid or zero. */
function isoMinutes(value: unknown): number {
  if (typeof value !== 'string') return 0
  const match = ISO_DURATION.exec(value.trim())
  if (match === null) return 0
  const [weeks, days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0))
  return (
    (weeks ?? 0) * 7 * MINUTES_PER_DAY +
    (days ?? 0) * MINUTES_PER_DAY +
    (hours ?? 0) * MINUTES_PER_HOUR +
    (minutes ?? 0) +
    Math.round((seconds ?? 0) / 60)
  )
}

/** Slice 2 display format for a whole number of minutes, such as "1 hr 30 min". */
export function formatMinutes(totalMinutes: number): string {
  const days = Math.floor(totalMinutes / MINUTES_PER_DAY)
  const hours = Math.floor((totalMinutes % MINUTES_PER_DAY) / MINUTES_PER_HOUR)
  const minutes = totalMinutes % MINUTES_PER_HOUR
  return [
    days > 0 ? `${days} ${days === 1 ? 'day' : 'days'}` : '',
    hours > 0 ? `${hours} hr` : '',
    minutes > 0 ? `${minutes} min` : '',
  ]
    .filter((part) => part !== '')
    .join(' ')
}

/** Display text for a recipe's total time, falling back to prep + cook; "" when neither is usable. */
export function displayTotalTime(times: { readonly total: unknown; readonly prep: unknown; readonly cook: unknown }): string {
  const total = isoMinutes(times.total)
  const minutes = total > 0 ? total : isoMinutes(times.prep) + isoMinutes(times.cook)
  return minutes > 0 ? formatMinutes(minutes) : ''
}
