<script setup lang="ts">
import type { ActivityCategory } from '~~/shared/types/activity'
import type { DailyScanEntry } from '~~/shared/utils/daily-rollup'
import {
  CLASSIFICATION_CATEGORIES,
  CLASSIFICATION_STROKE_CLASSES,
} from '~~/shared/utils/classifications'

const { entries } = defineProps<{
  entries: DailyScanEntry[]
}>()

const VIEWBOX_SIZE = 100

function getDailyShares(category: ActivityCategory): number[] {
  return entries.map(({ classifications }) => {
    const total = CLASSIFICATION_CATEGORIES.reduce(
      (sum, key) => sum + classifications[key].count,
      0,
    )

    return total ? (classifications[category].count / total) * 100 : 0
  })
}

function toPoints(shares: number[]): string {
  const step = VIEWBOX_SIZE / Math.max(shares.length - 1, 1)

  return shares
    .map((share, index) => `${index * step},${VIEWBOX_SIZE - share}`)
    .join(' ')
}

const lines = computed(() =>
  CLASSIFICATION_CATEGORIES.map((category) => ({
    category,
    points: toPoints(getDailyShares(category)),
  })),
)
</script>

<template>
  <svg
    v-if="entries.length > 1"
    :viewBox="`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`"
    preserveAspectRatio="none"
    aria-hidden="true"
    class="block w-full overflow-visible"
  >
    <polyline
      v-for="{ category, points } in lines"
      :key="category"
      :points
      :class="CLASSIFICATION_STROKE_CLASSES[category]"
      fill="none"
      stroke-width="1.5"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>
