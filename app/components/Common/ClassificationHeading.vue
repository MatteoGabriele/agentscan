<script setup lang="ts">
import type { ClassificationLabel } from '@unveil/identity'

const props = defineProps<{
  classification: ClassificationLabel | undefined
  label?: string
  level?: 'h2' | 'h3' | 'h4'
  hasActivityReport?: boolean
}>()

const { classificationDetails } = useClassificationDetails(
  () => props.classification,
)
const { classificationIcon } = useClassificationIcons(
  () => props.classification,
)
const { scoreStyle } = useScoreStyle(
  () => props.classification,
  () => ({ hasActivityReport: props.hasActivityReport }),
)
</script>

<template>
  <div class="flex gap-2 items-center" :class="scoreStyle.text">
    <span :class="classificationIcon" class="text-base" aria-hidden="true" />
    <Component :is="level ?? 'h3'" class="text-xl font-mono">
      {{ label ?? classificationDetails.label }}
    </Component>
  </div>
</template>
