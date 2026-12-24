const RADIANS = Math.PI / 180
const DAY_MS = 86_400_000
// Keeps the terminator formula defined at the equinoxes, where tan(declination) is 0.
const MIN_DECLINATION = 0.01

export type SubsolarPoint = {
  /** Latitude where the sun is overhead, in degrees. Equals the solar declination. */
  latitude: number
  /** Longitude where the sun is overhead, in degrees between -180 and 180. */
  longitude: number
}

/**
 * Finds where the sun is directly overhead at a given instant.
 * Uses the NOAA low-precision formulas, accurate to a fraction of a degree.
 */
export function getSubsolarPoint(date: Date): SubsolarPoint {
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1)
  const utcHours = (date.getTime() % DAY_MS) / 3_600_000
  const dayOfYear = Math.floor((date.getTime() - yearStart) / DAY_MS) + 1
  // Fractional year, in radians.
  const year = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (utcHours - 12) / 24)

  const declination =
    0.006918 -
    0.399912 * Math.cos(year) +
    0.070257 * Math.sin(year) -
    0.006758 * Math.cos(2 * year) +
    0.000907 * Math.sin(2 * year) -
    0.002697 * Math.cos(3 * year) +
    0.00148 * Math.sin(3 * year)

  // How far solar noon drifts from clock noon, in minutes.
  const equationOfTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(year) -
      0.032077 * Math.sin(year) -
      0.014615 * Math.cos(2 * year) -
      0.040849 * Math.sin(2 * year))

  const longitude = -15 * (utcHours - 12 + equationOfTime / 60)

  return {
    latitude: declination / RADIANS,
    longitude: ((((longitude + 180) % 360) + 360) % 360) - 180,
  }
}

/**
 * Traces the day/night line (sun on the horizon) from longitude -180 to 180.
 * Points are projected as (longitude + 180, 90 - latitude), like the world map.
 */
export function getTerminatorPoints(
  sun: SubsolarPoint,
  step = 1,
): Array<[x: number, y: number]> {
  const declination =
    Math.max(Math.abs(sun.latitude), MIN_DECLINATION) *
    (sun.latitude < 0 ? -1 : 1)
  const tanDeclination = Math.tan(declination * RADIANS)
  const points: Array<[number, number]> = []

  for (let longitude = -180; longitude <= 180; longitude += step) {
    const hourAngle = (longitude - sun.longitude) * RADIANS
    const latitude = Math.atan(-Math.cos(hourAngle) / tanDeclination) / RADIANS
    points.push([longitude + 180, 90 - latitude])
  }

  return points
}

/**
 * Projected y of the pole that is in darkness: the south pole (180) during
 * northern summer, the north pole (0) otherwise. Closing the terminator line
 * along this edge gives the night area.
 */
export function getNightPoleY(sun: SubsolarPoint): number {
  return sun.latitude >= 0 ? 180 : 0
}
