<script setup lang="ts">
defineProps<{
  note: string | null | undefined
}>()
</script>

<template>
  <ChartEventsEvolutionTooltipNote
    v-if="note"
    icon="i-lucide:globe"
    :text="note"
  />
</template>
