const HOURS_PER_DAY = 24
const AMERICAS_EASTERNMOST_OFFSET = -2
const EUROPE_AFRICA_EASTERNMOST_OFFSET = 3

/**
 * Turns a UTC offset key like "+2" or "-6" into a number.
 * Returns null when the key is empty or not a whole number.
 */
export function parseUtcOffset(key: string | null | undefined): number | null {
  if (!key) {
    return null
  }

  const offset = Number(key)

  if (!Number.isInteger(offset)) {
    return null
  }

  return offset
}

/**
 * Gives the world region for a UTC offset.
 * Uses the same split as agentscan-logs.
 */
export function getTimezoneRegionName(offset: number): string {
  if (offset <= AMERICAS_EASTERNMOST_OFFSET) {
    return 'Americas'
  }

  if (offset <= EUROPE_AFRICA_EASTERNMOST_OFFSET) {
    return 'Europe & Africa'
  }

  return 'Asia & Oceania'
}

/**
 * Formats a UTC offset in hours, with minutes for fractional offsets.
 * For example, 2 becomes "UTC+2" and 5.5 becomes "UTC+5:30".
 */
export function formatUtcOffset(offset: number): string {
  const sign = offset < 0 ? '-' : '+'
  const hours = Math.trunc(Math.abs(offset))
  const minutes = Math.round((Math.abs(offset) - hours) * 60)

  if (!minutes) {
    return `UTC${sign}${hours}`
  }

  return `UTC${sign}${hours}:${String(minutes).padStart(2, '0')}`
}

/**
 * Keeps an hour between 0 and 24.
 * For example, 26 becomes 2, -4 becomes 20 and 29.5 becomes 5.5.
 */
function wrapHourToDay(hour: number): number {
  const remainder = hour % HOURS_PER_DAY

  if (remainder < 0) {
    return remainder + HOURS_PER_DAY
  }

  return remainder
}

/**
 * Gives the local clock time at a UTC offset for the start of a UTC hour.
 * For example, 12:00 UTC at UTC+5:30 is "17:30".
 */
export function formatLocalHour(utcHourStart: string, offset: number): string {
  const utcHour = new Date(utcHourStart).getUTCHours()
  const localHour = wrapHourToDay(utcHour + offset)
  const hours = Math.floor(localHour)
  const minutes = Math.round((localHour - hours) * 60)

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/**
 * Builds the tooltip text for the most common estimated timezone.
 * Pass the start of a scan hour (in UTC) to also show the local time there.
 * Returns null when there is no estimate.
 */
export function formatTopTimezoneNote(
  topTimezone: string | null | undefined,
  utcHourStart?: string,
): string | null {
  const offset = parseUtcOffset(topTimezone)

  if (offset === null) {
    return null
  }

  const region = getTimezoneRegionName(offset)
  const note = `Estimated most common timezone: ${region} (${formatUtcOffset(offset)})`

  if (!utcHourStart) {
    return note
  }

  return `${note}, where it was ${formatLocalHour(utcHourStart, offset)}`
}
