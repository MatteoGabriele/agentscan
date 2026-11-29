<script setup lang="ts">
import { DEFAULT_HISTORY_MONTHS } from '~~/shared/utils/activity-history-window'
import { NAMED_CATEGORIES } from '~~/shared/utils/classifications'
import { getDailyActivityStats } from '~~/shared/utils/daily-rollup'

const { data: activity } = useActivity({ lazy: true, server: false })

const entries = computed(() => activity.value?.entries ?? [])
const stats = computed(() => getDailyActivityStats(entries.value))
</script>

<template>
  <HomePreviewTile
    icon="i-lucide:chart-spline"
    label="The ecosystem"
    to="/activity"
    link-label="Open Ecosystem Activity"
  >
    <p class="font-mono">Ecosystem Activity</p>
    <p class="text-xs text-ui-muted text-pretty">
      Daily share of pull requests across tracked repositories, last
      {{ DEFAULT_HISTORY_MONTHS }} months
    </p>

    <div class="h-16 my-3">
      <ChartClassificationSparkline
        v-if="entries.length"
        :entries
        class="h-full"
      />
      <Skeleton v-else height="h-full" aria-hidden="true" />
    </div>

    <ul class="flex flex-wrap gap-x-4 gap-y-1">
      <li v-for="{ name, category } in NAMED_CATEGORIES" :key="category">
        <ActivityTrend
          :classification="category"
          :label="name"
          :percentage="stats?.[category].percentage"
          hide-trend
        />
      </li>
    </ul>
  </HomePreviewTile>
</template>
