import type { TrackEvent } from '~~/shared/utils/analytics-events'

/**
 * Saves a custom analytics event. Does nothing on the server, and never throws:
 * tracking must not get in the way of the action it records.
 */
export function useTrackEvent(): TrackEvent {
  const nuxtApp = useNuxtApp()

  return (name, data) => {
    try {
      nuxtApp.$analytics?.track(name, data)
    } catch {
      // A lost event is fine.
    }
  }
}
