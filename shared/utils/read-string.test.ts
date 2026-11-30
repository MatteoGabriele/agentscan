import { describe, expect, it } from 'vite-plus/test'
import { readString } from './read-string'

describe('readString', () => {
  it('returns strings unchanged', () => {
    expect(readString('text')).toBe('text')
    expect(readString('')).toBe('')
  })

  it('returns undefined for other values', () => {
    expect(readString(undefined)).toBeUndefined()
    expect(readString(null)).toBeUndefined()
    expect(readString(['text'])).toBeUndefined()
    expect(readString({ selected: ['text'] })).toBeUndefined()
  })
})
