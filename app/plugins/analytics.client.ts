import { datapad, type Datapad } from 'datapad'
import { debug } from 'datapad/debug'

const SAVE_TIMEOUT = 5_000

/**
 * Anonymous usage analytics, saved by our own server. In development, events
 * are only logged in the console.
 *
 * Tracking is optional: every failure in here is ignored on purpose, so it can
 * never affect the site.
 */
export default defineNuxtPlugin(() => {
  const router = useRouter()

  // Saves "/user/:name" instead of the account or repository being viewed.
  function getRoutePattern(path: string): string {
    const route = router.resolve(path).matched.at(-1)

    return route ? formatRoutePattern(route.path) : 'unknown'
  }

  const saveEvent: Parameters<typeof datapad>[0] = import.meta.dev
    ? debug()
    : async (event) => {
        await $fetch('/api/events', {
          method: 'POST',
          body: event,
          // Lets the request finish when the click that caused it leaves the site.
          keepalive: true,
          timeout: SAVE_TIMEOUT,
        })
      }

  function startAnalytics(): Datapad | undefined {
    try {
      return datapad(
        async (event) => {
          try {
            await saveEvent({
              ...event,
              path: getRoutePattern(event.path),
              // datapad always reads the referrer, but we don't want to send it.
              referrer: null,
            })
          } catch {
            // Caught here because datapad would log a warning.
          }
        },
        { trackLocalhost: import.meta.dev },
      )
    } catch {
      return undefined
    }
  }

  const analytics = startAnalytics()

  // Install links live on several pages, so they are caught in one place.
  function trackInstallClick({ target }: MouseEvent) {
    try {
      const link = target instanceof Element ? target.closest('a') : null
      const installTarget = link ? getInstallTarget(link.href) : null

      if (installTarget) {
        analytics?.track('install_click', { target: installTarget })
      }
    } catch {
      // The link itself still works.
    }
  }

  document.addEventListener('click', trackInstallClick, { capture: true })

  return { provide: { analytics } }
})
