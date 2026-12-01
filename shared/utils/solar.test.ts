import { describe, expect, it } from 'vite-plus/test'
import { getNightPoleY, getSubsolarPoint, getTerminatorPoints } from './solar'

describe('getSubsolarPoint', () => {
  it('puts the sun over the equator at the March equinox', () => {
    const sun = getSubsolarPoint(new Date('2026-03-20T12:00:00Z'))
    expect(sun.latitude).toBeCloseTo(0, 0)
    // Solar noon runs about 7 minutes late in March, so the sun is ~2° east.
    expect(sun.longitude).toBeGreaterThan(1)
    expect(sun.longitude).toBeLessThan(3)
  })

  it('puts the sun over the tropics at the solstices', () => {
    const june = getSubsolarPoint(new Date('2026-06-21T12:00:00Z'))
    const december = getSubsolarPoint(new Date('2026-12-21T12:00:00Z'))
    expect(june.latitude).toBeCloseTo(23.44, 0)
    expect(december.latitude).toBeCloseTo(-23.44, 0)
  })

  it('moves the sun 15° west every hour', () => {
    const noon = getSubsolarPoint(new Date('2026-06-21T12:00:00Z'))
    const later = getSubsolarPoint(new Date('2026-06-21T13:00:00Z'))
    expect(noon.longitude - later.longitude).toBeCloseTo(15, 1)
  })

  it('keeps the longitude between -180 and 180', () => {
    const midnight = getSubsolarPoint(new Date('2026-06-21T00:00:00Z'))
    expect(Math.abs(midnight.longitude)).toBeLessThanOrEqual(180)
    expect(Math.abs(midnight.longitude)).toBeGreaterThan(170)
  })
})

describe('getTerminatorPoints', () => {
  it('traces one point per degree of longitude, in map coordinates', () => {
    const points = getTerminatorPoints({ latitude: 10, longitude: 0 })
    expect(points).toHaveLength(361)
    expect(points[0]![0]).toBe(0)
    expect(points.at(-1)![0]).toBe(360)
  })

  it('crosses the equator 90° from the sun', () => {
    const points = getTerminatorPoints({ latitude: 10, longitude: 0 })
    // x = 270 is longitude 90.
    expect(points[270]![1]).toBeCloseTo(90)
  })

  it('reaches furthest from the sun on the midnight and noon meridians', () => {
    const points = getTerminatorPoints({ latitude: 10, longitude: 0 })
    // Midnight meridian (x = 0): night stops 10° short of the north pole.
    expect(points[0]![1]).toBeCloseTo(10)
    // Noon meridian (x = 180): night only south of 80°S.
    expect(points[180]![1]).toBeCloseTo(170)
  })

  it('stays defined at the equinox', () => {
    const points = getTerminatorPoints({ latitude: 0, longitude: 0 })
    expect(points.every(([, y]) => Number.isFinite(y))).toBe(true)
  })
})

describe('getNightPoleY', () => {
  it('closes night over the south pole during northern summer', () => {
    expect(getNightPoleY({ latitude: 23, longitude: 0 })).toBe(180)
  })

  it('closes night over the north pole during northern winter', () => {
    expect(getNightPoleY({ latitude: -23, longitude: 0 })).toBe(0)
  })
})
