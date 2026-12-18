import { describe, expect, it } from 'vite-plus/test'
import {
  formatLocalHour,
  formatTopTimezoneNote,
  formatUtcOffset,
  getTimezoneRegionName,
  parseUtcOffset,
} from './timezones'

describe('parseUtcOffset', () => {
  it.each([
    ['+2', 2],
    ['-6', -6],
    ['0', 0],
  ])('parses %s', (key, expected) => {
    expect(parseUtcOffset(key)).toBe(expected)
  })

  it.each([null, undefined, '', 'unknown'])('ignores %s', (key) => {
    expect(parseUtcOffset(key)).toBeNull()
  })
})

describe('getTimezoneRegionName', () => {
  it.each([
    [-11, 'Americas'],
    [-2, 'Americas'],
    [-1, 'Europe & Africa'],
    [3, 'Europe & Africa'],
    [4, 'Asia & Oceania'],
    [14, 'Asia & Oceania'],
  ])('puts UTC%i in %s', (offset, expected) => {
    expect(getTimezoneRegionName(offset)).toBe(expected)
  })
})

describe('formatUtcOffset', () => {
  it.each([
    [2, 'UTC+2'],
    [-6, 'UTC-6'],
    [0, 'UTC+0'],
    [5.5, 'UTC+5:30'],
    [5.75, 'UTC+5:45'],
    [-9.5, 'UTC-9:30'],
  ])('formats %d as %s', (offset, expected) => {
    expect(formatUtcOffset(offset)).toBe(expected)
  })
})

describe('formatLocalHour', () => {
  it.each([
    [2, '14:00'],
    [-8, '04:00'],
    [5.5, '17:30'],
    [12.75, '00:45'],
    [-9.5, '02:30'],
  ])('gives the local time at UTC%d for 12:00 UTC', (offset, expected) => {
    expect(formatLocalHour('2026-11-29T12:00:00.000Z', offset)).toBe(expected)
  })
})

describe('formatTopTimezoneNote', () => {
  it('names the region with the offset in parentheses', () => {
    expect(formatTopTimezoneNote('+2')).toBe(
      'Estimated most common timezone: Europe & Africa (UTC+2)',
    )
  })

  it('adds the local time at that offset for a scan hour', () => {
    expect(formatTopTimezoneNote('+2', '2026-11-29T12:00:00.000Z')).toBe(
      'Estimated most common timezone: Europe & Africa (UTC+2), where it was 14:00',
    )
  })

  it('wraps the local time across midnight', () => {
    expect(formatTopTimezoneNote('-8', '2026-11-29T04:00:00.000Z')).toBe(
      'Estimated most common timezone: Americas (UTC-8), where it was 20:00',
    )
  })

  it('returns null without an estimate', () => {
    expect(formatTopTimezoneNote(null)).toBeNull()
    expect(
      formatTopTimezoneNote(undefined, '2026-11-29T12:00:00.000Z'),
    ).toBeNull()
  })
})
