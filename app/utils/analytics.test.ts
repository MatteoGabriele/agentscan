import { describe, expect, it } from 'vite-plus/test'
import { formatRoutePattern, getInstallTarget } from './analytics'

describe('getInstallTarget', () => {
  it.each([
    ['https://github.com/apps/agentscanapp/installations/new', 'app'],
    ['https://github.com/apps/agentscanapp', 'app'],
    ['https://github.com/marketplace/actions/agentscan', 'action'],
    ['https://github.com/MatteoGabriele/agentscan', null],
    ['https://example.com/apps/agentscanapp', null],
    ['', null],
  ])('maps %s to %s', (href, target) => {
    expect(getInstallTarget(href)).toBe(target)
  })
})

describe('formatRoutePattern', () => {
  it.each([
    ['/', '/'],
    ['/activity/repositories', '/activity/repositories'],
    ['/user/:name()', '/user/:name'],
    ['/scan/:slug(.*)*', '/scan/:slug'],
    ['/activity/:owner()/:name()', '/activity/:owner/:name'],
  ])('formats %s as %s', (path, pattern) => {
    expect(formatRoutePattern(path)).toBe(pattern)
  })
})
