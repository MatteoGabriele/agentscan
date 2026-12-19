import * as v from 'valibot'
import { describe, expect, it } from 'vite-plus/test'
import { AnalyticsEventSchema } from './analytics-events'

const context = { path: '/app', device: 'desktop', timezone: 'Europe/Rome' }

describe('AnalyticsEventSchema', () => {
  it('drops fields we do not save', () => {
    const event = {
      ...context,
      name: 'search',
      data: { kind: 'account', username: 'someone' },
    }

    expect(
      v.parse(AnalyticsEventSchema, { ...event, referrer: 'example.com' }),
    ).toEqual({ ...context, name: 'search', data: { kind: 'account' } })
  })

  it.each([
    ['an unknown event', { name: 'other', data: {} }],
    ['an unknown value', { name: 'install_click', data: { target: 'other' } }],
    ['a long value', { name: 'menu_click', data: { item: 'a'.repeat(101) } }],
  ])('rejects %s', (_, event) => {
    expect(v.is(AnalyticsEventSchema, { ...context, ...event })).toBe(false)
  })
})
