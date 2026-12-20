import { PostgrestClient } from '@supabase/postgrest-js'
import * as v from 'valibot'
import { AnalyticsEventSchema } from '~~/shared/utils/usage-events'

const SAVE_TIMEOUT = 4_000

/**
 * Saves an anonymous analytics event. The visitor's IP is never passed on.
 *
 * Always answers 204: failures are only logged here, so they never show up in
 * the visitor's browser.
 */
export default defineEventHandler(async (event) => {
  setResponseStatus(event, 204)

  const { supabaseUrl, supabaseSecretKey } = useRuntimeConfig(event)

  // Analytics are optional, so a deploy without the env vars saves nothing.
  if (!import.meta.dev && (!supabaseUrl || !supabaseSecretKey)) {
    return null
  }

  try {
    const analyticsEvent = v.parse(AnalyticsEventSchema, await readBody(event))

    // Never saved in development, even when the env vars are set.
    if (import.meta.dev) {
      console.log(
        '[usage]',
        analyticsEvent.name,
        analyticsEvent.path,
        analyticsEvent.data,
      )
      return null
    }

    const client = new PostgrestClient(`${supabaseUrl}/rest/v1`, {
      headers: { apikey: supabaseSecretKey },
    })

    await client
      .from('events')
      .insert({ ...analyticsEvent, timestamp: new Date().toISOString() })
      .abortSignal(AbortSignal.timeout(SAVE_TIMEOUT))
      .throwOnError()
  } catch (error) {
    console.error(
      'Failed to save analytics event:',
      error instanceof Error ? error.message : error,
    )
  }

  return null
})
