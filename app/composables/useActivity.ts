type UseActivityOptions = {
  full?: boolean
  lazy?: boolean
  server?: boolean
}

export function useActivity({
  full = false,
  lazy,
  server,
}: UseActivityOptions = {}) {
  const key = full ? 'activity-full' : 'activity-default'

  return useAsyncData(
    key,
    async () => {
      return $fetch('/api/activity', {
        query: {
          full,
        },
      })
    },
    { lazy, server },
  )
}
