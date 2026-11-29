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

export function formatUtcOffset(offset: number): string {
  const sign = offset < 0 ? '-' : '+'

  return `UTC${sign}${Math.abs(offset)}`
}

/**
 * Keeps an hour between 0 and 23.
 * For example, 26 becomes 2 and -4 becomes 20.
 */
function wrapHourToDay(hour: number): number {
  const remainder = hour % HOURS_PER_DAY

  if (remainder < 0) {
    return remainder + HOURS_PER_DAY
  }

  return remainder
}

function formatLocalHour(utcHourStart: string, offset: number): string {
  const utcHour = new Date(utcHourStart).getUTCHours()
  const localHour = wrapHourToDay(utcHour + offset)

  return `${String(localHour).padStart(2, '0')}:00`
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
