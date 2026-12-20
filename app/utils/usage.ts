export type InstallTarget = 'app' | 'action'

const INSTALL_PATHS: Record<InstallTarget, string> = {
  app: '/apps/agentscanapp',
  action: '/marketplace/actions/agentscan',
}

/** Tells which AgentScan install page on GitHub a link opens, if any. */
export function getInstallTarget(href: string): InstallTarget | null {
  if (!URL.canParse(href)) {
    return null
  }

  const { hostname, pathname } = new URL(href)

  if (hostname !== 'github.com') {
    return null
  }
  if (pathname.startsWith(INSTALL_PATHS.app)) {
    return 'app'
  }
  if (pathname.startsWith(INSTALL_PATHS.action)) {
    return 'action'
  }
  return null
}

/**
 * Drops the matching rules from a vue-router path, so "/scan/:slug(.*)*" is
 * saved as "/scan/:slug".
 */
export function formatRoutePattern(path: string): string {
  return path.replace(/\(.*?\)[*+?]?/g, '')
}
