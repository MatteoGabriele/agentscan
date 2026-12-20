import * as v from 'valibot'

const ShortText = v.pipe(v.string(), v.maxLength(100))

// Saved with every event. Anything else the browser sends is dropped.
const contextEntries = {
  path: ShortText,
  device: v.picklist(['mobile', 'tablet', 'desktop']),
  timezone: ShortText,
}

/**
 * Every analytics event and the values saved with it. Never add a value that
 * names an account or a repository.
 */
export const AnalyticsEventSchema = v.variant('name', [
  v.object({
    ...contextEntries,
    name: v.literal('pageview'),
    data: v.object({}),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('install_click'),
    data: v.object({ target: v.picklist(['app', 'action']) }),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('menu_click'),
    data: v.object({ item: ShortText }),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('toggle_change'),
    data: v.object({
      toggle: ShortText,
      value: v.union([ShortText, v.number(), v.boolean()]),
    }),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('search'),
    data: v.object({ kind: v.picklist(['account', 'repository']) }),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('account_analysis'),
    data: v.object({
      classification: ShortText,
      communityReported: v.boolean(),
    }),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('panel_open'),
    data: v.object({
      panel: v.picklist([
        'activity_breakdown',
        'repository_activity',
        'activity_signal',
        'external_report',
      ]),
    }),
  }),
  v.object({
    ...contextEntries,
    name: v.literal('feature_use'),
    data: v.object({
      feature: v.picklist([
        'bookmark',
        'config_copy',
        'report_account',
        'theme',
      ]),
    }),
  }),
])

export type AnalyticsEvent = v.InferOutput<typeof AnalyticsEventSchema>

type AnalyticsEventData<EventName extends AnalyticsEvent['name']> = Extract<
  AnalyticsEvent,
  { name: EventName }
>['data']

export type AnalyticsPanel = AnalyticsEventData<'panel_open'>['panel']

export type TrackEvent = <EventName extends AnalyticsEvent['name']>(
  name: EventName,
  data: AnalyticsEventData<EventName>,
) => void
