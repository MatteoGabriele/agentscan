<script setup lang="ts">
// Same list (and order) VerifiedAutomationList shows.
const RECENT_REPORTS_COUNT = 4
const verifiedAutomations = useVerifiedAutomations()

// Warm the route chunks once the page is idle: activity first, then the
// recently reported accounts.
onNuxtReady(async () => {
  await preloadRouteComponents('/activity')

  const { data } = await verifiedAutomations
  const recent = data.value?.toReversed().slice(0, RECENT_REPORTS_COUNT) ?? []

  await Promise.all(
    recent.map(({ username }) =>
      preloadRouteComponents({ name: 'user-name', params: { name: username } }),
    ),
  )
})
</script>

<template>
  <div class="max-w-2xl mx-auto">
    <CommonSearchForm
      autofocus
      :examples="[HOME_EXAMPLES.account.login]"
      class="mb-16"
    >
      <template #examples-after
        >, or explore
        <NuxtLink
          to="#what-you-can-look-at"
          class="underline underline-offset-2 hover:text-ui-text"
          >more examples</NuxtLink
        >
      </template>
    </CommonSearchForm>
  </div>

  <LazyVerifiedAutomationList hydrate-on-interaction />

  <LazyCommunityStrip
    hydrate-on-visible
    class="hidden w-full md:flex absolute bottom-8 left-0"
  />
</template>
